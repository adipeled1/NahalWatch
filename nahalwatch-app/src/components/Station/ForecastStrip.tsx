import { TrendingUp } from 'lucide-react';
import type { forecastFcoli } from '@/lib/models';
import { STATUS_RANK, fmt, severityOf, type Severity, type Status } from '@/lib/quality';

type Forecast = NonNullable<ReturnType<typeof forecastFcoli>>;
// Day.month only ("30.11"): with a weekday the 12px label wraps in a quarter of a phone's width.
const dayFmt = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'numeric' });

const TONE: Record<Severity, { text: string; bg: string; label: string }> = {
  danger: { text: 'text-danger', bg: 'bg-danger-soft', label: 'אזהרה' },
  caution: { text: 'text-caution', bg: 'bg-caution-soft', label: 'חשוד' },
  ok: { text: 'text-safe', bg: 'bg-safe-soft', label: 'תקין' },
};
const BY_RANK: Severity[] = ['ok', 'caution', 'danger'];
const SEV_RANK: Record<Severity, number> = { ok: 0, caution: 1, danger: 2 };

/**
 * The forecast in one line, for the map card: the range of the next 3 days and their worst color,
 * e.g. "תחזית ל-3 ימים: 260–370 · חשוד". Same rule as the strip: never better than the measured status.
 */
export function ForecastLine({ forecast, status }: { forecast: Forecast; status: Status }) {
  const days = forecast.points.length > 1 ? forecast.points.slice(1) : forecast.points;
  const values = days.map((p) => p.value);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const worst = Math.max(STATUS_RANK[status], ...days.map((p) => SEV_RANK[severityOf('Fcoli', p.value)]));
  const c = TONE[BY_RANK[worst]];
  return (
    <div className="flex items-center gap-2 text-xs text-muted">
      <TrendingUp className="size-4 shrink-0 text-water" aria-hidden />
      <span>
        תחזית ל-3 ימים (קוליפורמים):{' '}
        <bdi dir="ltr" className="num font-semibold text-fg">{lo === hi ? fmt(lo) : `${fmt(lo)}–${fmt(hi)}`}</bdi>
        {' · '}<span className={`font-semibold ${c.text}`}>{c.label}</span>
      </span>
    </div>
  );
}

/**
 * Today + 3 days of modelled fecal coliforms (logistic growth toward the seasonal level).
 * The model can predict a drop, but only a new sample can clear a warning: a day is never shown in
 * a better color than the measured status (`status`), so the strip can't say "תקין" under "לא להיכנס".
 */
export function ForecastStrip({ forecast, status }: { forecast: Forecast; status: Status }) {
  const floor = STATUS_RANK[status];
  const held = forecast.points.some((p) => SEV_RANK[severityOf('Fcoli', p.value)] < floor);
  return (
    <div>
      <ol className="grid grid-cols-4 gap-1.5">
        {forecast.points.map((p, i) => {
          const c = TONE[BY_RANK[Math.max(SEV_RANK[severityOf('Fcoli', p.value)], floor)]];
          return (
            <li key={p.date} className={`rounded-lg px-1.5 py-1.5 text-center ${c.bg}`}>
              <div className="text-xs text-muted">{i === 0 ? 'היום' : dayFmt.format(new Date(p.date))}</div>
              <div className={`num text-sm font-bold ${c.text}`}>{fmt(p.value)}</div>
              <div className={`text-xs font-semibold ${c.text}`}>{c.label}</div>
            </li>
          );
        })}
      </ol>
      {held && (
        <p className="mt-1.5 text-xs leading-relaxed text-muted">
          המודל צופה ירידה, אבל הצבע נשאר לפי הדגימה האחרונה: רק דגימה חדשה יכולה לבטל אזהרה.
        </p>
      )}
    </div>
  );
}
