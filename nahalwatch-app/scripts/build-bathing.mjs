/**
 * Bathing sites (Ministry of Health): data/raw/moh-bathing-streams-*.xlsx + data/bathing-sites.json
 *   -> public/data/bathing.json            every site with its latest result (map layer)
 *   -> public/data/bathing/<code>.json     the site's fecal-coliform history (chart)
 * Run: npm run bathing. Separate from build-data.mjs: these samples never enter the station data,
 * the PCA or the statistical tests.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import XLSX from 'xlsx';
import { rawFile } from './raw-file.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RAW = rawFile(path.join(ROOT, 'data/raw'), 'moh-bathing-');
const OUT = path.join(ROOT, 'public/data');
/** "Plate covered": no count is given. Kept as a result without a number, never dropped. */
const COVERED = 'פלטה מכוסה';
const DANGER = 400; // Ministry of Health limit, same as RULES in src/lib/quality.ts (checked by bathing.test.ts)

const { sites, _missing: known } = JSON.parse(readFileSync(path.join(ROOT, 'data/bathing-sites.json'), 'utf8'));

function parseResult(raw) {
  if (typeof raw === 'number') return { value: raw };
  const text = String(raw ?? '').trim();
  if (text === COVERED) return { covered: true };
  const m = text.match(/^([<>]?)\s*([\d,]+(?:\.\d+)?)\.?$/);
  if (!m) throw new Error(`Unknown result "${text}": decide how to handle it before building`);
  return { value: Number(m[2].replaceAll(',', '')), q: m[1] || undefined };
}

/** Excel day number -> "YYYY-MM-DD" (the time of day is dropped, so no time zone is involved). */
const isoDay = (serial) => new Date((Math.floor(serial) - 25569) * 86400000).toISOString().slice(0, 10);
const rank = (r) => (r.covered ? Infinity : r.value);

const book = XLSX.read(readFileSync(RAW));
const unplaced = new Map(); // points tested in the file's last year that have no location yet
const rows = book.SheetNames.flatMap((n) => XLSX.utils.sheet_to_json(book.Sheets[n], { header: 1, raw: true }));
const lastYear = isoDay(rows.reduce((max, r) => (typeof r[1] === 'number' && r[1] > max ? r[1] : max), 0)).slice(0, 4);
const byCode = new Map(Object.keys(sites).map((c) => [c, new Map()]));
for (const [code, date, analyte, result, name, site] of rows) {
  if (!String(analyte).startsWith('קוליפורם צואתי')) continue;
  if (typeof date !== 'number') throw new Error(`${code}: bad date ${date}`);
  const d = isoDay(date);
  const days = byCode.get(code);
  if (!days) {
    if (!known[code] && d.startsWith(lastYear)) unplaced.set(code, `${site} / ${name}`);
    continue;
  }
  const r = parseResult(result);
  // Several results on one day: keep the worst one.
  if (!days.has(d) || rank(r) > rank(days.get(d))) days.set(d, r);
}

rmSync(path.join(OUT, 'bathing'), { recursive: true, force: true });
mkdirSync(path.join(OUT, 'bathing'), { recursive: true });
const index = Object.entries(sites).map(([id, s]) => {
  const samples = [...byCode.get(id)].sort(([a], [b]) => (a < b ? -1 : 1)).map(([d, r]) => ({
    d,
    v: r.covered ? {} : { Fcoli: r.value },
    ...(r.q && { q: { Fcoli: r.q } }),
    ...(r.covered && { note: COVERED }),
  }));
  if (!samples.length) throw new Error(`${id}: no samples`);
  writeFileSync(path.join(OUT, 'bathing', `${id}.json`), JSON.stringify(samples));
  return {
    id, name: s.name, stream: s.stream, region: 'north', lat: s.lat, lng: s.lng,
    sampleCount: samples.length,
    firstSample: samples[0].d,
    overLimit: samples.filter((x) => x.note || (x.v.Fcoli > DANGER && x.q?.Fcoli !== '<')).length,
    uncounted: samples.filter((x) => x.note).length,
    latest: samples.at(-1),
  };
});
writeFileSync(path.join(OUT, 'bathing.json'), JSON.stringify(index));
console.log(`${index.length} bathing sites, ${index.reduce((n, s) => n + s.sampleCount, 0)} samples, last ${index.map((s) => s.latest.d).sort().at(-1)}`);
for (const [code, name] of unplaced) console.warn(`! New point without a location, not shown: ${code} ${name}. Add it to data/bathing-sites.json`);
