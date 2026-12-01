-- 评论 Beta：授权码哈希 + 每日 10 条配额 + 审核视图。
-- 在 Supabase SQL Editor 中执行，可重复运行。
-- 明文授权码不要写入数据库；数据库只保存 bcrypt 哈希。

create extension if not exists pgcrypto;

-- 授权码哈希（单行表，service_role 专用）
create table if not exists public.comment_settings (
  id int primary key default 1 check (id = 1),
  code_hash text,
  updated_at timestamptz not null default now()
);

alter table public.comment_settings enable row level security;
revoke all on public.comment_settings from anon, authenticated;
grant select, insert, update, delete on public.comment_settings to service_role;

-- 每日写入配额（北京时间日期）
create table if not exists public.comment_quota (
  day date primary key,
  used int not null default 0 check (used >= 0)
);

alter table public.comment_quota enable row level security;
revoke all on public.comment_quota from anon, authenticated;
grant select, insert, update, delete on public.comment_quota to service_role;

-- 手动写入 / 轮换授权码哈希：
--   select public.set_comment_code('你的授权码');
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

-- 提交评论：校验授权码 + 每日 10 条上限 + 写入 pending，全部在同一事务内完成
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

-- 人工审核视图：只对 service_role 可见
create or replace view public.pending_comments as
select id, created_at, nickname, content
from public.comments
where status = 'pending'
order by created_at asc;

revoke all on public.pending_comments from anon, authenticated;
grant select on public.pending_comments to service_role;
