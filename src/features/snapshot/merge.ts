/**
 * 快照合并能力（src/features，框架无关、无状态）。
 *
 * 以 Supabase 结果为准；数据库缺失的分类用本地快照补齐，
 * 避免部分同步时整类数据消失。
 */

import { CATEGORY_KEYS } from '../../shared/constants.js';
import type { DataSource, Snapshot } from '../../shared/types.js';

/** 合并结果：数据 + 实际来源标记。 */
export interface MergeResult {
  data: Snapshot;
  source: DataSource;
}

/**
 * 合并远端与本地快照。
 * 入参：remote 为数据库快照，local 为本地回退快照（可为 null）。
 * 返回：合并后的快照与来源标记（supabase / mixed）。
 * 边界：local 为 null 时直接返回 remote 并标记 supabase；本函数会就地覆盖 remote 的空分类。
 */
export function mergeWithLocal(remote: Snapshot, local: Snapshot | null): MergeResult {
  if (!local) return { data: remote, source: 'supabase' };

  const remoteBag = remote as unknown as Record<string, unknown[]>;
  const localBag = local as unknown as Record<string, unknown[]>;
  let mixed = false;

  for (const key of Object.values(CATEGORY_KEYS)) {
    if (remoteBag[key].length === 0 && localBag[key].length > 0) {
      remoteBag[key] = localBag[key];
      mixed = true;
    }
  }

  if (remote.providers.length === 0 && local.providers.length > 0) {
    remote.providers = local.providers;
    mixed = true;
  }

  return { data: remote, source: mixed ? 'mixed' : 'supabase' };
}
