/**
 * 评论 Edge Function（Supabase）。
 *
 * 前端 -> 本函数 -> submit_comment() -> comments / comment_quota。
 * service_role key 只存在于 Supabase 函数运行时，不会下发浏览器。
 * 授权码仍由数据库里的 bcrypt 哈希比对，每日 10 条上限也在数据库事务内强制。
 */

import { createClient } from 'npm:@supabase/supabase-js@2';

const DAILY_LIMIT = 10;
const WINDOW_MS = 10 * 60_000;
const MAX_ATTEMPTS = 6;
const MIN_INTERVAL_MS = 5_000;

const CORS: Record<string, string> = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type',
  'access-control-max-age': '86400',
};

const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const db = supabaseUrl && serviceKey
  ? createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } })
  : null;

interface Bucket {
  count: number;
  resetAt: number;
  lastAt: number;
}

const buckets = new Map<string, Bucket>();

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS,
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

/** 取真实客户端 IP；Supabase 会写入 x-forwarded-for。 */
function clientIp(req: Request): string {
  return (
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('cf-connecting-ip') ||
    'unknown'
  );
}

/** 简易内存限流：单实例有效，冷启动会重置。 */
function allowAttempt(ip: string): boolean {
  const now = Date.now();
  const bucket = buckets.get(ip);
  if (!bucket || now > bucket.resetAt) {
    buckets.set(ip, { count: 1, resetAt: now + WINDOW_MS, lastAt: now });
    if (buckets.size > 5000) {
      for (const [key, value] of buckets) {
        if (now > value.resetAt) buckets.delete(key);
      }
    }
    return true;
  }
  if (now - bucket.lastAt < MIN_INTERVAL_MS) return false;
  if (bucket.count >= MAX_ATTEMPTS) return false;
  bucket.count += 1;
  bucket.lastAt = now;
  return true;
}

async function hashIp(ip: string): Promise<string> {
  const salt = Deno.env.get('COMMENT_IP_SALT') ?? 'agent-everything-comments';
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`${salt}:${ip}`),
  );
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 32);
}

/** 北京时间当天，YYYY-MM-DD。 */
function beijingDay(): string {
  return new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10);
}

async function isEnabled(client: NonNullable<typeof db>): Promise<boolean> {
  const { data, error } = await client
    .from('comment_settings')
    .select('code_hash')
    .eq('id', 1)
    .maybeSingle();
  if (error) return false;
  return Boolean(data?.code_hash);
}

async function getQuota(
  client: NonNullable<typeof db>,
): Promise<{ limit: number; used: number; remaining: number }> {
  const { data, error } = await client
    .from('comment_quota')
    .select('used')
    .eq('day', beijingDay())
    .maybeSingle();
  const used = error ? 0 : Number(data?.used ?? 0);
  return {
    limit: DAILY_LIMIT,
    used,
    remaining: Math.max(0, DAILY_LIMIT - used),
  };
}

async function listComments(
  client: NonNullable<typeof db>,
  limit = 60,
): Promise<Array<{ id: string; createdAt: string; nickname: string; content: string }>> {
  const take = Math.min(Math.max(Math.trunc(limit), 1), 100);
  const { data, error } = await client
    .from('comments')
    .select('id,created_at,nickname,content')
    .eq('status', 'approved')
    .order('created_at', { ascending: false })
    .limit(take);
  if (error) throw error;
  return (data ?? []).map((row: {
    id: string;
    created_at: string;
    nickname: string;
    content: string;
  }) => ({
    id: row.id,
    createdAt: String(row.created_at).replace(' ', 'T'),
    nickname: row.nickname,
    content: row.content,
  }));
}

const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;

type Normalized =
  | { ok: true; value: { nickname: string; content: string; code: string } }
  | { ok: false; error: string };

/** 与 src/features/comments/validate.ts 保持一致。 */
function normalize(raw: unknown): Normalized {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: '请求体格式不正确' };
  }
  const body = raw as Record<string, unknown>;
  const nickname = (typeof body.nickname === 'string' ? body.nickname : '')
    .replace(CONTROL, '')
    .trim()
    .slice(0, 24) || '匿名';
  const content = (typeof body.content === 'string' ? body.content : '')
    .replace(CONTROL, '')
    .trim();
  const code = (typeof body.code === 'string' ? body.code : '').trim();

  if (!content) return { ok: false, error: '评论内容不能为空' };
  if (content.length > 500) return { ok: false, error: '评论内容不能超过 500 字' };
  if (!code) return { ok: false, error: '请输入授权码' };
  if (code.length > 128) return { ok: false, error: '授权码不正确' };
  return { ok: true, value: { nickname, content, code } };
}

function mapRpcError(message: string): { status: number; error: string } {
  if (message.includes('invalid comment code')) {
    return { status: 401, error: '授权码不正确' };
  }
  if (message.includes('daily comment limit reached')) {
    return { status: 429, error: '今日评论名额已用完（10 条/天），请明天再试' };
  }
  if (message.includes('comment code not configured')) {
    return { status: 503, error: '评论授权码未初始化，请联系管理员' };
  }
  if (message.includes('invalid nickname')) {
    return { status: 400, error: '昵称需为 1-24 个字符' };
  }
  if (message.includes('invalid content')) {
    return { status: 400, error: '评论内容需为 1-500 个字符' };
  }
  if (message.includes('invalid salt')) {
    return {
      status: 503,
      error:
        '评论授权码哈希格式不正确：请在 SQL Editor 执行 select public.set_comment_code(\'你的授权码\'); 重新设置',
    };
  }
  return { status: 503, error: '评论写入失败，请稍后再试' };
}

/** 写成功后触发 GitHub Actions 审计；未配置时静默跳过。 */
async function triggerAudit(commentId: string): Promise<void> {
  const repo = Deno.env.get('GITHUB_REPO')?.trim();
  const token = Deno.env.get('GITHUB_DISPATCH_TOKEN')?.trim();
  if (!repo || !token) return;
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

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS });
  }

  const client = db;
  if (!client) {
    return json({ enabled: false, comments: [], error: '评论服务未配置' }, 503);
  }

  if (req.method === 'GET') {
    if (!(await isEnabled(client))) {
      return json({ enabled: false, comments: [] });
    }
    try {
      const [comments, quota] = await Promise.all([
        listComments(client, 60),
        getQuota(client),
      ]);
      return json({ enabled: true, comments, quota });
    } catch (error) {
      console.error(`[comments] 读取失败：${(error as Error).message}`);
      return json(
        { enabled: true, comments: [], error: '评论服务暂不可用，请稍后再试' },
        503,
      );
    }
  }

  if (req.method === 'POST') {
    if (!(await isEnabled(client))) {
      return json({ error: '评论功能尚未开通：数据库或授权码未初始化' }, 503);
    }

    const ip = clientIp(req);
    if (!allowAttempt(ip)) {
      return json({ error: '提交太频繁，请稍后再试' }, 429);
    }

    const raw = await req.json().catch(() => null);
    const parsed = normalize(raw);
    if (!parsed.ok) {
      return json({ error: parsed.error }, 400);
    }

    // 蜜罐字段：被自动填充时直接返回成功，不写库。
    const honeypot = (raw as Record<string, unknown> | null)?.website;
    if (typeof honeypot === 'string' && honeypot.trim()) {
      return json({ ok: true, status: 'pending' }, 201);
    }

    const { data, error } = await client.rpc('submit_comment', {
      p_code: parsed.value.code,
      p_nickname: parsed.value.nickname,
      p_content: parsed.value.content,
      p_ip_hash: await hashIp(ip),
      p_auto_approve: false,
    });

    if (error) {
      const mapped = mapRpcError(error.message);
      if (mapped.status >= 500) {
        console.error(`[comments] 写入失败：${error.message}`);
      }
      return json(
        mapped.status >= 500
          ? { error: mapped.error, detail: error.message }
          : { error: mapped.error },
        mapped.status,
      );
    }

    const result = Array.isArray(data) ? data[0] : data;
    if (!result) {
      return json({ error: '评论写入失败，请稍后再试' }, 503);
    }

    const task = triggerAudit(result.id);
    const runtime = (
      globalThis as {
        EdgeRuntime?: { waitUntil?: (promise: Promise<unknown>) => void };
      }
    ).EdgeRuntime;
    if (runtime?.waitUntil) runtime.waitUntil(task);
    else void task;

    return json(
      { ok: true, status: result.status, quota: await getQuota(client) },
      201,
    );
  }

  return json({ error: 'method not allowed' }, 405);
});
