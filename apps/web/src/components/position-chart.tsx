"use client";

import { useState } from "react";
import { ordinal } from "@/lib/format";

export interface PositionPoint {
  label: string;
  position: number | null;
  clubs: number;
  relegated: number;
  points: number | null;
  record: string | null;
  current: boolean;
}

const W = 720;
const H = 260;
const PAD = { top: 16, right: 16, bottom: 28, left: 32 };

/**
 * Finishing position per season (1 at the top). One series, so no legend: the card
 * title names it. Gaps are seasons outside the Premier League; the faint red band is
 * each season's relegation zone. The seasons table below is the table view.
 */
export function PositionChart({ data }: { data: PositionPoint[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const maxPos = Math.max(20, ...data.map((d) => d.clubs));
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const step = data.length > 1 ? innerW / (data.length - 1) : 0;
  const x = (i: number) => PAD.left + (data.length > 1 ? i * step : innerW / 2);
  const y = (pos: number) => PAD.top + ((pos - 1) / (maxPos - 1)) * innerH;
  const half = data.length > 1 ? step / 2 : innerW / 2;

  // Line segments, broken where the club wasn't in the league.
  const segments: string[] = [];
  let current = "";
  data.forEach((d, i) => {
    if (d.position === null) {
      if (current) segments.push(current);
      current = "";
      return;
    }
    current += `${current ? "L" : "M"}${x(i)},${y(d.position)}`;
  });
  if (current) segments.push(current);

  const labelEvery = Math.ceil(data.length / 10);
  const h = hover !== null ? data[hover] : undefined;

  return (
    <div className="position-chart relative">
      <style>{`
        .position-chart { --series-1: #257de0; --surface-1: var(--background); }
        @media (prefers-color-scheme: dark) { .position-chart { --series-1: #338ced; } }
      `}</style>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full touch-none select-none"
        role="img"
        aria-label={`Finishing position by season, ${data[0]?.label} to ${data.at(-1)?.label}`}
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const px = ((e.clientX - rect.left) / rect.width) * W;
          const i = data.length > 1 ? Math.round((px - PAD.left) / step) : 0;
          setHover(Math.min(data.length - 1, Math.max(0, i)));
        }}
        onPointerLeave={() => setHover(null)}
      >
        {/* relegation zone per season */}
        {data.map((d, i) => (
          <rect
            key={`z${d.label}`}
            x={Math.max(PAD.left, x(i) - half)}
            width={Math.min(W - PAD.right, x(i) + half) - Math.max(PAD.left, x(i) - half)}
            y={y(d.clubs - d.relegated + 0.5)}
            height={y(d.clubs) - y(d.clubs - d.relegated + 0.5) + 4}
            className="fill-red-500/10"
          />
        ))}
        {/* recessive grid */}
        {[1, 5, 10, 15, 20].map((p) => (
          <g key={p}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(p)} y2={y(p)} className="stroke-foreground/10" strokeWidth={1} />
            <text x={PAD.left - 8} y={y(p)} dy="0.32em" textAnchor="end" className="fill-foreground/50 text-[11px] tabular-nums">
              {p}
            </text>
          </g>
        ))}
        {data.map((d, i) =>
          (i % labelEvery === 0 && i <= data.length - 1 - Math.ceil(labelEvery * 0.75)) || i === data.length - 1 ? (
            <text key={`x${d.label}`} x={x(i)} y={H - 8} textAnchor={i === data.length - 1 && data.length > 1 ? "end" : i === 0 && data.length > 1 ? "start" : "middle"} className="fill-foreground/50 text-[11px] tabular-nums">
              {d.label}
            </text>
          ) : null,
        )}
        {/* crosshair */}
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={H - PAD.bottom} className="stroke-foreground/30" strokeWidth={1} />}
        {segments.map((p) => (
          <path key={p} d={p} fill="none" stroke="var(--series-1)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        ))}
        {data.map((d, i) =>
          d.position === null ? null : (
            <circle
              key={`p${d.label}`}
              cx={x(i)}
              cy={y(d.position)}
              r={hover === i ? 6 : 4}
              fill={d.position === 1 && !d.current ? "#f2a600" : "var(--series-1)"}
              stroke="var(--surface-1)"
              strokeWidth={2}
            />
          ),
        )}
      </svg>
      {h && hover !== null && (
        <div
          className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-md border border-foreground/10 bg-background px-2.5 py-1.5 text-xs shadow-md"
          style={{ left: `${(x(hover) / W) * 100}%` }}
        >
          <div className="font-semibold">{h.label}</div>
          {h.position === null ? (
            <div className="text-foreground/60">Not in the Premier League</div>
          ) : (
            <div className="tabular-nums text-foreground/80">
              {h.current ? "Currently " : ""}
              {ordinal(h.position)} of {h.clubs} · {h.points} pts
              <div className="text-foreground/60">{h.record}</div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
