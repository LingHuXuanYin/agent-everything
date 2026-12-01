import { useEffect, useState } from 'react';
import type { MarketResponse } from '../../../shared/market-types';
import { loadMarket } from './market-source';

/**
 * 浏览器端构建行情：Supabase 快照 + 打包的历史区间 / 卡参数。
 * 返回：data / error / loading；组件卸载时忽略迟到的结果。
 */
export function useMarket() {
  const [data, setData] = useState<MarketResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    loadMarket()
      .then((json) => {
        if (cancelled) return;
        if (!json || !Array.isArray(json.instruments)) {
          throw new Error('行情数据格式异常');
        }
        setData(json);
        setError(null);
      })
      .catch(() => {
        if (cancelled) return;
        setError('行情数据暂不可用');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return { data, error, loading };
}
