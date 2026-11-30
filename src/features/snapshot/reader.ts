/**
 * Supabase 快照读取能力（src/features，框架无关）。
 *
 * 通过注入的 HttpClient 访问 PostgREST，把 providers / offers / snapshot_meta
 * 还原成与 data/snapshot.json 完全一致的 Snapshot；读取失败返回 null，
 * 由后端决定是否回退本地快照。
 */

import { CATEGORY_KEYS } from '../../shared/constants.js';
import type { Category, Meta, Provider, Snapshot } from '../../shared/types.js';

const TIMEOUT_MS = 4000;
const PAGE_SIZE = 1000;

/** HTTP 客户端抽象：调用方注入实现，features 不直接依赖全局 fetch。 */
export interface HttpClient {
  /**
   * 发起 GET 并解析 JSON。
   * 入参：完整 URL、请求头、超时毫秒。
   * 返回：泛型 JSON 结果。
   * 抛错：网络错误或非 2xx 时抛出异常。
   */
  getJson<T>(url: string, headers: Record<string, string>, timeoutMs?: number): Promise<T>;
}

/** 快照数据源抽象：后端可替换为数据库、文件或测试桩。 */
export interface SnapshotReader {
  /**
   * 读取完整快照。
   * 返回：快照；数据不可用或解析失败返回 null（不抛异常）。
   */
  read(): Promise<Snapshot | null>;
}

/** Supabase 只读连接配置。 */
export interface SupabaseConfig {
  url: string;
  /** 只读 key（anon / publishable）即可满足服务端读取。 */
  key: string;
}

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

/**
 * 把数据库时间统一成北京时间 ISO 字符串（+08:00）。
 * 入参：任意数据库返回值。
 * 返回：`YYYY-MM-DDTHH:mm:ss+08:00`；空值或无法解析返回 null。
 * 规则：无时区字符串视为已按北京时间存储；带时区按真实时刻换算。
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

/**
 * 创建 Supabase 快照读取器。
 * 入参：连接配置、HTTP 客户端。
 * 返回：SnapshotReader 实现；内部不持有可变的业务状态。
 */
export function createSupabaseSnapshotReader(
  config: SupabaseConfig,
  http: HttpClient,
): SnapshotReader {
  const base = config.url.replace(/\/+$/, '');
  const headers = {
    apikey: config.key,
    authorization: `Bearer ${config.key}`,
    accept: 'application/json',
  };

  async function restGet<T>(path: string, search: string): Promise<T> {
    return http.getJson<T>(`${base}/rest/v1/${path}?${search}`, headers, TIMEOUT_MS);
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

  return {
    async read(): Promise<Snapshot | null> {
      try {
        const [providers, offers, metaRows] = await Promise.all([
          restGet<Provider[]>('providers', 'select=id,name,short,region,homepage&order=id.asc'),
          fetchOffers(),
          restGet<MetaRow[]>('snapshot_meta', 'select=version,snapshot_at,rates,note&id=eq.1'),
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
        console.warn('[supabase] 读取失败，交由后端回退本地快照：', (error as Error).message);
        return null;
      }
    },
  };
}

/** 把 snapshot_meta 行转换为 Meta，缺字段时使用安全默认值。 */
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
