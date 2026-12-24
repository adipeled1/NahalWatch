'use client';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Bug, CalendarRange, GitCompareArrows, Sprout } from 'lucide-react';
import { STATIONS, STATION_BY_ID } from '@/lib/stationIndex';
import { useSeries } from '@/hooks/useSeries';
import {
  FORECAST_RATE, backtestSeasonal, hasModelHistory, logisticSeries, lotkaVolterra, lotkaVolterraEquilibrium, typicalLevel,
} from '@/lib/models';
import { FCOLI_RULE, fmt, severityOf } from '@/lib/quality';
import { useNow } from '@/hooks/useNow';
import { Card, CardHeader, PageHeader, Stat } from '@/components/ui/Card';
import { Slider } from '@/components/ui/Slider';
import { LoadError } from '@/components/ui/LoadError';
import { BAR_CURSOR, LINE_CURSOR, TOOLTIP } from '@/components/ui/chartTooltip';

const MONTHS = ['ינו׳', 'פבר׳', 'מרץ', 'אפר׳', 'מאי', 'יוני', 'יולי', 'אוג׳', 'ספט׳', 'אוק׳', 'נוב׳', 'דצמ׳'];
// Official fecal-coliform limits (Ministry of Health), from RULES in quality.ts.
const FCOLI_CAUTION = FCOLI_RULE.cautionAbove!;
const FCOLI_DANGER = FCOLI_RULE.dangerAbove!;
const DEFAULT_ID = 's734'; // Hermon @ Kfar Szold bridge — longest record near the Jordan sources

// Stations with enough bacteria history to model.
const CANDIDATES = STATIONS
  .filter(hasModelHistory)
  .sort((a, b) => b.lat - a.lat);

export default function ModelsLab() {
  // ?station=<id> (the link from a station page's forecast) opens the lab on that station, any
  // station: one with a short bacteria history joins the list, with a note that the model is weaker.
  const param = useSearchParams().get('station');
  const linked = param && STATION_BY_ID[param] ? param : null;
  const [id, setId] = useState(linked ?? (STATION_BY_ID[DEFAULT_ID] ? DEFAULT_ID : CANDIDATES[0].id));
  // A station that came in by link but isn't in the list stays in the dropdown for this visit,
  // so the dropdown always shows the station the charts are drawn for.
  const [extraId, setExtraId] = useState(linked);
  // A new ?station= while the lab is already open (back/forward, or the Models tab after a link)
  // switches to that station.
  const [seenLink, setSeenLink] = useState(linked);
  if (linked !== seenLink) {
    setSeenLink(linked);
    if (linked) {
      setId(linked);
      setExtraId(linked);
    }
  }
  const station = STATION_BY_ID[id];
  const options = extraId && !CANDIDATES.some((s) => s.id === extraId) ? [STATION_BY_ID[extraId], ...CANDIDATES] : CANDIDATES;
  // K defaults to this month's median: wait for the browser's clock (the page is pre-rendered).
  const now = useNow();

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="מעבדת מודלים אקולוגיים"
        subtitle="מריצים מודלים מקובלים באקולוגיה ובודקים עד כמה הם מתאימים למה שנמדד בנחלים."
      >
        <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
          תחנה
          <select
            value={id}
            onChange={(e) => setId(e.target.value)}
            className="h-10 max-w-[320px] rounded-xl border border-border bg-surface px-3 text-sm text-fg"
          >
            {options.map((s) => <option key={s.id} value={s.id}>{s.stream} · {s.name}</option>)}
          </select>
        </label>
      </PageHeader>

      {!hasModelHistory(station) && (
        <p className="rounded-xl border border-border bg-surface-2 px-4 py-3 text-sm text-muted">
          לתחנה הזו יש מעט מדידות חיידקים לאורך השנים, ולכן המודלים כאן פחות אמינים מאשר בתחנות האחרות ברשימה.
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {now ? (
          <LogisticCard key={`log-${id}`} stationId={id} now={now} />
        ) : (
          <Card className="grid h-80 place-items-center text-sm text-muted">טוען מודל…</Card>
        )}
        <SeasonCard monthly={station.fcoliMonthly ?? []} />
      </div>
      <BacktestCard stationId={id} />
      <LotkaVolterraCard />
    </div>
  );
}

function LogisticCard({ stationId, now }: { stationId: string; now: Date }) {
  const s = STATION_BY_ID[stationId];
  const k0 = Math.round(typicalLevel(s, now)?.value ?? 500);
  const n00 = Math.round(s.latest.v.Fcoli ?? 50);
  const [n0, setN0] = useState(Math.max(1, n00));
  const [k, setK] = useState(Math.max(1, k0));
  const [r, setR] = useState(FORECAST_RATE);
  const data = useMemo(() => logisticSeries(n0, r, k, 14), [n0, r, k]);
  const day = data.find((d) => Math.abs(d.value - k) / k < 0.05)?.t;

  return (
    <Card>
      <CardHeader icon={<Sprout className="size-4" />} title="מודל גידול לוגיסטי" subtitle="dN/dt = r·N·(1 − N/K) · חזרה לרמה הרגילה אחרי מדידה חריגה" />
      <div className="flex flex-col gap-3 px-4 pb-4">
        <p className="text-xs leading-relaxed text-muted">
          העקומה מתחילה במדידה האחרונה (N₀) ומתקרבת אל K. r קובע כמה מהר, ביחידות של 1 ליום.
        </p>
        <p className="rounded-lg bg-surface-2 p-2.5 text-xs leading-relaxed text-muted">
          <b className="text-fg">מגבלה:</b> באקולוגיה K הוא כושר הנשיאה, כלומר האוכלוסייה הגדולה ביותר שהסביבה יכולה לקיים. חיידקים צואתיים כמעט לא מתרבים בנחל: הם מגיעים עם ביוב ורובם דועכים.
          אין לנו דרך למדוד K אמיתי, ולכן K כאן הוא הרמה האופיינית לחודש (חציון המדידות). זו המחשה של חזרה לרמה הרגילה, וגם r הוא הנחה שלנו.
        </p>
        <div className="h-52" dir="ltr">
          <ResponsiveContainer>
            <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="t" type="number" domain={[0, 14]} tickCount={8} stroke="var(--faint)" fontSize={12} tickFormatter={(t) => `${t}d`} />
              <YAxis stroke="var(--faint)" fontSize={12} width={48} tickFormatter={(v) => fmt(v)} />
              <Tooltip {...TOOLTIP} cursor={LINE_CURSOR} labelFormatter={(t) => `יום ${Number(t).toFixed(1)}`} formatter={(v) => [fmt(Math.round(Number(v))), 'cfu/100ml']} />
              <ReferenceLine y={k} stroke="var(--water)" strokeDasharray="4 4" label={{ value: 'K', fill: 'var(--water)', fontSize: 12, position: 'right' }} />
              <ReferenceLine y={FCOLI_DANGER} stroke="var(--danger)" strokeDasharray="5 4" />
              <ReferenceLine y={FCOLI_CAUTION} stroke="var(--caution)" strokeDasharray="5 4" />
              <Line dataKey="value" stroke="var(--accent)" strokeWidth={2.5} dot={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Slider label="N₀ — מדידה אחרונה" value={n0} min={1} max={Math.max(5000, n00 * 2)} step={1} onChange={setN0} />
          <Slider label="K — רמה עונתית" value={k} min={1} max={Math.max(5000, k0 * 2)} step={1} onChange={setK} />
          <Slider label="r — קצב ליום" value={r} min={0.05} max={2} step={0.05} onChange={setR} display={r.toFixed(2)} />
        </div>
        <p className="text-xs text-muted">
          {/* "Settled" = within 5% of K, from above or below. At t = 0 the last sample is already there. */}
          {day == null
            ? 'בטווח של שבועיים האוכלוסייה עוד לא מתייצבת.'
            : day === 0
              ? 'המדידה האחרונה כבר קרובה לרמה העונתית (פער של פחות מ-5%), ולכן האוכלוסייה כמעט לא משתנה.'
              : <>האוכלוסייה מתייצבת, כלומר מגיעה לטווח של 5% מהרמה העונתית, אחרי כ-<b className="num text-fg">{day.toFixed(1)}</b> ימים.</>}
        </p>
      </div>
    </Card>
  );
}

function SeasonCard({ monthly }: { monthly: (number | null)[] }) {
  const data = MONTHS.map((m, i) => ({ m, v: monthly[i] ?? null }));
  const missing = data.filter((d) => d.v == null).map((d) => d.m);
  const color = (v: number) => {
    const sev = severityOf('Fcoli', v);
    return sev === 'danger' ? 'var(--danger)' : sev === 'caution' ? 'var(--caution)' : 'var(--safe)';
  };
  return (
    <Card>
      <CardHeader icon={<CalendarRange className="size-4" />} title="עונתיות החיידקים" subtitle="חציון קוליפורמים צואתיים לפי חודש, מכל שנות הניטור" />
      <div className="px-4 pb-4">
        <div className="h-52" dir="ltr">
          <ResponsiveContainer>
            <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="m" stroke="var(--faint)" fontSize={12} reversed />
              <YAxis stroke="var(--faint)" fontSize={12} width={48} tickFormatter={(v) => fmt(v)} />
              <Tooltip {...TOOLTIP} cursor={BAR_CURSOR} formatter={(v) => [fmt(Number(v)), 'חציון cfu/100ml']} />
              <Bar dataKey="v" radius={[6, 6, 0, 0]}>
                {data.map((d) => <Cell key={d.m} fill={d.v == null ? 'none' : color(d.v)} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-muted">
          עמודה גבוהה היא חודש שבו הנחל מזוהם יותר בדרך כלל. {missing.length > 0 && <>אין מדידות בחודשים: {missing.join(', ')}.</>}
        </p>
      </div>
    </Card>
  );
}

function BacktestCard({ stationId }: { stationId: string }) {
  const { data: series, error, retry } = useSeries(stationId);
  const result = useMemo(() => (series ? backtestSeasonal(series) : null), [series]);
  const chart = result?.pairs.map((p) => ({ t: new Date(p.date).getTime(), measured: Math.max(1, p.measured), predicted: Math.max(1, p.predicted) })) ?? [];
  const within = result ? result.pairs.filter((p) => p.predicted / 3 <= p.measured && p.measured <= p.predicted * 3).length : 0;

  return (
    <Card>
      <CardHeader icon={<GitCompareArrows className="size-4" />} title="מודל מול שטח" subtitle="כל דגימה מול חציון אותו חודש בשנים אחרות. נבדקת הרמה העונתית, ולא העקומה הלוגיסטית" />
      <div className="px-4 pb-4">
        {error ? (
          <LoadError onRetry={retry} className="h-56" />
        ) : !result ? (
          <div className="grid h-56 place-items-center text-sm text-muted">טוען נתונים…</div>
        ) : (
          <>
            <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Stat label="דגימות שנבדקו" value={<span className="num">{result.pairs.length}</span>} />
              <Stat label="צבע רמזור נכון" value={<span className="num">{result.accuracy == null ? '—' : `${Math.round(result.accuracy * 100)}%`}</span>} />
              <Stat label="לשם השוואה: ניחוש קבוע" value={<span className="num">{result.baselineAccuracy == null ? '—' : `${Math.round(result.baselineAccuracy * 100)}%`}</span>} hint="תמיד הצבע הנפוץ בתחנה" />
              <Stat label="בטווח פי 3" value={<span className="num">{result.pairs.length ? `${Math.round((within / result.pairs.length) * 100)}%` : '—'}</span>} tone="water" />
            </div>
            <div className="h-60" dir="ltr">
              <ResponsiveContainer>
                <LineChart data={chart} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                  <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="t" type="number" scale="time" domain={['dataMin', 'dataMax']} tickFormatter={(t) => String(new Date(t).getFullYear())} stroke="var(--faint)" fontSize={12} />
                  <YAxis scale="log" domain={[1, 'auto']} allowDataOverflow stroke="var(--faint)" fontSize={12} width={52} tickFormatter={(v) => fmt(v)} />
                  <Tooltip {...TOOLTIP} cursor={LINE_CURSOR} labelFormatter={(t) => new Date(Number(t)).toLocaleDateString('he-IL')} formatter={(v, n) => [fmt(Number(v)), n === 'measured' ? 'נמדד' : 'מודל']} />
                  <Legend formatter={(v) => (v === 'measured' ? 'נמדד בשטח' : 'תחזית המודל')} wrapperStyle={{ fontSize: 12 }} />
                  <ReferenceLine y={FCOLI_DANGER} stroke="var(--danger)" strokeDasharray="5 4" />
                  <Line dataKey="measured" stroke="var(--water)" strokeWidth={1.5} dot={{ r: 2 }} isAnimationActive={false} />
                  <Line dataKey="predicted" stroke="var(--accent)" strokeWidth={2} strokeDasharray="6 3" dot={false} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-muted">
              {result.accuracy != null && result.baselineAccuracy != null && (result.accuracy > result.baselineAccuracy
                ? 'בתחנה הזו המודל העונתי מדויק יותר מניחוש קבוע. '
                : 'בתחנה הזו המודל העונתי לא מדויק יותר מניחוש קבוע, כלומר החודש לבדו לא מספיק כדי לנבא את הצבע. ')}
              המודל מפספס קפיצות פתאומיות, ולכן דגימה חדשה חשובה יותר ממנו.
            </p>
          </>
        )}
      </div>
    </Card>
  );
}

function LotkaVolterraCard() {
  const [r, setR] = useState(1.0);
  const [a, setA] = useState(0.1);
  const [b, setB] = useState(0.75);
  const [d, setD] = useState(1.5);
  const data = useMemo(() => lotkaVolterra({ r, a, b, d, initialPrey: 10, initialPredator: 5, days: 30 }), [r, a, b, d]);
  const equilibrium = lotkaVolterraEquilibrium({ r, a, b, d });

  return (
    <Card>
      <CardHeader icon={<Bug className="size-4" />} title="מודל לוטקה–וולטרה: חיידקים וטורפיהם" subtitle={<span className="num inline-block">dB/dt = r·B − a·B·P , dP/dt = b·a·B·P − d·P</span>} />
      <div className="grid gap-4 px-4 pb-4 lg:grid-cols-[1fr_260px]">
        <div>
          <div className="h-60" dir="ltr">
            <ResponsiveContainer>
              <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="t" type="number" domain={[0, 30]} stroke="var(--faint)" fontSize={12} tickFormatter={(t) => `${t}d`} />
                <YAxis stroke="var(--faint)" fontSize={12} width={40} />
                <Tooltip {...TOOLTIP} cursor={LINE_CURSOR} labelFormatter={(t) => `יום ${t}`} formatter={(v, n) => [Number(v).toFixed(1), n === 'prey' ? 'חיידקים (B)' : 'פרוטוזואה (P)']} />
                <Legend formatter={(v) => (v === 'prey' ? 'חיידקים (טרף)' : 'פרוטוזואה (טורף)')} wrapperStyle={{ fontSize: 12 }} />
                <Line dataKey="prey" stroke="var(--danger)" strokeWidth={2} dot={false} isAnimationActive={false} />
                <Line dataKey="predator" stroke="var(--water)" strokeWidth={2} dot={false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-muted">
            בנחל, חד-תאיים (פרוטוזואה) &quot;רועים&quot; חיידקים. כשיש הרבה חיידקים — הטורפים מתרבים ומורידים אותם, ואז הטורפים עצמם מתמעטים.
          </p>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            <b className="text-fg">המחשה בלבד:</b> אין לנו מדידות של פרוטוזואה, ולכן הפרמטרים כלליים והציר האנכי הוא ביחידות יחסיות. המודל לא מוכיח שתנודות בנחל נגרמות מטריפה.
            גם בספרות הממצאים חלוקים: לפי <bdi>Rochelle-Newall et al. (2015)</bdi>, בחלק מהמחקרים לטריפה הייתה השפעה משמעותית, ובאתר אחד לא נמצאה השפעה מובהקת על <bdi>E. coli</bdi>.
          </p>
        </div>
        <div className="flex flex-col gap-3">
          <Slider label="קצב הגידול של החיידקים, r (ליום)" value={r} min={0.2} max={2} step={0.05} onChange={setR} display={r.toFixed(2)} />
          <Slider label="קצב הטריפה, a (ליום, לכל טורף)" value={a} min={0.02} max={0.3} step={0.005} onChange={setA} display={a.toFixed(3)} />
          <Slider label="יעילות הטורף, b (חלק מהטרף שהופך לטורפים)" value={b} min={0.1} max={1} step={0.05} onChange={setB} display={b.toFixed(2)} />
          <Slider label="תמותת הטורף, d (ליום)" value={d} min={0.2} max={3} step={0.05} onChange={setD} display={d.toFixed(2)} />
          <p className="rounded-lg bg-surface-2 p-2.5 text-xs text-muted">
            נקודת שיווי משקל: <span className="num inline-block">B* = d/(a·b) = <b className="text-fg">{equilibrium.prey.toFixed(1)}</b></span>, <span className="num inline-block">P* = r/a = <b className="text-fg">{equilibrium.predator.toFixed(1)}</b></span>
          </p>
        </div>
      </div>
    </Card>
  );
}
