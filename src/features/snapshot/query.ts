/**
 * 快照查询能力（src/features，框架无关、无状态）。
 *
 * 只做纯数据变换：统计、过滤、生成 overview。不读文件、不发请求、不缓存。
 */

import { CATEGORY_KEYS } from '../../shared/constants.js';
import type { Category, DataSource, Overview, Snapshot } from '../../shared/types.js';

/** 单条报价在运行时的通用形状（字段因分类而异）。 */
export type OfferRow = Record<string, unknown>;

/** 分类查询的可选条件。 */
export interface QueryOptions {
  /** 仅保留 providerId 完全匹配的记录。 */
  provider?: string;
  /** 关键词，大小写不敏感，匹配整条记录的 JSON 文本。 */
  q?: string;
  /** 最多返回条数；非正数视为不限制。 */
  limit?: number;
}

/**
 * 统计五类报价条数。
 * 入参：完整快照。
 * 返回：以 category 为键的条数表；不抛异常。
 */
export function countByCategory(snapshot: Snapshot): Record<Category, number> {
  return {
    'gpu-baremetal': snapshot.gpuBaremetal.length,
    'gpu-hourly': snapshot.gpuHourly.length,
    'text-api': snapshot.textModels.length,
    'media-api': snapshot.mediaModels.length,
    plans: snapshot.plans.length,
  };
}

/**
 * 取出某一分类的全部报价（返回浅拷贝，调用方可安全过滤）。
 * 入参：完整快照、分类。
 * 返回：报价数组；分类非法时返回空数组。
 */
export function filterCategoryRows(snapshot: Snapshot, category: Category): OfferRow[] {
  const key = CATEGORY_KEYS[category];
  if (!key) return [];
  const rows = (snapshot as unknown as Record<string, OfferRow[] | unknown>)[key];
  return Array.isArray(rows) ? [...(rows as OfferRow[])] : [];
}

/**
 * 按条件过滤报价。
 * 入参：报价数组、查询条件。
 * 返回：过滤后的新数组；不修改入参。
 */
export function filterRows(rows: OfferRow[], options: QueryOptions = {}): OfferRow[] {
  let result = rows;

  if (options.provider) {
    result = result.filter((row) => row.providerId === options.provider);
  }

  if (options.q) {
    const needle = options.q.toLowerCase();
    result = result.filter((row) => JSON.stringify(row).toLowerCase().includes(needle));
  }

  if (options.limit && options.limit > 0) {
    result = result.slice(0, options.limit);
  }

  return result;
}

/**
 * 生成覆盖统计。
 * 入参：完整快照、数据来源（可选，未提供时 Overview 不含 source）。
 * 返回：记录数、供应商数、分类数与快照时间；供应商数按报价中出现的 providerId 去重。
 */
export function buildOverview(snapshot: Snapshot, source?: DataSource): Overview {
  const counts = countByCategory(snapshot);

  const providerIds = new Set<string>();
  for (const key of Object.values(CATEGORY_KEYS)) {
    const rows = (snapshot as unknown as Record<string, OfferRow[] | unknown>)[key];
    if (!Array.isArray(rows)) continue;
    for (const row of rows as OfferRow[]) {
      if (typeof row.providerId === 'string') providerIds.add(row.providerId);
    }
  }

  return {
    snapshotAt: snapshot.meta.snapshotAt,
    providers: providerIds.size,
    records: Object.values(counts).reduce((sum, value) => sum + value, 0),
    categories: Object.keys(counts).length,
    counts,
    ...(source ? { source } : {}),
  };
}
