'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Grid3x3, Pause, Play } from 'lucide-react';
import {
  COLS, HOURS, ROWS, SPILL_START, baselineProfile, cellKm, colOf, simulate, summarize,
  type Scenario, type SimParams,
} from '@/lib/streamAutomaton';
import type { StreamProfile } from '@/lib/analysis';
import { fmt } from '@/lib/quality';
import { Card, CardHeader, Chip, Disclosure } from '@/components/ui/Card';
import { Slider } from '@/components/ui/Slider';
import { LINE_CURSOR, TOOLTIP } from '@/components/ui/chartTooltip';


const SCENARIOS: { key: Scenario; label: string; color: string; dash?: string }[] = [
  { key: 'base', label: 'בסיס', color: 'var(--cat-1)' },
  { key: 'stress', label: 'הפרעה', color: 'var(--cat-3)' },
  { key: 'recovery', label: 'שיקום', color: 'var(--cat-2)', dash: '6 3' },
];
// Normal levels in these streams are mostly 400-5,000 and spills reach 20,000 and up, so the color changes
// in between: normal water stays blue and the spill turns brown.
const LOG_MIN = Math.log10(3000);
const LOG_MAX = 5;
const shade = (c: number) => {
  const t = Math.min(1, Math.max(0, (Math.log10(Math.max(c, 1)) - LOG_MIN) / (LOG_MAX - LOG_MIN)));
  return `color-mix(in oklab, var(--sim-polluted) ${Math.round(t * 100)}%, var(--sim-clean))`;
};
const LEGEND = [3000, 10000, 30000, 100000];
const short = (v: number) => (v >= 1e6 ? `${fmt(v / 1e6)}M` : v >= 1000 ? `${fmt(v / 1000)}K` : fmt(v));
const round2 = (v: number) => fmt(Number(v.toPrecision(2)));

export default function StreamSimulation({ streams, limit, profileFrom }: { streams: StreamProfile[]; limit: number; profileFrom: number }) {
  const [key, setKey] = useState('harod');
  const stream = streams.find((s) => s.key === key)!;
  // The models above render only in the browser and push this card down, after the browser has already
  // jumped to #simulation. Jump again once they are in place.
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (window.location.hash !== '#simulation') return;
    const id = setTimeout(() => ref.current?.scrollIntoView(), 300);
    return () => clearTimeout(id);
  }, []);
  return (
    <div ref={ref} id="simulation" className="scroll-mt-20">
      <Card>
        <CardHeader
          icon={<Grid3x3 className="size-4" />}
          title="סימולציה מרחבית: איך זיהום נע בנחל"
          subtitle="אוטומט תאי: כל תא מתעדכן לפי התאים השכנים בלבד, בהשראת Game of Life"
          action={
            <select aria-label="נחל לסימולציה" value={key} onChange={(e) => setKey(e.target.value)} className="h-10 rounded-xl border border-border bg-surface px-3 text-sm text-fg">
              {streams.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}
            </select>
          }
        />
        <Simulation key={key} stream={stream} limit={limit} profileFrom={profileFrom} />
      </Card>
    </div>
  );
}

function Simulation({ stream, limit, profileFrom }: { stream: StreamProfile; limit: number; profileFrom: number }) {
  const { stations } = stream;
  const [scenario, setScenario] = useState<Scenario>('stress');
  const [hour, setHour] = useState(48);
  const [playing, setPlaying] = useState(false);
  const [p, setP] = useState<SimParams>({
    speed: 1, decay: 0.35, spillFactor: 1, repairAfter: 48, restoration: 0.3,
    spillIndex: Math.max(0, stations.findIndex((s) => s.id === stream.spillAt)),
  });
  const set = (patch: Partial<SimParams>) => setP((old) => ({ ...old, ...patch }));

  const runs = useMemo(() => Object.fromEntries(SCENARIOS.map(({ key }) => {
    const result = simulate(stations, p, key);
    return [key, { result, summary: summarize(stations, p, key, result, limit) }];
  })) as Record<Scenario, { result: ReturnType<typeof simulate>; summary: ReturnType<typeof summarize> }>, [stations, p, limit]);

  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => setHour((h) => Math.min(HOURS, h + 1)), 80);
    return () => clearInterval(id);
  }, [playing]);
  const running = playing && hour < HOURS;

  const { result } = runs[scenario];
  const km = cellKm(stations);
  const base = useMemo(() => baselineProfile(stations), [stations]);
  const profile = base.map((b, i) => ({ km: (i + 0.5) * km, base: b, now: result.along[hour][i] }));
  const compare = useMemo(() => Array.from({ length: HOURS / 2 + 1 }, (_, i) => ({
    t: i * 2, ...Object.fromEntries(SCENARIOS.map(({ key }) => [key, runs[key].result.overall[i * 2]])),
  })), [runs]);
  const repaired = SPILL_START + p.repairAfter;
  const spill = stations[p.spillIndex];
  const phase = scenario === 'base' ? 'מצב רגיל'
    : hour <= SPILL_START ? 'לפני הדליפה'
      : scenario === 'stress' || hour <= repaired ? 'הדליפה פעילה' : 'הדליפה תוקנה';

  return (
    <div className="flex flex-col gap-4 px-4 pb-4">
      <div className="flex flex-wrap gap-2" role="group" aria-label="תרחיש">
        {SCENARIOS.map((s) => <Chip key={s.key} active={s.key === scenario} onClick={() => setScenario(s.key)}>{s.label}</Chip>)}
      </div>
      <p className="text-sm leading-relaxed">
        {scenario === 'base' && <>הנחל ברמות הרגילות שלו, לפי חציוני המדידות בתחנות מאז <span className="num">{profileFrom}</span>. התרחיש הזה קבוע בכוונה: המודל כויל כך שבלי הפרעה שום דבר לא משתנה.</>}
        {scenario === 'stress' && <>דליפת ביוב ליד {spill.name} מתחילה בשעה <span className="num">{SPILL_START}</span> ונמשכת בלי תיקון.</>}
        {scenario === 'recovery' && <>אותה דליפה מתוקנת אחרי <span className="num">{p.repairAfter}</span> שעות, ובמקביל מקורות הזיהום הקבועים יורדים ב-<span className="num">{Math.round(p.restoration * 100)}%</span>.</>}
      </p>

      <div>
        <div className="mb-1 flex justify-between text-xs text-muted" dir="ltr"><span dir="rtl">מעלה הנחל ({stations[0].name})</span><span dir="rtl">מורד ({stations[stations.length - 1].name})</span></div>
        <svg viewBox={`0 0 ${COLS} ${ROWS}`} preserveAspectRatio="none" className="h-28 w-full rounded-lg border border-border" shapeRendering="crispEdges" role="img"
          aria-label={`מפת ריכוז החיידקים לאורך ${stream.name} בשעה ${hour}: ${phase}`}>
          {Array.from(result.frames[hour], (c, at) => (
            <rect key={at} x={Math.floor(at / ROWS)} y={at % ROWS} width={1} height={1} style={{ fill: shade(c) }} />
          ))}
        </svg>
        {scenario !== 'base' && (
          <div className="relative h-4 text-xs text-muted" dir="ltr" aria-hidden>
            <span className="absolute -translate-x-1/2" style={{ left: `${((colOf(stations, spill.km) + 0.5) / COLS) * 100}%` }}>▲ דליפה</span>
          </div>
        )}
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
          <span>כחול = ריכוז נמוך, חום = ריכוז גבוה (קוליפורמים ל-100 מ״ל):</span>
          {LEGEND.map((v, i) => <span key={v} className="inline-flex items-center gap-1"><i className="size-3 rounded-sm border border-border" style={{ background: shade(v) }} />{i === 0 && 'עד '}<span className="num">{short(v)}{i === LEGEND.length - 1 && '+'}</span></span>)}
        </div>
      </div>

      <div className="flex items-center gap-3">
        <button type="button" onClick={() => { if (running) { setPlaying(false); return; } if (hour >= HOURS) setHour(0); setPlaying(true); }}
          aria-label={running ? 'עצירה' : 'הפעלה'} className="grid size-10 shrink-0 place-items-center rounded-full bg-accent text-accent-fg hover:bg-accent-hover">
          {running ? <Pause className="size-4" /> : <Play className="size-4" />}
        </button>
        <div className="flex-1 [&>label>input]:w-full">
          <Slider label={`זמן · ${phase}`} value={hour} min={0} max={HOURS} step={1} onChange={(v) => { setPlaying(false); setHour(v); }} display={`${hour}h`} />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div>
          <h3 className="text-sm font-bold">הריכוז לאורך הנחל בשעה <span className="num">{hour}</span></h3>
          <div className="mt-1 h-56" dir="ltr">
            <ResponsiveContainer>
              <LineChart data={profile} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid stroke="var(--border)" vertical={false} />
                <XAxis dataKey="km" type="number" domain={[0, stations[stations.length - 1].km]} stroke="var(--faint)" fontSize={12} tickFormatter={(v) => `${Math.round(v)}km`} />
                <YAxis scale="log" domain={[10, 10000000]} ticks={[10, 1000, 100000, 10000000]} allowDataOverflow stroke="var(--faint)" fontSize={12} width={44} tickFormatter={short} />
                <Tooltip {...TOOLTIP} cursor={LINE_CURSOR} labelFormatter={(v) => `ק״מ ${Number(v).toFixed(1)}`} formatter={(v, n) => [round2(Number(v)), n === 'now' ? 'עכשיו' : 'רמה רגילה']} />
                <Legend formatter={(v) => <span className="text-muted">{v === 'now' ? 'עכשיו' : 'רמה רגילה'}</span>} wrapperStyle={{ fontSize: 12 }} />
                <ReferenceLine y={limit} stroke="var(--danger)" strokeDasharray="5 4" label={{ value: `סף ${limit}`, position: 'insideBottomRight', fill: 'var(--muted)', fontSize: 12 }} />
                <Line dataKey="base" stroke="var(--unknown)" strokeWidth={2} strokeDasharray="4 3" dot={false} isAnimationActive={false} />
                <Line dataKey="now" stroke="var(--sim-polluted)" strokeWidth={2} dot={false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div>
          <h3 className="text-sm font-bold">שלושת התרחישים: ממוצע גיאומטרי של כל הנחל</h3>
          <div className="mt-1 h-56" dir="ltr">
            <ResponsiveContainer>
              <LineChart data={compare} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid stroke="var(--border)" vertical={false} />
                <XAxis dataKey="t" type="number" domain={[0, HOURS]} ticks={[0, 24, 48, 72, 96, 120, 144, 168]} stroke="var(--faint)" fontSize={12} tickFormatter={(v) => `${v}h`} />
                <YAxis domain={[0, 'auto']} stroke="var(--faint)" fontSize={12} width={44} tickFormatter={short} />
                <Tooltip {...TOOLTIP} cursor={LINE_CURSOR} labelFormatter={(v) => `שעה ${v}`} formatter={(v, n) => [round2(Number(v)), SCENARIOS.find((s) => s.key === n)!.label]} />
                <Legend formatter={(v) => <span className="text-muted">{SCENARIOS.find((s) => s.key === v)!.label}</span>} wrapperStyle={{ fontSize: 12 }} />
                <ReferenceLine x={hour} stroke="var(--border-strong)" />
                {SCENARIOS.map((s) => <Line key={s.key} dataKey={s.key} stroke={s.color} strokeWidth={2} strokeDasharray={s.dash} dot={false} isAnimationActive={false} />)}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="overflow-x-auto overflow-y-hidden">
        <table className="w-full text-xs">
          <thead className="text-muted">
            <tr>
              <th className="py-1 text-start">תרחיש</th><th className="px-1 text-start">שיא מול הרגיל</th><th className="px-1 text-start">אורך שנפגע</th>
              <th className="px-1 text-start">מעל הסף בסוף</th><th className="px-1 text-start">רמה בסוף</th><th className="px-1 text-start">חזרה לרגיל אחרי התיקון</th>
            </tr>
          </thead>
          <tbody>
            {SCENARIOS.map(({ key, label }) => {
              const s = runs[key].summary;
              return (
                <tr key={key} className={`border-t border-border ${key === scenario ? 'bg-accent-soft' : ''}`}>
                  <td className="py-1.5 ps-1 font-semibold">{label}</td>
                  <td className="px-1">פי <span className="num">{round2(s.peakRatio)}</span></td>
                  <td className="px-1"><span className="num">{s.affectedKm.toFixed(1)}</span> ק״מ</td>
                  <td className="px-1"><span className="num">{Math.round(s.aboveLimit * 100)}%</span> מהנחל</td>
                  <td className="px-1"><span className="num">{Math.round(s.endRatio * 100)}%</span> מההתחלה</td>
                  <td className="px-1">{key !== 'recovery' ? 'לא רלוונטי' : s.recoveryHours == null ? 'לא בתוך השבוע' : <><span className="num">{s.recoveryHours}</span> שעות</>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-muted">אורך שנפגע: סך הקטעים שבהם הריכוז היה לפחות פי 2 מהרגיל, בשעה הגרועה ביותר.</p>
      </div>

      <Conclusion summary={runs} />

      <SensitivityTable stream={stream} />

      <Disclosure summary="הנחות המודל, ושינוי שלהן">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
            מקום הדליפה
            <select value={p.spillIndex} onChange={(e) => set({ spillIndex: Number(e.target.value) })} className="h-10 rounded-xl border border-border bg-surface px-3 text-sm font-normal text-fg">
              {stations.slice(0, -1).map((s, i) => <option key={s.id} value={i}>{s.name}</option>)}
            </select>
          </label>
          <Slider label="עוצמת הדליפה (כפולה של אחוזון 95 בתחנה)" value={p.spillFactor} min={0.5} max={10} step={0.5} onChange={(v) => set({ spillFactor: v })} display={`×${p.spillFactor}`} />
          <Slider label="מהירות הזרימה (קמ״ש)" value={p.speed} min={0.2} max={3} step={0.1} onChange={(v) => set({ speed: v })} display={p.speed.toFixed(1)} />
          <Slider label="קצב דעיכת החיידקים (ליום)" value={p.decay} min={0.05} max={6} step={0.05} onChange={(v) => set({ decay: v })} display={p.decay.toFixed(2)} />
          <Slider label="שעות עד תיקון הדליפה" value={p.repairAfter} min={12} max={96} step={6} onChange={(v) => set({ repairAfter: v })} />
          <Slider label="הפחתת המקורות הקבועים בשיקום" value={p.restoration} min={0} max={0.9} step={0.1} onChange={(v) => set({ restoration: v })} display={`${Math.round(p.restoration * 100)}%`} />
        </div>
        <ul className="mt-3 flex list-disc flex-col gap-1 ps-4 text-xs leading-relaxed text-muted">
          <li><b className="text-fg">מהנתונים:</b> הרמה הרגילה היא חציון המדידות בכל תחנה, ועוצמת הדליפה היא אחוזון 95 בתחנה: <span className="num">{fmt(spill.p95)}</span> ל-100 מ״ל ב{spill.name}. </li>
          <li><b className="text-fg">הנחות שלנו:</b> מהירות הזרימה, קצב הדעיכה, משך הדליפה והיקף השיקום. בקובץ אין מספיק מדידות ספיקה כדי לחשב מהירות.</li>
          <li>
            <b className="text-fg">קצב הדעיכה</b> ההתחלתי הוא <span className="num">0.35</span> ליום. בסקירה של <bdi>Petersen &amp; Hubbart (2020)</bdi> הטווח רחב מאוד: כ-<span className="num">0.06</span> ליום במים נקיים,
            {' '}<span className="num">0.07–0.54</span> בסדימנט, ובביצת חוף ולגונה בקליפורניה <span className="num">1–2</span> באור חלש ו-<span className="num">6</span> באור חזק.
            {' '}בחרנו ערך נמוך, כלומר מקרה מחמיר שבו החיידקים שורדים זמן רב. בנחל רדוד ומואר הזיהום צפוי להגיע פחות רחוק.
          </li>
          <li>מחוון הדעיכה כמעט לא משנה את הרמה הרגילה, כי המקורות והמיהול מכוילים מחדש לכל קצב. הוא משפיע על המרחק שהדליפה מגיעה אליו.</li>
          <li><b className="text-fg">מגבלות המרחק:</b> המרחקים הם קו ישר בין התחנות, וחלק מהמיקומים משוערים. נחל מתפתל ארוך יותר, ולכן זמני ההגעה בפועל ארוכים יותר. תחנות שקרובות זו לזו פחות מאורך תא (<span className="num">{km.toFixed(2)}</span> ק״מ) מתמזגות, והרמה בתא יכולה להיות שונה מהחציון של אחת מהן.</li>
          <li><b className="text-fg">מגבלה מספרית:</b> צעד הזרימה מטשטש מעט את חזית הזיהום, מעבר לערבוב האמיתי במים.</li>
          <li>הכלל בכל צעד: זרימה מהתא שבמעלה הנחל (מהירה יותר באמצע), ערבוב עם התאים שבצדדים, דעיכה, ואז מקור או מיהול מקומי שכויל כך שהחציונים שנמדדו נשארים יציבים.</li>
          <li>זו המחשה ולא תחזית: לא היו מדידות של דליפה אמיתית לאורך זמן שאפשר להשוות אליהן.</li>
        </ul>
      </Disclosure>
    </div>
  );
}

/** How the results change with the two parameters we could not measure. Computed by scripts/build-analysis.mjs. */
function SensitivityTable({ stream }: { stream: StreamProfile }) {
  const speeds = [...new Set(stream.sensitivity.map((row) => row.speed))];
  const decays = [...new Set(stream.sensitivity.map((row) => row.decay))];
  const find = (decay: number, speed: number) =>
    stream.sensitivity.find((row) => row.decay === decay && row.speed === speed)!;
  return (
    <Disclosure summary="ניתוח רגישות: כמה התוצאה תלויה בהנחות">
      <div className="overflow-x-auto overflow-y-hidden">
        <table className="w-full text-xs">
          <thead className="text-muted">
            <tr>
              <th className="py-1 text-start">דעיכה (ליום)</th>
              {speeds.map((speed) => (
                <th key={speed} className="px-1 text-start">זרימה <span className="num">{speed}</span> קמ״ש</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {decays.map((decay) => (
              <tr key={decay} className="border-t border-border">
                <td className="num py-1.5 text-start font-semibold">{decay}</td>
                {speeds.map((speed) => {
                  const { affectedKm, recoveryHours } = find(decay, speed);
                  return (
                    <td key={speed} className="px-1">
                      <span className="num">{affectedKm.toFixed(1)}</span> ק״מ,{' '}
                      {recoveryHours == null ? 'לא חוזר בתוך השבוע' : <>חוזר תוך <span className="num">{recoveryHours}</span> שעות</>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-muted">
        בכל תא: האורך שנפגע בתרחיש ההפרעה, והזמן עד חזרה לרגיל אחרי התיקון. הטבלה מחושבת מראש למקום הדליפה ולהנחות של ברירת המחדל, ולא משתנה עם המחוונים.
      </p>
    </Disclosure>
  );
}

function Conclusion({ summary }: { summary: Record<Scenario, { summary: ReturnType<typeof summarize> }> }) {
  const { base, stress, recovery } = { base: summary.base.summary, stress: summary.stress.summary, recovery: summary.recovery.summary };
  return (
    <ul className="flex list-disc flex-col gap-1 rounded-xl bg-surface-2 py-3 ps-7 pe-3 text-sm leading-relaxed">
      <li>
        {base.aboveLimit > 0.5 ? 'גם בלי דליפה רוב הנחל מעל סף הרחצה, ולכן תיקון של דליפה בודדת לא הופך אותו לבטוח.' : 'בלי דליפה רוב הנחל מתחת לסף הרחצה.'}
      </li>
      <li>דליפה בנקודה אחת משפיעה על <span className="num">{stress.affectedKm.toFixed(1)}</span> ק״מ במורד הנחל.</li>
      <li>
        {recovery.recoveryHours == null ? 'אחרי התיקון הנחל לא חוזר לרמה הרגילה בתוך השבוע שנבדק.' : <>אחרי התיקון כל הנחל חוזר לרמה הרגילה תוך <span className="num">{recovery.recoveryHours}</span> שעות.</>}
        {recovery.endRatio < 0.95 && ' הפחתת המקורות הקבועים היא זו שמורידה אותו מתחת לרמה הרגילה.'}
      </li>
    </ul>
  );
}
