/**
 * fetch 实现的 HTTP 客户端（src/backend）。
 *
 * 把 Node 原生 fetch 注入到 features 的 HttpClient 接口，
 * features 层因此不直接依赖运行时全局。
 */

import type { HttpClient } from '../features/snapshot/reader.js';

/**
 * 创建基于全局 fetch 的客户端。
 * 入参：默认超时毫秒（60000）。
 * 返回：HttpClient 实现；非 2xx 或网络错误时抛异常，由调用方兜底。
 */
export function createFetchHttpClient(defaultTimeoutMs = 60_000): HttpClient {
  return {
    async getJson<T>(
      url: string,
      headers: Record<string, string>,
      timeoutMs = defaultTimeoutMs,
    ): Promise<T> {
      const response = await fetch(url, {
        headers,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${url}`);
      }
      return (await response.json()) as T;
    },
  };
}
