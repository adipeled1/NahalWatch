/**
 * Statistics behind the analysis page (/analysis): PCA, rank tests, regression and Moran's I.
 * Pure functions with no imports: scripts/build-analysis.mjs runs them on the full dataset and
 * writes public/data/analysis.json, so the browser never computes any of this.
 */

export const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Linear-interpolated quantile (q in 0..1). */
export function quantile(xs: number[], q: number): number {
  const s = [...xs].sort((a, b) => a - b);
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos);
  return s[lo] + (pos - lo) * ((s[lo + 1] ?? s[lo]) - s[lo]);
}
export const median = (xs: number[]) => quantile(xs, 0.5);

/** Deterministic random numbers (mulberry32), so permutation tests give the same p on every build. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(xs: T[], rand: () => number): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ── Distributions ────────────────────────────────────────────────────────

function logGamma(x: number): number {
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x;
  const t = x + 5.5 - (x + 0.5) * Math.log(x + 5.5);
  let ser = 1.000000000190015;
  for (const k of c) ser += k / ++y;
  return -t + Math.log((2.5066282746310005 * ser) / x);
}

/** Upper regularized incomplete gamma Q(a, x). */
function gammaQ(a: number, x: number): number {
  if (x <= 0) return 1;
  const front = Math.exp(-x + a * Math.log(x) - logGamma(a));
  if (x < a + 1) {
    let term = 1 / a;
    let sum = term;
    for (let n = 1; n < 1000; n++) {
      term *= x / (a + n);
      sum += term;
      if (term < sum * 1e-15) break;
    }
    return 1 - sum * front;
  }
  let b = x + 1 - a;
  let c = 1e300;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i < 1000; i++) {
    const an = -i * (i - a);
    b += 2;
    d = 1 / (an * d + b);
    c = b + an / c;
    h *= d * c;
    if (Math.abs(d * c - 1) < 1e-15) break;
  }
  return front * h;
}

/** Regularized incomplete beta I_x(a, b). */
function betaI(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  if (x > (a + 1) / (a + b + 2)) return 1 - betaI(1 - x, b, a);
  const front = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  let c = 1;
  let d = 1 / (1 - ((a + b) * x) / (a + 1));
  let h = d;
  for (let m = 1; m < 1000; m++) {
    const even = (m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m));
    d = 1 / (1 + even * d);
    c = 1 + even / c;
    h *= d * c;
    const odd = (-(a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1));
    d = 1 / (1 + odd * d);
    c = 1 + odd / c;
    h *= d * c;
    if (Math.abs(d * c - 1) < 1e-15) break;
  }
  return (front * h) / a;
}

/** Upper tail of chi-square. */
export const chi2P = (x: number, df: number) => gammaQ(df / 2, x / 2);
/** Two-sided p of a z score. */
export const normalP = (z: number) => chi2P(z * z, 1);
/** Two-sided p of a t score. */
export const tP = (t: number, df: number) => betaI(df / (df + t * t), df / 2, 0.5);
/** Upper tail of F. */
export const fP = (f: number, d1: number, d2: number) => betaI(d2 / (d2 + d1 * f), d2 / 2, d1 / 2);

/** Holm-Bonferroni adjusted p values, in the input order. */
export function holm(ps: number[]): number[] {
  const order = ps.map((p, i) => ({ p, i })).sort((a, b) => a.p - b.p);
  const out: number[] = [];
  let max = 0;
  order.forEach(({ p, i }, rank) => {
    max = Math.max(max, Math.min(1, p * (ps.length - rank)));
    out[i] = max;
  });
  return out;
}

// ── Rank tests ───────────────────────────────────────────────────────────

/** Average ranks (1-based) and the tie term Σ(t³ − t). */
export function ranks(xs: number[]): { r: number[]; ties: number } {
  const order = xs.map((x, i) => ({ x, i })).sort((a, b) => a.x - b.x);
  const r: number[] = [];
  let ties = 0;
  for (let i = 0; i < order.length;) {
    let j = i;
    while (j < order.length && order[j].x === order[i].x) j++;
    for (let k = i; k < j; k++) r[order[k].i] = (i + j + 1) / 2;
    ties += (j - i) ** 3 - (j - i);
    i = j;
  }
  return { r, ties };
}

/** Kruskal–Wallis H with tie correction; ε² is the effect size (0..1). */
export function kruskal(groups: number[][]) {
  const all = groups.flat();
  const n = all.length;
  const { r, ties } = ranks(all);
  let at = 0;
  let sum = 0;
  for (const g of groups) {
    sum += r.slice(at, at + g.length).reduce((a, b) => a + b, 0) ** 2 / g.length;
    at += g.length;
  }
  const h = ((12 / (n * (n + 1))) * sum - 3 * (n + 1)) / (1 - ties / (n ** 3 - n));
  const df = groups.length - 1;
  return { h, df, p: chi2P(h, df), epsilon2: h / (n - 1), n };
}

/** Mann–Whitney U, normal approximation with tie correction (no continuity correction). */
export function mannWhitney(a: number[], b: number[]) {
  const n = a.length + b.length;
  const { r, ties } = ranks([...a, ...b]);
  const u = r.slice(0, a.length).reduce((x, y) => x + y, 0) - (a.length * (a.length + 1)) / 2;
  const sd = Math.sqrt(((a.length * b.length) / 12) * (n + 1 - ties / (n * (n - 1))));
  const z = (u - (a.length * b.length) / 2) / sd;
  return { u, z, p: normalP(z) };
}

/** Wilcoxon signed-rank on paired differences (zeros dropped); r = rank-biserial correlation. */
export function wilcoxon(diffs: number[]) {
  const d = diffs.filter((x) => x !== 0);
  const n = d.length;
  const { r, ties } = ranks(d.map(Math.abs));
  const plus = r.reduce((s, x, i) => (d[i] > 0 ? s + x : s), 0);
  const total = (n * (n + 1)) / 2;
  const sd = Math.sqrt((n * (n + 1) * (2 * n + 1)) / 24 - ties / 48);
  const z = (plus - total / 2) / sd;
  return { w: Math.min(plus, total - plus), z, p: normalP(z), rankBiserial: (2 * plus - total) / total, n };
}

export function pearson(x: number[], y: number[]) {
  const mx = mean(x);
  const my = mean(y);
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < x.length; i++) {
    sxy += (x[i] - mx) * (y[i] - my);
    sxx += (x[i] - mx) ** 2;
    syy += (y[i] - my) ** 2;
  }
  return sxy / Math.sqrt(sxx * syy);
}
export const spearman = (x: number[], y: number[]) => pearson(ranks(x).r, ranks(y).r);

export function chiSquare(table: number[][]) {
  const rows = table.map((r) => r.reduce((a, b) => a + b, 0));
  const cols = table[0].map((_, j) => table.reduce((a, r) => a + r[j], 0));
  const n = rows.reduce((a, b) => a + b, 0);
  let x2 = 0;
  let minExpected = Infinity;
  table.forEach((r, i) => r.forEach((o, j) => {
    const e = (rows[i] * cols[j]) / n;
    minExpected = Math.min(minExpected, e);
    x2 += (o - e) ** 2 / e;
  }));
  const df = (rows.length - 1) * (cols.length - 1);
  return { x2, df, p: chi2P(x2, df), minExpected, cramersV: Math.sqrt(x2 / (n * Math.min(rows.length - 1, cols.length - 1))), n };
}

// ── PCA ──────────────────────────────────────────────────────────────────

/** Eigen-decomposition of a symmetric matrix (Jacobi), largest eigenvalue first; vectors[k] is the k-th. */
export function eigenSym(m: number[][]): { values: number[]; vectors: number[][] } {
  const n = m.length;
  const a = m.map((r) => [...r]);
  const v: number[][] = m.map((_, i) => m.map((__, j) => (i === j ? 1 : 0)));
  for (let sweep = 0; sweep < 100; sweep++) {
    let off = 0;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) off += a[p][q] ** 2;
    if (off < 1e-22) break;
    for (let p = 0; p < n; p++) {
      for (let q = p + 1; q < n; q++) {
        if (Math.abs(a[p][q]) < 1e-300) continue;
        const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
        const t = (theta >= 0 ? 1 : -1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1);
        const s = t * c;
        for (let k = 0; k < n; k++) [a[k][p], a[k][q]] = [c * a[k][p] - s * a[k][q], s * a[k][p] + c * a[k][q]];
        for (let k = 0; k < n; k++) [a[p][k], a[q][k]] = [c * a[p][k] - s * a[q][k], s * a[p][k] + c * a[q][k]];
        for (let k = 0; k < n; k++) [v[k][p], v[k][q]] = [c * v[k][p] - s * v[k][q], s * v[k][p] + c * v[k][q]];
      }
    }
  }
  const order = a.map((_, i) => i).sort((i, j) => a[j][j] - a[i][i]);
  return { values: order.map((i) => a[i][i]), vectors: order.map((i) => v.map((r) => r[i])) };
}

/** PCA on the correlation matrix (every column standardized). Each axis is signed so its loadings sum to ≥ 0. */
export function pca(rows: number[][]) {
  const p = rows[0].length;
  const mu = Array.from({ length: p }, (_, j) => mean(rows.map((r) => r[j])));
  const sd = mu.map((m, j) => Math.sqrt(rows.reduce((s, r) => s + (r[j] - m) ** 2, 0) / (rows.length - 1)));
  const z = rows.map((r) => r.map((x, j) => (x - mu[j]) / sd[j]));
  const corr = mu.map((_, i) => mu.map((__, j) => z.reduce((s, r) => s + r[i] * r[j], 0) / (rows.length - 1)));
  const { values, vectors } = eigenSym(corr);
  const axes = vectors.map((v) => (v.reduce((a, b) => a + b, 0) < 0 ? v.map((x) => -x) : v));
  return {
    values,
    explained: values.map((x) => x / p),
    axes,
    /** Correlation of each variable with each component: loadings[k][variable]. */
    loadings: axes.map((v, k) => v.map((x) => x * Math.sqrt(Math.max(0, values[k])))),
    scores: z.map((r) => axes.map((v) => v.reduce((s, x, j) => s + x * r[j], 0))),
  };
}

// ── Regression ───────────────────────────────────────────────────────────

export function invert(m: number[][]): number[][] {
  const n = m.length;
  const a = m.map((r, i) => [...r, ...m.map((_, j) => (i === j ? 1 : 0))]);
  for (let i = 0; i < n; i++) {
    let piv = i;
    for (let k = i + 1; k < n; k++) if (Math.abs(a[k][i]) > Math.abs(a[piv][i])) piv = k;
    if (Math.abs(a[piv][i]) < 1e-12) throw new Error('Singular matrix');
    [a[i], a[piv]] = [a[piv], a[i]];
    const d = a[i][i];
    a[i] = a[i].map((x) => x / d);
    for (let k = 0; k < n; k++) {
      if (k === i) continue;
      const f = a[k][i];
      a[k] = a[k].map((x, j) => x - f * a[i][j]);
    }
  }
  return a.map((r) => r.slice(n));
}
const matMul = (a: number[][], b: number[][]) => a.map((r) => b[0].map((_, j) => r.reduce((s, x, k) => s + x * b[k][j], 0)));
const dot = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i], 0);

function fit(x: number[][], y: number[]) {
  const k = x[0].length;
  const xtx = Array.from({ length: k }, (_, i) => Array.from({ length: k }, (__, j) => x.reduce((s, r) => s + r[i] * r[j], 0)));
  const xty = Array.from({ length: k }, (_, i) => x.reduce((s, r, n) => s + r[i] * y[n], 0));
  const inv = invert(xtx);
  return { inv, beta: inv.map((r) => dot(r, xty)) };
}

/**
 * Least squares with standard errors clustered by `cluster` (samples of one station are not
 * independent). `x` has no intercept column; it is added first. `joint` = predictor indices
 * (0-based, without the intercept) tested together with a Wald F test.
 */
export function olsClustered(x: number[][], y: number[], cluster: string[], joint: number[]) {
  const X = x.map((r) => [1, ...r]);
  const n = y.length;
  const k = X[0].length;
  const { inv, beta } = fit(X, y);
  const res = y.map((v, i) => v - dot(X[i], beta));
  const byCluster = new Map<string, number[]>();
  cluster.forEach((c, i) => {
    const s = byCluster.get(c) ?? new Array(k).fill(0);
    X[i].forEach((v, j) => { s[j] += v * res[i]; });
    byCluster.set(c, s);
  });
  const g = byCluster.size;
  const adj = (g / (g - 1)) * ((n - 1) / (n - k));
  const meat = beta.map((_, i) => beta.map((__, j) => [...byCluster.values()].reduce((s, u) => s + u[i] * u[j], 0) * adj));
  const cov = matMul(matMul(inv, meat), inv);
  const my = mean(y);
  const r2 = 1 - res.reduce((s, e) => s + e * e, 0) / y.reduce((s, v) => s + (v - my) ** 2, 0);
  const idx = joint.map((i) => i + 1);
  const b = idx.map((i) => beta[i]);
  const f = dot(b, invert(idx.map((i) => idx.map((j) => cov[i][j]))).map((r) => dot(r, b))) / idx.length;
  return {
    n, clusters: g, r2,
    coef: beta.map((v, i) => {
      const se = Math.sqrt(cov[i][i]);
      return { b: v, se, t: v / se, p: tP(v / se, g - 1) };
    }),
    joint: { f, df1: idx.length, df2: g - 1, p: fP(f, idx.length, g - 1) },
  };
}

/** Out-of-sample R²: whole clusters are left out in turn (k folds), so no station predicts itself. */
export function clusterCvR2(x: number[][], y: number[], cluster: string[], folds: number, rand: () => number) {
  const fold = new Map(shuffle([...new Set(cluster)], rand).map((c, i) => [c, i % folds]));
  const X = x.map((r) => [1, ...r]);
  let sse = 0;
  let sst = 0;
  for (let f = 0; f < folds; f++) {
    const train = y.map((_, i) => i).filter((i) => fold.get(cluster[i]) !== f);
    const { beta } = fit(train.map((i) => X[i]), train.map((i) => y[i]));
    const m = mean(train.map((i) => y[i]));
    y.forEach((v, i) => {
      if (fold.get(cluster[i]) !== f) return;
      sse += (v - dot(X[i], beta)) ** 2;
      sst += (v - m) ** 2;
    });
  }
  return 1 - sse / sst;
}

// ── Spatial autocorrelation ──────────────────────────────────────────────

/** Moran's I with row-standardized neighbor lists and a one-sided (positive) permutation test. */
export function moran(values: number[], neighbors: number[][], perms: number, rand: () => number) {
  const m = mean(values);
  const z = values.map((v) => v - m);
  const ss = z.reduce((s, x) => s + x * x, 0);
  const stat = (v: number[]) => v.reduce((s, x, i) => s + x * mean(neighbors[i].map((j) => v[j])), 0) / ss;
  const i = stat(z);
  let hits = 0;
  for (let k = 0; k < perms; k++) if (stat(shuffle(z, rand)) >= i) hits++;
  return { i, expected: -1 / (values.length - 1), p: (hits + 1) / (perms + 1) };
}
