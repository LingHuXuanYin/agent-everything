/**
 * 行情静态数据：历史区间与卡参数。
 * 这两份数据目前不在 Supabase，仅在仓库 data/ 下维护；
 * 由 Vite 在构建期内联进前端包，浏览器无需再请求后端。
 */
import history from '../../../../data/market-history.json';
import specs from '../../../../data/gpu-specs.json';
import type { GpuSpecFile, MarketHistoryFile } from '../../../shared/market-types';

export const marketHistory = history as unknown as MarketHistoryFile;
export const gpuSpecs = specs as unknown as GpuSpecFile;
