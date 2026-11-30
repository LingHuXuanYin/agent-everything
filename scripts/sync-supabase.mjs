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
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SNAPSHOT = path.join(ROOT, 'data/snapshot.json');
const SQL_OUT = path.join(ROOT, 'supabase/seed.sql');
const DRY_RUN = process.argv.includes('--dry-run');
const SQL_MODE = process.argv.includes('--sql');
const CHUNK_SIZE = 200;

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
  const providers = snapshot.providers.map((provider) => ({
    id: provider.id,
    name: provider.name,
    short: provider.short ?? null,
    region: provider.region ?? null,
    homepage: provider.homepage ?? null,
    updated_at: new Date().toISOString(),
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
        currency: row.currency ?? null,
        unit: mapping.unit(row),
        region: row.region ?? null,
        source_url: row.sourceUrl ?? null,
        payload: row,
        updated_at: new Date().toISOString(),
      });
    }
  }

  const meta = {
    id: 1,
    version: snapshot.meta.version,
    snapshot_at: snapshot.meta.snapshotAt,
    rates: snapshot.meta.rates,
    note: snapshot.meta.note,
    updated_at: new Date().toISOString(),
  };

  return { providers, offers, meta };
}

function chunks(items, size) {
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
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
  const lines = [];
  lines.push('-- 由 scripts/sync-supabase.mjs --sql 生成，可直接粘贴到 Supabase SQL Editor 执行');
  lines.push(`-- snapshotAt: ${snapshot.meta.snapshotAt}`);
  lines.push('begin;');
  lines.push('');
  lines.push('insert into public.providers (id, name, short, region, homepage, updated_at) values');
  lines.push(
    providers
      .map(
        (row) =>
          `  (${sqlValue(row.id)}, ${sqlValue(row.name)}, ${sqlValue(row.short)}, ${sqlValue(row.region)}, ${sqlValue(row.homepage)}, now())`,
      )
      .join(',\n'),
  );
  lines.push(
    'on conflict (id) do update set name = excluded.name, short = excluded.short, region = excluded.region, homepage = excluded.homepage, updated_at = now();',
  );
  lines.push('');
  lines.push(
    'insert into public.offers (id, provider_id, category, title, price, currency, unit, region, source_url, payload, updated_at) values',
  );
  lines.push(
    offers
      .map(
        (row) =>
          `  (${sqlValue(row.id)}, ${sqlValue(row.provider_id)}, ${sqlValue(row.category)}, ${sqlValue(row.title)}, ${sqlNumber(row.price)}, ${sqlValue(row.currency)}, ${sqlValue(row.unit)}, ${sqlValue(row.region)}, ${sqlValue(row.source_url)}, ${sqlJson(row.payload)}, now())`,
      )
      .join(',\n'),
  );
  lines.push(
    'on conflict (id) do update set provider_id = excluded.provider_id, category = excluded.category, title = excluded.title, price = excluded.price, currency = excluded.currency, unit = excluded.unit, region = excluded.region, source_url = excluded.source_url, payload = excluded.payload, updated_at = now();',
  );
  lines.push('');
  lines.push(
    'insert into public.snapshot_meta (id, version, snapshot_at, rates, note, updated_at) values',
  );
  lines.push(
    `  (1, ${sqlValue(meta.version)}, ${sqlValue(meta.snapshot_at)}::timestamptz, ${sqlJson(meta.rates)}, ${sqlValue(meta.note)}, now())`,
  );
  lines.push(
    'on conflict (id) do update set version = excluded.version, snapshot_at = excluded.snapshot_at, rates = excluded.rates, note = excluded.note, updated_at = now();',
  );
  lines.push('');
  lines.push('commit;');
  return `${lines.join('\n')}\n`;
}

async function main() {
  const snapshot = JSON.parse(fs.readFileSync(SNAPSHOT, 'utf8'));
  const data = buildRows(snapshot);
  const { providers, offers, meta } = data;

  console.log(
    `快照 ${snapshot.meta.snapshotAt}：providers ${providers.length}，offers ${offers.length}`,
  );

  if (DRY_RUN) {
    const byCategory = offers.reduce((acc, offer) => {
      acc[offer.category] = (acc[offer.category] ?? 0) + 1;
      return acc;
    }, {});
    console.log('[dry-run] 分类条数：', byCategory);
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

  const { createClient } = await import('@supabase/supabase-js');
  const client = createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  for (const part of chunks(providers, CHUNK_SIZE)) {
    const { error } = await client.from('providers').upsert(part, { onConflict: 'id' });
    if (error) throw new Error(`providers 写入失败：${error.message}`);
  }
  console.log(`[OK] providers：${providers.length} 条`);

  for (const part of chunks(offers, CHUNK_SIZE)) {
    const { error } = await client.from('offers').upsert(part, { onConflict: 'id' });
    if (error) throw new Error(`offers 写入失败：${error.message}`);
  }
  console.log(`[OK] offers：${offers.length} 条`);

  const { error: metaError } = await client
    .from('snapshot_meta')
    .upsert(meta, { onConflict: 'id' });
  if (metaError) throw new Error(`snapshot_meta 写入失败：${metaError.message}`);
  console.log(`[OK] snapshot_meta：${meta.snapshot_at}`);

  console.log('\n同步完成。');
}

main().catch((error) => {
  console.error(error.message ?? error);
  process.exit(1);
});
