'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ChevronLeft, Search } from 'lucide-react';
import { BATHING_SITES, bathingStatus, overLimitPercent } from '@/lib/bathing';
import { REGION_LABEL } from '@/lib/geo';
import { STATUS_LABEL, ageLabel, exceedances, fmt, type Status } from '@/lib/quality';
import { countByStatus, rateAll, type RatedStation } from '@/lib/stations';
import type { BathingSite } from '@/lib/types';
import { useNow } from '@/hooks/useNow';
import { REGION_CHOICES, useRegion } from '@/hooks/useRegion';
import { Card, Chip, PageHeader } from '@/components/ui/Card';
import { StatusDot } from '@/components/ui/Status';

const RANK: Record<Status, number> = { safe: 0, caution: 1, danger: 2, unknown: 3 };
const DOT: Record<Status, string> = { safe: 'bg-safe', caution: 'bg-caution', danger: 'bg-danger', unknown: 'bg-unknown' };

type View = 'bathing' | 'streams' | 'recent';
const VIEWS: { view: View; href: string; label: string }[] = [
  { view: 'bathing', href: '/streams', label: 'אתרי רחצה' },
  { view: 'streams', href: '/streams?view=streams', label: 'כל התחנות' },
  { view: 'recent', href: '/streams?view=recent', label: 'דגימות אחרונות' },
];

/**
 * The "נחלים" tab, with three views.
 * - אתרי רחצה (default, like the map): the Ministry of Health bathing sites; a row opens its page.
 * - כל התחנות (?view=streams): every station, grouped by stream, streams with a green station first.
 * - דגימות אחרונות (?view=recent, was the separate updates page): recent samples, newest first.
 */
export default function StreamsList() {
  // Ages and the "old station" filter depend on today's date, so the list waits for the browser's clock
  // (the page is pre-rendered at build time; see useNow).
  const now = useNow();
  const rated = useMemo(() => (now ? rateAll(now) : null), [now]);
  const param = useSearchParams().get('view');
  const view: View = param === 'recent' || param === 'streams' ? param : 'bathing';
  const [region, setRegion] = useRegion();
  const [q, setQ] = useState('');
  const [showOld, setShowOld] = useState(false);
  const [onlyAlerts, setOnlyAlerts] = useState(false);

  // The stations this view shows (before grouping / sorting).
  const shown = useMemo(() => {
    if (!rated || view === 'bathing') return null;
    return rated.filter((r) =>
      (region === 'all' || r.station.region === region)
      && (!q || r.station.stream.includes(q) || r.station.name.includes(q))
      && (view === 'recent'
        ? !r.old && (!onlyAlerts || r.assessment.status === 'danger' || r.assessment.status === 'caution')
        : showOld || !r.old));
  }, [rated, region, q, view, showOld, onlyAlerts]);

  const groups = useMemo(() => {
    if (!shown || view !== 'streams') return null;
    const map = new Map<string, RatedStation[]>();
    for (const r of shown) {
      if (!map.has(r.station.stream)) map.set(r.station.stream, []);
      map.get(r.station.stream)!.push(r);
    }
    return [...map.entries()]
      .map(([stream, list]) => ({
        stream,
        list: list.sort((a, b) => RANK[a.assessment.status] - RANK[b.assessment.status]),
        // A stream's place in the list = its best recent station ("is there anywhere to swim?").
        best: list.reduce((b, r) => (RANK[r.assessment.status] < RANK[b] ? r.assessment.status : b), 'unknown' as Status),
      }))
      .sort((a, b) => RANK[a.best] - RANK[b.best] || a.stream.localeCompare(b.stream, 'he'));
  }, [shown, view]);

  const recent = useMemo(
    () => (shown && view === 'recent' ? [...shown].sort((a, b) => b.station.latest.d.localeCompare(a.station.latest.d)) : null),
    [shown, view],
  );

  const counts = shown ? countByStatus(shown) : null;

  return (
    <div>
      <PageHeader title="נחלים ואתרי רחצה" />

      <div className="mb-3 flex flex-col gap-3">
        {/* View switch: links, so the view is in the URL and the back button works */}
        <nav className="grid grid-cols-3 gap-1 rounded-xl border border-border bg-surface-2 p-1" aria-label="תצוגה">
          {VIEWS.map((v) => (
            <Link
              key={v.view}
              href={v.href}
              replace
              scroll={false}
              aria-current={view === v.view ? 'page' : undefined}
              className={`rounded-lg py-2 text-center text-sm font-semibold transition-colors ${
                view === v.view ? 'bg-surface text-fg shadow-card' : 'text-muted hover:text-fg'
              }`}
            >
              {v.label}
            </Link>
          ))}
        </nav>

        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 right-3.5 size-[18px] -translate-y-1/2 text-muted" aria-hidden />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value.trim())}
            placeholder={view === 'bathing' ? 'חיפוש נחל או אתר רחצה…' : 'חיפוש נחל או תחנה…'}
            aria-label={view === 'bathing' ? 'חיפוש נחל או אתר רחצה' : 'חיפוש נחל או תחנה'}
            className="h-11 w-full rounded-xl border border-border bg-surface pr-10 pl-3 outline-none focus:border-accent"
          />
        </div>

        {view !== 'bathing' && <div className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4">
          {REGION_CHOICES.map((r) => (
            <Chip key={r} active={region === r} onClick={() => setRegion(r)}>{REGION_LABEL[r]}</Chip>
          ))}
          <span className="mx-1 w-px shrink-0 bg-border" aria-hidden />
          {view === 'recent' ? (
            <Chip active={onlyAlerts} onClick={() => setOnlyAlerts(!onlyAlerts)}>אזהרות בלבד</Chip>
          ) : (
            <Chip active={showOld} onClick={() => setShowOld(!showOld)} title="תחנות שלא נדגמו מעל 3 שנים">כולל ישנות</Chip>
          )}
        </div>}
      </div>

      {/* One-line summary of what's shown (was the status ring card) */}
      {counts && (
        <p className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
          {(['safe', 'caution', 'danger'] as const).map((s) => (
            <span key={s} className="inline-flex items-center gap-1">
              <span className={`size-2 rounded-full ${DOT[s]}`} aria-hidden />
              <span className="num font-semibold text-fg">{counts[s]}</span> {STATUS_LABEL[s]}
            </span>
          ))}
          {view === 'streams' && <span className="ms-auto">המספר: קוליפורמים צואתיים <bdi dir="ltr">cfu/100ml</bdi></span>}
        </p>
      )}

      {view === 'bathing' && <BathingList q={q} now={now} />}

      {view !== 'bathing' && !shown && <p className="py-10 text-center text-muted">טוען תחנות…</p>}
      {shown?.length === 0 && <p className="py-10 text-center text-muted">לא נמצאו תחנות. אפשר לבחור אזור אחר או לנקות את החיפוש.</p>}

      {groups && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {groups.map((g) => {
            const safe = g.list.filter((r) => r.assessment.status === 'safe').length;
            return (
              <Card key={g.stream}>
                <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
                  <h2 className="text-base font-bold">{g.stream}</h2>
                  <div className="flex items-center gap-2">
                    <span className="flex gap-0.5" aria-hidden>
                      {g.list.slice(0, 8).map((r) => <span key={r.station.id} className={`size-2 rounded-full ${DOT[r.assessment.status]}`} />)}
                    </span>
                    <span className="text-xs text-muted"><span className="num">{safe}/{g.list.length}</span> בתקן</span>
                  </div>
                </div>
                <ul className="divide-y divide-border">{g.list.map((r) => <StreamRow key={r.station.id} r={r} now={now!} />)}</ul>
              </Card>
            );
          })}
        </div>
      )}

      {recent && recent.length > 0 && (
        <Card>
          <ul className="divide-y divide-border">{recent.map((r) => <RecentRow key={r.station.id} r={r} now={now!} />)}</ul>
        </Card>
      )}
    </div>
  );
}

/** Bathing sites by stream: the best place first, by the last test and then by how often it was over the limit. */
function BathingList({ q, now }: { q: string; now: Date | null }) {
  const order = (a: BathingSite, b: BathingSite) =>
    RANK[bathingStatus(a)] - RANK[bathingStatus(b)] || overLimitPercent(a) - overLimitPercent(b);
  const groups = new Map<string, BathingSite[]>();
  for (const s of [...BATHING_SITES].sort(order)) {
    if (q && !s.stream.includes(q) && !s.name.includes(q)) continue;
    groups.set(s.stream, [...(groups.get(s.stream) ?? []), s]);
  }
  if (!groups.size) return <p className="py-10 text-center text-muted">לא נמצאו אתרי רחצה. אפשר לחפש גם ב&quot;כל התחנות&quot;.</p>;
  return (
    <>
      <p className="mb-3 text-xs leading-relaxed text-muted">
        <span className="num font-semibold text-fg">{BATHING_SITES.length}</span> אתרים בצפון שמשרד הבריאות בודק. המספר: קוליפורמים צואתיים <bdi dir="ltr">cfu/100ml</bdi> בבדיקה האחרונה (סף 400).
      </p>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {[...groups].map(([stream, list]) => (
          <Card key={stream}>
            <h2 className="border-b border-border px-4 py-3 text-base font-bold">{stream}</h2>
            <ul className="divide-y divide-border">
              {list.map((s) => (
                <li key={s.id}>
                  <Link href={`/bathing/${s.id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-surface-hover">
                    <StatusDot status={bathingStatus(s)} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold">{s.name}</div>
                      <div className="text-xs text-muted">
                        {now && <>{ageLabel(s.latest.d, now)} · </>}מעל הסף ב-<span className="num">{overLimitPercent(s)}%</span> מהבדיקות
                      </div>
                    </div>
                    <div className="num text-sm font-semibold">{s.latest.v.Fcoli == null ? '' : `${s.latest.q?.Fcoli ?? ''}${fmt(s.latest.v.Fcoli)}`}</div>
                    <ChevronLeft className="size-4 text-faint" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>
    </>
  );
}

function StreamRow({ r, now }: { r: RatedStation; now: Date }) {
  const f = r.station.latest.v.Fcoli;
  return (
    <li>
      <Link href={`/station/${r.station.id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-surface-hover">
        <StatusDot status={r.assessment.status} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold">{r.station.name}</div>
          <div className={`text-xs ${r.old ? 'text-caution' : 'text-faint'}`}>{ageLabel(r.station.latest.d, now)}</div>
        </div>
        {f != null && <div className="num text-sm font-semibold">{fmt(f)}</div>}
        <ChevronLeft className="size-4 text-faint" aria-hidden />
      </Link>
    </li>
  );
}

/** One recent sample: station, its main reason (or verdict), and how long ago it was taken. */
function RecentRow({ r, now }: { r: RatedStation; now: Date }) {
  const issues = exceedances(r.assessment);
  const top = issues[0];
  return (
    <li>
      <Link href={`/station/${r.station.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-surface-hover">
        <StatusDot status={r.assessment.status} />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <span className="truncate text-sm font-semibold">{r.station.stream} · {r.station.name}</span>
            <span className="shrink-0 text-xs text-faint">{ageLabel(r.station.latest.d, now)}</span>
          </div>
          <div className="truncate text-xs text-muted">
            {top ? (
              <>
                {/* Value without the unit (it's on the station page), so the line fits a phone */}
                {top.name} <bdi dir="ltr" className="num font-semibold text-fg">{fmt(top.value)}</bdi> · {top.limitText}
                {issues.length > 1 && <> · <span className="num">+{issues.length - 1}</span></>}
              </>
            ) : r.assessment.headline}
          </div>
        </div>
        <ChevronLeft className="size-4 shrink-0 text-faint" aria-hidden />
      </Link>
    </li>
  );
}
