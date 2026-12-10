#!/usr/bin/env node
/**
 * 把 data/snapshot.json 同步到 Supabase。
 *
 * 方式 A（写库，需要 secret / service_role key）：
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npm run sync:supabase
 *
 * 方式 B（只有 publishable key 时，生成 SQL 后在 SQL Editor 执行）：
 *   npm run sync:supabase -- --sql   # 生成 supabase/seed.sql
 *
 * 其他：
 *   npm run sync:supabase -- --dry-run
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SNAPSHOT = path.join(ROOT, 'data/snapshot.json');
const MARKET_HISTORY = path.join(ROOT, 'data/market-history.json');
const SQL_OUT = path.join(ROOT, 'supabase/seed.sql');
const DRY_RUN = process.argv.includes('--dry-run');
const SQL_MODE = process.argv.includes('--sql');
const CHECK = process.argv.includes('--check');
const BACKFILL_OFFERS = process.argv.includes('--backfill-offers');
const CHUNK_SIZE = 200;

/** 统一使用北京时间（+08:00）写入数据库，避免默认 UTC 造成的时差。 */
function nowShanghaiIso() {
  const shifted = new Date(Date.now() + 8 * 3600_000);
  return `${shifted.toISOString().slice(0, 19)}+08:00`;
}

function loadEnvFile(file) {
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

loadEnvFile(path.join(ROOT, '.env.local'));
loadEnvFile(path.join(ROOT, '.env'));

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ??
  process.env.SUPABASE_ANON_KEY ??
  process.env.SUPABASE_PUBLISHABLE_KEY;

const CATEGORY_MAP = [
  {
    category: 'gpu-baremetal',
    key: 'gpuBaremetal',
    title: (row) => row.product ?? `${row.gpu} ${row.vramGb}G 整机`,
    price: (row) => row.price,
    unit: () => '月',
  },
  {
    category: 'gpu-hourly',
    key: 'gpuHourly',
    title: (row) => `${row.gpu} ${row.vramGb}G`,
    price: (row) => row.price,
    unit: () => '小时',
  },
  {
    category: 'text-api',
    key: 'textModels',
    title: (row) => row.model,
    price: (row) => row.outputPerM,
    unit: () => '1M tokens（输出）',
  },
  {
    category: 'media-api',
    key: 'mediaModels',
    title: (row) => row.model,
    price: (row) => row.price,
    unit: (row) => (row.unit === 'image' ? '张' : '秒'),
  },
  {
    category: 'plans',
    key: 'plans',
    title: (row) => row.name,
    price: (row) => row.monthly,
    unit: () => '月',
  },
];

function buildRows(snapshot) {
  const now = nowShanghaiIso();
  const providers = snapshot.providers.map((provider) => ({
    id: provider.id,
    name: provider.name,
    short: provider.short ?? null,
    region: provider.region ?? null,
    homepage: provider.homepage ?? null,
    updated_at: now,
  }));

  const offers = [];
  for (const mapping of CATEGORY_MAP) {
    for (const row of snapshot[mapping.key] ?? []) {
      offers.push({
        id: row.id,
        provider_id: row.providerId,
        category: mapping.category,
        title: mapping.title(row),
        price: mapping.price(row) ?? null,
        memory_gb: row.memoryGb ?? null,
        currency: row.currency ?? null,
        unit: mapping.unit(row),
        region: row.region ?? null,
        source_url: row.sourceUrl ?? null,
        payload: row,
        updated_at: now,
      });
    }
  }

  const meta = {
    id: 1,
    version: snapshot.meta.version,
    snapshot_at: snapshot.meta.snapshotAt,
    rates: snapshot.meta.rates,
    note: snapshot.meta.note,
    updated_at: now,
  };

  return { providers, offers, meta };
}

/** 按分类统计快照中的记录数，用于同步日志与 --check 校验。 */
function countByCategory(snapshot) {
  const counts = {};
  for (const mapping of CATEGORY_MAP) {
    counts[mapping.category] = (snapshot[mapping.key] ?? []).length;
  }
  return counts;
}

function chunks(items, size) {
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** 快照所属的北京日期（YYYY-MM-DD）。 */
function snapshotDay(snapshot) {
  const value = typeof snapshot?.meta?.snapshotAt === 'string' ? snapshot.meta.snapshotAt : '';
  const matched = value.match(/^(\d{4}-\d{2}-\d{2})/);
  return matched ? matched[1] : nowShanghaiIso().slice(0, 10);
}

/** 每日原始报价：按 (day, offer_id) 追加，历史行不会被覆盖。 */
function buildOfferDailyRows(snapshot) {
  const day = snapshotDay(snapshot);
  const snapshotAt = snapshot?.meta?.snapshotAt ?? null;
  const rows = [];
  for (const mapping of CATEGORY_MAP) {
    for (const row of snapshot[mapping.key] ?? []) {
      rows.push({
        day,
        offer_id: row.id,
        provider_id: row.providerId ?? null,
        category: mapping.category,
        title: mapping.title(row) ?? null,
        price: mapping.price(row) ?? null,
        memory_gb: row.memoryGb ?? null,
        currency: row.currency ?? null,
        unit: mapping.unit(row) ?? null,
        region: row.region ?? null,
        source_url: row.sourceUrl ?? null,
        payload: row,
        snapshot_at: snapshotAt,
      });
    }
  }
  return rows;
}

/** 每日聚合行情：来自 market-history.json，按 (instrument_key, day) 幂等写入。 */
function buildMarketDailyRows() {
  if (!fs.existsSync(MARKET_HISTORY)) return [];
  const history = JSON.parse(fs.readFileSync(MARKET_HISTORY, 'utf8'));
  const rows = [];
  for (const series of history.series ?? []) {
    for (const bar of series.bars ?? []) {
      rows.push({
        instrument_key: series.key,
        day: bar.date,
        mode: series.mode,
        gpu: series.gpu,
        vram_gb: series.vramGb ?? null,
        currency: series.currency,
        low: bar.low,
        high: bar.high,
        mid: bar.mid ?? null,
        samples: bar.sampleCount ?? 0,
      });
    }
  }
  return rows;
}

/** 历史表写入：表缺失或权限不足时只告警，不阻断主同步。 */
async function upsertHistory(client, table, rows, onConflict, label) {
  if (rows.length === 0) return;
  try {
    for (const part of chunks(rows, CHUNK_SIZE)) {
      const { error } = await client.from(table).upsert(part, { onConflict });
      if (error) throw error;
    }
    console.log(`[OK] ${label}：${rows.length} 条`);
  } catch (error) {
    console.warn(
      `[skip] ${label} 写入失败（表可能尚未创建）：${error.message ?? error}`,
    );
  }
}

/** 读取 Git 中 data/snapshot.json 的历史快照，按从旧到新排序。 */
function readGitSnapshots() {
  try {
    const hashes = execFileSync(
      'git',
      ['log', '--format=%H', '--', 'data/snapshot.json'],
      { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
    )
      .trim()
      .split('\n')
      .filter(Boolean)
      .reverse();

    const snapshots = [];
    for (const hash of hashes) {
      try {
        const raw = execFileSync('git', ['show', `${hash}:data/snapshot.json`], {
          cwd: ROOT,
          encoding: 'utf8',
          maxBuffer: 64 * 1024 * 1024,
        });
        snapshots.push(JSON.parse(raw));
      } catch {
        console.warn(`跳过无法解析的提交 ${hash.slice(0, 7)}`);
      }
    }
    return snapshots;
  } catch {
    console.warn('Git 历史读取失败，跳过历史回填');
    return [];
  }
}


function sqlValue(value) {
  if (value === null || value === undefined) return 'NULL';
  return `'${String(value).replace(/'/g, "''")}'`;
}

function sqlNumber(value) {
  return Number.isFinite(value) ? String(value) : 'NULL';
}

function sqlJson(value) {
  return `${sqlValue(JSON.stringify(value))}::jsonb`;
}

function buildSeedSql(snapshot, { providers, offers, meta }) {
  const nowSql = "(now() at time zone 'Asia/Shanghai')";
  const lines = [];
  lines.push('-- 由 scripts/sync-supabase.mjs --sql 生成，可直接粘贴到 Supabase SQL Editor 执行');
  lines.push(`-- snapshotAt: ${snapshot.meta.snapshotAt}（北京时间）`);
  lines.push('begin;');
  lines.push('');
  lines.push('insert into public.providers (id, name, short, region, homepage, updated_at) values');
  lines.push(
    providers
      .map(
        (row) =>
          `  (${sqlValue(row.id)}, ${sqlValue(row.name)}, ${sqlValue(row.short)}, ${sqlValue(row.region)}, ${sqlValue(row.homepage)}, ${nowSql})`,
      )
      .join(',\n'),
  );
  lines.push(
    `on conflict (id) do update set name = excluded.name, short = excluded.short, region = excluded.region, homepage = excluded.homepage, updated_at = ${nowSql};`,
  );
  lines.push('');
  lines.push(
    'insert into public.offers (id, provider_id, category, title, price, currency, unit, region, source_url, payload, updated_at) values',
  );
  lines.push(
    offers
      .map(
        (row) =>
          `  (${sqlValue(row.id)}, ${sqlValue(row.provider_id)}, ${sqlValue(row.category)}, ${sqlValue(row.title)}, ${sqlNumber(row.price)}, ${sqlValue(row.currency)}, ${sqlValue(row.unit)}, ${sqlValue(row.region)}, ${sqlValue(row.source_url)}, ${sqlJson(row.payload)}, ${nowSql})`,
      )
      .join(',\n'),
  );
  lines.push(
    `on conflict (id) do update set provider_id = excluded.provider_id, category = excluded.category, title = excluded.title, price = excluded.price, currency = excluded.currency, unit = excluded.unit, region = excluded.region, source_url = excluded.source_url, payload = excluded.payload, updated_at = ${nowSql};`,
  );
  lines.push('');
  lines.push(
    'insert into public.snapshot_meta (id, version, snapshot_at, rates, note, updated_at) values',
  );
  lines.push(
    `  (1, ${sqlValue(meta.version)}, ${sqlValue(meta.snapshot_at)}::timestamp, ${sqlJson(meta.rates)}, ${sqlValue(meta.note)}, ${nowSql})`,
  );
  lines.push(
    `on conflict (id) do update set version = excluded.version, snapshot_at = excluded.snapshot_at, rates = excluded.rates, note = excluded.note, updated_at = ${nowSql};`,
  );
  lines.push('');
  lines.push('commit;');
  return `${lines.join('\n')}\n`;
}

async function createSupabaseClient() {
  const { createClient } = await import('@supabase/supabase-js');
  return createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** --check：只读比对数据库与快照的分类条数、快照时间。 */
async function checkDatabase(snapshot) {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    console.error('--check 需要 SUPABASE_URL 与可读 key（publishable / anon / service_role）');
    process.exit(2);
  }

  const expected = countByCategory(snapshot);
  const client = await createSupabaseClient();
  let ok = true;

  console.log('\n[check] 数据库分类条数：');
  for (const mapping of CATEGORY_MAP) {
    const { count, error } = await client
      .from('offers')
      .select('id', { count: 'exact', head: true })
      .eq('category', mapping.category);
    if (error) {
      console.error(`  查询失败 ${mapping.category}：${error.message}`);
      ok = false;
      continue;
    }
    const actual = count ?? 0;
    const want = expected[mapping.category];
    const mark = actual === want ? 'OK' : 'MISMATCH';
    if (actual !== want) ok = false;
    console.log(
      `  ${mark.padEnd(8)} ${mapping.category.padEnd(14)} 数据库 ${actual} / 快照 ${want}`,
    );
  }

  const { count: providerCount, error: providerError } = await client
    .from('providers')
    .select('id', { count: 'exact', head: true });
  if (providerError) {
    console.error(`  查询失败 providers：${providerError.message}`);
    ok = false;
  } else {
    const actual = providerCount ?? 0;
    const want = snapshot.providers.length;
    if (actual !== want) ok = false;
    console.log(
      `  ${(actual === want ? 'OK' : 'MISMATCH').padEnd(8)} ${'providers'.padEnd(14)} 数据库 ${actual} / 快照 ${want}`,
    );
  }

  const { data: metaRows, error: metaError } = await client
    .from('snapshot_meta')
    .select('snapshot_at, updated_at')
    .eq('id', 1);
  if (metaError) {
    console.error(`  查询失败 snapshot_meta：${metaError.message}`);
    ok = false;
  } else if (!metaRows || metaRows.length === 0) {
    console.error('  snapshot_meta 缺少 id=1 记录');
    ok = false;
  } else {
    console.log(
      `  snapshot_meta snapshot_at=${metaRows[0].snapshot_at} updated_at=${metaRows[0].updated_at}`,
    );
  }

  if (ok) {
    console.log('\n[check] 五类数据齐全，条数与快照一致。');
  } else {
    console.error('\n[check] 数据库与快照不一致，请重新执行同步。');
    process.exitCode = 1;
  }
}

async function main() {
  const snapshot = JSON.parse(fs.readFileSync(SNAPSHOT, 'utf8'));
  const data = buildRows(snapshot);
  const { providers, offers, meta } = data;

  console.log(
    `快照 ${snapshot.meta.snapshotAt}：providers ${providers.length}，offers ${offers.length}`,
  );
  console.log('分类条数：', countByCategory(snapshot));

  if (CHECK) {
    await checkDatabase(snapshot);
    return;
  }

  if (DRY_RUN) {
    console.log('[dry-run] 未写库、未生成文件。');
    return;
  }

  if (SQL_MODE) {
    fs.mkdirSync(path.dirname(SQL_OUT), { recursive: true });
    fs.writeFileSync(SQL_OUT, buildSeedSql(snapshot, data), 'utf8');
    console.log(
      `[OK] 已生成 ${path.relative(ROOT, SQL_OUT)}：把内容粘贴到 Supabase SQL Editor 执行即可。`,
    );
    return;
  }

  if (!SUPABASE_URL || !SUPABASE_KEY) {
    console.error(
      '缺少 SUPABASE_URL 或写权限 key。只有 publishable key 时请改用：npm run sync:supabase -- --sql',
    );
    process.exit(2);
  }
  if (SUPABASE_KEY.startsWith('sb_publishable_')) {
    console.error(
      'publishable key 只能读取，不能写入。请改用 secret key，或执行：npm run sync:supabase -- --sql',
    );
    process.exit(2);
  }

  const client = await createSupabaseClient();

  const memoryProbe = await client.from('offers').select('memory_gb').limit(1);
  const hasMemoryColumn = !memoryProbe.error;
  if (!hasMemoryColumn) {
    console.warn(
      '[warn] offers.memory_gb 列不存在，本次仍会写入 payload.memoryGb；' +
        '请执行：alter table public.offers add column if not exists memory_gb integer;',
    );
  }

  const historyMemoryProbe = await client.from('offer_daily').select('memory_gb').limit(1);
  const hasHistoryMemoryColumn = !historyMemoryProbe.error;
  if (!hasHistoryMemoryColumn) {
    console.warn(
      '[warn] offer_daily.memory_gb 列不存在，本次仍会写入 payload.memoryGb；' +
        '请执行：alter table public.offer_daily add column if not exists memory_gb integer;',
    );
  }

  if (BACKFILL_OFFERS) {
    const snapshots = [...readGitSnapshots(), snapshot];
    const deduped = new Map();
    for (const snap of snapshots) {
      for (const row of buildOfferDailyRows(snap)) {
        deduped.set(`${row.day}|${row.offer_id}`, row);
      }
    }
    const rows = [...deduped.values()];
    console.log(
      `Git 历史：${snapshots.length} 个快照 · ${new Set(rows.map((row) => row.day)).size} 个交易日`,
    );
    await upsertHistory(client, 'offer_daily', rows, 'day,offer_id', 'offer_daily（Git 回填）');
    await upsertHistory(
      client,
      'market_daily_bars',
      buildMarketDailyRows(),
      'instrument_key,day',
      'market_daily_bars',
    );
    console.log('\n历史回填完成。');
    return;
  }

  for (const part of chunks(providers, CHUNK_SIZE)) {
    const { error } = await client.from('providers').upsert(part, { onConflict: 'id' });
    if (error) throw new Error(`providers 写入失败：${error.message}`);
  }
  console.log(`[OK] providers：${providers.length} 条`);

  const writeOffers = hasMemoryColumn
    ? offers
    : offers.map(({ memory_gb, ...rest }) => rest);

  for (const part of chunks(writeOffers, CHUNK_SIZE)) {
    const { error } = await client.from('offers').upsert(part, { onConflict: 'id' });
    if (error) throw new Error(`offers 写入失败：${error.message}`);
  }
  console.log(`[OK] offers：${writeOffers.length} 条（${JSON.stringify(countByCategory(snapshot))}）`);

  const { error: metaError } = await client
    .from('snapshot_meta')
    .upsert(meta, { onConflict: 'id' });
  if (metaError) throw new Error(`snapshot_meta 写入失败：${metaError.message}`);
  console.log(`[OK] snapshot_meta：${meta.snapshot_at}（北京时间）`);

  const dailyRows = buildOfferDailyRows(snapshot);
  const writeDailyRows = hasHistoryMemoryColumn
    ? dailyRows
    : dailyRows.map(({ memory_gb, ...rest }) => rest);

  await upsertHistory(
    client,
    'offer_daily',
    writeDailyRows,
    'day,offer_id',
    'offer_daily',
  );
  await upsertHistory(
    client,
    'market_daily_bars',
    buildMarketDailyRows(),
    'instrument_key,day',
    'market_daily_bars',
  );

  console.log('\n同步完成。');
}

main().catch((error) => {
  console.error(error.message ?? error);
  process.exit(1);
});
