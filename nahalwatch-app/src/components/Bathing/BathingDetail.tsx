/**
 * The page of a bathing site, rendered on the server at build time (like StationDetail).
 * Answer → key numbers → which months are cleaner → history chart → last tests and technical details (folded).
 */
import Link from 'next/link';
import { ArrowRight, CalendarDays, Info, LineChart as LineIcon, List, Map as MapIcon, MapPin, Navigation } from 'lucide-react';
import { BATHING_SOURCE, MIN_MONTH_TESTS, bathingStatus, medianFcoli, monthlyOverLimit, overLimitPercent } from '@/lib/bathing';
import { FCOLI_RULE, STATUS_LABEL, fmt } from '@/lib/quality';
import type { BathingSite, Sample } from '@/lib/types';
import { Card, CardHeader, Disclosure, Stat } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/Status';
import { BathingHistory, BathingVerdict } from './BathingLive';

const dayFmt = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const monthFmt = new Intl.DateTimeFormat('he-IL', { month: 'long', timeZone: 'UTC' });
const LAST_TESTS = 12;

export default function BathingDetail({ site, samples }: { site: BathingSite; samples: Sample[] }) {
  const median = medianFcoli(samples);
  const months = monthlyOverLimit(samples).filter((m) => m.tests >= MIN_MONTH_TESTS);
  const last = samples.slice(-LAST_TESTS).reverse();

  return (
    <div className="flex flex-col gap-4">
      <Link href="/streams" className="inline-flex w-fit items-center gap-1 text-sm font-semibold text-muted hover:text-fg">
        <ArrowRight className="size-4" aria-hidden /> כל אתרי הרחצה
      </Link>

      <header>
        <div className="flex items-center gap-1.5 text-sm font-semibold text-water"><MapPin className="size-4" aria-hidden />{site.stream}</div>
        <h1 className="mt-0.5 text-2xl font-extrabold tracking-tight">{site.name}</h1>
        <p className="mt-1 text-sm text-muted">אתר רחצה · נבדק על ידי {BATHING_SOURCE}</p>
      </header>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="flex flex-col gap-3 p-4">
          <BathingVerdict site={site} />
          <div className="grid grid-cols-3 gap-2">
            <Stat label="מעל הסף" value={<span className="num">{overLimitPercent(site)}%</span>} hint="מהבדיקות" />
            <Stat label="חציון" value={<span className="num">{fmt(median)}</span>} hint={<bdi dir="ltr">cfu/100ml</bdi>} />
            <Stat label="בדיקות" value={<span className="num">{fmt(site.sampleCount)}</span>} hint={`מאז ${site.firstSample.slice(0, 4)}`} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Link href={`/?site=${site.id}`} className="inline-flex items-center justify-center gap-2 rounded-xl border border-border py-2.5 text-sm font-bold hover:bg-surface-hover">
              <MapIcon className="size-4 text-water" aria-hidden /> הצגה במפה
            </Link>
            <a
              href={`https://waze.com/ul?ll=${site.lat},${site.lng}&navigate=yes`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-border py-2.5 text-sm font-bold hover:bg-surface-hover"
            >
              <Navigation className="size-4 text-water" aria-hidden /> ניווט לאתר
            </a>
          </div>
        </Card>

        <Card>
          <CardHeader icon={<CalendarDays className="size-4" />} title="באילו חודשים המים נקיים יותר?" subtitle={`אחוז הבדיקות מעל הסף של ${FCOLI_RULE.dangerAbove}, בכל השנים יחד`} />
          <ul className="flex flex-col gap-1.5 px-4 pb-4">
            {months.map((m) => (
              <li key={m.month} className="grid grid-cols-[4.5rem_1fr_7rem] items-center gap-2 text-xs">
                <span className="font-semibold">{monthFmt.format(new Date(Date.UTC(2024, m.month, 1)))}</span>
                <span className="h-3 overflow-hidden rounded-full bg-surface-hover" aria-hidden>
                  <span className="block h-full rounded-full bg-water" style={{ width: `${m.percent}%` }} />
                </span>
                <span><b className="num">{m.percent}%</b> <span className="text-muted">({m.over} מתוך {m.tests})</span></span>
              </li>
            ))}
          </ul>
          {months.length < 12 && <p className="px-4 pb-4 text-xs text-muted">חודשים עם פחות מ-{MIN_MONTH_TESTS} בדיקות לא מוצגים.</p>}
        </Card>
      </div>

      <Card>
        <CardHeader icon={<LineIcon className="size-4" />} title="היסטוריית הבדיקות" subtitle="קווי הסף מסומנים בגרף" />
        <div className="px-2 pb-4 lg:px-4"><BathingHistory site={site} /></div>
      </Card>

      <Card className="px-4 py-3">
        <Disclosure summary={<span className="inline-flex items-center gap-2"><List className="size-4" aria-hidden />{last.length} הבדיקות האחרונות</span>}>
          <ul className="divide-y divide-border text-sm">
            {last.map((s) => (
              <li key={s.d} className="flex items-center justify-between gap-3 py-2">
                <span>{dayFmt.format(new Date(s.d))}</span>
                <span className="flex items-center gap-2">
                  {s.v.Fcoli == null ? 'פלטה מכוסה' : <bdi dir="ltr" className="num font-semibold">{s.q?.Fcoli}{fmt(s.v.Fcoli)}</bdi>}
                  <StatusBadge status={bathingStatus({ latest: s })} label={STATUS_LABEL[bathingStatus({ latest: s })]} />
                </span>
              </li>
            ))}
          </ul>
        </Disclosure>
      </Card>

      <Card className="px-4 py-3">
        <Disclosure summary={<span className="inline-flex items-center gap-2"><Info className="size-4" aria-hidden />פרטים טכניים</span>}>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
            <dt className="text-muted">קוד נקודה</dt>
            <dd className="num text-start">{site.id}</dd>
            <dt className="text-muted">מקור</dt>
            <dd>{BATHING_SOURCE}, תוצאות דיגום בנחלים</dd>
            <dt className="text-muted">מיקום</dt>
            <dd>המפה הרשמית של המשרד: <span className="num">{site.lat.toFixed(5)}, {site.lng.toFixed(5)}</span></dd>
          </dl>
        </Disclosure>
      </Card>
    </div>
  );
}
