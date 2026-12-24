/** Expected values come from SciPy 1.17 (stats.t/f/chi2.sf, kruskal, mannwhitneyu, wilcoxon, spearmanr). */
import { describe, expect, it } from 'vitest';
import {
  chiSquarePValue, chiSquareTest, clusteredRegression, crossValidatedR2, fPValue, holm, kruskalWallis, mannWhitney, median,
  moransI, pca, quantile, seededRandom, spearman, tPValue, wilcoxon,
} from './stats';

describe('distributions', () => {
  it('matches SciPy', () => {
    expect(tPValue(2.1, 7)).toBeCloseTo(0.07387119621, 8);
    expect(fPValue(3.3, 3, 20)).toBeCloseTo(0.04143786179, 8);
    expect(chiSquarePValue(5.5, 4)).toBeCloseTo(0.23972947953, 8);
  });
});

describe('rank tests (with ties)', () => {
  it('Kruskal–Wallis', () => {
    const r = kruskalWallis([[1, 2, 2, 5], [3, 4, 6, 6], [7, 8, 9]]);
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
  it('Wilcoxon treats differences that are equal up to rounding as ties', () => {
    // 0.3 − 0.1 and 0.2 differ in the last digit; both rank as 0.2.
    expect(wilcoxon([0.3 - 0.1, -0.2, 0.5]).w).toBe(1.5);
  });
  it('Spearman', () => expect(spearman([1, 2, 2, 5, 3], [2, 1, 4, 5, 3])).toBeCloseTo(0.6668859289, 8));
  it('Holm keeps the input order and never decreases', () => {
    const p = holm([0.04, 0.01, 0.03]);
    [0.06, 0.03, 0.06].forEach((x, i) => expect(p[i]).toBeCloseTo(x, 10));
  });
});

it('chi-square is zero for a table with no association', () => {
  expect(chiSquareTest([[10, 20], [20, 40]]).chiSquare).toBeCloseTo(0, 10);
});

it('quantile and median', () => {
  expect(quantile([4, 1, 3, 2], 0.5)).toBe(2.5);
  expect(quantile([1, 2, 3, 4, 5], 0.95)).toBeCloseTo(4.8, 10);
  expect(median([4, 1, 3, 2])).toBe(2.5);
  expect(median([5, 1, 3])).toBe(3);
});

describe('PCA', () => {
  const rand = seededRandom(7);
  const rows = Array.from({ length: 200 }, () => { const a = rand(); return [a, a * 2 + rand() * 0.1, rand()]; });
  const r = pca(rows);
  it('splits all the variance between the components, largest first', () => {
    expect(r.eigenvalues.reduce((a, b) => a + b, 0)).toBeCloseTo(3, 8);
    expect(r.eigenvalues[0]).toBeGreaterThan(r.eigenvalues[1]);
  });
  it('puts correlated variables on the same component', () => {
    expect(r.loadings[0][0]).toBeGreaterThan(0.9);
    expect(r.loadings[0][1]).toBeGreaterThan(0.9);
    expect(Math.abs(r.loadings[0][2])).toBeLessThan(0.4);
  });
});

describe('regression', () => {
  const rand = seededRandom(3);
  const x = Array.from({ length: 300 }, () => [rand(), rand()]);
  const y = x.map(([a]) => 2 + 3 * a + (rand() - 0.5) * 0.2);
  const c = x.map((_, i) => `s${i % 30}`);
  it('recovers known coefficients', () => {
    const r = clusteredRegression(x, y, c, [0, 1]);
    expect(r.coefficients[0].b).toBeCloseTo(2, 1);
    expect(r.coefficients[1].b).toBeCloseTo(3, 1);
    expect(r.joint.p).toBeLessThan(0.001);
    expect(crossValidatedR2(x, y, c, 10, seededRandom(1))).toBeGreaterThan(0.95);
  });
});

// Reference values from NumPy: ordinary least squares, and the clustered "sandwich" formula.
it('clustered standard errors match an independent calculation', () => {
  const x = [[1], [2], [3], [4], [5], [6]];
  const y = [1, 3, 2, 5, 4, 7];
  const result = clusteredRegression(x, y, ['a', 'a', 'b', 'b', 'c', 'c'], [0]);
  expect(result.coefficients.map(({ b }) => b)).toEqual([expect.closeTo(0.0666666667, 8), expect.closeTo(1.0285714286, 8)]);
  expect(result.coefficients.map(({ se }) => se)).toEqual([expect.closeTo(0.5996068251, 8), expect.closeTo(0.1144107673, 8)]);
});

it("Moran's I matches a hand calculation", () => {
  // Four stations in a row: z = −1.5, −0.5, 0.5, 1.5, neighbors' means = −0.5, −0.5, 0.5, 0.5. I = 2 / 5.
  expect(moransI([1, 2, 3, 4], [[1], [0, 2], [1, 3], [2]], 0, seededRandom(1)).i).toBeCloseTo(0.4, 10);
});

it("Moran's I is high on a gradient and near its expectation on noise", () => {
  const line = Array.from({ length: 60 }, (_, i) => i);
  const nb = line.map((i) => [i - 1, i + 1].filter((j) => j >= 0 && j < 60));
  expect(moransI(line, nb, 199, seededRandom(1)).i).toBeGreaterThan(0.9);
  // One noise sample can land far out, so check the mean of many.
  const noise = Array.from({ length: 300 }, (_, s) => { const rand = seededRandom(s); return moransI(line.map(() => rand()), nb, 0, rand).i; });
  expect(Math.abs(noise.reduce((a, b) => a + b, 0) / noise.length + 1 / 59)).toBeLessThan(0.03);
});
