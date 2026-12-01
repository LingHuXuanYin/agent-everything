/**
 * 浏览器直连 Supabase REST 读取算力快照（publishable key，只读）。
 *
 * 与后端 reader 的口径保持一致：providers / offers / snapshot_meta
 * 还原成与 data/snapshot.json 相同的 Snapshot；失败时回退内置快照。
 */

import { CATEGORY_KEYS } from '../../../shared/constants';
import type { Category, Meta, Provider, Snapshot } from '../../../shared/types';
import { snapshot as fallback } from '../data/snapshot';
import { REST_HEADERS, SUPABASE_REST_URL } from './supabase';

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

export interface SnapshotResult {
  snapshot: Snapshot;
  live: boolean;
}

const PAGE_SIZE = 1000;
const TIMEOUT_MS = 6000;
const CACHE_MS = 60_000;

let cache: { at: number; result: SnapshotResult } | null = null;
let inflight: Promise<SnapshotResult> | null = null;

/** 数据库时间统一成北京时间 ISO 字符串（+08:00）。 */
function toBeijingIso(value: unknown): string | null {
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

function buildMeta(row: MetaRow | undefined): Meta {
  const rates =
    row && row.rates && typeof row.rates === 'object'
      ? (row.rates as { USD?: number; CNY?: number })
      : {};
  return {
    version: row?.version ?? '0.1.0',
    snapshotAt:
      toBeijingIso(row?.snapshot_at) ??
      `${new Date().toISOString().slice(0, 19)}+08:00`,
    rates: {
      USD: typeof rates.USD === 'number' ? rates.USD : 1,
      CNY: typeof rates.CNY === 'number' ? rates.CNY : 7.2,
    },
    note: row?.note ?? '',
  };
}

async function restGet<T>(path: string, search: string): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${SUPABASE_REST_URL}/${path}?${search}`, {
      headers: REST_HEADERS,
      signal: controller.signal,
      cache: 'no-store',
    });
    if (!response.ok) throw new Error(`Supabase ${response.status}`);
    return (await response.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchOffers(): Promise<OfferRow[]> {
  const rows: OfferRow[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const page = await restGet<OfferRow[]>(
      'offers',
      `select=id,provider_id,category,payload&order=id.asc&limit=${PAGE_SIZE}&offset=${offset}`,
    );
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
  }
  return rows;
}

async function fetchSnapshot(): Promise<SnapshotResult> {
  const [providers, offers, metaRows] = await Promise.all([
    restGet<Provider[]>('providers', 'select=id,name,short,region,homepage&order=id.asc'),
    fetchOffers(),
    restGet<MetaRow[]>('snapshot_meta', 'select=version,snapshot_at,rates,note&id=eq.1'),
  ]);

  if (providers.length === 0 && offers.length === 0) {
    return { snapshot: fallback, live: false };
  }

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

  return { snapshot, live: true };
}

/**
 * 读取快照：Supabase 优先，失败回退内置快照。
 * 60 秒缓存 + 并发合并，避免多个页面重复请求。
 */
export function loadSnapshot(): Promise<SnapshotResult> {
  if (cache && Date.now() - cache.at < CACHE_MS) {
    return Promise.resolve(cache.result);
  }
  if (inflight) return inflight;

  inflight = fetchSnapshot()
    .then((result) => {
      cache = { at: Date.now(), result };
      return result;
    })
    .catch((error: unknown) => {
      console.warn('[snapshot] 读取 Supabase 失败，回退内置快照：', error);
      return { snapshot: fallback, live: false };
    })
    .finally(() => {
      inflight = null;
    });

  return inflight;
}
