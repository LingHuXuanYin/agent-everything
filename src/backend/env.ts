/**
 * 后端运行时配置（src/backend）。
 *
 * 加载 .env / .env.local（从当前目录向上查找），并集中读取 Supabase 连接信息。
 * 已存在的 process.env 优先，部署平台注入的变量不会被文件覆盖。
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { SupabaseConfig } from '../features/snapshot/reader.js';

let loaded = false;

/** 读取单个 env 文件，逐行写入 process.env（不覆盖已有值）。 */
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

/** 返回当前目录与模块目录的祖先目录（去重），用于定位项目根配置。 */
function candidateRoots(): string[] {
  const roots = new Set<string>();
  const collect = (start: string) => {
    let dir = start;
    for (let depth = 0; depth < 4; depth += 1) {
      roots.add(dir);
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  };
  collect(process.cwd());
  collect(path.dirname(fileURLToPath(import.meta.url)));
  return [...roots];
}

/** 幂等地加载环境变量。 */
export function loadEnv(): void {
  if (loaded) return;
  loaded = true;
  for (const root of candidateRoots()) {
    loadEnvFile(path.join(root, '.env.local'));
    loadEnvFile(path.join(root, '.env'));
  }
}

/** 公开只读默认配置：publishable key 可公开，未注入环境变量时使用。 */
const DEFAULT_SUPABASE_URL = 'https://njjavzhqduohhaycxoqt.supabase.co';
const DEFAULT_SUPABASE_KEY =
  'sb_publishable__on02gKRz7CUWX5T5ehNGA_u_kvMWq6';

/**
 * 读取 Supabase 连接配置。
 * 优先使用环境变量；未配置时回退内置的公开只读 URL / publishable key。
 */
export function getSupabaseConfig(): SupabaseConfig | null {
  const url = process.env.SUPABASE_URL?.trim() || DEFAULT_SUPABASE_URL;
  const key = (
    process.env.SUPABASE_PUBLISHABLE_KEY ??
    process.env.SUPABASE_ANON_KEY ??
    process.env.SUPABASE_SERVICE_ROLE_KEY ??
    DEFAULT_SUPABASE_KEY
  )?.trim();
  if (!url || !key) return null;
  return { url: url.replace(/\/+$/, ''), key };
}

/**
 * 快照缓存时间（毫秒），默认 30 秒；`0` 表示每次请求都重新读取。
 * 入参：无（读取 `SNAPSHOT_CACHE_MS`）。
 */
export function getSnapshotCacheMs(): number {
  const raw = Number(process.env.SNAPSHOT_CACHE_MS);
  return Number.isFinite(raw) && raw >= 0 ? raw : 30_000;
}
