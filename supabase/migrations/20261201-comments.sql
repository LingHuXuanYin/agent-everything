-- 评论 Beta：新增独立 comments 表 + RLS。
-- 在 Supabase SQL Editor 中执行，可重复运行。
-- 写入只允许 service_role（后端），匿名用户只能读取 approved 评论。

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
