/**
 * GPU 卡参数文件访问（src/backend）。
 *
 * 读取 `data/gpu-specs.json`，带 mtime 缓存。
 * 参数为人工维护的公开资料，后端只读不写。
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { GpuSpecFile } from '../shared/market-types.js';

let resolvedFile: string | null | undefined;

function candidates(): string[] {
  const list: string[] = [];
  if (process.env.GPU_SPECS_FILE) list.push(process.env.GPU_SPECS_FILE);

  const moduleRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  list.push(path.join(moduleRoot, 'data/gpu-specs.json'));

  let dir = process.cwd();
  for (let depth = 0; depth < 4; depth += 1) {
    list.push(path.join(dir, 'data/gpu-specs.json'));
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return list;
}

/** 解析卡参数文件路径（结果缓存）。 */
export function resolveGpuSpecsFile(): string | null {
  if (resolvedFile !== undefined) return resolvedFile;
  resolvedFile = candidates().find((candidate) => fs.existsSync(candidate)) ?? null;
  return resolvedFile;
}

interface SpecsCache {
  mtimeMs: number;
  size: number;
  data: GpuSpecFile;
}

let cache: SpecsCache | null = null;

/**
 * 读取卡参数。
 * 返回：解析成功的参数文件；文件缺失或解析失败时返回 null。
 */
export function readGpuSpecs(): GpuSpecFile | null {
  const file = resolveGpuSpecsFile();
  if (!file) return null;
  try {
    const stat = fs.statSync(file);
    if (cache && cache.mtimeMs === stat.mtimeMs && cache.size === stat.size) return cache.data;
    const data = JSON.parse(fs.readFileSync(file, 'utf8')) as GpuSpecFile;
    cache = { mtimeMs: stat.mtimeMs, size: stat.size, data };
    return data;
  } catch (error) {
    console.warn('[gpu-specs] 卡参数读取失败：', (error as Error).message);
    return null;
  }
}
