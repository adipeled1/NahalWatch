'use client';
/** The parts of a bathing site shared by its map card and its page: the latest result and the history. */
import dynamic from 'next/dynamic';
import { CalendarClock } from 'lucide-react';
import { BATHING_STALE_DAYS, bathingStatus } from '@/lib/bathing';
import { FCOLI_RULE, ageInDays, ageLabel, fmt, type Status } from '@/lib/quality';
import type { BathingSite } from '@/lib/types';
import { useNow } from '@/hooks/useNow';
import { useSeries } from '@/hooks/useSeries';
import { LoadError } from '@/components/ui/LoadError';
import { statusTone } from '@/components/ui/Status';

const Loading = () => <div className="grid h-64 place-items-center text-sm text-muted">טוען היסטוריה…</div>;
// Recharts is heavy: it loads with the first chart, not with the map.
const HistoryChart = dynamic(() => import('@/components/Station/HistoryChart').then((m) => m.HistoryChart), { ssr: false, loading: Loading });

const dateFmt = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

// Past tense on purpose: the result describes the day of the test, not today.
const HEADLINE: Record<Status, string> = {
  safe: 'בבדיקה האחרונה: בתקן',
  caution: 'בבדיקה האחרונה: חשוד',
  danger: 'בבדיקה האחרונה: מעל הסף',
  unknown: 'אין נתונים',
};

/** Latest result against the limit, and how old it is. */
export function BathingVerdict({ site }: { site: BathingSite }) {
  const now = useNow();
  const status = bathingStatus(site);
  const tone = statusTone(status);
  const value = site.latest.v.Fcoli;
  const stale = now != null && ageInDays(site.latest.d, now) > BATHING_STALE_DAYS;
  return (
    <>
      <div className={`rounded-xl border px-3.5 py-3 ${tone.bg} ${tone.border}`}>
        <div className={`flex items-center gap-2 text-base font-bold ${tone.text}`}>
          <tone.Icon className="size-5" aria-hidden />
          {HEADLINE[status]}
        </div>
        <p className="mt-1 text-sm text-fg">
          קוליפורמים צואתיים:{' '}
          {value == null
            ? 'לא נספרו (פלטה מכוסה)'
            : <bdi dir="ltr" className="num font-bold whitespace-nowrap">{site.latest.q?.Fcoli}{fmt(value)} cfu/100ml</bdi>}
          <span className="text-muted"> · סף {fmt(FCOLI_RULE.dangerAbove!)}</span>
        </p>
      </div>
      <div className={`flex items-center gap-2 text-xs ${stale ? 'text-caution' : 'text-muted'}`}>
        <CalendarClock className="size-4 shrink-0" aria-hidden />
        <span>
          נבדק: {dateFmt.format(new Date(site.latest.d))}
          {now && <> ({ageLabel(site.latest.d, now)})</>}
          {stale && ' — לא מעיד על מצב המים היום'}
        </span>
      </div>
    </>
  );
}

export function BathingHistory({ site }: { site: BathingSite }) {
  const { data, error, retry } = useSeries(site.id, 'bathing');
  return (
    <>
      {error ? <LoadError onRetry={retry} /> : data ? <HistoryChart key={site.id} samples={data} expert={false} /> : <Loading />}
      {site.uncounted > 0 && (
        <p className="mt-2 px-2 text-xs text-muted">
          {site.uncounted === 1 ? 'תוצאה אחת נרשמה' : `${site.uncounted} תוצאות נרשמו`} כ&quot;פלטה מכוסה&quot;, בלי מספר (כנראה יותר מדי חיידקים לספירה). הן נספרות כחריגה ולא מופיעות בגרף.
        </p>
      )}
    </>
  );
}
