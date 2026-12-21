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

-- ============================================================
-- Robô de WhatsApp (função supabase/functions/whatsapp)
-- ============================================================
create table if not exists public.whatsapp_links (
  user_id uuid primary key references auth.users(id) on delete cascade,
  wa_phone text not null unique,
  linked_at timestamptz not null default now(),
  pending jsonb,
  pending_at timestamptz,
  last_kind text,
  last_id uuid
);
alter table public.whatsapp_links enable row level security;
drop policy if exists wa_links_select on public.whatsapp_links;
create policy wa_links_select on public.whatsapp_links for select to authenticated using (user_id = auth.uid());
drop policy if exists wa_links_delete on public.whatsapp_links;
create policy wa_links_delete on public.whatsapp_links for delete to authenticated using (user_id = auth.uid());
-- sem política de insert/update: só a função do robô (service role) grava

create table if not exists public.whatsapp_codes (
  user_id uuid primary key references auth.users(id) on delete cascade,
  code_hash text not null,
  expires_at timestamptz not null
);
alter table public.whatsapp_codes enable row level security;

create table if not exists public.whatsapp_attempts (
  wa_phone text primary key,
  fails int not null default 0,
  window_start timestamptz not null default now()
);
alter table public.whatsapp_attempts enable row level security;

create table if not exists public.whatsapp_seen (
  msg_id text primary key,
  seen_at timestamptz not null default now()
);
alter table public.whatsapp_seen enable row level security;

-- Gera o código de 6 números (vale 10 minutos, guarda só o hash)
create or replace function public.whatsapp_new_code() returns text
language plpgsql security definer set search_path = public, extensions as $$
declare c text; tries int := 0;
begin
  if auth.uid() is null or not public.is_active() then raise exception 'Conta sem acesso.'; end if;
  delete from whatsapp_codes where expires_at < now();
  delete from whatsapp_seen where seen_at < now() - interval '7 days';
  loop
    c := lpad(((('x' || encode(gen_random_bytes(4), 'hex'))::bit(32)::bigint) % 1000000)::text, 6, '0');
    exit when not exists (select 1 from whatsapp_codes where code_hash = encode(digest(c, 'sha256'), 'hex') and user_id <> auth.uid());
    tries := tries + 1;
    if tries > 5 then raise exception 'Tente de novo.'; end if;
  end loop;
  insert into whatsapp_codes (user_id, code_hash, expires_at)
  values (auth.uid(), encode(digest(c, 'sha256'), 'hex'), now() + interval '10 minutes')
  on conflict (user_id) do update set code_hash = excluded.code_hash, expires_at = excluded.expires_at;
  return c;
end $$;
revoke all on function public.whatsapp_new_code() from public, anon;
grant execute on function public.whatsapp_new_code() to authenticated;

-- Vincula o número que mandou o código (chamada só pelo robô)
create or replace function public.whatsapp_link(p_phone text, p_code text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare a whatsapp_attempts; u uuid; nm text; other uuid;
begin
  select * into a from whatsapp_attempts where wa_phone = p_phone;
  if found and a.window_start > now() - interval '1 hour' and a.fails >= 5 then
    return jsonb_build_object('ok', false, 'error', 'limite');
  end if;
  select user_id into u from whatsapp_codes
   where code_hash = encode(digest(p_code, 'sha256'), 'hex') and expires_at > now();
  if u is null then
    insert into whatsapp_attempts (wa_phone, fails, window_start) values (p_phone, 1, now())
    on conflict (wa_phone) do update set
      fails = case when whatsapp_attempts.window_start > now() - interval '1 hour' then whatsapp_attempts.fails + 1 else 1 end,
      window_start = case when whatsapp_attempts.window_start > now() - interval '1 hour' then whatsapp_attempts.window_start else now() end;
    return jsonb_build_object('ok', false, 'error', 'codigo');
  end if;
  if not exists (select 1 from profiles where user_id = u and status = 'ativo') then
    return jsonb_build_object('ok', false, 'error', 'bloqueado');
  end if;
  select user_id into other from whatsapp_links where wa_phone = p_phone;
  if other is not null and other <> u then
    return jsonb_build_object('ok', false, 'error', 'outro');
  end if;
  delete from whatsapp_codes where user_id = u;
  delete from whatsapp_attempts where wa_phone = p_phone;
  insert into whatsapp_links (user_id, wa_phone) values (u, p_phone)
  on conflict (user_id) do update set wa_phone = excluded.wa_phone, linked_at = now(),
    pending = null, pending_at = null, last_kind = null, last_id = null;
  select name into nm from profiles where user_id = u;
  return jsonb_build_object('ok', true, 'name', nm);
end $$;
revoke all on function public.whatsapp_link(text, text) from public, anon, authenticated;
grant execute on function public.whatsapp_link(text, text) to service_role;

-- ============================================================
-- Siri / Atalhos (função supabase/functions/atalho)
-- ============================================================
create table if not exists public.shortcut_keys (
  user_id uuid primary key references auth.users(id) on delete cascade,
  key_hash text not null unique,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  pending jsonb,
  pending_at timestamptz,
  last_kind text,
  last_id uuid
);
alter table public.shortcut_keys enable row level security;
drop policy if exists shortcut_keys_select on public.shortcut_keys;
create policy shortcut_keys_select on public.shortcut_keys for select to authenticated using (user_id = auth.uid());
drop policy if exists shortcut_keys_delete on public.shortcut_keys;
create policy shortcut_keys_delete on public.shortcut_keys for delete to authenticated using (user_id = auth.uid());

-- Cria (ou troca) a chave do atalho; a anterior para de funcionar na hora
create or replace function public.shortcut_new_key() returns text
language plpgsql security definer set search_path = public, extensions as $$
declare k text;
begin
  if auth.uid() is null or not public.is_active() then raise exception 'Conta sem acesso.'; end if;
  k := 'cg_' || encode(gen_random_bytes(24), 'hex');
  insert into shortcut_keys (user_id, key_hash) values (auth.uid(), encode(digest(k, 'sha256'), 'hex'))
  on conflict (user_id) do update set key_hash = excluded.key_hash, created_at = now(), last_used_at = null,
    pending = null, pending_at = null, last_kind = null, last_id = null;
  return k;
end $$;
revoke all on function public.shortcut_new_key() from public, anon;
grant execute on function public.shortcut_new_key() to authenticated;

-- ============================================================
-- Fatura do cartão
-- ============================================================
alter table public.cards add column if not exists closing_day smallint check (closing_day between 1 and 31);
alter table public.cards add column if not exists due_day smallint check (due_day between 1 and 31);
alter table public.expenses add column if not exists bill_month text check (bill_month ~ '^\d{4}-(0[1-9]|1[0-2])$');
alter table public.cards add column if not exists credit boolean;

-- ---------- mig10: o CPF deixa de ser pedido e guardado ----------
-- Apaga os CPFs já gravados (a coluna inteira some) e o cadastro passa a pedir só nome e celular.
drop function if exists public.complete_profile(text, text, text);
drop index if exists public.profiles_cpf_key;
alter table public.profiles drop constraint if exists profiles_cpf_check;
alter table public.profiles drop column if exists cpf;
drop function if exists public.valid_cpf(text);

create or replace function public.complete_profile(p_name text, p_phone text) returns void
language plpgsql security definer set search_path = public as $$
declare ph text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
begin
  if auth.uid() is null then raise exception 'Não autenticado.'; end if;
  if ph !~ '^\d{10,11}$' then raise exception 'Telefone inválido: use DDD + número.'; end if;
  update public.profiles
     set phone = ph, name = coalesce(nullif(trim(p_name), ''), name)
   where user_id = auth.uid();
end;
$$;
revoke all on function public.complete_profile(text, text) from public, anon;
grant execute on function public.complete_profile(text, text) to authenticated;
