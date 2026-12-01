-- agent-everything · Supabase 表结构 + 权限
-- 在 Supabase 控制台 → SQL Editor 中执行（可重复执行）。
-- 数据由 scripts/sync-supabase.mjs 或 GitHub Actions 同步。
--
-- 时间口径：统一按北京时间（Asia/Shanghai）存储，使用 timestamp without time zone，
-- 避免默认 UTC / timestamptz 在 Table Editor 中显示成“美国时间”。

create table if not exists public.providers (
  id text primary key,
  name text not null,
  short text,
  region text,
  homepage text,
  updated_at timestamp without time zone not null
    default (now() at time zone 'Asia/Shanghai')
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
  updated_at timestamp without time zone not null
    default (now() at time zone 'Asia/Shanghai')
);

create index if not exists offers_category_idx on public.offers (category);
create index if not exists offers_provider_idx on public.offers (provider_id);
create index if not exists offers_price_idx on public.offers (category, price);

create table if not exists public.snapshot_meta (
  id smallint primary key default 1 check (id = 1),
  version text,
  snapshot_at timestamp without time zone,
  rates jsonb,
  note text,
  updated_at timestamp without time zone not null
    default (now() at time zone 'Asia/Shanghai')
);

-- 已有库迁移：timestamptz → 北京时间 timestamp。只在该列仍是带时区类型时执行，可重复运行。
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'providers'
      and column_name = 'updated_at' and data_type = 'timestamp with time zone'
  ) then
    alter table public.providers alter column updated_at drop default;
    alter table public.providers
      alter column updated_at type timestamp without time zone
      using (updated_at at time zone 'Asia/Shanghai');
    alter table public.providers
      alter column updated_at set default (now() at time zone 'Asia/Shanghai');
  end if;
end $$;

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'offers'
      and column_name = 'updated_at' and data_type = 'timestamp with time zone'
  ) then
    alter table public.offers alter column updated_at drop default;
    alter table public.offers
      alter column updated_at type timestamp without time zone
      using (updated_at at time zone 'Asia/Shanghai');
    alter table public.offers
      alter column updated_at set default (now() at time zone 'Asia/Shanghai');
  end if;
end $$;

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'snapshot_meta'
      and column_name = 'snapshot_at' and data_type = 'timestamp with time zone'
  ) then
    alter table public.snapshot_meta
      alter column snapshot_at type timestamp without time zone
      using (snapshot_at at time zone 'Asia/Shanghai');
  end if;
end $$;

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'snapshot_meta'
      and column_name = 'updated_at' and data_type = 'timestamp with time zone'
  ) then
    alter table public.snapshot_meta alter column updated_at drop default;
    alter table public.snapshot_meta
      alter column updated_at type timestamp without time zone
      using (updated_at at time zone 'Asia/Shanghai');
    alter table public.snapshot_meta
      alter column updated_at set default (now() at time zone 'Asia/Shanghai');
  end if;
end $$;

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

-- ---------------------------------------------------------------------------
-- 评论 Beta：独立表，与报价数据完全分离。
-- 写入只允许 service_role（后端）；匿名用户只能读取 approved 的评论。
-- ---------------------------------------------------------------------------
create extension if not exists pgcrypto;

create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  created_at timestamp without time zone not null
    default (now() at time zone 'Asia/Shanghai'),
  nickname text not null default '匿名'
    check (char_length(nickname) between 1 and 24),
  content text not null
    check (char_length(content) between 1 and 500),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  ip_hash text
);

create index if not exists comments_status_created_idx
  on public.comments (status, created_at desc);

alter table public.comments enable row level security;

drop policy if exists "approved comments are publicly readable" on public.comments;
create policy "approved comments are publicly readable"
  on public.comments for select
  using (status = 'approved');

grant select on public.comments to anon, authenticated;
grant select, insert, update, delete on public.comments to service_role;
