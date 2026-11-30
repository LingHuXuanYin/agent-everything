/**
 * 快照写入合并能力（src/features，框架无关、无状态）。
 *
 * 抓取管道按 id 增量写入报价：已有 id 覆盖，新 id 追加。
 * 本函数只返回新快照，不负责持久化。
 */

import { CATEGORY_KEYS } from '../../shared/constants.js';
import type { Category, Snapshot } from '../../shared/types.js';

/** 写入结果：新快照、实际写入条数、该分类写入后的总数。 */
export interface UpsertResult {
  snapshot: Snapshot;
  applied: number;
  total: number;
}

/**
 * 按 id 把报价合并进指定分类。
 * 入参：当前快照、分类、待写入的原始行数组（非对象或缺少字符串 id 的行会被忽略）。
 * 返回：新的 Snapshot（原对象不被修改）、写入条数与该分类总数。
 * 边界：无有效行时 applied 为 0，快照内容保持不变。
 */
export function upsertCategoryRows(
  snapshot: Snapshot,
  category: Category,
  rows: unknown[],
): UpsertResult {
  const key = CATEGORY_KEYS[category];
  const current = (snapshot as unknown as Record<string, Record<string, unknown>[]>)[key] ?? [];

  const map = new Map<string, Record<string, unknown>>(
    current
      .filter((row): row is { id: string } => typeof row.id === 'string')
      .map((row) => [row.id, row]),
  );

  let applied = 0;
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const id = (row as { id?: unknown }).id;
    if (typeof id !== 'string' || id.length === 0) continue;
    map.set(id, row as Record<string, unknown>);
    applied += 1;
  }

  const next = {
    ...snapshot,
    [key]: Array.from(map.values()),
  } as Snapshot;

  return { snapshot: next, applied, total: map.size };
}
