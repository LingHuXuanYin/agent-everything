/**
 * 评论读写服务（src/backend）。
 *
 * 直接访问 Supabase PostgREST，使用仅服务端可见的
 * SUPABASE_SERVICE_ROLE_KEY；前端与公开页面永远拿不到该 key。
 *
 * 启用条件（全部满足）：
 *   SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY + COMMENT_CODE
 */

import type { CommentItem } from '../shared/comment-types.js';

interface CommentRow {
  id: string;
  created_at: string;
  nickname: string;
  content: string;
}

interface CommentConfig {
  url: string;
  key: string;
}

/** 评论数据库 / 授权码是否已配置。 */
export function isCommentsEnabled(): boolean {
  return Boolean(getConfig() && process.env.COMMENT_CODE?.trim());
}

function getConfig(): CommentConfig | null {
  const url = process.env.SUPABASE_URL?.trim().replace(/\/+$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return null;
  return { url, key };
}

function authHeaders(key: string, extra: Record<string, string> = {}): Record<string, string> {
  return {
    apikey: key,
    authorization: `Bearer ${key}`,
    'content-type': 'application/json',
    ...extra,
  };
}

async function rest<T>(
  path: string,
  init: RequestInit,
  config: CommentConfig,
): Promise<T | null> {
  const response = await fetch(`${config.url}/rest/v1/${path}`, {
    ...init,
    headers: authHeaders(config.key, init.headers as Record<string, string> | undefined),
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) {
    throw new Error(`Supabase ${response.status}`);
  }
  const text = await response.text();
  return text ? (JSON.parse(text) as T) : null;
}

/**
 * 读取已审核评论，按时间倒序。
 * 入参：条数上限（1-100）。
 */
export async function listComments(limit = 60): Promise<CommentItem[]> {
  const config = getConfig();
  if (!config) return [];

  const take = Math.min(Math.max(Math.trunc(limit), 1), 100);
  const search = new URLSearchParams({
    select: 'id,created_at,nickname,content',
    status: 'eq.approved',
    order: 'created_at.desc',
    limit: String(take),
  });

  const rows = await rest<CommentRow[]>(`comments?${search.toString()}`, { method: 'GET' }, config);
  return (rows ?? []).map((row) => ({
    id: row.id,
    createdAt: row.created_at.replace(' ', 'T'),
    nickname: row.nickname,
    content: row.content,
  }));
}

/**
 * 写入一条评论。
 * 默认 pending（先审后发）；COMMENT_AUTO_APPROVE=1 时直接 approved。
 */
export async function createComment(
  nickname: string,
  content: string,
  ipHash: string,
): Promise<'pending' | 'approved'> {
  const config = getConfig();
  if (!config) throw new Error('comment database not configured');

  const status = process.env.COMMENT_AUTO_APPROVE === '1' ? 'approved' : 'pending';
  await rest(
    'comments',
    {
      method: 'POST',
      headers: { prefer: 'return=minimal' },
      body: JSON.stringify([{ nickname, content, status, ip_hash: ipHash }]),
    },
    config,
  );
  return status;
}

/** 审核 / 删除评论。delete 会物理删除，其余只改 status。 */
export async function moderateComment(
  id: string,
  action: 'approve' | 'reject' | 'delete',
): Promise<void> {
  const config = getConfig();
  if (!config) throw new Error('comment database not configured');

  const filter = `comments?id=eq.${encodeURIComponent(id)}`;
  if (action === 'delete') {
    await rest(filter, { method: 'DELETE', headers: { prefer: 'return=minimal' } }, config);
    return;
  }

  await rest(
    filter,
    {
      method: 'PATCH',
      headers: { prefer: 'return=minimal' },
      body: JSON.stringify({ status: action === 'approve' ? 'approved' : 'rejected' }),
    },
    config,
  );
}
