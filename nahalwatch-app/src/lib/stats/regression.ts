/**
 * Linear regression y = β₀ + β₁x₁ + β₂x₂ + … + ε, fitted by least squares.
 *
 * Samples of one station resemble each other, so they are not independent. The coefficients are the
 * usual ones, but their standard errors are "clustered" by station, and the cross-validation leaves
 * out whole stations.
 */
import { mean, shuffle, sumOfSquares } from './basics';
import { fPValue, tPValue } from './distributions';
import { crossProduct, dotProduct, getColumn, invert, multiply, type Matrix } from './matrix';

/** Adds a first column of ones, which gives the intercept β₀. */
function addIntercept(predictors: Matrix): Matrix {
  return predictors.map((row) => [1, ...row]);
}

/** Least squares: β = (XᵀX)⁻¹ Xᵀy. */
function leastSquares(x: Matrix, y: number[]) {
  const inverse = invert(crossProduct(x));
  const xty = x[0].map((_, column) => dotProduct(getColumn(x, column), y));
  const beta = inverse.map((row) => dotProduct(row, xty));
  return { inverse, beta };
}

/**
 * Covariance matrix of the coefficients, clustered by station (Liang & Zeger 1986, the "sandwich"):
 *
 *   V = c · (XᵀX)⁻¹ · ( Σ_g s_g s_gᵀ ) · (XᵀX)⁻¹        s_g = Σ xᵢ·eᵢ over the samples of station g
 *
 * eᵢ = residual. c = G/(G−1) · (n−1)/(n−k) corrects for a small number of clusters (G stations,
 * n samples, k coefficients); Stata and statsmodels use the same factor.
 */
function clusteredCovariance(x: Matrix, residuals: number[], clusters: string[], inverse: Matrix) {
  const n = x.length;
  const k = x[0].length;

  const scoreOfCluster = new Map<string, number[]>();
  for (let i = 0; i < n; i++) {
    const score = scoreOfCluster.get(clusters[i]) ?? new Array(k).fill(0);
    for (let j = 0; j < k; j++) {
      score[j] += x[i][j] * residuals[i];
    }
    scoreOfCluster.set(clusters[i], score);
  }

  const clusterCount = scoreOfCluster.size;
  const correction = (clusterCount / (clusterCount - 1)) * ((n - 1) / (n - k));
  // Σ s_g·s_gᵀ is the cross product of the matrix whose rows are the cluster scores.
  const middle = crossProduct([...scoreOfCluster.values()]).map((row) => row.map((value) => value * correction));
  return { covariance: multiply(multiply(inverse, middle), inverse), clusterCount };
}

/**
 * Joint test of several coefficients (Wald): are they all zero?
 *   F = bᵀ V⁻¹ b / q        b = the q tested coefficients, V = their covariance matrix
 */
function waldTest(beta: number[], covariance: Matrix, tested: number[], df2: number) {
  const b = tested.map((i) => beta[i]);
  const covarianceOfTested = tested.map((i) => tested.map((j) => covariance[i][j]));
  const inverse = invert(covarianceOfTested);
  const inverseTimesB = inverse.map((row) => dotProduct(row, b));
  const f = dotProduct(b, inverseTimesB) / tested.length;
  return { f, df1: tested.length, df2, p: fPValue(f, tested.length, df2) };
}

/**
 * Regression with standard errors clustered by `clusters`.
 * `predictors` has no intercept column (it is added here). `jointlyTested` lists the predictors,
 * counted from 0, that are tested together with a Wald F test.
 */
export function clusteredRegression(predictors: Matrix, y: number[], clusters: string[], jointlyTested: number[]) {
  const x = addIntercept(predictors);
  const { inverse, beta } = leastSquares(x, y);
  const residuals = y.map((value, i) => value - dotProduct(x[i], beta));
  const { covariance, clusterCount } = clusteredCovariance(x, residuals, clusters, inverse);
  const df = clusterCount - 1;

  // R² = 1 − SSE / SST: the share of the variance of y that the model explains.
  const sumOfSquaredErrors = dotProduct(residuals, residuals);
  const r2 = 1 - sumOfSquaredErrors / sumOfSquares(y);

  const coefficients = beta.map((b, i) => {
    const se = Math.sqrt(covariance[i][i]);
    const t = b / se;
    return { b, se, t, p: tPValue(t, df) };
  });

  const testedColumns = jointlyTested.map((i) => i + 1); // column 0 is the intercept
  return {
    n: y.length,
    clusters: clusterCount,
    r2,
    coefficients,
    joint: waldTest(beta, covariance, testedColumns, df),
  };
}

/**
 * Cross-validated R²: the stations are divided at random into `folds` groups. Each group is predicted
 * by a model fitted on the other groups, so no station helps to predict itself.
 */
export function crossValidatedR2(
  predictors: Matrix, y: number[], clusters: string[], folds: number, random: () => number,
): number {
  const x = addIntercept(predictors);
  const uniqueClusters = [...new Set(clusters)];
  const foldOfCluster = new Map<string, number>();
  shuffle(uniqueClusters, random).forEach((cluster, i) => foldOfCluster.set(cluster, i % folds));

  let modelError = 0;
  let meanError = 0;
  for (let fold = 0; fold < folds; fold++) {
    const trainX: Matrix = [];
    const trainY: number[] = [];
    const testX: Matrix = [];
    const testY: number[] = [];
    for (let i = 0; i < y.length; i++) {
      const isTest = foldOfCluster.get(clusters[i]) === fold;
      (isTest ? testX : trainX).push(x[i]);
      (isTest ? testY : trainY).push(y[i]);
    }

    const { beta } = leastSquares(trainX, trainY);
    const trainMean = mean(trainY);
    for (let i = 0; i < testY.length; i++) {
      modelError += (testY[i] - dotProduct(testX[i], beta)) ** 2;
      meanError += (testY[i] - trainMean) ** 2;
    }
  }
  return 1 - modelError / meanError;
}
