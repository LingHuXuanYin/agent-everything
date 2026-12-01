import { useEffect, useState } from 'react';
import { snapshot as fallback } from '../data/snapshot';
import type { Snapshot } from '../../../shared/types';
import { loadSnapshot } from './snapshot-source';

/**
 * 浏览器直连 Supabase REST 读取快照；失败回退内置快照（静态托管也能完整展示）。
 */
export function useSnapshot() {
  const [data, setData] = useState<Snapshot>(fallback);
  const [live, setLive] = useState(false);

  useEffect(() => {
    let cancelled = false;

    loadSnapshot().then((result) => {
      if (cancelled) return;
      if (result.snapshot) {
        setData(result.snapshot);
        setLive(result.live);
      }
    });

    return () => {
      cancelled = true;
    };
  }, []);

  return { data, live };
}
