/** Expected values come from SciPy 1.17 (stats.t/f/chi2.sf, kruskal, mannwhitneyu, wilcoxon, spearmanr). */
import { describe, expect, it } from 'vitest';
import { chi2P, chiSquare, clusterCvR2, fP, holm, kruskal, mannWhitney, moran, olsClustered, pca, quantile, rng, spearman, tP, wilcoxon } from './stats';

describe('distributions', () => {
  it('matches SciPy', () => {
    expect(tP(2.1, 7)).toBeCloseTo(0.07387119621, 8);
    expect(fP(3.3, 3, 20)).toBeCloseTo(0.04143786179, 8);
    expect(chi2P(5.5, 4)).toBeCloseTo(0.23972947953, 8);
  });
});

describe('rank tests (with ties)', () => {
  it('Kruskal–Wallis', () => {
    const r = kruskal([[1, 2, 2, 5], [3, 4, 6, 6], [7, 8, 9]]);
    expect(r.h).toBeCloseTo(7.7064220183, 8);
    expect(r.p).toBeCloseTo(0.0212115166, 8);
  });
  it('Mann–Whitney', () => {
    const r = mannWhitney([1, 2, 2, 5], [3, 4, 6, 6]);
    expect(r.u).toBe(2);
    expect(r.p).toBeCloseTo(0.0795940893, 8);
  });
  it('Wilcoxon signed-rank', () => {
    const r = wilcoxon([1, -2, 3, 4, 4, 5, -1, 6]);
    expect(r.w).toBe(4.5);
    expect(r.p).toBeCloseTo(0.0580886264, 8);
  });
  it('Spearman', () => expect(spearman([1, 2, 2, 5, 3], [2, 1, 4, 5, 3])).toBeCloseTo(0.6668859289, 8));
  it('Holm keeps the input order and never decreases', () => {
    const p = holm([0.04, 0.01, 0.03]);
    [0.06, 0.03, 0.06].forEach((x, i) => expect(p[i]).toBeCloseTo(x, 10));
  });
});

it('chi-square is zero for a table with no association', () => {
  expect(chiSquare([[10, 20], [20, 40]]).x2).toBeCloseTo(0, 10);
});

it('quantile interpolates', () => expect(quantile([4, 1, 3, 2], 0.5)).toBe(2.5));

describe('PCA', () => {
  const rand = rng(7);
  const rows = Array.from({ length: 200 }, () => { const a = rand(); return [a, a * 2 + rand() * 0.1, rand()]; });
  const r = pca(rows);
  it('splits all the variance between the components, largest first', () => {
    expect(r.values.reduce((a, b) => a + b, 0)).toBeCloseTo(3, 8);
    expect(r.values[0]).toBeGreaterThan(r.values[1]);
  });
  it('puts correlated variables on the same component', () => {
    expect(r.loadings[0][0]).toBeGreaterThan(0.9);
    expect(r.loadings[0][1]).toBeGreaterThan(0.9);
    expect(Math.abs(r.loadings[0][2])).toBeLessThan(0.4);
  });
});

describe('regression', () => {
  const rand = rng(3);
  const x = Array.from({ length: 300 }, () => [rand(), rand()]);
  const y = x.map(([a]) => 2 + 3 * a + (rand() - 0.5) * 0.2);
  const c = x.map((_, i) => `s${i % 30}`);
  it('recovers known coefficients', () => {
    const r = olsClustered(x, y, c, [0, 1]);
    expect(r.coef[0].b).toBeCloseTo(2, 1);
    expect(r.coef[1].b).toBeCloseTo(3, 1);
    expect(r.joint.p).toBeLessThan(0.001);
    expect(clusterCvR2(x, y, c, 10, rng(1))).toBeGreaterThan(0.95);
  });
});

it("Moran's I is high on a gradient and near its expectation on noise", () => {
  const line = Array.from({ length: 60 }, (_, i) => i);
  const nb = line.map((i) => [i - 1, i + 1].filter((j) => j >= 0 && j < 60));
  expect(moran(line, nb, 199, rng(1)).i).toBeGreaterThan(0.9);
  // One noise sample can land far out, so check the mean of many.
  const noise = Array.from({ length: 300 }, (_, s) => { const rand = rng(s); return moran(line.map(() => rand()), nb, 0, rand).i; });
  expect(Math.abs(noise.reduce((a, b) => a + b, 0) / noise.length + 1 / 59)).toBeLessThan(0.03);
});
