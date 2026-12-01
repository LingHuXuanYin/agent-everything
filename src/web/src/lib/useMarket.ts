import { useEffect, useState } from 'react';
import type { MarketResponse } from '../../../shared/market-types';

/**
 * 读取后端 /api/market（后端用 publishable key 读 Supabase 并聚合行情）。
 * 返回：data / error / loading；组件卸载时中止请求。
 */
export function useMarket() {
  const [data, setData] = useState<MarketResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();

    fetch('/api/market', { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : Promise.reject(response.status)))
      .then((json: MarketResponse) => {
        if (!json || !Array.isArray(json.instruments)) {
          throw new Error('行情数据格式异常');
        }
        setData(json);
        setError(null);
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(typeof reason === 'number' ? `接口返回 ${reason}` : '行情接口暂不可用');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, []);

  return { data, error, loading };
}
