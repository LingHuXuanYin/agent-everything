import { Link, useParams, useSearchParams } from 'react-router-dom';
import type { MarketMode } from '../../../shared/market-types';
import { sliceBars } from '../../../features/market/candle';
import { formatNumber, formatPercent } from '../../../shared/format';
import { AvailabilityTag } from '../components/Bits';
import { Nav } from '../components/Nav';
import { Footer } from '../components/Footer';
import { Candlestick } from '../components/MarketViz';
import { useMarket } from '../lib/useMarket';

const RANGES = [
  { days: 30, label: '30 日' },
  { days: 90, label: '90 日' },
  { days: 180, label: '180 日' },
  { days: 0, label: '全部' },
];

const MODE_LABEL: Record<MarketMode, string> = {
  hourly: 'GPU 卡时',
  monthly: '整机月租',
};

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

export default function MarketCardPage() {
  const { key = '' } = useParams();
  const { data, error, loading } = useMarket();
  const [params, setParams] = useSearchParams();

  const rawDays = Number(params.get('days') ?? '90');
  const days = RANGES.some((range) => range.days === rawDays) ? rawDays : 90;

  const instrument = data?.instruments.find((item) => item.key === key) ?? null;
  const bars = (data?.series[key] ?? []).slice();
  const visible = sliceBars(bars, days);
  const latest = bars[bars.length - 1];

  return (
    <>
      <Nav live={data ? data.source !== 'local' : false} />
      <main className="market-main detail-main">
        {loading ? (
          <div className="container market-state">加载行情中…</div>
        ) : error ? (
          <div className="container market-state">
            <p>{error}</p>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => window.location.reload()}
            >
              重新加载
            </button>
          </div>
        ) : !instrument || !latest ? (
          <div className="container market-state">
            <p>未找到该标的，可能已从最新快照中移除。</p>
            <Link className="btn btn-ghost btn-sm" to="/market">
              返回行情列表
            </Link>
          </div>
        ) : (
          <>
            <section className="detail-hero">
              <div className="container">
                <Link className="back-link" to="/market">
                  ← 返回行情
                </Link>

                <div className="detail-head">
                  <div className="detail-title">
                    <p className="eyebrow">
                      <span className="pulse" aria-hidden="true" />
                      {MODE_LABEL[instrument.mode]} · {instrument.providerName}
                    </p>
                    <h1>{instrument.gpu}</h1>
                    <p className="detail-sub">
                      {instrument.vramGb} GB · {instrument.gpuCount} 卡 · {instrument.regionCount}{' '}
                      个区域 · {instrument.quoteCount} 条报价
                      {instrument.stale ? <em className="badge-stale">沿用前收</em> : null}
                    </p>
                  </div>
                  <div className="detail-quote">
                    <strong>¥{formatNumber(instrument.price)}</strong>
                    <small>{UNIT[instrument.mode]}</small>
                    <span className={`detail-change ${toneOf(instrument.changePct)}`}>
                      {changeText(instrument.changePct)}
                    </span>
                    <span className="detail-date">{latest.date} 收盘</span>
                  </div>
                </div>

                <div className="detail-stats">
                  <div className="dstat">
                    <span>开盘</span>
                    <b>{formatNumber(latest.open)}</b>
                  </div>
                  <div className="dstat">
                    <span>最高</span>
                    <b className="is-up">{formatNumber(latest.high)}</b>
                  </div>
                  <div className="dstat">
                    <span>最低</span>
                    <b className="is-down">{formatNumber(latest.low)}</b>
                  </div>
                  <div className="dstat">
                    <span>收盘</span>
                    <b>{formatNumber(latest.close)}</b>
                  </div>
                  <div className="dstat">
                    <span>均价</span>
                    <b>{formatNumber(latest.avg)}</b>
                  </div>
                  <div className="dstat">
                    <span>日报价样本</span>
                    <b>{latest.sampleCount}</b>
                  </div>
                  <div className="dstat">
                    <span>覆盖区域</span>
                    <b>{latest.regionCount}</b>
                  </div>
                </div>
              </div>
            </section>

            <section className="detail-body">
              <div className="container detail-grid">
                <div className="detail-panel chart-panel">
                  <div className="panel-head">
                    <div>
                      <h2>日 K 线</h2>
                      <p className="panel-sub">收盘价 = 当日各区域最后报价的中位数</p>
                    </div>
                    <div className="range-toggle" role="group" aria-label="时间区间">
                      {RANGES.map((range) => (
                        <button
                          key={range.days}
                          type="button"
                          aria-pressed={days === range.days}
                          className={days === range.days ? 'is-active' : ''}
                          onClick={() =>
                            setParams(
                              (current) => {
                                const next = new URLSearchParams(current);
                                if (range.days === 90) next.delete('days');
                                else next.set('days', String(range.days));
                                return next;
                              },
                              { replace: true },
                            )
                          }
                        >
                          {range.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <Candlestick bars={visible} />

                  {bars.length < 2 ? (
                    <p className="chart-note">
                      历史自 {bars[0]?.date ?? latest.date} 起累积，目前只有 1 个交易日；
                      每日刷新后会自动追加新的 K 线。
                    </p>
                  ) : null}
                </div>

                <aside className="detail-side">
                  <div className="side-card">
                    <h3>标的速览</h3>
                    <dl>
                      <div>
                        <dt>计费方式</dt>
                        <dd>{MODE_LABEL[instrument.mode]}</dd>
                      </div>
                      <div>
                        <dt>渠道</dt>
                        <dd>{instrument.providerName}</dd>
                      </div>
                      <div>
                        <dt>卡型</dt>
                        <dd>{instrument.gpu}</dd>
                      </div>
                      <div>
                        <dt>显存</dt>
                        <dd>{instrument.vramGb} GB</dd>
                      </div>
                      <div>
                        <dt>覆盖区域</dt>
                        <dd>{instrument.regions.join('、') || '—'}</dd>
                      </div>
                      <div>
                        <dt>历史交易日</dt>
                        <dd>{bars.length} 天</dd>
                      </div>
                    </dl>
                  </div>

                  <div className="side-card">
                    <h3>数据口径</h3>
                    <p>
                      日 K 的 open 取前一日收盘，close 取当日各区域最后报价的中位数，
                      high / low 取当日全部报价的最高 / 最低。无当日报价时沿用前收并标记「沿用前收」。
                    </p>
                    <p>
                      价格统一折算为 CNY：卡时按「元 / 卡时」，整机按整机月租摊薄为「元 / 卡·月」。
                    </p>
                  </div>
                </aside>
              </div>

              <div className="container">
                <div className="detail-panel">
                  <div className="panel-head">
                    <div>
                      <h2>当前区域报价</h2>
                      <p className="panel-sub">
                        {latest.date} 快照 · {instrument.quoteCount} 条原始报价
                      </p>
                    </div>
                    <span className={`badge-mode ${toneOf(instrument.changePct)}`}>
                      {changeText(instrument.changePct)}
                    </span>
                  </div>

                  {instrument.quotes.length === 0 ? (
                    <div className="market-state">
                      今日无该标的报价，价格沿用前收。
                    </div>
                  ) : (
                    <div className="table-wrap">
                      <table className="price-table quote-table">
                        <thead>
                          <tr>
                            <th scope="col">区域</th>
                            <th scope="col">规格</th>
                            <th scope="col" className="num">
                              原始报价
                            </th>
                            <th scope="col" className="num">
                              折合单价
                            </th>
                            <th scope="col">状态</th>
                            <th scope="col">来源</th>
                          </tr>
                        </thead>
                        <tbody>
                          {[...instrument.quotes]
                            .sort((a, b) => a.unitPrice - b.unitPrice)
                            .map((quote) => (
                              <tr key={quote.id}>
                                <td data-label="区域" className="mono">
                                  {quote.region}
                                </td>
                                <td data-label="规格">
                                  <span className="cell-sub">
                                    {quote.vramGb} GB · {quote.gpuCount} 卡 · {quote.minTerm}
                                  </span>
                                </td>
                                <td data-label="原始报价" className="num">
                                  <span className="num-main">
                                    ¥{formatNumber(quote.price)}
                                    <small>{instrument.mode === 'hourly' ? '/时' : '/月'}</small>
                                  </span>
                                </td>
                                <td data-label="折合单价" className="num">
                                  <span className="num-main">
                                    ¥{formatNumber(quote.unitPrice)}
                                    <small>{UNIT[instrument.mode]}</small>
                                  </span>
                                </td>
                                <td data-label="状态">
                                  <AvailabilityTag value={quote.availability} />
                                </td>
                                <td data-label="来源">
                                  <a
                                    className="src-link"
                                    href={quote.sourceUrl}
                                    target="_blank"
                                    rel="noreferrer noopener"
                                    aria-label="查看官方报价来源"
                                  >
                                    ↗
                                  </a>
                                </td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </section>
          </>
        )}
      </main>
      <Footer />
    </>
  );
}
