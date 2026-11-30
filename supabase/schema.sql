-- agent-everything · Supabase 表结构 + 权限
-- 在 Supabase 控制台 → SQL Editor 中执行（可重复执行）。
-- 数据由 scripts/sync-supabase.mjs 或 GitHub Actions 同步。

create table if not exists public.providers (
  id text primary key,
  name text not null,
  short text,
  region text,
  homepage text,
  updated_at timestamptz not null default now()
);

create table if not exists public.offers (
  id text primary key,
  provider_id text not null references public.providers (id) on delete cascade,
  category text not null check (
    category in ('gpu-baremetal', 'gpu-hourly', 'text-api', 'media-api', 'plans')
  ),
  title text not null,
  price numeric,
  currency text,
  unit text,
  region text,
  source_url text,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create index if not exists offers_category_idx on public.offers (category);
create index if not exists offers_provider_idx on public.offers (provider_id);
create index if not exists offers_price_idx on public.offers (category, price);

create table if not exists public.snapshot_meta (
  id smallint primary key default 1 check (id = 1),
  version text,
  snapshot_at timestamptz,
  rates jsonb,
  note text,
  updated_at timestamptz not null default now()
);

alter table public.providers enable row level security;
alter table public.offers enable row level security;
alter table public.snapshot_meta enable row level security;

do $$
begin
  create policy "providers are publicly readable"
    on public.providers for select using (true);
exception when duplicate_object then null;
end $$;

do $$
begin
  create policy "offers are publicly readable"
    on public.offers for select using (true);
exception when duplicate_object then null;
end $$;

do $$
begin
  create policy "snapshot_meta is publicly readable"
    on public.snapshot_meta for select using (true);
exception when duplicate_object then null;
end $$;

-- 表级权限：匿名/登录用户只读，service_role 可读写。
grant usage on schema public to anon, authenticated, service_role;

grant select on public.providers, public.offers, public.snapshot_meta
  to anon, authenticated;

grant select, insert, update, delete
  on public.providers, public.offers, public.snapshot_meta
  to service_role;

alter default privileges in schema public
  grant select on tables to anon, authenticated;
alter default privileges in schema public
  grant all on tables to service_role;
