'use client';
import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CalendarRange, ListOrdered, TrendingUp, TriangleAlert } from 'lucide-react';
import type { Analysis, DashboardData, Scope } from '@/lib/analysis';
import { REGION_LABEL } from '@/lib/geo';
import { paramInfo } from '@/lib/params';
import { fmt } from '@/lib/quality';
import { Card, CardHeader, Chip, Disclosure, Stat } from '@/components/ui/Card';
import { BAR_CURSOR, LINE_CURSOR, TOOLTIP } from '@/components/ui/chartTooltip';

const SCOPES: Scope[] = ['all', 'north', 'center', 'south'];
const pct = (x: number) => `${Math.round(x * 100)}%`;

type Props = Pick<Analysis, 'dashboard' | 'seasons' | 'recentFrom' | 'lastYear' | 'limit' | 'minYearN'>;

/** The dashboard: headline numbers, trend, limits crossed and streams, filtered by region. */
export default function Dashboard({ dashboard, seasons, recentFrom, lastYear, limit, minYearN }: Props) {
  const [scope, setScope] = useState<Scope>('all');
  const d = dashboard[scope];
  const recent = `${recentFrom}–${lastYear}`;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2" role="group" aria-label="סינון לפי אזור">
        {SCOPES.map((s) => <Chip key={s} active={s === scope} onClick={() => setScope(s)}>{REGION_LABEL[s]}</Chip>)}
      </div>

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Stat label="דגימות בכל השנים" value={<span className="num">{fmt(d.samples)}</span>} />
        <Stat label="תחנות" value={<span className="num">{fmt(d.stations)}</span>} />
        <Stat label="חציון קוליפורמים צואתיים" value={<span className="num">{fmt(d.recentMedian)}</span>} hint={<>ל-100 מ״ל, <span className="num">{recent}</span></>} />
        <Stat label={`דגימות מעל הסף (${limit})`} value={<span className="num">{pct(d.recentAbove)}</span>} hint={<>מתוך <span className="num">{fmt(d.recentN)}</span> דגימות, <span className="num">{recent}</span></>} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <TrendCard d={d} limit={limit} minYearN={minYearN} />
        <ParamsCard d={d} recent={recent} />
        <SeasonsCard seasons={seasons} />
        <StreamsCard d={d} recent={recent} limit={limit} />
      </div>
    </div>
  );
}

function TrendCard({ d, limit, minYearN }: { d: DashboardData; limit: number; minYearN: number }) {
  return (
    <Card>
      <CardHeader icon={<TrendingUp className="size-4" />} title="מגמה לאורך השנים" subtitle={`אחוז הדגימות מעל ${limit} קוליפורמים צואתיים ל-100 מ״ל`} />
      <div className="px-4 pb-4">
        <div className="h-56" dir="ltr">
          <ResponsiveContainer>
            <LineChart data={d.years} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid stroke="var(--border)" vertical={false} />
              <XAxis dataKey="year" type="number" domain={['dataMin', 'dataMax']} allowDecimals={false} stroke="var(--faint)" fontSize={12} />
              <YAxis domain={[0, 1]} ticks={[0, 0.25, 0.5, 0.75, 1]} stroke="var(--faint)" fontSize={12} width={44} tickFormatter={pct} />
              <Tooltip {...TOOLTIP} cursor={LINE_CURSOR} formatter={(v, _n, item) => [`${pct(Number(v))} (${item.payload.n} דגימות)`, 'מעל הסף']} />
              <Line dataKey="above" stroke="var(--accent)" strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-muted">
          מוצגות רק שנים עם {minYearN} דגימות ומעלה. לא דגמו את אותן תחנות בכל שנה, ולכן שינוי בין שנים יכול לנבוע גם מהרכב התחנות.
        </p>
        <Disclosure summary="הנתונים בטבלה" className="mt-3">
          <div className="max-h-56 overflow-auto">
            <table className="w-full text-xs">
              <thead className="text-muted"><tr><th className="py-1 text-start">שנה</th><th className="text-start">דגימות</th><th className="text-start">חציון</th><th className="text-start">מעל הסף</th></tr></thead>
              <tbody>
                {d.years.map((y) => (
                  <tr key={y.year} className="border-t border-border">
                    <td className="py-1"><span className="num">{y.year}</span></td><td><span className="num">{y.n}</span></td>
                    <td><span className="num">{fmt(y.median)}</span></td><td><span className="num">{pct(y.above)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Disclosure>
      </div>
    </Card>
  );
}

/** One labelled horizontal bar, 0–100%. */
function ShareRow({ label, share, note }: { label: string; share: number; note: string }) {
  return (
    <li>
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="min-w-0 truncate font-semibold">{label}</span>
        <span className="shrink-0 text-xs text-muted">{note} · <b className="num text-fg">{pct(share)}</b></span>
      </div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-surface-hover">
        <div className="h-full rounded-e bg-accent" style={{ width: pct(share) }} />
      </div>
    </li>
  );
}

function ParamsCard({ d, recent }: { d: DashboardData; recent: string }) {
  return (
    <Card>
      <CardHeader icon={<TriangleAlert className="size-4" />} title="אילו מדדים חורגים הכי הרבה?" subtitle={<>אחוז הדגימות מעבר לערך המרבי הרשמי, <span className="num">{recent}</span></>} />
      <ul className="flex flex-col gap-2.5 px-4 pb-4">
        {d.params.map((p) => <ShareRow key={p.key} label={paramInfo(p.key).he} share={p.share} note={`${fmt(p.n)} דגימות`} />)}
      </ul>
    </Card>
  );
}

function SeasonsCard({ seasons }: { seasons: Analysis['seasons'] }) {
  const data = seasons.map((s) => ({ ...s, label: REGION_LABEL[s.region] }));
  const name = (k: unknown) => (k === 'spring' ? 'אביב' : 'סתיו');
  return (
    <Card>
      <CardHeader icon={<CalendarRange className="size-4" />} title="אזורים ועונות" subtitle="חציון קוליפורמים צואתיים ל-100 מ״ל, מכל השנים" />
      <div className="px-4 pb-4">
        <div className="h-56" dir="ltr">
          <ResponsiveContainer>
            <BarChart data={data} barGap={2} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid stroke="var(--border)" vertical={false} />
              <XAxis dataKey="label" stroke="var(--faint)" fontSize={12} reversed />
              <YAxis stroke="var(--faint)" fontSize={12} width={48} tickFormatter={(v) => fmt(v)} />
              <Tooltip {...TOOLTIP} cursor={BAR_CURSOR} formatter={(v, k, item) => [`${fmt(Number(v))} (${fmt(item.payload[`${k}N`])} דגימות)`, name(k)]} />
              <Legend formatter={(k) => <span className="text-muted">{name(k)}</span>} wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="spring" fill="var(--cat-1)" radius={[4, 4, 0, 0]} maxBarSize={36} isAnimationActive={false} />
              <Bar dataKey="autumn" fill="var(--cat-2)" radius={[4, 4, 0, 0]} maxBarSize={36} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-muted">אביב: מרץ עד מאי. סתיו: ספטמבר עד נובמבר. הכרטיס הזה מציג תמיד את שלושת האזורים.</p>
      </div>
    </Card>
  );
}

function StreamsCard({ d, recent, limit }: { d: DashboardData; recent: string; limit: number }) {
  const [order, setOrder] = useState<'worst' | 'best'>('worst');
  const list = (order === 'worst' ? d.streams : [...d.streams].reverse()).slice(0, 7);
  return (
    <Card>
      <CardHeader icon={<ListOrdered className="size-4" />} title="דירוג הנחלים" subtitle={<>לפי חציון קוליפורמים צואתיים, <span className="num">{recent}</span>. הפס: אחוז הדגימות מעל {limit}</>} />
      <div className="px-4 pb-4">
        <div className="mb-3 flex gap-2">
          <Chip active={order === 'worst'} onClick={() => setOrder('worst')}>המזוהמים ביותר</Chip>
          <Chip active={order === 'best'} onClick={() => setOrder('best')}>הנקיים ביותר</Chip>
        </div>
        <ul className="flex flex-col gap-2.5">
          {list.map((s) => <ShareRow key={s.stream} label={s.stream} share={s.above} note={`חציון ${fmt(s.median)}`} />)}
        </ul>
        <p className="mt-3 text-xs text-muted">רק נחלים עם 10 דגימות ומעלה בתקופה.</p>
      </div>
    </Card>
  );
}
