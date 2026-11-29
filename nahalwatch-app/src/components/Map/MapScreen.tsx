'use client';
import dynamic from 'next/dynamic';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Check, ChevronDown, Crosshair, History, Home, Layers, Search, X } from 'lucide-react';
import { HOME_VIEW, REGION_BOUNDS, REGION_LABEL, distanceKm } from '@/lib/geo';
import type { Status } from '@/lib/quality';
import { STATUS_LABEL } from '@/lib/quality';
import { countByStatus, rateAll } from '@/lib/stations';
import { REGION_CHOICES, setRegion, storedRegion, useRegion, type RegionChoice } from '@/hooks/useRegion';
import { Chip } from '@/components/ui/Card';
import StationSummary from '@/components/Station/StationSummary';
import type { FlyTarget } from './StreamMap';

const StreamMap = dynamic(() => import('./StreamMap'), {
  ssr: false,
  loading: () => <div className="grid h-full w-full place-items-center bg-surface-2 text-sm text-muted">טוען מפה…</div>,
});

const STATUS_ORDER: Status[] = ['safe', 'caution', 'danger', 'unknown'];
const LEGEND_DOT: Record<Status, string> = { safe: 'bg-safe', caution: 'bg-caution', danger: 'bg-danger', unknown: 'bg-unknown' };

export default function MapScreen() {
  const rated = useMemo(() => rateAll(), []);
  // Shareable deep link: /?station=<id> opens the map on that station's card.
  const linkedId = useSearchParams().get('station');
  const linked = rated.find((r) => r.station.id === linkedId) ?? null;

  // The region is shared with the streams tab (useRegion). A deep link switches it to the station's region.
  const [region] = useRegion();
  const linkedRegion = linked?.station.region;
  useEffect(() => { if (linkedRegion) setRegion(linkedRegion); }, [linkedRegion]);
  const [statuses, setStatuses] = useState<Set<Status>>(new Set(STATUS_ORDER));
  const [showOld, setShowOld] = useState(linked?.old ?? false);
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(linked?.station.id ?? null);
  // The map opens on the Jordan sources; if another region was chosen earlier, it opens there instead.
  // (This component only renders in the browser: useSearchParams makes it skip static rendering.)
  const [flyTo, setFlyTo] = useState<FlyTarget | null>(() => {
    if (linked) return { kind: 'point', lat: linked.station.lat, lng: linked.station.lng, zoom: 12 };
    const saved = storedRegion();
    return saved === 'north' ? null : { kind: 'bounds', bounds: REGION_BOUNDS[saved] };
  });
  const [userPos, setUserPos] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [layer, setLayer] = useState<'street' | 'satellite'>('street');
  const [legendOpen, setLegendOpen] = useState(false);
  const [viewMenuOpen, setViewMenuOpen] = useState(false);

  const visible = useMemo(
    () => rated.filter((r) =>
      (region === 'all' || r.station.region === region)
      && statuses.has(r.assessment.status)
      && (showOld || !r.old)),
    [rated, region, statuses, showOld],
  );
  const counts = countByStatus(visible);
  const selected = rated.find((r) => r.station.id === selectedId) ?? null;

  const q = query.trim();
  const matches = q.length >= 2
    ? rated.filter((r) => r.station.name.includes(q) || r.station.stream.includes(q)).slice(0, 8)
    : [];

  const pick = (id: string) => {
    const r = rated.find((x) => x.station.id === id);
    if (!r) return;
    setSelectedId(id);
    setFlyTo({ kind: 'point', lat: r.station.lat, lng: r.station.lng });
    if (r.old) setShowOld(true);
    if (region !== 'all' && r.station.region !== region) setRegion('all');
    setQuery('');
  };

  const chooseRegion = (r: RegionChoice) => {
    setRegion(r);
    setFlyTo({ kind: 'bounds', bounds: REGION_BOUNDS[r] });
  };

  const toggleStatus = (s: Status) => {
    const next = new Set(statuses);
    if (next.has(s) && next.size > 1) next.delete(s);
    else next.add(s);
    setStatuses(next);
  };

  const locate = () => {
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const pos = { lat: p.coords.latitude, lng: p.coords.longitude };
        setUserPos(pos);
        setLocating(false);
        // "SOS safety": jump to the nearest station with recent data.
        const nearest = rated
          .filter((r) => !r.old)
          .map((r) => ({ r, km: distanceKm(pos, r.station) }))
          .sort((a, b) => a.km - b.km)[0];
        setRegion('all');
        if (nearest && nearest.km < 60) pick(nearest.r.station.id);
        else setFlyTo({ kind: 'point', ...pos, zoom: 11 });
      },
      () => setLocating(false),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
    );
  };

  return (
    <div className="relative h-[calc(100dvh-57px-64px-env(safe-area-inset-bottom))] lg:h-dvh">
      <StreamMap
        items={visible.map((r) => ({ station: r.station, status: r.assessment.status, stale: r.old }))}
        selectedId={selectedId}
        onSelect={setSelectedId}
        flyTo={flyTo}
        userPos={userPos}
        layer={layer}
      />

      {/* ── Top controls ── */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-[500] flex flex-col gap-2 p-3 lg:max-w-[440px]">
        <div className="pointer-events-auto relative">
          <Search className="pointer-events-none absolute top-1/2 right-3.5 size-[18px] -translate-y-1/2 text-muted" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="חיפוש נחל או תחנה…"
            aria-label="חיפוש נחל או תחנה"
            className="h-11 w-full rounded-xl border border-border bg-surface pr-10 pl-10 text-[15px] shadow-pop outline-none placeholder:text-faint focus:border-accent"
          />
          {query && (
            <button type="button" onClick={() => setQuery('')} aria-label="ניקוי חיפוש" className="absolute top-1/2 left-2 grid size-8 -translate-y-1/2 place-items-center rounded-full text-muted">
              <X className="size-4" />
            </button>
          )}
          {matches.length > 0 && (
            <ul className="absolute inset-x-0 top-12 overflow-hidden rounded-xl border border-border bg-surface shadow-pop">
              {matches.map((r) => (
                <li key={r.station.id}>
                  <button type="button" onClick={() => pick(r.station.id)} className="flex w-full items-center gap-2 px-3 py-2.5 text-start text-sm hover:bg-surface-hover">
                    <span className={`size-2.5 shrink-0 rounded-full ${LEGEND_DOT[r.assessment.status]}`} aria-hidden />
                    <span className="font-semibold">{r.station.stream}</span>
                    <span className="truncate text-muted">{r.station.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="scrollbar-none pointer-events-auto -mx-3 flex gap-2 overflow-x-auto px-3 pb-1">
          {REGION_CHOICES.map((r) => (
            <Chip key={r} active={region === r} onClick={() => chooseRegion(r)}>{REGION_LABEL[r]}</Chip>
          ))}
        </div>
      </div>

      {/* ── Legend / filter: one-line count pill, opens into the status filter + old stations ── */}
      {/* items-end: in RTL that's the left edge, so the pill keeps its width when the panel opens */}
      <div className={`absolute top-[112px] left-3 z-[500] flex-col items-end ${selected ? 'hidden lg:flex' : 'flex'}`}>
        <button
          type="button"
          onClick={() => setLegendOpen(!legendOpen)}
          aria-expanded={legendOpen}
          aria-label={`מקרא וסינון: ${STATUS_ORDER.map((s) => `${counts[s]} ${STATUS_LABEL[s]}`).join(', ')}`}
          className="flex h-9 items-center gap-2.5 rounded-full border border-border bg-surface/95 px-3 text-xs font-semibold shadow-pop backdrop-blur"
        >
          {STATUS_ORDER.filter((s) => s !== 'unknown' || counts.unknown > 0).map((s) => (
            <span key={s} className="inline-flex items-center gap-1" aria-hidden>
              <span className={`size-2.5 rounded-full ${LEGEND_DOT[s]} ${statuses.has(s) ? '' : 'opacity-30'}`} />
              <span className="num">{counts[s]}</span>
            </span>
          ))}
          <ChevronDown className={`size-3.5 text-muted transition-transform ${legendOpen ? 'rotate-180' : ''}`} aria-hidden />
        </button>
        {legendOpen && (
          <div className="mt-1.5 w-48 rounded-xl border border-border bg-surface/95 p-1.5 shadow-pop backdrop-blur">
            <ul className="flex flex-col">
              {STATUS_ORDER.map((s) => (
                <li key={s}>
                  <button
                    type="button"
                    onClick={() => toggleStatus(s)}
                    aria-pressed={statuses.has(s)}
                    className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-semibold ${statuses.has(s) ? '' : 'opacity-40'}`}
                  >
                    <span className={`size-3 rounded-full ${LEGEND_DOT[s]}`} aria-hidden />
                    <span className="flex-1 text-start">{STATUS_LABEL[s]}</span>
                    <span className="num text-muted">{counts[s]}</span>
                  </button>
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={() => setShowOld(!showOld)}
              aria-pressed={showOld}
              className="mt-1 flex w-full items-center gap-2 rounded-lg border-t border-border px-2 pt-2 pb-1.5 text-xs font-semibold"
            >
              <History className="size-3.5 text-muted" aria-hidden />
              <span className="flex-1 text-start">תחנות ישנות (3+ שנים)</span>
              {showOld && <Check className="size-3.5 text-accent" aria-hidden />}
            </button>
          </div>
        )}
      </div>

      {/* ── Map buttons: "my location" up front; layer + home view behind one button ── */}
      <div className={`absolute bottom-4 left-3 z-[500] flex flex-col items-start gap-2 ${selected ? 'max-lg:hidden' : ''}`}>
        {viewMenuOpen && (
          <div className="flex flex-col rounded-xl border border-border bg-surface p-1 text-sm font-semibold shadow-pop">
            <button
              type="button"
              onClick={() => { setLayer(layer === 'street' ? 'satellite' : 'street'); setViewMenuOpen(false); }}
              className="flex items-center gap-2 rounded-lg px-3 py-2 text-start hover:bg-surface-hover"
            >
              <Layers className="size-4 text-muted" aria-hidden />
              {layer === 'street' ? 'תצלום אוויר' : 'מפת רחובות'}
            </button>
            <button
              type="button"
              onClick={() => {
                setRegion('north');
                setFlyTo({ kind: 'point', lat: HOME_VIEW.center[0], lng: HOME_VIEW.center[1], zoom: HOME_VIEW.zoom });
                setViewMenuOpen(false);
              }}
              className="flex items-center gap-2 rounded-lg px-3 py-2 text-start hover:bg-surface-hover"
            >
              <Home className="size-4 text-muted" aria-hidden />
              מקורות הירדן
            </button>
          </div>
        )}
        <MapButton label="תצוגת המפה" onClick={() => setViewMenuOpen(!viewMenuOpen)} expanded={viewMenuOpen}>
          <Layers className="size-5" />
        </MapButton>
        <MapButton label="מיקום שלי — התחנה הקרובה" onClick={locate} busy={locating}><Crosshair className="size-5" /></MapButton>
      </div>

      {/* ── Selected station: bottom sheet (mobile) / floating card (desktop) ── */}
      {selected && (
        <div className="absolute inset-x-0 bottom-0 z-[600] max-h-[72%] overflow-y-auto rounded-t-3xl border-t border-border bg-surface shadow-pop lg:inset-x-auto lg:top-[112px] lg:right-3 lg:bottom-auto lg:max-h-[calc(100%-124px)] lg:w-[416px] lg:rounded-2xl lg:border">
          <div className="mx-auto mt-2 h-1.5 w-10 rounded-full bg-border-strong lg:hidden" aria-hidden />
          <StationSummary rated={selected} all={rated} onClose={() => setSelectedId(null)} onPick={pick} />
        </div>
      )}
    </div>
  );
}

function MapButton({ children, label, onClick, busy, expanded }: { children: React.ReactNode; label: string; onClick: () => void; busy?: boolean; expanded?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-expanded={expanded}
      title={label}
      className={`grid size-11 place-items-center rounded-full border border-border bg-surface text-fg shadow-pop hover:bg-surface-hover ${busy ? 'animate-pulse text-accent' : ''}`}
    >
      {children}
    </button>
  );
}
