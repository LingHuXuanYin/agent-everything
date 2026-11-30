import { Link, useSearchParams } from 'react-router-dom';
import type { MarketMode } from '../../../shared/market-types';
import { filterInstruments, summarize } from '../../../features/market/selectors';
import type { MarketSortKey, SortDir } from '../../../features/market/selectors';
import { formatNumber } from '../../../shared/format';
import { Nav } from '../components/Nav';
import { Footer } from '../components/Footer';
import { Sparkline } from '../components/MarketViz';
import { useMarket } from '../lib/useMarket';

const MODES: Array<{ id: MarketMode; label: string }> = [
  { id: 'hourly', label: 'GPU 卡时' },
  { id: 'monthly', label: '整机月租' },
];

const SORTS: Array<{ id: MarketSortKey; label: string }> = [
  { id: 'low', label: '最低价' },
  { id: 'high', label: '最高价' },
  { id: 'range', label: '价差' },
  { id: 'name', label: '卡型' },
];

const UNIT: Record<MarketMode, string> = {
  hourly: '元/卡时',
  monthly: '元/卡·月',
};

export default function MarketPage() {
  const { data, error, loading } = useMarket();
  const [params, setParams] = useSearchParams();

  const mode: MarketMode = params.get('mode') === 'monthly' ? 'monthly' : 'hourly';
  const query = params.get('q') ?? '';
  const sortParam = params.get('sort');
  const sort: MarketSortKey =
    sortParam === 'high' || sortParam === 'range' || sortParam === 'name' ? sortParam : 'low';
  const dir: SortDir = params.get('dir') === 'desc' ? 'desc' : 'asc';

  const patch = (next: Record<string, string | null>) => {
    const copy = new URLSearchParams(params);
    for (const [key, value] of Object.entries(next)) {
      if (value === null || value === '') copy.delete(key);
      else copy.set(key, value);
    }
    setParams(copy, { replace: true });
  };

  const instruments = data?.instruments ?? [];
  const scoped = instruments.filter((instrument) => instrument.mode === mode);
  const summary = summarize(scoped);
  const filtered = filterInstruments(instruments, { mode, query, sort, dir });

  const lastDate = data?.dates[data.dates.length - 1] ?? '—';
  const isLive = data ? data.source !== 'local' : false;

  return (
    <>
      <Nav live={isLive} />
      <main className="market-main">
        <section className="market-hero">
          <div className="container">
            <div className="market-hero-inner">
              <div>
                <p className="eyebrow">
                  <span className="pulse" aria-hidden="true" /> COMPUTE MARKET
                </p>
                <h1>
                  算力<span>行情</span>
                </h1>
                <p className="lede">
                  以卡型为单位，记录每日全渠道的报价区间：最低价到最高价。
                  每个卡型一行，点进去查看各渠道的具体报价。
                </p>
              </div>
              <div className="market-stamp">
                <div>
                  <span>最近交易日</span>
                  <b>{lastDate}</b>
                </div>
                <div>
                  <span>累计交易日</span>
                  <b>{data?.dates.length ?? 0} 天</b>
                </div>
                <div>
                  <span>报价快照</span>
                  <b>{data?.snapshotAt.slice(0, 10) ?? '—'}</b>
                </div>
              </div>
            </div>

            <div className="market-metrics">
              <div className="metric">
                <span>卡型</span>
                <b>{summary.cards}</b>
              </div>
              <div className="metric">
                <span>渠道</span>
                <b>{summary.channels}</b>
              </div>
              <div className="metric">
                <span>报价样本</span>
                <b>{summary.quotes}</b>
              </div>
              <div className="metric">
                <span>覆盖区域</span>
                <b>{summary.regions}</b>
              </div>
              <div className="metric">
                <span>沿用前一日</span>
                <b className="muted">{summary.stale}</b>
              </div>
            </div>
          </div>
        </section>

        <section className="market-content">
          <div className="container">
            <div className="market-toolbar">
              <div className="market-mode" role="tablist" aria-label="计费方式">
                {MODES.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={mode === item.id}
                    className={mode === item.id ? 'is-active' : ''}
                    onClick={() => patch({ mode: item.id === 'hourly' ? null : item.id })}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="search-field">
                <span aria-hidden="true">⌕</span>
                <input
                  type="search"
                  value={query}
                  onChange={(event) => patch({ q: event.target.value })}
                  placeholder="搜索卡型、渠道或区域…"
                  aria-label="搜索行情"
                />
              </div>

              <div className="market-sort" role="group" aria-label="排序方式">
                <span className="sort-label">排序</span>
                {SORTS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={sort === item.id}
                    className={sort === item.id ? 'is-active' : ''}
                    onClick={() =>
                      patch({ sort: item.id === 'low' ? null : item.id, dir: 'asc' })
                    }
                  >
                    {item.label}
                  </button>
                ))}
                <button
                  type="button"
                  className="sort-dir"
                  aria-label={dir === 'asc' ? '升序' : '降序'}
                  title={dir === 'asc' ? '升序' : '降序'}
                  onClick={() => patch({ dir: dir === 'asc' ? 'desc' : 'asc' })}
                >
                  {dir === 'asc' ? '↑' : '↓'}
                </button>
              </div>

              <span className="result-count">
                {filtered.length} / {scoped.length} 个卡型
              </span>
            </div>

            {loading ? (
              <div className="market-state">加载行情中…</div>
            ) : error ? (
              <div className="market-state">
                <p>{error}</p>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => window.location.reload()}
                >
                  重新加载
                </button>
              </div>
            ) : filtered.length === 0 ? (
              <div className="market-state">
                <p>没有匹配的卡型。</p>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => patch({ q: null })}
                >
                  清除搜索
                </button>
              </div>
            ) : (
              <div className="table-wrap market-table-wrap">
                <table className="price-table market-table">
                  <caption className="sr-only">算力行情：每个卡型当日最低价与最高价</caption>
                  <thead>
                    <tr>
                      <th scope="col">卡型</th>
                      <th scope="col" className="num">
                        今日最低
                      </th>
                      <th scope="col" className="num">
                        今日最高
                      </th>
                      <th scope="col" className="num">
                        价差
                      </th>
                      <th scope="col">渠道 / 区域</th>
                      <th scope="col">走势</th>
                      <th scope="col">
                        <span className="sr-only">详情</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((instrument) => {
                      const bars = data?.series[instrument.key] ?? [];
                      const to = `/market/card/${encodeURIComponent(instrument.key)}`;
                      return (
                        <tr key={instrument.key}>
                          <td data-label="卡型">
                            <Link className="market-card-link" to={to}>
                              <span className="cell-strong">{instrument.gpu}</span>
                              <em>{instrument.vramGb} GB</em>
                              {instrument.stale ? (
                                <span className="badge-stale">沿用前一日</span>
                              ) : null}
                            </Link>
                          </td>
                          <td data-label="今日最低" className="num">
                            <span className="num-main">
                              ¥{formatNumber(instrument.low)}
                              <small>{UNIT[instrument.mode]}</small>
                            </span>
                          </td>
                          <td data-label="今日最高" className="num">
                            <span className="num-main">
                              ¥{formatNumber(instrument.high)}
                              <small>{UNIT[instrument.mode]}</small>
                            </span>
                          </td>
                          <td data-label="价差" className="num">
                            <span className="range-gap">
                              ¥{formatNumber(instrument.high - instrument.low)}
                            </span>
                          </td>
                          <td data-label="渠道 / 区域">
                            <span className="cell-sub">
                              {instrument.channelCount} 渠道 · {instrument.regionCount} 区域 ·{' '}
                              {instrument.quoteCount} 条报价
                            </span>
                          </td>
                          <td data-label="走势">
                            <Sparkline bars={bars} />
                          </td>
                          <td className="market-detail-cell">
                            <Link className="src-link src-link-cta" to={to}>
                              详情 →
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <p className="market-note">
              每个卡型一行：最低 / 最高价取当日该卡在全部渠道、全部区域报价中的极值，按单卡摊薄为
              「元 / 卡时」或「元 / 卡·月」。历史自首次回填的交易日起累积，每日刷新后自动追加。
            </p>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
