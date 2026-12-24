'use client';
import { useState } from 'react';
import { CartesianGrid, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from 'recharts';
import type { Analysis, PcaPoint } from '@/lib/analysis';
import { REGION_LABEL } from '@/lib/geo';
import { paramInfo } from '@/lib/params';
import { fmt } from '@/lib/quality';
import type { Region } from '@/lib/types';
import { Chip } from '@/components/ui/Card';

const REGIONS: Region[] = ['north', 'center', 'south'];
const COLOR: Record<Region, string> = { north: 'var(--cat-1)', center: 'var(--cat-2)', south: 'var(--cat-3)' };
const SHAPE = { north: 'circle', center: 'square', south: 'triangle' } as const;
const GLYPH: Record<Region, string> = { north: '●', center: '■', south: '▲' };

/** Whole-number ticks that always include 0. */
const ticks = (max: number) => {
  const step = max > 4 ? 2 : 1;
  const n = Math.floor(max / step);
  return Array.from({ length: 2 * n + 1 }, (_, i) => (i - n) * step);
};

/** PC1 × PC2: a mark per station (mean score) and an arrow per variable (its correlation with each axis). */
export default function Biplot({ pca }: { pca: Pick<Analysis['pca'], 'points' | 'vars' | 'loadings' | 'explained'> }) {
  const [hidden, setHidden] = useState<Region[]>([]);
  const xMax = Math.ceil(Math.max(...pca.points.map((p) => Math.abs(p.pc1))));
  const yMax = Math.ceil(Math.max(...pca.points.map((p) => Math.abs(p.pc2))));
  // One scale for both axes, so the arrows keep their true direction in component units.
  const scale = Math.min(xMax, yMax) * 0.95;
  const arrows = pca.vars.map((key, i) => ({ key, x: pca.loadings[0][i] * scale, y: pca.loadings[1][i] * scale }));
  // Spread the labels of neighboring arrows vertically so they don't cover each other.
  const gap = (2 * yMax) / 17;
  const labels = [...arrows].sort((a, b) => a.y - b.y).map((a) => ({ ...a, ly: a.y }));
  for (let pass = 0; pass < 60; pass++) {
    for (let i = 1; i < labels.length; i++) {
      const over = gap - (labels[i].ly - labels[i - 1].ly);
      if (over > 0 && Math.abs(labels[i].x - labels[i - 1].x) < xMax * 0.6) {
        labels[i].ly += over / 2;
        labels[i - 1].ly -= over / 2;
      }
    }
  }
  const axis = (k: number) => `PC${k + 1} (${(pca.explained[k] * 100).toFixed(1)}%)`;

  return (
    <div>
      <div className="mb-2 flex flex-wrap gap-2" role="group" aria-label="אזורים בתרשים">
        {REGIONS.map((r) => (
          <Chip key={r} active={!hidden.includes(r)} onClick={() => setHidden((h) => (h.includes(r) ? h.filter((x) => x !== r) : [...h, r]))}>
            <span aria-hidden className="rounded bg-surface px-1" style={{ color: COLOR[r] }}>{GLYPH[r]}</span>{REGION_LABEL[r]}
          </Chip>
        ))}
      </div>
      <div className="h-[420px]" dir="ltr">
        <ResponsiveContainer>
          <ScatterChart margin={{ top: 8, right: 12, bottom: 20, left: 0 }}>
            <defs>
              <marker id="biplot-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M0 0 8 4 0 8z" fill="var(--fg)" />
              </marker>
            </defs>
            <CartesianGrid stroke="var(--border)" />
            <XAxis type="number" dataKey="pc1" domain={[-xMax, xMax]} ticks={ticks(xMax)} stroke="var(--faint)" fontSize={12} label={{ value: axis(0), position: 'insideBottom', offset: -10, fill: 'var(--muted)', fontSize: 12 }} />
            <YAxis type="number" dataKey="pc2" domain={[-yMax, yMax]} ticks={ticks(yMax)} stroke="var(--faint)" fontSize={12} width={44} label={{ value: axis(1), angle: -90, position: 'insideLeft', offset: 12, fill: 'var(--muted)', fontSize: 12 }} />
            <ReferenceLine x={0} stroke="var(--border-strong)" />
            <ReferenceLine y={0} stroke="var(--border-strong)" />
            <Tooltip cursor={false} content={({ payload }) => <PointTip p={payload?.[0]?.payload as PcaPoint | undefined} />} />
            {REGIONS.filter((r) => !hidden.includes(r)).map((r) => (
              <Scatter key={r} data={pca.points.filter((p) => p.region === r)} shape={SHAPE[r]} fill={COLOR[r]} fillOpacity={0.65} stroke="var(--surface)" strokeWidth={1} isAnimationActive={false} />
            ))}
            {labels.map((a) => (
              <ReferenceLine key={a.key} segment={[{ x: 0, y: 0 }, { x: a.x, y: a.y }]} stroke="var(--fg)" strokeWidth={1.5} markerEnd="url(#biplot-arrow)" zIndex={700} />
            ))}
            {labels.map((a) => (
              <ReferenceLine
                key={`label-${a.key}`}
                segment={[{ x: a.x, y: a.y }, { x: a.x + xMax * 0.05, y: a.ly }]}
                stroke="var(--faint)"
                strokeWidth={0.75}
                zIndex={800}
                label={({ viewBox }: { viewBox?: { x?: number; y?: number; width?: number; height?: number } }) => <ArrowLabel viewBox={viewBox} text={paramInfo(a.key).en} up={a.ly >= a.y} />}
              />
            ))}
          </ScatterChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function ArrowLabel({ viewBox, text, up }: { viewBox?: { x?: number; y?: number; width?: number; height?: number }; text: string; up: boolean }) {
  const x = (viewBox?.x ?? 0) + (viewBox?.width ?? 0) + 3;
  const y = (viewBox?.y ?? 0) + (up ? 0 : viewBox?.height ?? 0) + 4;
  return <text x={x} y={y} fontSize={12} fontWeight={600} fill="var(--fg)" stroke="var(--surface)" strokeWidth={3} paintOrder="stroke">{text}</text>;
}

function PointTip({ p }: { p?: PcaPoint }) {
  if (!p?.id) return null;
  return (
    <div dir="rtl" className="rounded-lg border border-border bg-surface px-3 py-2 text-xs shadow-card">
      <div className="font-semibold">{p.stream} · {p.name}</div>
      <div className="text-muted">{REGION_LABEL[p.region]} · {p.n} דגימות</div>
      <div className="text-muted">חציון קוליפורמים: <b className="num text-fg">{fmt(p.fcoli)}</b></div>
      <div className="text-muted"><span className="num">PC1 {p.pc1.toFixed(2)} · PC2 {p.pc2.toFixed(2)}</span></div>
    </div>
  );
}
