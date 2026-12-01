import { useCallback, useEffect, useState } from 'react';
import type { CommentsResponse } from '../../../shared/comment-types';
import { COMMENTS_ENDPOINT } from './comments-endpoint';

/**
 * 读取评论 Edge Function。
 * 返回：已审核评论 / 是否启用 / 错误 / 重新加载。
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

    fetch(COMMENTS_ENDPOINT, { signal: controller.signal, cache: 'no-store' })
      .then(async (response) => {
        const json = (await response.json().catch(() => null)) as
          | (CommentsResponse & { error?: string })
          | null;
        if (!response.ok) {
          throw new Error(json?.error ?? `接口返回 ${response.status}`);
        }
        return json;
      })
      .then((json) => {
        if (!json || !Array.isArray(json.comments)) {
          throw new Error('评论数据格式异常');
        }
        setData(json);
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
