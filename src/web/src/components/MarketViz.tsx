import { useState } from 'react';
import type { MarketBar } from '../../../shared/market-types';
import { formatNumber, formatPercent } from '../../../shared/format';

const W = 960;
const H = 380;
const PAD = { top: 20, right: 18, bottom: 30, left: 72 };

/** 红涨绿跌的色调类名。 */
function toneOf(change: number | null): string {
  if (change === null || change === 0) return 'is-flat';
  return change > 0 ? 'is-up' : 'is-down';
}

function changeText(change: number | null): string {
  if (change === null) return '—';
  return formatPercent(change);
}

/** 迷你收盘价走势。 */
export function Sparkline({
  bars,
  width = 96,
  height = 30,
}: {
  bars: MarketBar[];
  width?: number;
  height?: number;
}) {
  if (bars.length === 0) return <span className="spark-empty">—</span>;

  const closes = bars.slice(-20).map((bar) => bar.close);
  const min = Math.min(...closes);
  const max = Math.max(...closes);
  const span = max - min || 1;
  const points = closes.map((value, index) => {
    const x = closes.length === 1 ? width / 2 : (index / (closes.length - 1)) * width;
    const y = height - 2 - ((value - min) / span) * (height - 4);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const up = closes[closes.length - 1] >= closes[0];

  return (
    <svg
      className={`spark ${up ? 'is-up' : 'is-down'}`}
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label="最近收盘价走势"
    >
      {closes.length === 1 ? (
        <circle cx={width / 2} cy={height / 2} r={2.4} fill="currentColor" />
      ) : (
        <polyline
          points={points.join(' ')}
          fill="none"
          stroke="currentColor"
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}

/**
 * 日 K 线图（自绘 SVG，不依赖图表库）。
 * 入参：升序日 K；hover 时在顶部读数条显示该日 OHLC。
 */
export function Candlestick({ bars }: { bars: MarketBar[] }) {
  const [hover, setHover] = useState<number | null>(null);

  if (bars.length === 0) {
    return <div className="chart-empty">暂无 K 线数据</div>;
  }

  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;

  let min = Math.min(...bars.map((bar) => bar.low));
  let max = Math.max(...bars.map((bar) => bar.high));
  if (max === min) {
    const pad = Math.abs(max) * 0.04 || 1;
    max += pad;
    min -= pad;
  } else {
    const pad = (max - min) * 0.08;
    max += pad;
    min -= pad;
  }

  const slot = plotW / bars.length;
  const bodyW = Math.max(2, Math.min(16, slot * 0.62));
  const xOf = (index: number) => PAD.left + (index + 0.5) * slot;
  const yOf = (value: number) => PAD.top + (1 - (value - min) / (max - min)) * plotH;

  const ticks = Array.from({ length: 5 }, (_, index) => min + ((max - min) * index) / 4);
  const labelStep = Math.max(1, Math.ceil(bars.length / 6));
  const labelIndexes = bars
    .map((_, index) => index)
    .filter((index) => index % labelStep === 0 || index === bars.length - 1);

  const active = hover !== null ? bars[hover] : bars[bars.length - 1];
  const first = bars[0].close;
  const overall = first > 0 ? (bars[bars.length - 1].close - first) / first : null;
  const focusChange =
    hover !== null && active.open > 0 ? (active.close - active.open) / active.open : overall;

  return (
    <div className="candle-wrap">
      <div className="chart-readout" aria-live="polite">
        <span className="cr-date">{active.date}</span>
        <span>
          开 <b>{formatNumber(active.open)}</b>
        </span>
        <span>
          高 <b className="is-up">{formatNumber(active.high)}</b>
        </span>
        <span>
          低 <b className="is-down">{formatNumber(active.low)}</b>
        </span>
        <span>
          收 <b>{formatNumber(active.close)}</b>
        </span>
        <span className={`cr-change ${toneOf(focusChange)}`}>
          {hover === null ? '区间 ' : '当日 '}
          {changeText(focusChange)}
        </span>
        <span className="cr-legend">
          <i className="is-up" /> 涨 <i className="is-down" /> 跌
        </span>
      </div>

      <svg
        className="candle-svg"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="日 K 线图"
        onMouseLeave={() => setHover(null)}
      >
        {ticks.map((tick, index) => (
          <g key={`grid-${index}`}>
            <line
              x1={PAD.left}
              x2={W - PAD.right}
              y1={yOf(tick)}
              y2={yOf(tick)}
              className="chart-grid"
            />
            <text x={PAD.left - 10} y={yOf(tick) + 4} textAnchor="end" className="chart-label">
              {formatNumber(tick)}
            </text>
          </g>
        ))}

        {labelIndexes.map((index) => (
          <text
            key={`date-${index}`}
            x={xOf(index)}
            y={H - 8}
            textAnchor="middle"
            className="chart-label"
          >
            {bars[index].date.slice(5)}
          </text>
        ))}

        {hover !== null ? (
          <line
            x1={xOf(hover)}
            x2={xOf(hover)}
            y1={PAD.top}
            y2={H - PAD.bottom}
            className="chart-guide"
          />
        ) : null}

        {bars.map((bar, index) => {
          const up = bar.close >= bar.open;
          const top = yOf(Math.max(bar.open, bar.close));
          const bottom = yOf(Math.min(bar.open, bar.close));
          return (
            <g
              key={bar.date}
              className={`candle ${up ? 'is-up' : 'is-down'}${hover === index ? ' is-hover' : ''}`}
              onMouseEnter={() => setHover(index)}
            >
              <rect
                x={PAD.left + index * slot}
                y={PAD.top}
                width={slot}
                height={plotH}
                className="candle-hit"
              />
              <line x1={xOf(index)} x2={xOf(index)} y1={yOf(bar.high)} y2={yOf(bar.low)} />
              <rect
                x={xOf(index) - bodyW / 2}
                y={top}
                width={bodyW}
                height={Math.max(1.5, bottom - top)}
                rx={1}
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
