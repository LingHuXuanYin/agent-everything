/**
 * 共享格式化工具（src/shared）。
 *
 * 纯函数、无状态，Web 端直接复用；不依赖 DOM 或任何运行时全局。
 */

import type { Currency } from './types';

/**
 * 统一折算：任意币种 → USD → 目标币种。
 * 入参：金额、原币种、目标币种、汇率表（仅用 CNY）。
 * 返回：折算后的数值；不抛异常。
 */
export function convert(
  amount: number,
  from: Currency,
  to: Currency,
  rates: { CNY: number },
): number {
  const usd = from === 'USD' ? amount : amount / rates.CNY;
  return to === 'USD' ? usd : usd * rates.CNY;
}

/**
 * 折算为 USD。
 * 入参：金额、原币种、汇率表。
 * 返回：USD 数值；不抛异常。
 */
export function toUsd(amount: number, from: Currency, rates: { CNY: number }): number {
  return from === 'USD' ? amount : amount / rates.CNY;
}

/** 去掉小数末尾多余的 0，保留有效位数。 */
function trim(value: string): string {
  return value.replace(/\.0+$/, '').replace(/(\.\d*?)0+$/, '$1');
}

/**
 * 按数量级自适应格式化数字。
 * 入参：任意数值。
 * 返回：可读字符串；非有限数返回 `—`。
 */
export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs === 0) return '0';
  if (abs >= 1000) return value.toLocaleString('en-US', { maximumFractionDigits: 0 });
  if (abs >= 100) return trim(value.toFixed(1));
  if (abs >= 10) return trim(value.toFixed(2));
  if (abs >= 1) return trim(value.toFixed(2));
  return trim(value.toFixed(3));
}

/**
 * 折算并格式化为带币种符号的金额。
 * 入参：金额、原币种、目标币种、汇率表。
 * 返回：`$` 或 `¥` 前缀的字符串。
 */
export function formatMoney(
  amount: number,
  from: Currency,
  to: Currency,
  rates: { CNY: number },
): string {
  const value = convert(amount, from, to, rates);
  return `${to === 'USD' ? '$' : '¥'}${formatNumber(value)}`;
}

/**
 * 格式化涨跌幅。
 * 入参：变化比例（0.1 表示 +10%）。
 * 返回：带正负号的百分比字符串。
 */
export function formatPercent(delta: number): string {
  const sign = delta > 0 ? '+' : '';
  return `${sign}${(delta * 100).toFixed(1)}%`;
}

/**
 * 相对时间文案。
 * 入参：ISO 时间字符串。
 * 返回：刚刚 / N 分钟前 / N 小时前 / N 天前，超过 30 天回退为绝对时间；
 * 无法解析时原样返回入参。
 */
export function relativeTime(iso: string): string {
  const time = new Date(iso).getTime();
  if (Number.isNaN(time)) return iso;
  const diff = Date.now() - time;
  if (diff <= 60_000) return '刚刚';
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 60) return `${minutes} 分钟前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} 小时前`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} 天前`;
  return formatDate(iso);
}

/**
 * 按北京时间格式化日期时间。
 * 入参：ISO 时间字符串。
 * 返回：`MM-DD HH:mm`（Asia/Shanghai）；无法解析时原样返回入参。
 */
export function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Shanghai',
  }).format(date);
}

/**
 * 媒体模型计费单位后缀。
 * 入参：`image` 或 `second`。
 * 返回：`/张` 或 `/秒`。
 */
export function unitSuffix(unit: 'image' | 'second'): string {
  return unit === 'image' ? '/张' : '/秒';
}
