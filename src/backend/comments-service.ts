/**
 * 评论读写服务（src/backend）。
 *
 * 通过 Supabase PostgREST 访问，使用仅服务端可见的
 * SUPABASE_SERVICE_ROLE_KEY；前端与公开页面永远拿不到该 key。
 *
 * 授权码不保存在这里：管理员在 Supabase SQL Editor 手动执行
 * select public.set_comment_code('...'); 写入 bcrypt 哈希，
 * 提交时由 submit_comment() 在数据库内比对。
 * 每日 10 条上限也在同一个数据库事务内校验。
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

export interface DailyQuota {
  limit: number;
  used: number;
  remaining: number;
}

export class CommentsError extends Error {
  readonly status: number;

  constructor(message: string, status = 503) {
    super(message);
    this.name = 'CommentsError';
    this.status = status;
  }
}

export const DAILY_LIMIT = 10;

function getReadConfig(): CommentConfig | null {
  const url = process.env.SUPABASE_URL?.trim().replace(/\/+$/, '') ||
    'https://njjavzhqduohhaycxoqt.supabase.co';
  const key = (
    process.env.SUPABASE_PUBLISHABLE_KEY ??
    process.env.SUPABASE_ANON_KEY ??
    'sb_publishable__on02gKRz7CUWX5T5ehNGA_u_kvMWq6'
  )?.trim();
  if (!url || !key) return null;
  return { url, key };
}

/** 写库配置：只有 service_role 能写，必须由环境变量注入。 */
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
  const text = await response.text();
  if (!response.ok) {
    let message = `Supabase ${response.status}`;
    try {
      const body = JSON.parse(text) as { message?: string };
      if (body.message) message = body.message;
    } catch {
      // ignore non-JSON error body
    }
    throw new CommentsError(message, response.status);
  }
  return text ? (JSON.parse(text) as T) : null;
}

/** 评论是否可用：读取公开状态视图（publishable key）。 */
export async function isCommentsEnabled(): Promise<boolean> {
  const config = getReadConfig();
  if (!config) return false;
  try {
    const rows = await rest<Array<{ enabled: boolean }>>(
      'comment_public_status?select=enabled&limit=1',
      { method: 'GET' },
      config,
    );
    return Boolean(rows?.[0]?.enabled);
  } catch {
    // 状态视图缺失时仍允许读取已审核评论。
    return true;
  }
}

/** 读取当天全局配额（公开状态视图，publishable key）。 */
export async function getDailyQuota(): Promise<DailyQuota> {
  const config = getReadConfig();
  if (!config) return { limit: DAILY_LIMIT, used: 0, remaining: DAILY_LIMIT };
  try {
    const rows = await rest<Array<{ used: number; quota_limit: number }>>(
      'comment_public_status?select=used,quota_limit&limit=1',
      { method: 'GET' },
      config,
    );
    const row = rows?.[0];
    const limit = row?.quota_limit ?? DAILY_LIMIT;
    const used = row?.used ?? 0;
    return {
      limit,
      used,
      remaining: Math.max(0, limit - used),
    };
  } catch {
    return { limit: DAILY_LIMIT, used: 0, remaining: DAILY_LIMIT };
  }
}

/** 读取已审核评论，按时间倒序。 */
export async function listComments(limit = 60): Promise<CommentItem[]> {
  const config = getReadConfig();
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
 * 通过数据库函数提交评论。
 * 授权码比对、每日 10 条上限与写入在同一事务内完成。
 */
export async function createComment(
  code: string,
  nickname: string,
  content: string,
  ipHash: string,
): Promise<{ id: string; status: 'pending' | 'approved' }> {
  const config = getConfig();
  if (!config) throw new CommentsError('comment database not configured');

  const rows = await rest<Array<{ id: string; status: 'pending' | 'approved' }>>(
    'rpc/submit_comment',
    {
      method: 'POST',
      body: JSON.stringify({
        p_code: code,
        p_nickname: nickname,
        p_content: content,
        p_ip_hash: ipHash,
        p_auto_approve: process.env.COMMENT_AUTO_APPROVE === '1',
      }),
    },
    config,
  );

  const result = rows?.[0];
  if (!result) throw new CommentsError('评论写入失败');
  return result;
}

/** 审核 / 删除评论。delete 会物理删除，其余只改 status。 */
export async function moderateComment(
  id: string,
  action: 'approve' | 'reject' | 'delete',
): Promise<void> {
  const config = getConfig();
  if (!config) throw new CommentsError('comment database not configured');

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

/**
 * 写请求成功后触发 GitHub Actions 审计。
 * 只传 commentId，不传评论内容与授权码。
 * 未配置 GITHUB_DISPATCH_TOKEN / GITHUB_REPO 时静默跳过。
 */
export async function dispatchCommentAudit(commentId: string): Promise<void> {
  const token = process.env.GITHUB_DISPATCH_TOKEN?.trim();
  const repo = process.env.GITHUB_REPO?.trim();
  if (!token || !repo) return;

  try {
    await fetch(`https://api.github.com/repos/${repo}/dispatches`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        accept: 'application/vnd.github+json',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        event_type: 'comment-created',
        client_payload: { commentId },
      }),
      signal: AbortSignal.timeout(3000),
    });
  } catch (error) {
    console.warn(`[comments] 触发 GitHub 审计失败：${(error as Error).message}`);
  }
}
