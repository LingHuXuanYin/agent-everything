import { useCallback, useEffect, useState } from 'react';
import type { CommentItem, CommentsResponse } from '../../../shared/comment-types';
import {
  COMMENTS_READ_URL,
  COMMENT_STATUS_URL,
  SUPABASE_PUBLISHABLE_KEY,
} from './comments-endpoint';

interface CommentRow {
  id: string;
  created_at: string;
  nickname: string;
  content: string;
}

interface StatusRow {
  enabled: boolean;
  used: number;
  quota_limit: number;
}

const REST_HEADERS = {
  apikey: SUPABASE_PUBLISHABLE_KEY,
  Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
  accept: 'application/json',
};

/** 数据库时间 `YYYY-MM-DD HH:mm:ss` -> `YYYY-MM-DDTHH:mm:ss`。 */
function toIsoLike(value: string): string {
  return value.slice(0, 19).replace(' ', 'T');
}

/**
 * 读取评论：浏览器直连 Supabase REST（publishable key，只读 approved）。
 * 状态视图缺失时降级为「已启用、不展示配额」，不影响评论列表。
 */
export function useComments() {
  const [data, setData] = useState<CommentsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);

  const reload = useCallback(() => setVersion((value) => value + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);

    const listComments = fetch(COMMENTS_READ_URL, {
      headers: REST_HEADERS,
      signal: controller.signal,
      cache: 'no-store',
    }).then(async (response) => {
      if (!response.ok) throw new Error(`评论接口返回 ${response.status}`);
      return (await response.json()) as CommentRow[];
    });

    const loadStatus = fetch(COMMENT_STATUS_URL, {
      headers: REST_HEADERS,
      signal: controller.signal,
      cache: 'no-store',
    })
      .then(async (response) => {
        if (!response.ok) return null;
        const rows = (await response.json()) as StatusRow[];
        return rows[0] ?? null;
      })
      .catch(() => null);

    Promise.all([listComments, loadStatus])
      .then(([rows, status]) => {
        const comments: CommentItem[] = rows.map((row) => ({
          id: row.id,
          createdAt: toIsoLike(row.created_at),
          nickname: row.nickname,
          content: row.content,
        }));
        const quota = status
          ? {
              limit: status.quota_limit,
              used: status.used,
              remaining: Math.max(0, status.quota_limit - status.used),
            }
          : undefined;
        setData({ enabled: status ? Boolean(status.enabled) : true, comments, quota });
        setError(null);
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : '评论接口暂不可用');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [version]);

  return { data, error, loading, reload };
}
