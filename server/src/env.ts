/**
 * 运行时配置：加载 .env / .env.local，并集中读取 Supabase 连接信息。
 *
 * 本地开发可把配置写在项目根目录的 .env.local（已加入 .gitignore）；
 * 部署平台直接注入同名环境变量，两种方式互不覆盖（已存在的 process.env 优先）。
 */

import fs from 'node:fs';
import path from 'node:path';

let loaded = false;

function loadEnvFile(file: string): void {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const matched = line.match(/^\s*([\w.-]+)\s*=\s*(.*)\s*$/);
    if (!matched) continue;
    const key = matched[1];
    let value = matched[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

/** 幂等地加载环境变量（项目根目录与当前工作目录各尝试一次）。 */
export function loadEnv(): void {
  if (loaded) return;
  loaded = true;
  const roots = [process.cwd(), path.resolve(process.cwd(), '..')];
  for (const root of roots) {
    loadEnvFile(path.join(root, '.env.local'));
    loadEnvFile(path.join(root, '.env'));
  }
}

export interface SupabaseConfig {
  url: string;
  /** publishable / anon 只读即可满足服务端读取；也兼容 service_role。 */
  key: string;
}

/**
 * 读取 Supabase 连接配置。
 * 缺少 url 或 key 时返回 null，调用方据此回退到本地快照。
 */
export function getSupabaseConfig(): SupabaseConfig | null {
  const url = process.env.SUPABASE_URL?.trim();
  const key = (
    process.env.SUPABASE_PUBLISHABLE_KEY ??
    process.env.SUPABASE_ANON_KEY ??
    process.env.SUPABASE_SERVICE_ROLE_KEY
  )?.trim();
  if (!url || !key) return null;
  return { url: url.replace(/\/+$/, ''), key };
}

/** 快照缓存时间（毫秒），默认 30 秒；0 表示每次请求都重新读取。 */
export function getSnapshotCacheMs(): number {
  const raw = Number(process.env.SNAPSHOT_CACHE_MS);
  return Number.isFinite(raw) && raw >= 0 ? raw : 30_000;
}
