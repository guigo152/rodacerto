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
  date date,                -- vazio = sem data (conta no mês abaixo)
  month text check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  category text,
  card text not null,
  created_at timestamptz not null default now(),
  constraint expenses_date_or_month check (date is not null or month is not null)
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
  card text not null,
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
  card text not null,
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

-- ---------- CPF/telefone, cartões e salário ----------
-- 1) CPF e telefone no perfil
alter table public.profiles add column if not exists cpf text;
alter table public.profiles add column if not exists phone text;

create or replace function public.valid_cpf(c text) returns boolean
language plpgsql immutable as $$
declare s int; d1 int; d2 int; i int;
begin
  if c is null or c !~ '^\d{11}$' or c ~ '^(\d)\1{10}$' then return false; end if;
  s := 0; for i in 1..9 loop s := s + substr(c, i, 1)::int * (11 - i); end loop;
  d1 := (s * 10) % 11; if d1 = 10 then d1 := 0; end if;
  s := 0; for i in 1..10 loop s := s + substr(c, i, 1)::int * (12 - i); end loop;
  d2 := (s * 10) % 11; if d2 = 10 then d2 := 0; end if;
  return d1 = substr(c, 10, 1)::int and d2 = substr(c, 11, 1)::int;
end;
$$;

alter table public.profiles drop constraint if exists profiles_cpf_check;
alter table public.profiles add constraint profiles_cpf_check check (cpf is null or public.valid_cpf(cpf));
alter table public.profiles drop constraint if exists profiles_phone_check;
alter table public.profiles add constraint profiles_phone_check check (phone is null or phone ~ '^\d{10,11}$');
create unique index if not exists profiles_cpf_key on public.profiles (cpf) where cpf is not null;

-- A própria pessoa completa/edita nome, CPF e telefone (sem poder mexer em papel ou situação)
create or replace function public.complete_profile(p_name text, p_cpf text, p_phone text) returns void
language plpgsql security definer set search_path = public as $$
declare c text := regexp_replace(coalesce(p_cpf, ''), '\D', '', 'g');
        ph text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
begin
  if auth.uid() is null then raise exception 'Não autenticado.'; end if;
  if not public.valid_cpf(c) then raise exception 'CPF inválido.'; end if;
  if ph !~ '^\d{10,11}$' then raise exception 'Telefone inválido: use DDD + número.'; end if;
  if exists (select 1 from public.profiles where cpf = c and user_id <> auth.uid()) then
    raise exception 'Este CPF já está cadastrado em outra conta.';
  end if;
  update public.profiles
     set cpf = c, phone = ph, name = coalesce(nullif(trim(p_name), ''), name)
   where user_id = auth.uid();
end;
$$;
revoke all on function public.complete_profile(text, text, text) from public, anon;
grant execute on function public.complete_profile(text, text, text) to authenticated;

-- 2) Cartões de cada pessoa
create table if not exists public.cards (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  key text not null check (key ~ '^[a-z0-9_]{1,40}$'),
  name text not null check (length(trim(name)) between 1 and 40),
  archived boolean not null default false,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  unique (owner, key)
);

-- 3) Salário do mês
create table if not exists public.incomes (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  month text not null check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  amount_cents integer not null check (amount_cents >= 0),
  recurring boolean not null default true,
  created_at timestamptz not null default now(),
  unique (owner, month)
);

-- Cartão deixa de ser lista fixa
alter table public.expenses drop constraint if exists expenses_card_check;
alter table public.installments drop constraint if exists installments_card_check;
alter table public.fixed_bills drop constraint if exists fixed_bills_card_check;

do $$
declare t text;
begin
  foreach t in array array['cards', 'incomes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "dono" on public.%I', t);
    execute format('create policy "dono" on public.%I for all to authenticated using (owner = auth.uid() and public.is_active()) with check (owner = auth.uid() and public.is_active())', t);
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;

-- Cadastro novo: perfil + cartão inicial "Pix/dinheiro"
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (user_id, email, name)
  values (new.id, new.email, coalesce(nullif(new.raw_user_meta_data ->> 'name', ''),
    nullif(new.raw_user_meta_data ->> 'full_name', ''), split_part(new.email, '@', 1)))
  on conflict (user_id) do nothing;
  insert into public.cards (owner, key, name, position) values (new.id, 'pix', 'Pix/dinheiro', 0)
  on conflict do nothing;
  return new;
end;
$$;


-- >>> Depois de criar a SUA conta no app, rode esta linha com o seu e-mail
-- para virar administrador:
-- update public.profiles set role = 'admin' where email = 'seu-email@exemplo.com';
