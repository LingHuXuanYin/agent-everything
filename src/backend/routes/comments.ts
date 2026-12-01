import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { normalizeCommentInput } from '../../features/comments/validate.js';
import {
  createComment,
  dispatchCommentAudit,
  getDailyQuota,
  isCommentsEnabled,
  listComments,
  moderateComment,
} from '../comments-service.js';

const WINDOW_MS = 10 * 60_000;
const MAX_ATTEMPTS = 6;
const MIN_INTERVAL_MS = 5_000;

interface Bucket {
  count: number;
  resetAt: number;
  lastAt: number;
}

const buckets = new Map<string, Bucket>();

/** 简易内存限流：单实例有效，多实例需换成 Redis。 */
function allowAttempt(ip: string): boolean {
  const now = Date.now();
  const bucket = buckets.get(ip);
  if (!bucket || now > bucket.resetAt) {
    buckets.set(ip, { count: 1, resetAt: now + WINDOW_MS, lastAt: now });
    return true;
  }
  if (now - bucket.lastAt < MIN_INTERVAL_MS) return false;
  if (bucket.count >= MAX_ATTEMPTS) return false;
  bucket.count += 1;
  bucket.lastAt = now;
  return true;
}

/** 恒定时间比较，用于管理员令牌。 */
function safeEqual(input: string | undefined, expected: string | undefined): boolean {
  if (!input || !expected) return false;
  const a = createHash('sha256').update(input).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

function hashIp(ip: string): string {
  const salt = process.env.COMMENT_IP_SALT ?? 'agent-everything-comments';
  return createHash('sha256').update(`${salt}:${ip}`).digest('hex').slice(0, 32);
}

/** 把数据库函数抛出的错误映射为 HTTP 响应。 */
function mapSubmitError(error: unknown): { status: number; message: string } {
  const message = error instanceof Error ? error.message : '';
  if (message.includes('invalid comment code')) {
    return { status: 401, message: '授权码不正确' };
  }
  if (message.includes('daily comment limit reached')) {
    return { status: 429, message: '今日评论名额已用完（10 条/天），请明天再试' };
  }
  if (message.includes('comment code not configured')) {
    return { status: 503, message: '评论授权码未初始化，请联系管理员' };
  }
  if (message.includes('invalid nickname')) {
    return { status: 400, message: '昵称需为 1-24 个字符' };
  }
  if (message.includes('invalid content')) {
    return { status: 400, message: '评论内容需为 1-500 个字符' };
  }
  return { status: 503, message: '评论写入失败，请稍后再试' };
}

export async function commentRoutes(app: FastifyInstance) {
  app.get('/comments', async (_request, reply) => {
    reply.header('cache-control', 'no-store');
    if (!(await isCommentsEnabled())) {
      return { enabled: false, comments: [] };
    }
    try {
      const [comments, quota] = await Promise.all([listComments(60), getDailyQuota()]);
      return { enabled: true, comments, quota };
    } catch (error) {
      app.log.warn(`[comments] 读取失败：${(error as Error).message}`);
      return reply.code(503).send({
        enabled: true,
        comments: [],
        error: '评论服务暂不可用，请稍后再试',
      });
    }
  });

  app.post('/comments', async (request, reply) => {
    if (!(await isCommentsEnabled())) {
      return reply.code(503).send({ error: '评论功能尚未开通：数据库或授权码未初始化' });
    }

    if (!allowAttempt(request.ip)) {
      return reply.code(429).send({ error: '提交太频繁，请稍后再试' });
    }

    const body = (request.body ?? {}) as Record<string, unknown>;
    const parsed = normalizeCommentInput(body);
    if (!parsed.ok) {
      return reply.code(400).send({ error: parsed.error });
    }

    try {
      const result = await createComment(
        parsed.value.code,
        parsed.value.nickname,
        parsed.value.content,
        hashIp(request.ip),
      );

      // 写请求成功后触发 GitHub Actions 审计；失败不影响评论写入。
      await dispatchCommentAudit(result.id);

      return reply.code(201).send({
        ok: true,
        status: result.status,
        quota: await getDailyQuota(),
      });
    } catch (error) {
      const mapped = mapSubmitError(error);
      if (mapped.status >= 500) {
        app.log.error(`[comments] 写入失败：${(error as Error).message}`);
      }
      return reply.code(mapped.status).send({ error: mapped.message });
    }
  });

  // 管理员审核 / 删除；不在公开前端暴露。
  app.post('/comments/:id/moderate', async (request, reply) => {
    const expected = process.env.COMMENT_ADMIN_TOKEN;
    if (!expected) {
      return reply.code(503).send({ error: '审核功能未配置' });
    }

    const token = request.headers['x-comment-admin-token'];
    if (!safeEqual(typeof token === 'string' ? token : undefined, expected)) {
      return reply.code(401).send({ error: 'unauthorized' });
    }

    const id = (request.params as { id?: string }).id ?? '';
    if (!/^[0-9a-f-]{36}$/i.test(id)) {
      return reply.code(400).send({ error: '评论 id 无效' });
    }

    const action = (request.body as { action?: unknown } | undefined)?.action;
    if (action !== 'approve' && action !== 'reject' && action !== 'delete') {
      return reply.code(400).send({ error: 'action 必须为 approve | reject | delete' });
    }

    try {
      await moderateComment(id, action);
      return { ok: true };
    } catch (error) {
      app.log.error(`[comments] 审核失败：${(error as Error).message}`);
      return reply.code(503).send({ error: '审核操作失败' });
    }
  });
}
