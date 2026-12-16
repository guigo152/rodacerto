-- Controle de Gastos: estrutura do banco no Supabase (instalação do zero).
-- Rode tudo em: Supabase > SQL Editor > New query > Run.
-- Modelo: qualquer pessoa pode criar conta e já usar; cada conta vê só os
-- próprios lançamentos; o administrador gerencia as contas (bloquear/liberar)
-- mas não vê os gastos dos outros.

create extension if not exists pgcrypto;

-- Perfis (um por conta), criados automaticamente no cadastro
create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text,
  name text,
  role text not null default 'user' check (role in ('admin', 'user')),
  status text not null default 'ativo' check (status in ('ativo', 'bloqueado')),
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

create or replace function public.is_active() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where user_id = auth.uid() and status = 'ativo');
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where user_id = auth.uid() and role = 'admin' and status = 'ativo');
$$;

drop policy if exists "ver" on public.profiles;
drop policy if exists "admin altera" on public.profiles;
create policy "ver" on public.profiles for select to authenticated using (user_id = auth.uid() or public.is_admin());
-- o admin altera os outros (nunca a si mesmo, para não se trancar fora)
create policy "admin altera" on public.profiles for update to authenticated
  using (public.is_admin() and user_id <> auth.uid()) with check (public.is_admin() and user_id <> auth.uid());

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (user_id, email, name)
  values (new.id, new.email, coalesce(nullif(new.raw_user_meta_data ->> 'name', ''),
    nullif(new.raw_user_meta_data ->> 'full_name', ''), split_part(new.email, '@', 1)))
  on conflict (user_id) do nothing;
  return new;
end;
$$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- Gastos avulsos
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  description text not null check (length(description) between 1 and 200),
  amount_cents integer not null check (amount_cents > 0),
  date date not null,
  category text,
  card text not null check (card in ('sicredi', 'amazon', 'bb', 'pix')),
  created_at timestamptz not null default now()
);

-- Compras parceladas
create table if not exists public.installments (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  description text not null check (length(description) between 1 and 200),
  total_cents integer not null check (total_cents > 0),
  installment_cents integer not null check (installment_cents > 0),
  total_installments integer not null check (total_installments between 1 and 240),
  first_month text not null check (first_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  category text,
  card text not null check (card in ('sicredi', 'amazon', 'bb', 'pix')),
  settled boolean not null default false,
  settled_month text check (settled_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  created_at timestamptz not null default now()
);

-- Gastos fixos mensais
create table if not exists public.fixed_bills (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  description text not null check (length(description) between 1 and 200),
  amount_cents integer not null check (amount_cents > 0),
  category text,
  card text not null check (card in ('sicredi', 'amazon', 'bb', 'pix')),
  due_day integer check (due_day between 1 and 31),
  start_month text not null check (start_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  ended_month text check (ended_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  active boolean not null default true,
  paid_months text[] not null default '{}',
  created_at timestamptz not null default now()
);

-- Regras de acesso: cada conta ativa só vê e grava o que é seu
do $$
declare t text;
begin
  foreach t in array array['expenses', 'installments', 'fixed_bills'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "dono" on public.%I', t);
    execute format('create policy "dono" on public.%I for all to authenticated using (owner = auth.uid() and public.is_active()) with check (owner = auth.uid() and public.is_active())', t);
    execute format('create index if not exists %I on public.%I (owner)', t || '_owner_idx', t);
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;

-- >>> Depois de criar a SUA conta no app, rode esta linha com o seu e-mail
-- para virar administrador:
-- update public.profiles set role = 'admin' where email = 'seu-email@exemplo.com';
