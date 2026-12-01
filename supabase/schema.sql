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

-- ---------------------------------------------------------------------------
-- 评论 Beta：授权码哈希 + 每日 10 条配额 + 人工审核视图。
-- 明文授权码不要写入数据库；数据库只保存 bcrypt 哈希。
-- 手动写入 / 轮换：select public.set_comment_code('你的授权码');
-- ---------------------------------------------------------------------------
create table if not exists public.comment_settings (
  id int primary key default 1 check (id = 1),
  code_hash text,
  updated_at timestamptz not null default now()
);

alter table public.comment_settings enable row level security;
revoke all on public.comment_settings from anon, authenticated;
grant select, insert, update, delete on public.comment_settings to service_role;

create table if not exists public.comment_quota (
  day date primary key,
  used int not null default 0 check (used >= 0)
);

alter table public.comment_quota enable row level security;
revoke all on public.comment_quota from anon, authenticated;
grant select, insert, update, delete on public.comment_quota to service_role;

create or replace function public.set_comment_code(p_code text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if p_code is null or char_length(p_code) < 8 then
    raise exception 'authorization code too short' using errcode = 'P0001';
  end if;

  insert into public.comment_settings (id, code_hash, updated_at)
  values (1, crypt(p_code, gen_salt('bf', 10)), now())
  on conflict (id) do update
    set code_hash = excluded.code_hash,
        updated_at = now();
end;
$$;

revoke all on function public.set_comment_code(text) from public, anon, authenticated;
grant execute on function public.set_comment_code(text) to service_role;

create or replace function public.submit_comment(
  p_code text,
  p_nickname text,
  p_content text,
  p_ip_hash text,
  p_auto_approve boolean default false
) returns table (id uuid, status text)
language plpgsql
security definer
set search_path = public, extensions
as $$
#variable_conflict use_column
declare
  v_hash text;
  v_id uuid;
  v_status text := case when p_auto_approve then 'approved' else 'pending' end;
  v_day date := (now() at time zone 'Asia/Shanghai')::date;
  v_used int;
  v_nickname text := coalesce(nullif(btrim(p_nickname), ''), '匿名');
  v_content text := btrim(coalesce(p_content, ''));
begin
  select code_hash into v_hash from public.comment_settings where id = 1;
  if v_hash is null then
    raise exception 'comment code not configured' using errcode = 'P0001';
  end if;
  if p_code is null or crypt(p_code, v_hash) <> v_hash then
    raise exception 'invalid comment code' using errcode = 'P0001';
  end if;

  if char_length(v_nickname) < 1 or char_length(v_nickname) > 24 then
    raise exception 'invalid nickname' using errcode = 'P0001';
  end if;
  if char_length(v_content) < 1 or char_length(v_content) > 500 then
    raise exception 'invalid content' using errcode = 'P0001';
  end if;

  insert into public.comment_quota (day, used)
  values (v_day, 0)
  on conflict (day) do nothing;

  select used into v_used
  from public.comment_quota
  where day = v_day
  for update;

  if v_used >= 10 then
    raise exception 'daily comment limit reached' using errcode = 'P0001';
  end if;

  update public.comment_quota
  set used = used + 1
  where day = v_day;

  insert into public.comments (nickname, content, status, ip_hash)
  values (v_nickname, v_content, v_status, p_ip_hash)
  returning id into v_id;

  return query select v_id, v_status;
end;
$$;

revoke all on function public.submit_comment(text, text, text, text, boolean)
  from public, anon, authenticated;
grant execute on function public.submit_comment(text, text, text, text, boolean)
  to service_role;

create or replace view public.pending_comments as
select id, created_at, nickname, content
from public.comments
where status = 'pending'
order by created_at asc;

revoke all on public.pending_comments from anon, authenticated;
grant select on public.pending_comments to service_role;
