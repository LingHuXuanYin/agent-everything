import { Link, useSearchParams } from 'react-router-dom';
import type { MarketInstrument, MarketMode } from '../../../shared/market-types';
import {
  filterInstruments,
  groupByGpu,
  providerOptions,
  summarize,
} from '../../../features/market/selectors';
import type { MarketSortKey, SortDir } from '../../../features/market/selectors';
import { formatNumber, formatPercent } from '../../../shared/format';
import { Nav } from '../components/Nav';
import { Footer } from '../components/Footer';
import { Sparkline } from '../components/MarketViz';
import { useMarket } from '../lib/useMarket';

const MODES: Array<{ id: MarketMode; label: string }> = [
  { id: 'hourly', label: 'GPU 卡时' },
  { id: 'monthly', label: '整机月租' },
];

const SORTS: Array<{ id: MarketSortKey; label: string }> = [
  { id: 'price', label: '价格' },
  { id: 'change', label: '涨跌' },
  { id: 'name', label: '卡型' },
];

const UNIT: Record<MarketMode, string> = {
  hourly: '/卡时',
  monthly: '/卡·月',
};

function toneOf(change: number | null): string {
  if (change === null || change === 0) return 'is-flat';
  return change > 0 ? 'is-up' : 'is-down';
}

function changeText(change: number | null): string {
  if (change === null) return '—';
  return formatPercent(change);
}

function MarketMeta({ instrument }: { instrument: MarketInstrument }) {
  return (
    <span className="mkt-meta">
      {instrument.regionCount} 区域 · {instrument.quoteCount} 条报价
      {instrument.stale ? <em className="badge-stale">沿用前收</em> : null}
    </span>
  );
}

export default function MarketPage() {
  const { data, error, loading } = useMarket();
  const [params, setParams] = useSearchParams();

  const mode: MarketMode = params.get('mode') === 'monthly' ? 'monthly' : 'hourly';
  const query = params.get('q') ?? '';
  const providerId = params.get('provider') ?? 'all';
  const sortParam = params.get('sort');
  const sort: MarketSortKey =
    sortParam === 'change' || sortParam === 'name' ? sortParam : 'price';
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
  const providers = providerOptions(scoped);
  const filtered = filterInstruments(instruments, { mode, query, providerId, sort, dir });
  const groups = groupByGpu(filtered);

  const openParam = params.get('open');
  const defaultOpen = new Set(groups.slice(0, 3).map((group) => group.gpu));
  const openSet =
    openParam === null
      ? defaultOpen
      : new Set(
          openParam
            .split('|')
            .filter((value) => value !== '' && value !== 'none')
            .map((value) => decodeURIComponent(value)),
        );

  const toggleGroup = (gpu: string) => {
    const next = new Set(openSet);
    if (next.has(gpu)) next.delete(gpu);
    else next.add(gpu);
    patch({
      open: [...next].map((value) => encodeURIComponent(value)).join('|') || 'none',
    });
  };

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
                  按「卡型 × 渠道 × 计费方式」追踪算力单价。每日一个收盘价，
                  收盘价取当日各区域最后报价的中位数，红涨绿跌。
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
                <span>标的</span>
                <b>{summary.total}</b>
              </div>
              <div className="metric">
                <span>渠道</span>
                <b>{summary.providers}</b>
              </div>
              <div className="metric">
                <span>上涨</span>
                <b className="is-up">{summary.up}</b>
              </div>
              <div className="metric">
                <span>下跌</span>
                <b className="is-down">{summary.down}</b>
              </div>
              <div className="metric">
                <span>平盘</span>
                <b>{summary.flat}</b>
              </div>
              <div className="metric">
                <span>沿用前收</span>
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
                    onClick={() => patch({ mode: item.id === 'hourly' ? null : item.id, open: null })}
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

              <label className="select-field">
                <span className="sr-only">渠道</span>
                <select
                  value={providerId}
                  onChange={(event) =>
                    patch({
                      provider: event.target.value === 'all' ? null : event.target.value,
                    })
                  }
                >
                  <option value="all">全部渠道</option>
                  {providers.map((provider) => (
                    <option key={provider.id} value={provider.id}>
                      {provider.name}
                    </option>
                  ))}
                </select>
              </label>

              <div className="market-sort" role="group" aria-label="排序方式">
                <span className="sort-label">排序</span>
                {SORTS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={sort === item.id}
                    className={sort === item.id ? 'is-active' : ''}
                    onClick={() =>
                      patch({ sort: item.id === 'price' ? null : item.id, dir: item.id === 'change' ? 'desc' : 'asc', open: null })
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
                {filtered.length} / {scoped.length} 个标的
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
            ) : groups.length === 0 ? (
              <div className="market-state">
                <p>没有匹配的标的。</p>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => patch({ q: null, provider: null })}
                >
                  清除筛选
                </button>
              </div>
            ) : (
              <div className="market-groups">
                {groups.map((group) => {
                  const open = openSet.has(group.gpu);
                  return (
                    <section className="market-group" key={group.gpu}>
                      <button
                        type="button"
                        className={`market-group-head${open ? ' is-open' : ''}`}
                        aria-expanded={open}
                        onClick={() => toggleGroup(group.gpu)}
                      >
                        <span className="mg-chevron" aria-hidden="true">
                          ›
                        </span>
                        <span className="mg-name">
                          {group.gpu}
                          <em>{group.vramGb} GB</em>
                        </span>
                        <span className="mg-channels">{group.channelCount} 个渠道</span>
                        <span className="mg-range">
                          ¥{formatNumber(group.minPrice)}
                          {group.minPrice !== group.maxPrice
                            ? ` – ¥${formatNumber(group.maxPrice)}`
                            : ''}
                          <small>{UNIT[mode]}</small>
                        </span>
                        <span className={`mg-change ${toneOf(group.avgChange)}`}>
                          {changeText(group.avgChange)}
                        </span>
                      </button>

                      {open ? (
                        <div className="market-rows">
                          {group.instruments.map((instrument) => {
                            const bars = data?.series[instrument.key] ?? [];
                            return (
                              <Link
                                className="market-row"
                                key={instrument.key}
                                to={`/market/card/${encodeURIComponent(instrument.key)}`}
                              >
                                <span className="mr-provider">{instrument.providerShort}</span>
                                <MarketMeta instrument={instrument} />
                                <span className="mr-price">
                                  ¥{formatNumber(instrument.price)}
                                  <small>{UNIT[instrument.mode]}</small>
                                </span>
                                <span className={`mr-change ${toneOf(instrument.changePct)}`}>
                                  {changeText(instrument.changePct)}
                                </span>
                                <span className="mr-spark">
                                  <Sparkline bars={bars} />
                                </span>
                                <span className="mr-go" aria-hidden="true">
                                  →
                                </span>
                              </Link>
                            );
                          })}
                        </div>
                      ) : null}
                    </section>
                  );
                })}
              </div>
            )}

            <p className="market-note">
              价格为公开报价的归一化结果：卡时按「元 / 卡时」、整机按「元 / 卡·月」摊薄，
              实际以官方页面为准。历史自首次回填的交易日起累积，每日刷新后自动追加。
            </p>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
