import raw from '../../../../data/snapshot.json';
import type { Snapshot } from '../../../shared/types';

/**
 * 内置快照：与后端共用仓库根目录的 data/snapshot.json。
 * 当 /api 不可用时（静态托管 / 预览环境），站点仍可完整展示。
 * 入参：无（构建期由 Vite 内联 JSON）。
 * 返回：Snapshot 常量与按 id 索引的供应商表。
 */
export const snapshot = raw as unknown as Snapshot;

export const providerIndex = new Map(
  snapshot.providers.map((provider) => [provider.id, provider]),
);
