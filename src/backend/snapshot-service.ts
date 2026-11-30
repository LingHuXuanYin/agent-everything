/**
 * 快照服务（src/backend）。
 *
 * 组合 Supabase 读取器、本地文件回退与合并逻辑，并持有 30 秒缓存
 * 与并发请求合并。缓存属于后端会话层状态，features 层保持无状态。
 */

import { createSupabaseSnapshotReader } from '../features/snapshot/reader.js';
import type { SnapshotReader } from '../features/snapshot/reader.js';
import { mergeWithLocal } from '../features/snapshot/merge.js';
import { buildOverview, filterCategoryRows, filterRows } from '../features/snapshot/query.js';
import type { QueryOptions } from '../features/snapshot/query.js';
import { upsertCategoryRows } from '../features/snapshot/upsert.js';
import type { Category, DataSource, Overview, Snapshot } from '../shared/types.js';
import { getSnapshotCacheMs, getSupabaseConfig } from './env.js';
import { createFetchHttpClient } from './http-client.js';
import {
  createEmptySnapshot,
  invalidateLocalSnapshot,
  readLocalSnapshot,
  writeLocalSnapshot,
} from './local-snapshot.js';

export { getDataFile } from './local-snapshot.js';

/** 带来源与时间戳的快照条目。 */
export interface SnapshotEntry {
  data: Snapshot;
  source: DataSource;
  at: number;
}

let cache: SnapshotEntry | null = null;
let inflight: Promise<SnapshotEntry> | null = null;

/** 按当前配置创建读取器；未配置 Supabase 时返回 null。 */
function createReader(): SnapshotReader | null {
  const config = getSupabaseConfig();
  if (!config) {
    console.info('[snapshot-service] 未配置 SUPABASE_URL / KEY，使用本地快照');
    return null;
  }
  return createSupabaseSnapshotReader(config, createFetchHttpClient());
}

/**
 * 构建快照：Supabase 优先，失败或未配置时回退本地。
 * 抛错：既无数据库配置/数据、又无本地快照时抛出。
 */
async function buildSnapshot(): Promise<{ data: Snapshot; source: DataSource }> {
  const local = readLocalSnapshot();
  const reader = createReader();

  if (reader) {
    const remote = await reader.read();
    if (remote) return mergeWithLocal(remote, local);
  }

  if (local) return { data: local, source: 'local' };
  throw new Error(
    '没有可用的价格数据：Supabase 未配置或不可用，且未找到 data/snapshot.json',
  );
}

/**
 * 获取当前快照及来源信息（带缓存与并发合并）。
 * 返回：SnapshotEntry，`at` 为缓存生成时间。
 * 抛错：无任何可用数据源时抛出。
 */
export async function getSnapshotEntry(): Promise<SnapshotEntry> {
  const ttl = getSnapshotCacheMs();
  if (cache && Date.now() - cache.at < ttl) return cache;
  if (inflight) return inflight;

  inflight = (async () => {
    const built = await buildSnapshot();
    const entry: SnapshotEntry = { ...built, at: Date.now() };
    cache = entry;
    return entry;
  })();

  try {
    return await inflight;
  } finally {
    inflight = null;
  }
}

/** 获取完整快照。 */
export async function getSnapshot(): Promise<Snapshot> {
  return (await getSnapshotEntry()).data;
}

/**
 * 覆盖统计：记录数、供应商数、快照时间与数据来源。
 * 返回：Overview（始终包含 source）。
 */
export async function getOverview(): Promise<Overview> {
  const { data, source } = await getSnapshotEntry();
  return buildOverview(data, source);
}

/**
 * 按分类查询，支持供应商过滤、关键词搜索与条数限制。
 * 入参：分类、查询条件。
 * 返回：报价数组；分类无数据时为空数组。
 */
export async function queryCategory(category: Category, options: QueryOptions = {}) {
  const data = await getSnapshot();
  return filterRows(filterCategoryRows(data, category), options);
}

/**
 * 抓取管道写入：按 id 合并进本地快照，并清空服务缓存。
 * 返回：写入分类、实际条数与该分类总数。
 */
export function upsertRows(category: Category, rows: unknown[]) {
  const base = readLocalSnapshot() ?? createEmptySnapshot();
  const { snapshot, applied, total } = upsertCategoryRows(base, category, rows);
  writeLocalSnapshot(snapshot);
  invalidateLocalSnapshot();
  cache = null;
  return { category, applied, total };
}
