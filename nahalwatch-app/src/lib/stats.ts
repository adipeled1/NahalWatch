/**
 * Statistics behind the analysis page (/analysis).
 *
 * LIBRARIES: none. This is our own code, one topic per file, with the formula above each function:
 *   stats/basics.ts         mean, median, quantiles, correlation, ranks, seeded random numbers
 *   stats/distributions.ts  p values of the chi-square, normal, t and F distributions
 *   stats/tests.ts          Kruskal–Wallis, Mann–Whitney, Wilcoxon, chi-square, Holm's correction
 *   stats/matrix.ts         the matrix operations used by the two files below
 *   stats/pca.ts            principal component analysis
 *   stats/regression.ts     linear regression with clustered errors, cross-validation
 *   stats/spatial.ts        Moran's I
 *
 * scripts/build-analysis.mjs runs them on the full dataset and writes public/data/analysis.json, so the
 * browser never computes any of this. scripts/verify_stats.py recomputes the main results with SciPy.
 */
export * from './stats/basics';
export * from './stats/distributions';
export * from './stats/tests';
export * from './stats/pca';
export * from './stats/regression';
export * from './stats/spatial';
