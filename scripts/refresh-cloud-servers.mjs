#!/usr/bin/env node
/**
 * 抓取 MofCloud 的阿里云 / 华为云整机报价。
 *
 * 页面：https://mofcloud.com/tools/servers/{AlibabaCloud,HuaweiCloud}
 * 只保留带 GPU 的实例；价格取页面上的 "From /mo"（按需月价，USD）。
 * 实例内存（GiB）来自列表页，单卡显存（GB）来自实例详情页。
 *
 * 用法：
 *   node scripts/refresh-cloud-servers.mjs --dry-run
 *   node scripts/refresh-cloud-servers.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SNAPSHOT = path.join(ROOT, 'data/snapshot.json');
const UA = 'Mozilla/5.0 (compatible; agent-everything-bot/1.0)';
const dryRun = process.argv.includes('--dry-run');
const CONCURRENCY = 8;

const CLOUDS = [
  {
    providerId: 'aliyun',
    name: '阿里云（mofcloud）',
    page: 'https://mofcloud.com/tools/servers/AlibabaCloud',
    min: 20,
  },
  {
    providerId: 'huawei',
    name: '华为云（mofcloud）',
    page: 'https://mofcloud.com/tools/servers/HuaweiCloud',
    min: 20,
  },
];

function nowShanghai() {
  const shifted = new Date(Date.now() + 8 * 3600_000);
  return `${shifted.toISOString().slice(0, 19)}+08:00`;
}

function plain(value) {
  return value
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function numberText(value) {
  const parsed = Number(String(value).replace(/,/g, ''));
  return Number.isFinite(parsed) ? parsed : 0;
}

async function fetchText(url, attempt = 0) {
  try {
    const res = await fetch(url, {
      headers: { 'user-agent': UA, accept: 'text/html' },
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`${url} 返回 ${res.status}`);
    return await res.text();
  } catch (error) {
    if (attempt < 2) {
      await new Promise((resolve) => setTimeout(resolve, 800 * (attempt + 1)));
      return fetchText(url, attempt + 1);
    }
    throw error;
  }
}

/** 从列表页解析出所有带 GPU 的整机实例。 */
function parseList(html, page) {
  const rows = [];
  for (const table of html.matchAll(/<table[^>]*>(.*?)<\/table>/gs)) {
    const trs = [...table[1].matchAll(/<tr[^>]*>(.*?)<\/tr>/gs)].map((m) => m[1]);
    if (trs.length < 2) continue;
    const header = [...trs[0].matchAll(/<t[dh][^>]*>(.*?)<\/t[dh]>/gs)].map((m) => plain(m[1]));
    const gpuIndex = header.indexOf('GPU');
    const instanceIndex = header.indexOf('Instance');
    const memoryIndex = header.indexOf('Memory');
    const priceIndex = header.findIndex((cell) => cell.includes('From'));
    if (gpuIndex < 0 || instanceIndex < 0 || priceIndex < 0) continue;

    for (const tr of trs.slice(1)) {
      const cells = [...tr.matchAll(/<t[dh][^>]*>(.*?)<\/t[dh]>/gs)].map((m) => m[1]);
      if (cells.length <= priceIndex) continue;
      const gpuCell = plain(cells[gpuIndex]);
      const matched = gpuCell.match(/^(.+?)\s*[×x]\s*(\d+)/i);
      if (!matched) continue;

      const instance = plain(cells[instanceIndex]);
      const memory = plain(cells[memoryIndex] ?? '');
      const price = plain(cells[priceIndex] ?? '');
      const href = cells[instanceIndex].match(/href="([^"]+)"/)?.[1];
      const detailUrl = href
        ? new URL(href, 'https://mofcloud.com').toString()
        : null;

      rows.push({
        instance,
        gpu: matched[1].trim(),
        gpuCount: Number(matched[2]),
        memoryGb: Math.round(
          numberText(memory.match(/([\d.]+)\s*GiB/i)?.[1] ?? 0),
        ),
        price: numberText(price.match(/\$([\d,]+)/)?.[1] ?? 0),
        detailUrl,
        page,
      });
    }
  }
  return rows;
}

/** 详情页不可用时的显存兜底（GB），仅覆盖常见型号。 */
const VRAM_FALLBACK = {
  A10: 24,
  A30: 24,
  A100: 40,
  A800: 80,
  H20: 96,
  H100: 80,
  H800: 80,
  L20: 48,
  P4: 8,
  P100: 16,
  T4: 16,
  V100: 16,
  'Quadro RTX5000': 16,
  'RTX 5880 Ada': 48,
  'Ascend 310': 8,
  'Ascend 910B': 64,
};

/** 实例详情页里读取单卡显存（GB）；失败时用型号兜底。 */
async function readVram(detailUrl, gpu) {
  if (!detailUrl) return VRAM_FALLBACK[gpu] ?? 0;
  try {
    const html = await fetchText(detailUrl);
    const description = html.match(/<meta name="description" content="([^"]*)"/i)?.[1] ?? '';
    const text = description || plain(html);
    const matched = text.match(/[×x]\s*\d+\s*·\s*(\d+)\s*GB/i);
    return matched ? Number(matched[1]) : VRAM_FALLBACK[gpu] ?? 0;
  } catch (error) {
    console.warn(`[warn] 读取显存失败 ${detailUrl}：${error.message}`);
    return VRAM_FALLBACK[gpu] ?? 0;
  }
}

/** 限制并发地执行异步任务，保持结果顺序。 */
async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  async function run() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return results;
}

function offerId(providerId, instance) {
  // 保留已有阿里云记录的 id，避免数据库里多出一条重复的旧记录。
  if (providerId === 'aliyun' && instance === 'ecs.ebmgn8is.32xlarge') {
    return 'bm-aliyun-ebmgn8is';
  }
  return `bm-${providerId}-${instance}`;
}

async function main() {
  const snapshot = JSON.parse(fs.readFileSync(SNAPSHOT, 'utf8'));
  const fetched = [];

  for (const cloud of CLOUDS) {
    const html = await fetchText(cloud.page);
    const parsed = parseList(html, cloud.page);
    if (parsed.length < cloud.min) {
      throw new Error(`${cloud.name} 仅解析到 ${parsed.length} 条 GPU 实例，低于阈值 ${cloud.min}`);
    }

    const unique = new Map(parsed.map((row) => [row.instance, row]));
    const rows = [...unique.values()];
    const vrams = await mapLimit(rows, CONCURRENCY, (row) =>
      readVram(row.detailUrl, row.gpu),
    );

    const offers = rows
      .map((row, index) => ({ ...row, vramGb: vrams[index] }))
      .filter((row) => row.price > 0 && row.vramGb > 0)
      .map((row) => ({
        id: offerId(cloud.providerId, row.instance),
        providerId: cloud.providerId,
        product: row.instance,
        gpu: row.gpu,
        gpuCount: row.gpuCount,
        vramGb: row.vramGb,
        memoryGb: row.memoryGb,
        price: row.price,
        currency: 'USD',
        region: '多地域',
        minTerm: '包年包月',
        availability: 'available',
        sourceUrl: cloud.page,
      }));

    console.log(
      `[抓取] ${cloud.name}：${parsed.length} 行 → ${offers.length} 条带显存的 GPU 实例`,
    );
    fetched.push({ cloud, offers });
  }

  for (const { cloud, offers } of fetched) {
    snapshot.gpuBaremetal = [
      ...snapshot.gpuBaremetal.filter((row) => row.providerId !== cloud.providerId),
      ...offers,
    ];
    const provider = snapshot.providers.find((item) => item.id === cloud.providerId);
    const patch = {
      id: cloud.providerId,
      name: cloud.name,
      short: cloud.name,
      region: 'CN',
      homepage: cloud.page,
    };
    if (provider) Object.assign(provider, patch);
    else snapshot.providers.push(patch);
  }

  if (dryRun) {
    for (const { cloud, offers } of fetched) {
      console.log(`\n${cloud.name} 前 5 条：`);
      for (const row of offers.slice(0, 5)) {
        console.log(
          `  ${row.product.padEnd(32)} ${row.gpu} ×${row.gpuCount} · ${row.vramGb}G · 内存 ${row.memoryGb}G · $${row.price}/mo`,
        );
      }
    }
    console.log('\n[dry-run] 未写入文件。');
    return;
  }

  snapshot.meta.snapshotAt = nowShanghai();
  const tmp = `${SNAPSHOT}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8');
  fs.renameSync(tmp, SNAPSHOT);

  const total = ['gpuBaremetal', 'gpuHourly', 'textModels', 'mediaModels', 'plans']
    .reduce((sum, key) => sum + snapshot[key].length, 0);
  console.log(
    `\n已写入 ${path.relative(ROOT, SNAPSHOT)}：裸金属 ${snapshot.gpuBaremetal.length} 条，共 ${total} 条，快照时间 ${snapshot.meta.snapshotAt}`,
  );
}

main().catch((error) => {
  console.error(error.message ?? error);
  process.exit(1);
});
