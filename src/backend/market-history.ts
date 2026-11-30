/**
 * 行情历史文件访问（src/backend）。
 *
 * 读取 `data/market-history.json`，带 mtime 缓存。
 * 历史由 `npm run market:backfill` 从 Git 提交生成，后端只读不写。
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { MarketHistoryFile } from '../shared/market-types.js';

let resolvedFile: string | null | undefined;

function candidates(): string[] {
  const list: string[] = [];
  if (process.env.MARKET_HISTORY_FILE) list.push(process.env.MARKET_HISTORY_FILE);

  const moduleRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  list.push(path.join(moduleRoot, 'data/market-history.json'));

  let dir = process.cwd();
  for (let depth = 0; depth < 4; depth += 1) {
    list.push(path.join(dir, 'data/market-history.json'));
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return list;
}

/** 解析历史文件路径（结果缓存）。 */
export function resolveMarketHistoryFile(): string | null {
  if (resolvedFile !== undefined) return resolvedFile;
  resolvedFile = candidates().find((candidate) => fs.existsSync(candidate)) ?? null;
  return resolvedFile;
}

interface HistoryCache {
  mtimeMs: number;
  size: number;
  data: MarketHistoryFile;
}

let cache: HistoryCache | null = null;

/**
 * 读取行情历史。
 * 返回：解析成功的历史；文件缺失或解析失败时返回 null。
 */
export function readMarketHistory(): MarketHistoryFile | null {
  const file = resolveMarketHistoryFile();
  if (!file) return null;
  try {
    const stat = fs.statSync(file);
    if (cache && cache.mtimeMs === stat.mtimeMs && cache.size === stat.size) return cache.data;
    const data = JSON.parse(fs.readFileSync(file, 'utf8')) as MarketHistoryFile;
    cache = { mtimeMs: stat.mtimeMs, size: stat.size, data };
    return data;
  } catch (error) {
    console.warn('[market-history] 行情历史读取失败：', (error as Error).message);
    return null;
  }
}

/** 当前历史文件路径。 */
export function getMarketHistoryFile(): string {
  return resolveMarketHistoryFile() ?? '(未找到行情历史)';
}
