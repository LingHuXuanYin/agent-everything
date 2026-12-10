import { useState } from 'react';
import type { MarketBar } from '../../../shared/market-types';
import { formatNumber } from '../../../shared/format';

const W = 960;
const H = 380;
const PAD = { top: 20, right: 18, bottom: 30, left: 72 };

/** 迷你中位价走势。 */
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

  const values = bars.slice(-20).map((bar) => bar.mid);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const points = values.map((value, index) => {
    const x = values.length === 1 ? width / 2 : (index / (values.length - 1)) * width;
    const y = height - 2 - ((value - min) / span) * (height - 4);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  return (
    <svg
      className="spark"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label="每日价格中位数走势"
    >
      {values.length === 1 ? (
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
 * 每日价格区间图（自绘 SVG，不依赖图表库）。
 * 每个交易日画一根「最低价 – 最高价」区间柱，短线标记当日中位数。
 * 入参：升序区间；hover 时在顶部读数条显示该日明细。
 */
export function RangeChart({ bars, unit }: { bars: MarketBar[]; unit: string }) {
  const [hover, setHover] = useState<number | null>(null);

  if (bars.length === 0) {
    return <div className="chart-empty">暂无区间数据</div>;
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
  const bodyW = Math.max(2, Math.min(14, slot * 0.5));
  const xOf = (index: number) => PAD.left + (index + 0.5) * slot;
  const yOf = (value: number) => PAD.top + (1 - (value - min) / (max - min)) * plotH;

  const ticks = Array.from({ length: 5 }, (_, index) => min + ((max - min) * index) / 4);
  const labelStep = Math.max(1, Math.ceil(bars.length / 6));
  const labelIndexes = bars
    .map((_, index) => index)
    .filter((index) => index % labelStep === 0 || index === bars.length - 1);

  const active = hover !== null ? bars[hover] : bars[bars.length - 1];

  return (
    <div className="candle-wrap">
      <div className="chart-readout" aria-live="polite">
        <span className="cr-date">{active.date}</span>
        <span>
          最低 <b className="is-low">{formatNumber(active.low)}</b>
        </span>
        <span>
          最高 <b className="is-high">{formatNumber(active.high)}</b>
        </span>
        <span>
          中位 <b>{formatNumber(active.mid)}</b>
        </span>
        <span>
          样本 <b>{active.sampleCount}</b>
        </span>
        {active.providerCount > 0 && (
          <span>
            渠道 <b>{active.providerCount}</b>
          </span>
        )}
        <span className="cr-legend">{unit} · 每日全渠道区间</span>
      </div>

      <svg
        className="candle-svg"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="每日价格区间图"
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
          const top = yOf(bar.high);
          const bottom = yOf(bar.low);
          const midY = yOf(bar.mid);
          return (
            <g
              key={bar.date}
              className={`range-bar${bar.stale ? ' is-stale' : ''}${
                hover === index ? ' is-hover' : ''
              }`}
              onMouseEnter={() => setHover(index)}
            >
              <rect
                x={PAD.left + index * slot}
                y={PAD.top}
                width={slot}
                height={plotH}
                className="candle-hit"
              />
              <rect
                x={xOf(index) - bodyW / 2}
                y={top}
                width={bodyW}
                height={Math.max(1.5, bottom - top)}
                rx={bodyW / 2}
                className="range-body"
              />
              <line
                x1={xOf(index) - bodyW}
                x2={xOf(index) + bodyW}
                y1={midY}
                y2={midY}
                className="range-mid"
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
