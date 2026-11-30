/**
 * Supabase 只读数据源。
 *
 * 通过 PostgREST 读取 providers / offers / snapshot_meta，并还原成与
 * data/snapshot.json 完全一致的 Snapshot 结构。任何异常都返回 null，
 * 由 store 层回退本地快照，保证站点在未配置数据库或数据库抖动时可用。
 */

import type { SupabaseConfig } from './env.js';
import type { Category, Meta, Provider, Snapshot } from './types.js';

const TIMEOUT_MS = 4000;
const PAGE_SIZE = 1000;

const CATEGORY_KEYS = {
  'gpu-baremetal': 'gpuBaremetal',
  'gpu-hourly': 'gpuHourly',
  'text-api': 'textModels',
  'media-api': 'mediaModels',
  plans: 'plans',
} as const satisfies Record<Category, keyof Snapshot>;

interface OfferRow {
  id: string;
  provider_id: string;
  category: Category;
  payload: unknown;
}

interface MetaRow {
  version: string | null;
  snapshot_at: string | null;
  rates: unknown;
  note: string | null;
}

async function restGet<T>(config: SupabaseConfig, path: string, search: string): Promise<T> {
  const response = await fetch(`${config.url}/rest/v1/${path}?${search}`, {
    headers: {
      apikey: config.key,
      authorization: `Bearer ${config.key}`,
      accept: 'application/json',
    },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`Supabase ${path} 返回 ${response.status}`);
  }
  return (await response.json()) as T;
}

/**
 * 把数据库里的时间统一成北京时间 ISO 字符串（+08:00）。
 * - 无时区（timestamp without time zone）：视为已按北京时间存储，直接补 +08:00；
 * - 带时区（timestamptz）：按真实时刻换算成北京时间。
 */
export function toBeijingIso(value: unknown): string | null {
  if (typeof value !== 'string' || value.trim() === '') return null;
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(trimmed)) {
    return `${trimmed.replace(' ', 'T')}+08:00`;
  }
  const date = new Date(trimmed);
  if (Number.isNaN(date.getTime())) return null;
  const shifted = new Date(date.getTime() + 8 * 3600_000);
  return `${shifted.toISOString().slice(0, 19)}+08:00`;
}

async function fetchOffers(config: SupabaseConfig): Promise<OfferRow[]> {
  const rows: OfferRow[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const page = await restGet<OfferRow[]>(
      config,
      'offers',
      `select=id,provider_id,category,payload&order=id.asc&limit=${PAGE_SIZE}&offset=${offset}`,
    );
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
  }
  return rows;
}

/**
 * 从 Supabase 读取完整快照。
 * 读取失败或没有任何有效记录时返回 null（交由 store 回退本地快照）。
 */
export async function fetchSupabaseSnapshot(config: SupabaseConfig): Promise<Snapshot | null> {
  try {
    const [providers, offers, metaRows] = await Promise.all([
      restGet<Provider[]>(config, 'providers', 'select=id,name,short,region,homepage&order=id.asc'),
      fetchOffers(config),
      restGet<MetaRow[]>(config, 'snapshot_meta', 'select=version,snapshot_at,rates,note&id=eq.1'),
    ]);

    if (providers.length === 0 && offers.length === 0) return null;

    const snapshot: Snapshot = {
      meta: buildMeta(metaRows[0]),
      providers,
      gpuBaremetal: [],
      gpuHourly: [],
      textModels: [],
      mediaModels: [],
      plans: [],
    };

    for (const offer of offers) {
      const key = CATEGORY_KEYS[offer.category];
      if (!key) continue;
      const payload = offer.payload;
      if (!payload || typeof payload !== 'object') continue;
      const row = payload as { id?: unknown };
      if (typeof row.id !== 'string') continue;
      (snapshot[key] as unknown[]).push(row);
    }

    return snapshot;
  } catch (error) {
    console.warn('[supabase] 读取失败，回退本地快照：', (error as Error).message);
    return null;
  }
}

function buildMeta(row: MetaRow | undefined): Meta {
  const rates =
    row && row.rates && typeof row.rates === 'object'
      ? (row.rates as { USD?: number; CNY?: number })
      : {};
  return {
    version: row?.version ?? '0.1.0',
    snapshotAt:
      toBeijingIso(row?.snapshot_at) ?? `${new Date().toISOString().slice(0, 19)}+08:00`,
    rates: {
      USD: typeof rates.USD === 'number' ? rates.USD : 1,
      CNY: typeof rates.CNY === 'number' ? rates.CNY : 7.2,
    },
    note: row?.note ?? '',
  };
}
