/**
 * 价格快照数据仓库。
 *
 * 读取策略：优先 Supabase（providers / offers / snapshot_meta），
 * 数据库不可用或某一分类为空时，按分类回退到本地 data/snapshot.json。
 * 结果缓存 30 秒（SNAPSHOT_CACHE_MS 可调），避免每个请求都打数据库。
 */

import fs from 'node:fs';
import path from 'node:path';
import { getSnapshotCacheMs, getSupabaseConfig } from './env.js';
import { fetchSupabaseSnapshot } from './supabase.js';
import type { Category, DataSource, Overview, Snapshot } from './types.js';

export const CATEGORY_KEYS = {
  'gpu-baremetal': 'gpuBaremetal',
  'gpu-hourly': 'gpuHourly',
  'text-api': 'textModels',
  'media-api': 'mediaModels',
  plans: 'plans',
} as const satisfies Record<Category, keyof Snapshot>;

export function isCategory(value: unknown): value is Category {
  return typeof value === 'string' && value in CATEGORY_KEYS;
}

let resolvedFile: string | null | undefined;

function resolveDataFile(): string | null {
  if (resolvedFile !== undefined) return resolvedFile;
  const candidates = [
    process.env.DATA_FILE,
    path.resolve(process.cwd(), 'data/snapshot.json'),
    path.resolve(process.cwd(), '../data/snapshot.json'),
    path.resolve(process.cwd(), 'snapshot.json'),
  ].filter((value): value is string => Boolean(value));
  resolvedFile = candidates.find((candidate) => fs.existsSync(candidate)) ?? null;
  return resolvedFile;
}

interface FileCache {
  mtimeMs: number;
  size: number;
  data: Snapshot;
}

let fileCache: FileCache | null = null;

/** 读取本地快照文件；文件缺失或解析失败返回 null。 */
function loadLocalSnapshot(): Snapshot | null {
  const file = resolveDataFile();
  if (!file) return null;
  try {
    const stat = fs.statSync(file);
    if (fileCache && fileCache.mtimeMs === stat.mtimeMs && fileCache.size === stat.size) {
      return fileCache.data;
    }
    const data = JSON.parse(fs.readFileSync(file, 'utf8')) as Snapshot;
    fileCache = { mtimeMs: stat.mtimeMs, size: stat.size, data };
    return data;
  } catch (error) {
    console.warn('[store] 本地快照读取失败：', (error as Error).message);
    return null;
  }
}

function emptySnapshot(): Snapshot {
  return {
    meta: {
      version: '0.1.0',
      snapshotAt: `${new Date().toISOString().slice(0, 19)}+08:00`,
      rates: { USD: 1, CNY: 7.2 },
      note: '',
    },
    providers: [],
    gpuBaremetal: [],
    gpuHourly: [],
    textModels: [],
    mediaModels: [],
    plans: [],
  };
}

/**
 * 以 Supabase 结果为准，空分类用本地快照补齐，避免数据库部分同步时整类数据消失。
 */
function mergeWithLocal(
  remote: Snapshot,
  local: Snapshot | null,
): { data: Snapshot; source: DataSource } {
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

async function buildSnapshot(): Promise<{ data: Snapshot; source: DataSource }> {
  const local = loadLocalSnapshot();
  const config = getSupabaseConfig();

  if (config) {
    const remote = await fetchSupabaseSnapshot(config);
    if (remote) return mergeWithLocal(remote, local);
  } else {
    console.info('[store] 未配置 SUPABASE_URL / KEY，使用本地快照');
  }

  if (local) return { data: local, source: 'local' };
  throw new Error(
    '没有可用的价格数据：Supabase 未配置或不可用，且未找到 data/snapshot.json',
  );
}

export interface SnapshotEntry {
  data: Snapshot;
  source: DataSource;
  at: number;
}

let cache: SnapshotEntry | null = null;
let inflight: Promise<SnapshotEntry> | null = null;

/** 获取当前快照及来源信息（带缓存与并发合并）。 */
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

/** 覆盖统计：记录数、供应商数、快照时间与数据来源。 */
export async function getOverview(): Promise<Overview> {
  const { data, source } = await getSnapshotEntry();
  const counts: Overview['counts'] = {
    'gpu-baremetal': data.gpuBaremetal.length,
    'gpu-hourly': data.gpuHourly.length,
    'text-api': data.textModels.length,
    'media-api': data.mediaModels.length,
    plans: data.plans.length,
  };

  const providerIds = new Set<string>();
  for (const key of Object.values(CATEGORY_KEYS)) {
    for (const row of (data as unknown as Record<string, { providerId?: unknown }[]>)[key]) {
      if (typeof row.providerId === 'string') providerIds.add(row.providerId);
    }
  }

  return {
    snapshotAt: data.meta.snapshotAt,
    providers: providerIds.size,
    records: Object.values(counts).reduce((sum, value) => sum + value, 0),
    categories: Object.keys(counts).length,
    counts,
    source,
  };
}

export interface QueryOptions {
  provider?: string;
  q?: string;
  limit?: number;
}

/** 按分类查询，支持供应商过滤、关键词搜索与条数限制。 */
export async function queryCategory(category: Category, options: QueryOptions = {}) {
  const data = await getSnapshot();
  const key = CATEGORY_KEYS[category];
  let rows = [...(data as unknown as Record<string, Record<string, unknown>[]>)[key]];

  if (options.provider) {
    rows = rows.filter((row) => row.providerId === options.provider);
  }

  if (options.q) {
    const needle = options.q.toLowerCase();
    rows = rows.filter((row) => JSON.stringify(row).toLowerCase().includes(needle));
  }

  if (options.limit && options.limit > 0) {
    rows = rows.slice(0, options.limit);
  }

  return rows;
}

type AnyRow = { id?: unknown };
type RowBag = Record<string, AnyRow[]>;

/** 抓取管道写入：按 id 合并进本地快照（写入后清空缓存）。 */
export function upsertRows(category: Category, rows: unknown[]) {
  const data = loadLocalSnapshot() ?? emptySnapshot();
  const key = CATEGORY_KEYS[category];
  const bag = data as unknown as RowBag;
  const current = bag[key] ?? [];
  const map = new Map<string, AnyRow>(
    current
      .filter((row): row is { id: string } => typeof row.id === 'string')
      .map((row) => [row.id, row]),
  );

  let applied = 0;
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const id = (row as AnyRow).id;
    if (typeof id !== 'string' || id.length === 0) continue;
    map.set(id, row);
    applied += 1;
  }

  bag[key] = Array.from(map.values());
  persist(data);

  return { category, applied, total: bag[key].length };
}

function persist(snapshot: Snapshot) {
  const file = resolveDataFile();
  if (!file) {
    console.warn('[store] 未找到本地快照文件，写入仅在内存生效');
    cache = null;
    return;
  }
  try {
    fs.writeFileSync(file, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8');
    fileCache = null;
    cache = null;
  } catch (error) {
    console.warn('[store] 快照写入失败（可能为只读文件系统）:', error);
  }
}

/** 当前本地快照文件路径；未找到时返回提示文本。 */
export function getDataFile(): string {
  return resolveDataFile() ?? '(未找到本地快照)';
}
