-- 2026-11-30 · 数据库时间统一为北京时间
-- 在 Supabase 控制台 → SQL Editor 中执行一次（可重复运行，已迁移过的列会跳过）。
--
-- 变更内容：
--   providers.updated_at      timestamptz → timestamp without time zone（Asia/Shanghai）
--   offers.updated_at         timestamptz → timestamp without time zone（Asia/Shanghai）
--   snapshot_meta.snapshot_at timestamptz → timestamp without time zone（Asia/Shanghai）
--   snapshot_meta.updated_at  timestamptz → timestamp without time zone（Asia/Shanghai）
-- 默认值改为 now() at time zone 'Asia/Shanghai'，Table Editor 中直接显示北京时间。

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
