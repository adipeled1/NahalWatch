import type { Metadata } from 'next';
import Link from 'next/link';
import { ChartScatter, ClipboardList, Lightbulb, Sigma } from 'lucide-react';
import type { ReactNode } from 'react';
import Biplot from '@/components/Analysis/Biplot';
import Dashboard from '@/components/Analysis/Dashboard';
import { Card, CardHeader, Disclosure, PageHeader, Stat } from '@/components/ui/Card';
import { ALPHA, ANALYSIS, COMPONENTS, fmtP, pct } from '@/lib/analysis';
import { REGION_LABEL } from '@/lib/geo';
import { paramInfo } from '@/lib/params';
import { fmt } from '@/lib/quality';

export const metadata: Metadata = { title: 'ניתוח הנתונים' };

const { pca, tests: T, physical } = ANALYSIS;
const keptShare = pca.explained.slice(0, pca.kept).reduce((a, b) => a + b, 0);
const N = ({ children }: { children: ReactNode }) => <span className="num inline-block">{children}</span>;
const REG = { north: 'צפון', center: 'מרכז', south: 'דרום' };

export default function AnalysisPage() {
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="ניתוח הנתונים"
        subtitle="מה אומרות 30 שנות ניטור: תמונת מצב, הגורמים שמשתנים יחד, ומה נמצא במבחנים הסטטיסטיים."
      />
      <nav className="flex flex-wrap gap-x-4 gap-y-1 text-sm font-semibold text-accent" aria-label="חלקי העמוד">
        <a href="#dashboard">דשבורד</a><a href="#pca">ניתוח PCA</a><a href="#tests">מבחנים סטטיסטיים</a><a href="#regression">מודל סטטיסטי</a><a href="#conclusions">מסקנות</a>
      </nav>

      <section id="dashboard" className="scroll-mt-20" aria-label="דשבורד">
        <Dashboard
          dashboard={ANALYSIS.dashboard} seasons={ANALYSIS.seasons} recentFrom={ANALYSIS.recentFrom}
          lastYear={ANALYSIS.lastYear} limit={ANALYSIS.limit} minYearN={ANALYSIS.minYearN}
        />
      </section>
      <div id="pca" className="scroll-mt-20"><PcaCard /></div>
      <div id="tests" className="scroll-mt-20"><TestsCard /></div>
      <div id="regression" className="scroll-mt-20"><RegressionCard /></div>
      <div id="conclusions" className="scroll-mt-20"><ConclusionsCard /></div>
    </div>
  );
}

function PcaCard() {
  return (
    <Card>
      <CardHeader icon={<ChartScatter className="size-4" />} title="ניתוח רכיבים עיקריים (PCA)" subtitle={<><N>{pca.vars.length}</N> מדדים כימיים, <N>{fmt(pca.n)}</N> דגימות מ-<N>{pca.stations}</N> תחנות</>} />
      <div className="flex flex-col gap-4 px-4 pb-4">
        <p className="text-sm leading-relaxed">
          הרבה מדדים בנחל עולים ויורדים יחד. ה-PCA מחליף <N>{pca.vars.length}</N> מדדים ב-<N>{pca.kept}</N> רכיבים, ששומרים <b><N>{pct(keptShare)}</N></b> מהשונות.
          הקוליפורמים הצואתיים לא נכללים, כי אותם מנסים להסביר אחר כך.
        </p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {COMPONENTS.slice(0, pca.kept).map((c, i) => (
            <div key={c.title} className="rounded-xl border border-border bg-surface-2 p-3">
              <div className="text-xs text-muted">רכיב <N>PC{i + 1}</N> · <N>{pct(pca.explained[i], 1)}</N> מהשונות</div>
              <div className="mt-0.5 text-sm font-bold">{c.title}</div>
              <p className="mt-1 text-xs leading-relaxed text-muted">{c.text}</p>
            </div>
          ))}
        </div>
        <Biplot pca={{ points: pca.points, vars: pca.vars, loadings: pca.loadings, explained: pca.explained }} />
        <p className="text-xs leading-relaxed text-muted">
          איך קוראים: כל סימן הוא תחנה (ממוצע הדגימות שלה), וכל חץ הוא מדד. חצים באותו כיוון הם מדדים שעולים יחד, ותחנה בכיוון החץ היא תחנה שבה המדד גבוה.
        </p>
        <Disclosure summary="טבלת הטעינות והשונות המוסברת">
          <div className="overflow-x-auto overflow-y-hidden">
            <table className="w-full text-xs">
              <thead className="text-muted">
                <tr><th className="py-1 text-start">מדד</th>{pca.loadings.map((_, k) => <th key={k} className="text-start"><N>PC{k + 1}</N></th>)}</tr>
              </thead>
              <tbody>
                {pca.vars.map((v, i) => (
                  <tr key={v} className="border-t border-border">
                    <td className="py-1">{paramInfo(v).he}</td>
                    {pca.loadings.map((l, k) => <td key={k} className={Math.abs(l[i]) >= 0.5 ? 'font-bold' : 'text-muted'}><N>{l[i].toFixed(2)}</N></td>)}
                  </tr>
                ))}
                <tr className="border-t border-border-strong"><td className="py-1 font-semibold">ערך עצמי</td>{pca.loadings.map((_, k) => <td key={k}><N>{pca.eigen[k].toFixed(2)}</N></td>)}</tr>
                <tr className="border-t border-border"><td className="py-1 font-semibold">שונות מוסברת</td>{pca.loadings.map((_, k) => <td key={k}><N>{pct(pca.explained[k], 1)}</N></td>)}</tr>
              </tbody>
            </table>
          </div>
          <ul className="mt-3 flex list-disc flex-col gap-1 ps-4 text-xs leading-relaxed text-muted">
            <li>טעינה היא המתאם בין המדד לרכיב. מודגשות טעינות של 0.5 ומעלה בערך מוחלט.</li>
            <li>המדדים הומרו ל-log10 ותוקננו. נשמרו רכיבים עם ערך עצמי מעל 1 (כלל קייזר).</li>
            <li>מדדי החנקן חופפים חלקית: חנקן כללי מכיל את חנקן קילדל, שמכיל אמוניום. כשמוציאים את חנקן כללי וחנקן קילדל, שני הרכיבים הראשונים כמעט לא משתנים (מתאם <N>{pca.robustness[0].toFixed(2)}</N> ו-<N>{pca.robustness[1].toFixed(2)}</N>).</li>
            <li>טמפרטורה, חומציות וחמצן נמדדו בפחות דגימות, ולכן נבדקו בנפרד מול הקוליפורמים (ספירמן): {physical.map((x, i) => <span key={x.key}>{i > 0 && ', '}{paramInfo(x.key).he} <N>{x.rho.toFixed(2)}</N></span>)}.</li>
          </ul>
        </Disclosure>
      </div>
    </Card>
  );
}

function TestResult({ title, test, result, children }: { title: string; test: ReactNode; result: ReactNode; children: ReactNode }) {
  return (
    <li className="rounded-xl border border-border p-3">
      <h3 className="text-sm font-bold">{title}</h3>
      <p className="mt-1.5 text-sm leading-relaxed">{children}</p>
      <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 text-xs leading-relaxed text-muted sm:grid-cols-2">
        <div><dt className="inline font-semibold">מבחן: </dt><dd className="inline">{test}</dd></div>
        <div><dt className="inline font-semibold">תוצאה: </dt><dd className="inline">{result}</dd></div>
      </dl>
    </li>
  );
}

function TestsCard() {
  const g = Object.fromEntries(T.region.groups.map((x) => [x.region, x]));
  const sigPairs = T.region.pairs.filter((x) => x.p < ALPHA);
  return (
    <Card>
      <CardHeader icon={<ClipboardList className="size-4" />} title="מבחנים סטטיסטיים" subtitle="ערכי p מתוקנים לחמישה מבחנים (Holm). רמת מובהקות 0.05" />
      <ul className="flex flex-col gap-3 px-4 pb-4">
        <TestResult
          title="הבדלים בין אזורי הארץ"
          test={<>קרוסקל-ווליס על חציון של כל תחנה, <N>n = {T.region.n}</N></>}
          result={<N>H({T.region.df}) = {T.region.h.toFixed(2)}, {fmtP(T.region.pAdj)}, ε² = {T.region.epsilon2.toFixed(2)}</N>}
        >
          חציון התחנות: צפון <N>{fmt(Math.round(g.north.median))}</N>, מרכז <N>{fmt(Math.round(g.center.median))}</N>, דרום <N>{fmt(Math.round(g.south.median))}</N> ל-100 מ״ל.
          {' '}{sigPairs.length ? <>הבדל מובהק בין הזוגות: {sigPairs.map((x) => `${REG[x.a]}–${REG[x.b]}`).join(', ')}.</> : 'אף זוג אזורים לא נבדל באופן מובהק.'}
          {' '}בדרום יש רק <N>{g.south.n}</N> תחנות, ולכן קשה להסיק עליו.
          {' '}המבחן מניח תחנות בלתי תלויות, אבל תחנות באותו נחל דומות. כשלוקחים ערך אחד לכל נחל (<N>n = {T.region.perStream.n}</N>) {T.region.perStream.p < ALPHA ? 'ההבדל עדיין מובהק, אבל חלש יותר' : 'ההבדל כבר לא מובהק'} (<N>{fmtP(T.region.perStream.p)}</N>, לפני תיקון).
        </TestResult>
        <TestResult
          title="דמיון בין תחנות קרובות"
          test={<>מדד מורן עם <N>{T.moran.k}</N> השכנות הקרובות, <N>{fmt(T.moran.perms)}</N> ערבובים, <N>n = {T.moran.n}</N></>}
          result={<N>I = {T.moran.i.toFixed(2)}, {fmtP(T.moran.pAdj)}</N>}
        >
          {T.moran.pAdj < ALPHA ? 'יש התקבצות מרחבית.' : 'לא נמצאה התקבצות מרחבית.'} {T.moran.withinP < ALPHA && <>היא נשארת גם אחרי שמורידים את ההבדל בין האזורים <span className="whitespace-nowrap">(<N>I = {T.moran.within.toFixed(2)}, {fmtP(T.moran.withinP)}</N>).</span> </>}
          אבל השכנות לבדן מנבאות תחנה חלש: הן מסבירות <N>{pct(T.moran.r2)}</N> מהשונות. רוב מיקומי התחנות משוערים, וזה מוסיף אי-ודאות.
        </TestResult>
        <TestResult
          title="סתיו מול אביב"
          test={<>וילקוקסון לזוגות: כל תחנה מול עצמה, <N>n = {T.season.n}</N></>}
          result={<N>W = {fmt(T.season.w)}, z = {T.season.z.toFixed(2)}, {fmtP(T.season.pAdj)}, r = {T.season.rankBiserial.toFixed(2)}</N>}
        >
          בתחנה טיפוסית הערך בסתיו הוא פי <N>{T.season.ratio.toFixed(1)}</N> מהערך באביב.
        </TestResult>
        <TestResult
          title="רכיבי ה-PCA והקוליפורמים"
          test={<>רגרסיה מרובה עם שגיאות מקובצות לפי תחנה, <N>n = {fmt(T.pcs.n)}</N></>}
          result={<N>F({T.pcs.df1}, {T.pcs.df2}) = {T.pcs.f.toFixed(1)}, {fmtP(T.pcs.pAdj)}, R² = {T.pcs.r2.toFixed(2)}</N>}
        >
          {T.pcs.pAdj < ALPHA ? 'נמצא קשר מובהק בין הרכיבים לריכוז הקוליפורמים.' : 'לא נמצא קשר מובהק.'} המקדמים בכרטיס הבא.
        </TestResult>
        <TestResult
          title="צבע הרמזור לפי אזור"
          test={<>חי בריבוע על הדגימה האחרונה בכל תחנה, <N>n = {T.status.n}</N>, <N>p</N> מערבובים כי יש תאים קטנים</>}
          result={<N>χ²({T.status.df}) = {T.status.x2.toFixed(2)}, {fmtP(T.status.pAdj)}, V = {T.status.v.toFixed(2)}</N>}
        >
          תחנות באדום: {T.status.table.map((r, i) => <span key={i}>{i > 0 && ', '}{REGION_LABEL[(['north', 'center', 'south'] as const)[i]]} <N>{r[2]}/{r[0] + r[1] + r[2]}</N></span>)}.
          {' '}{T.status.pAdj >= ALPHA && 'לא נמצא קשר מובהק לאזור: כמעט כל התחנות אדומות בכל האזורים, ולכן הצבע מבחין פחות מהריכוז עצמו.'}
        </TestResult>
      </ul>
    </Card>
  );
}

const COEF_LABEL: Record<string, string> = { intercept: 'קבוע', autumn: 'סתיו (מול אביב)', center: 'מרכז (מול צפון)', south: 'דרום (מול צפון)', decade: 'שנה (לכל עשור)' };

function RegressionCard() {
  return (
    <Card>
      <CardHeader icon={<Sigma className="size-4" />} title="המודל הסטטיסטי" subtitle={<N>log10(Fcoli) = b₀ + b₁·PC1 + b₂·PC2 + b₃·PC3 + season + region + year</N>} />
      <div className="flex flex-col gap-3 px-4 pb-4">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <Stat label="שונות מוסברת" value={<N>{pct(T.pcs.r2)}</N>} hint={<N>R²</N>} />
          <Stat label="חיזוי תחנות שהמודל לא ראה" value={<N>{pct(T.pcs.cvR2)}</N>} hint={<>אימות צולב לפי תחנה, <N>10</N> קבוצות</>} />
          <Stat label="אותו חיזוי בלי רכיבי ה-PCA" value={<N>{pct(T.pcs.cvR2NoPcs)}</N>} hint="רק עונה, אזור ושנה" />
        </div>
        <div className="overflow-x-auto overflow-y-hidden">
          <table className="w-full text-xs">
            <thead className="text-muted">
              <tr><th className="py-1 text-start">משתנה</th><th className="text-start">מקדם</th><th className="text-start">שגיאת תקן</th><th className="text-start"><N>t</N></th><th className="text-start"><N>p</N></th><th className="text-start">השפעה על הריכוז</th></tr>
            </thead>
            <tbody>
              {T.pcs.coef.map((c) => {
                const i = /^PC(\d)$/.exec(c.name);
                return (
                  <tr key={c.name} className={`border-t border-border ${c.p < ALPHA ? '' : 'text-muted'}`}>
                    <td className="py-1.5 pe-2 font-semibold">{i ? <>{COMPONENTS[Number(i[1]) - 1].title} <span className="whitespace-nowrap">(<N>{c.name}</N>)</span></> : COEF_LABEL[c.name]}</td>
                    <td className="pe-2"><N>{c.b.toFixed(2)}</N></td><td className="pe-2"><N>{c.se.toFixed(2)}</N></td><td className="pe-2"><N>{c.t.toFixed(1)}</N></td>
                    <td className="whitespace-nowrap pe-2"><N>{fmtP(c.p).replace('p = ', '').replace('p ', '')}</N></td>
                    <td className="whitespace-nowrap">{c.name === 'intercept' ? '' : c.p < ALPHA ? <>פי <N>{(10 ** c.b).toFixed(2)}</N></> : 'לא מובהק'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-xs leading-relaxed text-muted">
          ההשפעה היא לכל עלייה של יחידה אחת במשתנה, כשהשאר קבועים. לדגימות מאותה תחנה יש קשר ביניהן, ולכן שגיאות התקן מקובצות לפי <N>{T.pcs.stations}</N> תחנות.
          המודל מראה קשר ולא סיבתיות. ספיקה וגשם לא נכללים, כי אין עליהם מספיק נתונים בקובץ.
        </p>
      </div>
    </Card>
  );
}

function ConclusionsCard() {
  const pc1 = T.pcs.coef.find((c) => c.name === 'PC1')!;
  return (
    <Card>
      <CardHeader icon={<Lightbulb className="size-4" />} title="מסקנות" />
      <div className="px-4 pb-4 text-sm leading-relaxed">
        <ul className="flex list-disc flex-col gap-1.5 ps-4">
          <li>הגורם שקשור הכי חזק לחיידקים הוא עומס הביוב: כל עלייה של יחידה ב-<N>PC1</N> מתאימה לפי <N>{(10 ** pc1.b).toFixed(1)}</N> קוליפורמים צואתיים.</li>
          <li>לזיהום יש דפוס מרחבי, אבל מיקום לבדו לא מספיק כדי לנבא תחנה. על אותן דגימות, מודל של אזור, עונה ושנה מנבא <N>{pct(T.pcs.cvR2NoPcs)}</N> מהשונות, ועם ההרכב הכימי <N>{pct(T.pcs.cvR2)}</N>.</li>
          <li>הסתיו, בסוף העונה היבשה, מזוהם יותר מהאביב באותן תחנות.</li>
        </ul>
        <p className="mt-3">
          איך זיהום כזה נע במורד הנחל, ומה קורה אחרי שמתקנים את המקור? <Link href="/models#simulation" className="font-semibold text-accent underline">לסימולציה המרחבית</Link>
        </p>
        <p className="mt-3 text-xs text-muted">
          איך חושב: כל המבחנים, ה-PCA והרגרסיה הם קוד שלנו, בלי ספרייה סטטיסטית, והתוצאות נבדקו מול <bdi>SciPy</bdi> ו-<bdi>NumPy</bdi>. <Link href="/about#libraries" className="font-semibold text-accent underline">פירוט הספריות</Link>
        </p>
        <p className="mt-3 text-xs text-muted">
          ניקוי הנתונים: <N>{ANALYSIS.dropped}</N> ערכים הוצאו, כי הם בלתי אפשריים (למשל חומציות מעל 14) או שאי אפשר לחשב להם לוגריתם (אפס ומטה).
        </p>
      </div>
    </Card>
  );
}
