/**
 * 共享常量（src/shared）。
 *
 * 分类键与 Snapshot 字段的映射只维护一处，避免前后端各写一份导致错位。
 */

import type { Category, Snapshot } from './types';

/** API category → Snapshot 字段名。 */
export const CATEGORY_KEYS = {
  'gpu-baremetal': 'gpuBaremetal',
  'gpu-hourly': 'gpuHourly',
  'text-api': 'textModels',
  'media-api': 'mediaModels',
  plans: 'plans',
} as const satisfies Record<Category, keyof Snapshot>;

/** Snapshot 中承载报价数组的字段名。 */
export type SnapshotListKey = (typeof CATEGORY_KEYS)[Category];

/** 判断任意输入是否为合法分类（用于 API 入参校验）。 */
export function isCategory(value: unknown): value is Category {
  return typeof value === 'string' && value in CATEGORY_KEYS;
}
