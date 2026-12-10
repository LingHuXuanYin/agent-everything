#!/usr/bin/env node
/**
 * 从 Git 历史回填算力行情日 K。
 *
 * 遍历 `git log -- data/snapshot.json`，读取每次提交里的快照，
 * 按「卡型 × 渠道 × 计费方式」聚合出每日 OHLC，写入 data/market-history.json。
 * 同一天多次提交以更晚的提交为准；当前工作区快照始终参与（覆盖同日结果）。
 *
 * 用法：
 *   npm run market:backfill          # 生成并覆盖 data/market-history.json
 *   npm run market:backfill -- --dry # 只打印统计，不写文件
 *
 * 注意：历史只能来自真实提交，脚本不会编造任何价格。
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Snapshot } from '../src/shared/types.js';
import type {
  MarketBar,
  MarketHistoryFile,
  MarketMode,
  MarketSeries,
} from '../src/shared/market-types.js';
import { buildMarketDay } from '../src/features/market/normalize.js';
import type { MarketSeriesMeta } from '../src/features/market/normalize.js';
import { dedupeBars } from '../src/features/market/candle.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SNAPSHOT_FILE = path.join(ROOT, 'data/snapshot.json');
const OUTPUT_FILE = path.join(ROOT, 'data/market-history.json');
const dryRun = process.argv.includes('--dry');

function git(args: string[]): string {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

function readCommits(): Snapshot[] {
  // 浅克隆下 git log 只能看到最近一两个提交，会生成残缺历史。
  // 先补全历史；失败时保留原状并告警。
  try {
    if (git(['rev-parse', '--is-shallow-repository']).trim() === 'true') {
      console.log('检测到浅克隆，正在补全 Git 历史…');
      git(['fetch', '--unshallow', '--quiet']);
    }
  } catch (error) {
    console.warn(
      '补全 Git 历史失败，行情历史可能不完整：',
      (error as Error).message,
    );
  }

  let hashes: string[] = [];
  try {
    hashes = git(['log', '--format=%H', '--', 'data/snapshot.json'])
      .trim()
      .split('\n')
      .filter(Boolean);
  } catch {
    console.warn('git 历史读取失败，仅使用当前工作区快照');
  }

  const snapshots: Snapshot[] = [];
  for (const hash of hashes.reverse()) {
    try {
      snapshots.push(JSON.parse(git(['show', `${hash}:data/snapshot.json`])) as Snapshot);
    } catch {
      console.warn(`跳过无法解析的提交 ${hash.slice(0, 7)}`);
    }
  }
  snapshots.push(JSON.parse(fs.readFileSync(SNAPSHOT_FILE, 'utf8')) as Snapshot);
  return snapshots;
}

interface Draft {
  meta: MarketSeriesMeta;
  bars: Map<string, MarketBar>;
}

function collect(snapshots: Snapshot[], mode: MarketMode): Map<string, Draft> {
  const drafts = new Map<string, Draft>();
  for (const snapshot of snapshots) {
    let day;
    try {
      day = buildMarketDay(snapshot, mode);
    } catch (error) {
      console.warn(`跳过快照 ${snapshot.meta?.snapshotAt ?? '?'}：${(error as Error).message}`);
      continue;
    }
    for (const [key, bar] of Object.entries(day.bars)) {
      const draft = drafts.get(key) ?? { meta: day.metas[key], bars: new Map<string, MarketBar>() };
      draft.bars.set(bar.date, bar);
      drafts.set(key, draft);
    }
  }
  return drafts;
}

function toSeries(drafts: Map<string, Draft>): MarketSeries[] {
  return [...drafts.entries()]
    .map(([key, draft]) => ({
      key,
      mode: draft.meta.mode,
      gpu: draft.meta.gpu,
      vramGb: draft.meta.vramGb,
      currency: draft.meta.currency,
      bars: dedupeBars([...draft.bars.values()]),
    }))
    .filter((series) => series.bars.length > 0)
    .sort((a, b) => a.key.localeCompare(b.key));
}

const snapshots = readCommits();
const series = [...toSeries(collect(snapshots, 'hourly')), ...toSeries(collect(snapshots, 'monthly'))];
const dates = [...new Set(series.flatMap((item) => item.bars.map((bar) => bar.date)))].sort();
const latestSnapshotAt = snapshots[snapshots.length - 1]?.meta?.snapshotAt ?? new Date().toISOString();

const payload: MarketHistoryFile = {
  meta: {
    version: '0.1.0',
    updatedAt: latestSnapshotAt,
    currency: 'CNY',
    unit: '元 / 卡时（hourly）· 元 / 卡·月（monthly）',
    note: '由 scripts/backfill-market-history.ts 从 Git 提交中的 data/snapshot.json 回填；每个交易日记录全渠道最低价与最高价，mid 为当日报价中位数（参考）。',
  },
  series,
};

console.log(
  `行情历史：${dates.length} 个交易日（${dates[0] ?? '—'} → ${dates[dates.length - 1] ?? '—'}）· ${series.length} 个卡型标的 · ${series.reduce((n, item) => n + item.bars.length, 0)} 条日区间`,
);

if (dryRun) {
  console.log('--dry：未写入文件');
} else {
  fs.writeFileSync(OUTPUT_FILE, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  console.log(`已写入 ${path.relative(ROOT, OUTPUT_FILE)}`);
}
