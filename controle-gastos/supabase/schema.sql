-- Controle de Gastos: estrutura do banco no Supabase.
-- Rode tudo de uma vez em: Supabase > SQL Editor > New query > Run.
-- ANTES de rodar, troque os dois e-mails no final pelos de vocês.

create extension if not exists pgcrypto;

-- Quem pode usar o app e a qual pessoa cada e-mail corresponde
create table if not exists public.membros (
  email text primary key,
  person text check (person in ('guilherme', 'flavia'))
);
alter table public.membros enable row level security;

-- Pessoa do usuário logado (null se o e-mail não estiver em "membros")
create or replace function public.my_person()
returns text language sql stable security definer set search_path = public as $$
  select person from public.membros where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''));
$$;

drop policy if exists "eu" on public.membros;
create policy "eu" on public.membros for select to authenticated
  using (lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')));

-- Gastos avulsos
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  description text not null check (length(description) between 1 and 200),
  amount_cents integer not null check (amount_cents > 0),
  date date not null,
  category text,
  person text not null default public.my_person() check (person in ('guilherme', 'flavia')),
  card text not null check (card in ('sicredi', 'amazon', 'bb', 'pix')),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);

-- Compras parceladas
create table if not exists public.installments (
  id uuid primary key default gen_random_uuid(),
  description text not null check (length(description) between 1 and 200),
  total_cents integer not null check (total_cents > 0),
  installment_cents integer not null check (installment_cents > 0),
  total_installments integer not null check (total_installments between 1 and 240),
  first_month text not null check (first_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  category text,
  person text not null default public.my_person() check (person in ('guilherme', 'flavia')),
  card text not null check (card in ('sicredi', 'amazon', 'bb', 'pix')),
  settled boolean not null default false,
  settled_month text check (settled_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);

-- Gastos fixos mensais
create table if not exists public.fixed_bills (
  id uuid primary key default gen_random_uuid(),
  description text not null check (length(description) between 1 and 200),
  amount_cents integer not null check (amount_cents > 0),
  category text,
  person text not null default public.my_person() check (person in ('guilherme', 'flavia')),
  card text not null check (card in ('sicredi', 'amazon', 'bb', 'pix')),
  due_day integer check (due_day between 1 and 31),
  start_month text not null check (start_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  ended_month text check (ended_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  active boolean not null default true,
  paid_months text[] not null default '{}',
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);

-- Regras de acesso: cada pessoa só vê e grava os próprios lançamentos
alter table public.expenses enable row level security;
alter table public.installments enable row level security;
alter table public.fixed_bills enable row level security;

drop policy if exists "dono" on public.expenses;
drop policy if exists "dono" on public.installments;
drop policy if exists "dono" on public.fixed_bills;
create policy "dono" on public.expenses for all to authenticated using (person = public.my_person()) with check (person = public.my_person());
create policy "dono" on public.installments for all to authenticated using (person = public.my_person()) with check (person = public.my_person());
create policy "dono" on public.fixed_bills for all to authenticated using (person = public.my_person()) with check (person = public.my_person());

-- Atualização ao vivo entre os dois celulares
do $$
begin
  begin alter publication supabase_realtime add table public.expenses; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.installments; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.fixed_bills; exception when duplicate_object then null; end;
end $$;

-- >>> TROQUE PELOS E-MAILS DE VOCÊS <<<
insert into public.membros (email, person) values
  ('email-do-guilherme@exemplo.com', 'guilherme'),
  ('email-da-flavia@exemplo.com', 'flavia')
on conflict (email) do update set person = excluded.person;
