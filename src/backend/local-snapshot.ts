/**
 * 本地快照文件访问（src/backend）。
 *
 * 负责定位并读写 `data/snapshot.json`，带 mtime 缓存。
 * 文件系统属于后端运行时能力，因此不放进 features。
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Snapshot } from '../shared/types.js';

let resolvedFile: string | null | undefined;

/** 返回候选路径：环境变量优先，其次模块相对路径与当前目录向上的 data/。 */
function candidates(): string[] {
  const list: string[] = [];
  if (process.env.DATA_FILE) list.push(process.env.DATA_FILE);

  const moduleRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  list.push(path.join(moduleRoot, 'data/snapshot.json'));

  let dir = process.cwd();
  for (let depth = 0; depth < 4; depth += 1) {
    list.push(path.join(dir, 'data/snapshot.json'));
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  list.push(path.resolve(process.cwd(), 'snapshot.json'));
  return list;
}

/**
 * 解析本地快照文件路径（结果缓存）。
 * 返回：存在且可读的第一个候选路径；全部缺失时返回 null。
 */
export function resolveDataFile(): string | null {
  if (resolvedFile !== undefined) return resolvedFile;
  resolvedFile = candidates().find((candidate) => fs.existsSync(candidate)) ?? null;
  return resolvedFile;
}

interface FileCache {
  mtimeMs: number;
  size: number;
  data: Snapshot;
}

let fileCache: FileCache | null = null;

/**
 * 读取本地快照。
 * 返回：解析成功的 Snapshot；文件缺失、读取或解析失败时返回 null。
 * 缓存：按 mtime + size 命中，避免重复解析大文件。
 */
export function readLocalSnapshot(): Snapshot | null {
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
    console.warn('[local-snapshot] 本地快照读取失败：', (error as Error).message);
    return null;
  }
}

/** 构造空快照，用于本地文件缺失时的兜底。 */
export function createEmptySnapshot(): Snapshot {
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
 * 写入本地快照。
 * 返回：写入成功为 true；文件缺失或文件系统只读时为 false（仅记录日志）。
 */
export function writeLocalSnapshot(snapshot: Snapshot): boolean {
  const file = resolveDataFile();
  if (!file) {
    console.warn('[local-snapshot] 未找到本地快照文件，写入未持久化');
    invalidateLocalSnapshot();
    return false;
  }
  try {
    fs.writeFileSync(file, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8');
    invalidateLocalSnapshot();
    return true;
  } catch (error) {
    console.warn('[local-snapshot] 快照写入失败（可能为只读文件系统）：', (error as Error).message);
    return false;
  }
}

/** 清空文件解析缓存（文件变更后调用）。 */
export function invalidateLocalSnapshot(): void {
  fileCache = null;
}

/**
 * 当前本地快照文件路径。
 * 返回：绝对路径；未找到时返回提示文本。
 */
export function getDataFile(): string {
  return resolveDataFile() ?? '(未找到本地快照)';
}
