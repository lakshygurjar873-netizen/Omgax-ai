import React, { useState } from 'react';
import { BarChart3, Download, TrendingUp } from 'lucide-react';
import { VisualChartSpec } from '../engine/types';

interface VisualChartCardProps {
  chart: VisualChartSpec;
}

export function VisualChartCard({ chart }: VisualChartCardProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const points = chart.data.slice(0, 12);
  if (points.length < 2) return null;

  const width = 560;
  const height = 230;
  const padLeft = 48;
  const padRight = 20;
  const padTop = 24;
  const padBottom = 46;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxVal = Math.max(...points.map((p) => p.value), 1);
  const minVal = Math.min(...points.map((p) => p.value), 0);
  const range = Math.max(1e-6, maxVal - minVal);

  const gridTicks = [0, 0.25, 0.5, 0.75, 1].map((frac) => {
    const val = minVal + range * frac;
    const y = padTop + plotH - frac * plotH;
    return { val, y };
  });

  const formatTick = (val: number) => {
    if (Math.abs(val) >= 1000) return `${(val / 1000).toFixed(1)}k`;
    return Number.isInteger(val) ? String(val) : val.toFixed(1);
  };

  const handleDownloadSvg = () => {
    const safeTitle = (chart.title || 'omegax-chart').replace(/[^a-z0-9-_]+/gi, '_').slice(0, 40);
    const barElements =
      chart.kind === 'bar'
        ? points
            .map((p, idx) => {
              const slotW = plotW / points.length;
              const barW = Math.max(14, Math.min(44, slotW * 0.58));
              const x = padLeft + idx * slotW + (slotW - barW) / 2;
              const hRatio = (p.value - minVal) / range;
              const barH = Math.max(4, hRatio * plotH);
              const y = padTop + plotH - barH;
              return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}" rx="6" fill="#10b981" />`;
            })
            .join('')
        : (() => {
            const coords = points.map((p, idx) => {
              const x = padLeft + (idx / Math.max(1, points.length - 1)) * plotW;
              const y = padTop + plotH - ((p.value - minVal) / range) * plotH;
              return `${x.toFixed(1)},${y.toFixed(1)}`;
            });
            return `<polyline fill="none" stroke="#34d399" stroke-width="3" points="${coords.join(' ')}" />`;
          })();
    const labels = points
      .map((p, idx) => {
        const x =
          chart.kind === 'bar'
            ? padLeft + (idx + 0.5) * (plotW / points.length)
            : padLeft + (idx / Math.max(1, points.length - 1)) * plotW;
        return `<text x="${x.toFixed(1)}" y="${height - 14}" text-anchor="middle" fill="#a1a1aa" font-size="11">${p.label.slice(0, 12)}</text>`;
      })
      .join('');

    const svgText = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" style="background:#08100e;font-family:sans-serif"><text x="${padLeft}" y="18" fill="#ffffff" font-size="13" font-weight="600">${chart.title}</text>${barElements}${labels}</svg>`;
    const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeTitle}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const activePoint = hoveredIdx !== null ? points[hoveredIdx] : null;

  return (
    <div
      data-testid="visual-chart-card"
      className="glass-card overflow-hidden rounded-2xl border border-emerald-400/20 bg-black/40 p-3.5 sm:p-4"
    >
      <div className="mb-2.5 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
            {chart.kind === 'line' ? (
              <TrendingUp className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
            ) : (
              <BarChart3 className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
            )}
            <span className="truncate">{chart.title}</span>
            {chart.unit && (
              <span className="shrink-0 font-mono text-[10px] text-emerald-300/90">
                ({chart.unit})
              </span>
            )}
          </div>
          {activePoint ? (
            <div className="mt-0.5 text-[11px] text-emerald-200">
              {activePoint.label}:{' '}
              <span className="font-mono font-semibold">
                {activePoint.displayValue || activePoint.value}
              </span>
            </div>
          ) : (
            chart.sourceLabel && (
              <div className="mt-0.5 text-[11px] text-white/50">{chart.sourceLabel}</div>
            )
          )}
        </div>
        <button
          type="button"
          onClick={handleDownloadSvg}
          aria-label={`Download ${chart.title} as SVG`}
          className="inline-flex items-center gap-1 rounded-lg border border-white/[0.1] bg-white/[0.04] px-2 py-1 text-[11px] text-white/75 hover:border-emerald-400/35 hover:text-white transition-colors"
        >
          <Download className="h-3 w-3" />
          <span>SVG</span>
        </button>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          role="img"
          aria-label={`${chart.title} ${chart.kind} chart`}
          viewBox={`0 0 ${width} ${height}`}
          className="h-auto w-full min-w-[300px] select-none"
        >
          <defs>
            <linearGradient id={`barGrad-${chart.id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#34d399" />
              <stop offset="100%" stopColor="#059669" stopOpacity="0.72" />
            </linearGradient>
            <linearGradient id={`areaGrad-${chart.id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#10b981" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#10b981" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {gridTicks.map((t, idx) => (
            <g key={idx}>
              <line
                x1={padLeft}
                y1={t.y}
                x2={width - padRight}
                y2={t.y}
                stroke="rgba(255,255,255,0.08)"
                strokeDasharray="3 3"
              />
              <text
                x={padLeft - 6}
                y={t.y + 3}
                textAnchor="end"
                fill="rgba(255,255,255,0.48)"
                fontSize="10"
                fontFamily="monospace"
              >
                {formatTick(t.val)}
              </text>
            </g>
          ))}

          {chart.kind === 'bar' ? (
            points.map((p, idx) => {
              const slotW = plotW / points.length;
              const barW = Math.max(12, Math.min(44, slotW * 0.56));
              const x = padLeft + idx * slotW + (slotW - barW) / 2;
              const hRatio = (p.value - minVal) / range;
              const barH = Math.max(4, hRatio * plotH);
              const y = padTop + plotH - barH;
              const isHovered = hoveredIdx === idx;
              return (
                <g
                  key={`${p.label}-${idx}`}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  className="cursor-pointer"
                >
                  <rect
                    x={x}
                    y={y}
                    width={barW}
                    height={barH}
                    rx={6}
                    fill={`url(#barGrad-${chart.id})`}
                    opacity={hoveredIdx === null || isHovered ? 1 : 0.55}
                    stroke={isHovered ? '#a7f3d0' : 'none'}
                    strokeWidth={isHovered ? 1.5 : 0}
                  />
                  <text
                    x={x + barW / 2}
                    y={Math.max(14, y - 5)}
                    textAnchor="middle"
                    fill={isHovered ? '#a7f3d0' : 'rgba(255,255,255,0.72)'}
                    fontSize="10"
                    fontFamily="monospace"
                  >
                    {p.displayValue || formatTick(p.value)}
                  </text>
                  <text
                    x={x + barW / 2}
                    y={height - 16}
                    textAnchor="middle"
                    fill="rgba(255,255,255,0.68)"
                    fontSize="10"
                  >
                    {p.label.length > 12 ? `${p.label.slice(0, 11)}…` : p.label}
                  </text>
                </g>
              );
            })
          ) : (
            (() => {
              const coords = points.map((p, idx) => {
                const x = padLeft + (idx / Math.max(1, points.length - 1)) * plotW;
                const y = padTop + plotH - ((p.value - minVal) / range) * plotH;
                return { x, y, point: p };
              });
              const lineStr = coords.map((c) => `${c.x},${c.y}`).join(' ');
              const areaStr = `${coords[0].x},${padTop + plotH} ${lineStr} ${coords[coords.length - 1].x},${padTop + plotH}`;
              return (
                <g>
                  <polygon points={areaStr} fill={`url(#areaGrad-${chart.id})`} />
                  <polyline
                    fill="none"
                    stroke="#34d399"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={lineStr}
                  />
                  {coords.map((c, idx) => {
                    const isHovered = hoveredIdx === idx;
                    return (
                      <g
                        key={`${c.point.label}-${idx}`}
                        onMouseEnter={() => setHoveredIdx(idx)}
                        onMouseLeave={() => setHoveredIdx(null)}
                        className="cursor-pointer"
                      >
                        <circle
                          cx={c.x}
                          cy={c.y}
                          r={isHovered ? 5.5 : 3.8}
                          fill="#10b981"
                          stroke="#ecfdf5"
                          strokeWidth="1.5"
                        />
                        <text
                          x={c.x}
                          y={Math.max(14, c.y - 8)}
                          textAnchor="middle"
                          fill={isHovered ? '#a7f3d0' : 'rgba(255,255,255,0.72)'}
                          fontSize="10"
                          fontFamily="monospace"
                        >
                          {c.point.displayValue || formatTick(c.point.value)}
                        </text>
                        <text
                          x={c.x}
                          y={height - 16}
                          textAnchor="middle"
                          fill="rgba(255,255,255,0.68)"
                          fontSize="10"
                        >
                          {c.point.label.length > 12 ? `${c.point.label.slice(0, 11)}…` : c.point.label}
                        </text>
                      </g>
                    );
                  })}
                </g>
              );
            })()
          )}
        </svg>
      </div>
    </div>
  );
}
