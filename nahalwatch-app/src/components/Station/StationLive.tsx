'use client';
/**
 * The client islands of the station page. Everything else on that page is rendered on the server
 * (StationDetail.tsx); only what depends on today's date or loads in the browser lives here.
 * The page is pre-rendered at build time, so these wait for the browser's clock (useNow is null
 * until hydration) and the server HTML always matches the first client render.
 */
import Link from 'next/link';
import { useMemo, type ReactNode } from 'react';
import { CalendarClock, ChevronLeft, LineChart as LineIcon, Navigation } from 'lucide-react';
import { useNow } from '@/hooks/useNow';
import { useSeries } from '@/hooks/useSeries';
import { FORECAST_RATE, forecastFcoli, typicalLevel } from '@/lib/models';
import { STALE_DAYS, ageInDays, ageLabel, assessForToday, fmt, type Assessment, type Status } from '@/lib/quality';
import { pickSafeAlternative, type SafeCandidate } from '@/lib/alternatives';
import type { Station } from '@/lib/types';
import { Card, CardHeader, Disclosure } from '@/components/ui/Card';
import { LoadError } from '@/components/ui/LoadError';
import { statusTone } from '@/components/ui/Status';
import { ForecastStrip, TypicalLevelText } from './ForecastStrip';
import { HistoryChart } from './HistoryChart';

/** Sample days are calendar days: format them in UTC so server and browser print the same date. */
const sampleDateFmt = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/**
 * The verdict at the top of the page. Whether a good sample is still recent enough depends on today's date;
 * until the browser's clock is known the sample counts as old, so the page never shows a wrong green.
 */
export function AnswerCard({ assessment, day, children }: { assessment: Assessment; day: string; children: ReactNode }) {
  const now = useNow();
  const shown = assessForToday(assessment, now ? ageInDays(day, now) : Infinity);
  const tone = statusTone(shown.status);
  return (
    <Card className={`border-2 ${tone.border}`}>
      <div className={`rounded-t-2xl px-5 py-4 ${tone.bg}`}>
        <div className={`flex items-center gap-2 text-base font-bold ${tone.text}`}>
          <tone.Icon className="size-6" aria-hidden />{shown.headline}
        </div>
        <p className="mt-1 text-sm">{shown.familyAnswer}</p>
      </div>
      {children}
    </Card>
  );
}

/** "דגימה אחרונה: <date> (<age>)": one line, amber with a short warning when the sample is stale. */
export function LatestSampleAge({ day }: { day: string }) {
  const now = useNow();
  const stale = now ? ageInDays(day, now) > STALE_DAYS : false;
  return (
    <div className={`flex items-start gap-2 text-sm ${stale ? 'text-caution' : 'text-muted'}`}>
      <CalendarClock className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>
        דגימה אחרונה: {sampleDateFmt.format(new Date(day))}{now && ` (${ageLabel(day, now)})`}
        {stale && ' — נתון ישן, המצב בשטח עשוי להיות שונה'}
      </span>
    </div>
  );
}

/** The 3-day forecast (or, without a recent sample, the typical level of the month) and, for a non-green station, the nearest green one with current data. */
export function ForecastAndAlternative({
  station,
  status,
  candidates,
  modelsHref,
}: {
  station: Pick<Station, 'latest' | 'fcoliMonthly'>;
  status: Status;
  candidates: SafeCandidate[];
  /** The Models lab, opened on this station. */
  modelsHref: string;
}) {
  const now = useNow();
  const forecast = useMemo(() => (now ? forecastFcoli(station, now) : null), [station, now]);
  const typical = now && !forecast ? typicalLevel(station, now) : null;
  const alt = now && status !== 'safe' ? pickSafeAlternative(candidates, now) : null;

  return (
    <div className="flex flex-col gap-4">
      {forecast && (
        <Card>
          <CardHeader icon={<LineIcon className="size-4" />} title="תחזית ל-3 הימים הקרובים" subtitle="קוליפורמים צואתיים · מודל גידול לוגיסטי" />
          <div className="px-4 pb-4">
            <ForecastStrip forecast={forecast} status={status} />
            <Disclosure summary="איך זה מחושב?" className="mt-3 border-t border-border pt-3">
              <p className="text-xs leading-relaxed text-muted">
                מהדגימה האחרונה אל הרמה העונתית האופיינית לתחנה: N₀ = <span className="num">{fmt(forecast.n0)}</span> ({forecast.fromDate}),
                K = הרמה האופיינית לחודש = <span className="num">{fmt(forecast.k)}</span>, r = <span className="num">{FORECAST_RATE}</span> ליום (הנחה שלנו).
              </p>
              <Link href={modelsHref} className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-accent">
                פתח במעבדת המודלים <ChevronLeft className="size-4" aria-hidden />
              </Link>
            </Disclosure>
          </div>
        </Card>
      )}
      {typical && (
        <Card>
          <CardHeader icon={<LineIcon className="size-4" />} title="הרמה האופיינית לעונה" subtitle="קוליפורמים צואתיים, מכל שנות הניטור" />
          <div className="px-4 pb-4">
            <TypicalLevelText typical={typical} />
            <p className="mt-2 text-xs leading-relaxed text-muted">
              זה חציון של מדידות מהעבר, ולא מדידה או תחזית להיום. תחזית מוצגת רק כשיש דגימה מהשבועיים האחרונים.
            </p>
            <Link href={modelsHref} className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-accent">
              פתח במעבדת המודלים <ChevronLeft className="size-4" aria-hidden />
            </Link>
          </div>
        </Card>
      )}
      {alt && now && (
        <Link href={`/station/${alt.id}`} className="flex items-center gap-3 rounded-2xl border border-border bg-surface p-4 shadow-card hover:bg-surface-hover">
          <Navigation className="size-6 shrink-0 text-safe" aria-hidden />
          <div className="min-w-0 flex-1">
            <div className="font-semibold text-safe">חלופה בטוחה קרובה</div>
            <div className="truncate text-sm">{alt.stream} · {alt.name}</div>
            <div className="text-xs text-muted">
              {fmt(Math.round(alt.km))} ק״מ בקו אוויר · נדגמה {ageLabel(alt.d, now)}
            </div>
          </div>
          <ChevronLeft className="size-4 shrink-0 text-faint" aria-hidden />
        </Link>
      )}
    </div>
  );
}

/** The history chart: loads /data/series/<id>.json in the browser. */
export function StationHistory({ id }: { id: string }) {
  const { data: series, error, retry } = useSeries(id);
  if (error) return <LoadError onRetry={retry} />;
  if (!series) return <div className="grid h-64 place-items-center text-sm text-muted">טוען נתונים…</div>;
  return <HistoryChart samples={series} expert />;
}
