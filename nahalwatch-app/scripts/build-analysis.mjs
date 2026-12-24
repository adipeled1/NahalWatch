// Runs the statistics of the analysis page (/analysis) and the stream profiles of the spatial
// simulation (/models) on the data in public/data, and writes public/data/analysis.json.
// Run with `npm run analysis` after `npm run data`. Needs Node 22.18+ / 24 (imports .ts files directly).
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

// The app's TypeScript modules import each other without a file extension ('./params').
registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx); } catch (e) {
      if (spec.startsWith('.')) return next(`${spec}.ts`, ctx);
      throw e;
    }
  },
});
const S = await import('../src/lib/stats.ts');
const { assess, severityOf, FCOLI_RULE, RULES } = await import('../src/lib/quality.ts');
const { distanceKm } = await import('../src/lib/geo.ts');

const DATA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'data');
const read = (f) => JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8'));
const stations = read('stations.json');
const REGIONS = ['north', 'center', 'south'];
const LIMIT = FCOLI_RULE.dangerAbove;
const round = (x, d = 3) => (x == null ? null : Number(x.toFixed(d)));
const sig = (x) => Number(x.toPrecision(4));

// ── Cleaning ─────────────────────────────────────────────────────────────
// Physically impossible readings are dropped (typing errors in the source, e.g. pH 803).
// Values ≤ 0 are dropped too: they have no logarithm. "<x" readings count as x.
const PLAUSIBLE = { pH: [0, 14], Temp: [0, 45], Do: [0, 25] };
let dropped = 0;
const valid = (k, v) => {
  if (v == null) return false;
  const [lo, hi] = PLAUSIBLE[k] ?? [0, Infinity];
  return v > lo && v <= hi;
};
const samples = stations.flatMap((st) => read(`series/${st.id}.json`).map((s) => {
  const v = {};
  for (const [k, x] of Object.entries(s.v)) {
    if (valid(k, x)) v[k] = x;
    else if (['Fcoli', 'BODt', 'CODt', 'TSS105', 'NH4', 'TKN', 'NO3', 'NO2', 'Ntot', 'Ptot', 'Cl', 'Temp', 'pH', 'Do'].includes(k)) dropped++;
  }
  const m = Number(s.d.slice(5, 7));
  return { st, d: s.d, year: Number(s.d.slice(0, 4)), season: m >= 3 && m <= 5 ? 'spring' : m >= 9 && m <= 11 ? 'autumn' : null, v };
}));
const withF = samples.filter((s) => s.v.Fcoli != null);
const log = Math.log10;
const lastYear = Math.max(...samples.map((s) => s.year));

const groupBy = (xs, key) => {
  const m = new Map();
  for (const x of xs) m.set(key(x), [...(m.get(key(x)) ?? []), x]);
  return m;
};
const medF = (xs) => (xs.length ? sig(S.median(xs.map((s) => s.v.Fcoli))) : null);
const above = (xs) => (xs.length ? round(xs.filter((s) => s.v.Fcoli > LIMIT).length / xs.length) : null);

// ── Dashboard ────────────────────────────────────────────────────────────
const MIN_YEAR_N = 20;
const RECENT_FROM = lastYear - 4;
function dashboard(region) {
  const inScope = (s) => region === 'all' || s.st.region === region;
  const all = samples.filter(inScope);
  const f = withF.filter(inScope);
  const recent = f.filter((s) => s.year >= RECENT_FROM);
  return {
    samples: all.length,
    stations: new Set(all.map((s) => s.st.id)).size,
    recentN: recent.length,
    recentMedian: medF(recent),
    recentAbove: above(recent),
    years: [...groupBy(f, (s) => s.year)].filter(([, xs]) => xs.length >= MIN_YEAR_N).sort((a, b) => a[0] - b[0])
      .map(([year, xs]) => ({ year, n: xs.length, median: medF(xs), above: above(xs) })),
    params: RULES.map(({ key }) => {
      const xs = all.filter((s) => s.year >= RECENT_FROM && s.v[key] != null);
      return { key, n: xs.length, share: xs.length ? round(xs.filter((s) => severityOf(key, s.v[key]) === 'danger').length / xs.length) : 0 };
    }).filter((p) => p.n >= 30).sort((a, b) => b.share - a.share),
    streams: [...groupBy(recent, (s) => s.st.stream)].filter(([, xs]) => xs.length >= 10)
      .map(([stream, xs]) => ({ stream, n: xs.length, median: medF(xs), above: above(xs) })).sort((a, b) => b.median - a.median),
  };
}
const seasons = REGIONS.map((region) => {
  const of = (season) => withF.filter((s) => s.st.region === region && s.season === season);
  return { region, spring: medF(of('spring')), springN: of('spring').length, autumn: medF(of('autumn')), autumnN: of('autumn').length };
});

// ── PCA ──────────────────────────────────────────────────────────────────
// Fecal coliforms stay out: they are what the components are later used to explain.
const PCA_VARS = ['BODt', 'CODt', 'TSS105', 'NH4', 'TKN', 'Ntot', 'NO2', 'NO3', 'Ptot', 'Cl'];
const complete = withF.filter((s) => PCA_VARS.every((k) => s.v[k] != null));
const matrix = (vars) => complete.map((s) => vars.map((k) => log(s.v[k])));
const P = S.pca(matrix(PCA_VARS));
const kept = P.values.filter((v) => v > 1).length; // Kaiser: components stronger than one variable
// Ntot ≈ TKN + NO3 + NO2 and TKN includes NH4, so check that PC1 is not just nitrogen counted three times.
const reduced = S.pca(matrix(PCA_VARS.filter((k) => k !== 'Ntot' && k !== 'TKN')));
const robustness = P.scores[0].slice(0, 2).map((_, k) => Math.max(...[0, 1, 2].map((j) =>
  Math.abs(S.pearson(P.scores.map((r) => r[k]), reduced.scores.map((r) => r[j]))))));
const points = [...groupBy(complete.map((s, i) => ({ s, i })), ({ s }) => s.st.id).values()].map((xs) => {
  const st = xs[0].s.st;
  return {
    id: st.id, name: st.name, stream: st.stream, region: st.region, n: xs.length,
    pc1: round(S.mean(xs.map(({ i }) => P.scores[i][0]))), pc2: round(S.mean(xs.map(({ i }) => P.scores[i][1]))),
    fcoli: sig(S.median(xs.map(({ s }) => s.v.Fcoli))),
  };
});

// ── Hypotheses ───────────────────────────────────────────────────────────
// One value per station (its median), so a station sampled 180 times doesn't count 180 times.
const perStation = [...groupBy(withF, (s) => s.st.id).values()].filter((xs) => xs.length >= 3)
  .map((xs) => ({ st: xs[0].st, v: S.median(xs.map((s) => log(s.v.Fcoli))) }));
const byRegion = REGIONS.map((r) => perStation.filter((x) => x.st.region === r).map((x) => x.v));
const kw = S.kruskal(byRegion);
const pairs = [[0, 1], [0, 2], [1, 2]];
const pairP = S.holm(pairs.map(([a, b]) => S.mannWhitney(byRegion[a], byRegion[b]).p));

const K = 5;
const PERMS = 9999;
const neighbors = perStation.map((a, i) => perStation.map((b, j) => ({ j, km: distanceKm(a.st, b.st) }))
  .filter(({ j }) => j !== i).sort((x, y) => x.km - y.km).slice(0, K));
const nIdx = neighbors.map((xs) => xs.map((x) => x.j));
const vals = perStation.map((x) => x.v);
const mor = S.moran(vals, nIdx, PERMS, S.rng(1));
const regionMean = Object.fromEntries(REGIONS.map((r, i) => [r, S.mean(byRegion[i])]));
const morWithin = S.moran(perStation.map((x) => x.v - regionMean[x.st.region]), nIdx, PERMS, S.rng(2));
// Spatial prediction: each station from the mean of its 5 nearest stations.
const pred = nIdx.map((xs) => S.mean(xs.map((j) => vals[j])));
const mv = S.mean(vals);

const seasonPairs = [...groupBy(withF.filter((s) => s.season), (s) => s.st.id).values()].flatMap((xs) => {
  const of = (season) => xs.filter((s) => s.season === season).map((s) => log(s.v.Fcoli));
  const [a, b] = [of('spring'), of('autumn')];
  return a.length >= 3 && b.length >= 3 ? [S.median(b) - S.median(a)] : [];
});
const wil = S.wilcoxon(seasonPairs);

const CLASSES = ['safe', 'caution', 'danger'];
const statusTable = REGIONS.map((r) => CLASSES.map((c) => stations.filter((s) => s.region === r && assess(s.latest).status === c).length));
const chi = S.chiSquare(statusTable);
const rand = S.rng(3);
const labels = statusTable.flatMap((r) => r.flatMap((n, j) => Array(n).fill(j)));
const sizes = statusTable.map((r) => r.reduce((a, b) => a + b, 0));
let hits = 0;
for (let k = 0; k < PERMS; k++) {
  const sh = S.shuffle(labels, rand);
  let at = 0;
  const t = sizes.map((n) => { const part = sh.slice(at, (at += n)); return CLASSES.map((_, j) => part.filter((x) => x === j).length); });
  if (S.chiSquare(t).x2 >= chi.x2 - 1e-9) hits++;
}
const chiP = (hits + 1) / (PERMS + 1);

const reg = complete.map((s, i) => ({ s, pcs: P.scores[i].slice(0, kept) })).filter(({ s }) => s.season);
const X = reg.map(({ s, pcs }) => [...pcs, s.season === 'autumn' ? 1 : 0, s.st.region === 'center' ? 1 : 0, s.st.region === 'south' ? 1 : 0, (s.year - 2010) / 10]);
const y = reg.map(({ s }) => log(s.v.Fcoli));
const cl = reg.map(({ s }) => s.st.id);
const pcIdx = Array.from({ length: kept }, (_, i) => i);
const ols = S.olsClustered(X, y, cl, pcIdx);
const cv = (cols) => S.clusterCvR2(X.map((r) => cols.map((c) => r[c])), y, cl, 10, S.rng(4));
const names = ['intercept', ...pcIdx.map((i) => `PC${i + 1}`), 'autumn', 'center', 'south', 'decade'];

const pAdj = S.holm([kw.p, mor.p, wil.p, ols.joint.p, chiP]);

const physical = ['Temp', 'pH', 'Do'].map((key) => {
  const xs = withF.filter((s) => s.v[key] != null);
  return { key, n: xs.length, rho: round(S.spearman(xs.map((s) => s.v[key]), xs.map((s) => s.v.Fcoli))) };
});

// ── Stream profiles for the spatial simulation ───────────────────────────
// Main-channel stations in downstream order, set by hand from station names and coordinates.
// Tributary mouths and drainage canals are left out. Distances are straight lines between stations.
const PROFILE_FROM = 2010;
const STREAMS = [
  { key: 'jordan', name: 'ירדן תחתון', ids: ['s531', 's533', 's534', 's536', 's535', 's538', 's539', 's540', 's541', 's543', 's542', 's544', 's545'] },
  { key: 'harod', name: 'נחל חרוד', ids: ['s572', 's576', 's577', 's583', 's581', 's582', 's584'] },
  { key: 'kishon', name: 'נחל קישון', ids: ['s76', 's77', 's81', 's3622', 's3603', 's3623'] },
];
const streams = STREAMS.map(({ key, name, ids }) => {
  let km = 0;
  let prev = null;
  return {
    key, name,
    stations: ids.map((id) => {
      const st = stations.find((s) => s.id === id);
      const xs = withF.filter((s) => s.st.id === id && s.year >= PROFILE_FROM).map((s) => s.v.Fcoli);
      // Two stations on either side of one dam share official coordinates: keep them 0.1 km apart.
      if (prev) km += Math.max(0.1, distanceKm(prev, st));
      prev = st;
      return { id, name: st.name, km: round(km, 1), median: sig(S.median(xs)), p95: sig(S.quantile(xs, 0.95)), n: xs.length };
    }),
  };
});

const out = {
  generatedFrom: read('meta.json').lastSample,
  limit: LIMIT, lastYear, recentFrom: RECENT_FROM, minYearN: MIN_YEAR_N, dropped,
  dashboard: Object.fromEntries(['all', ...REGIONS].map((r) => [r, dashboard(r)])),
  seasons,
  pca: {
    n: complete.length, stations: points.length, vars: PCA_VARS, kept,
    explained: P.explained.map((x) => round(x, 4)), eigen: P.values.map((x) => round(x)),
    loadings: P.loadings.slice(0, Math.max(2, kept)).map((l) => l.map((x) => round(x))),
    robustness: robustness.map((x) => round(x)), points,
  },
  tests: {
    region: { h: round(kw.h, 2), df: kw.df, p: kw.p, pAdj: pAdj[0], epsilon2: round(kw.epsilon2), n: kw.n,
      groups: REGIONS.map((region, i) => ({ region, n: byRegion[i].length, median: sig(10 ** S.median(byRegion[i])) })),
      pairs: pairs.map(([a, b], i) => ({ a: REGIONS[a], b: REGIONS[b], p: pairP[i] })) },
    moran: { i: round(mor.i), expected: round(mor.expected, 4), p: mor.p, pAdj: pAdj[1], n: vals.length, k: K, perms: PERMS,
      within: round(morWithin.i), withinP: morWithin.p,
      medianKm: round(S.median(neighbors.flatMap((xs) => xs.map((x) => x.km))), 1),
      r2: round(1 - vals.reduce((s, v, i) => s + (v - pred[i]) ** 2, 0) / vals.reduce((s, v) => s + (v - mv) ** 2, 0)) },
    season: { w: wil.w, z: round(wil.z, 2), p: wil.p, pAdj: pAdj[2], n: wil.n, rankBiserial: round(wil.rankBiserial), ratio: round(10 ** S.median(seasonPairs), 2) },
    pcs: { f: round(ols.joint.f, 2), df1: ols.joint.df1, df2: ols.joint.df2, p: ols.joint.p, pAdj: pAdj[3], n: ols.n, stations: ols.clusters,
      r2: round(ols.r2), cvR2: round(cv(X[0].map((_, i) => i))), cvR2NoPcs: round(cv(X[0].map((_, i) => i).filter((i) => i >= kept))),
      coef: ols.coef.map((c, i) => ({ name: names[i], b: round(c.b), se: round(c.se), t: round(c.t, 2), p: c.p })) },
    status: { x2: round(chi.x2, 2), df: chi.df, p: chiP, pAdj: pAdj[4], n: chi.n, v: round(chi.cramersV), minExpected: round(chi.minExpected, 1), table: statusTable },
  },
  physical,
  profileFrom: PROFILE_FROM,
  streams,
};
fs.writeFileSync(path.join(DATA, 'analysis.json'), JSON.stringify(out));
console.log(`✓ analysis.json: PCA on ${complete.length} samples / ${points.length} stations, ${kept} components kept, regression n=${ols.n}`);
