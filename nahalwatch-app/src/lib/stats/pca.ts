/**
 * Principal component analysis (PCA).
 *
 *   1. Standardize every variable: z = (x − mean) / standard deviation.
 *   2. Compute the correlation matrix of the variables.
 *   3. Find its eigenvectors (the axes) and eigenvalues (the variance along each axis).
 *   4. Score of a sample on an axis = dot product of its z values with the axis.
 */
import { mean, sum, sumOfSquares } from './basics';
import { crossProduct, dotProduct, getColumn, identity, type Matrix } from './matrix';

/** `rows`: one row per sample, one column per variable. */
export function pca(rows: Matrix) {
  const sampleCount = rows.length;
  const variableCount = rows[0].length;

  // 1. Standardize.
  const means: number[] = [];
  const standardDeviations: number[] = [];
  for (let variable = 0; variable < variableCount; variable++) {
    const values = getColumn(rows, variable);
    means.push(mean(values));
    standardDeviations.push(Math.sqrt(sumOfSquares(values) / (sampleCount - 1)));
  }
  const standardized = rows.map((row) =>
    row.map((value, variable) => (value - means[variable]) / standardDeviations[variable]),
  );

  // 2. Correlation matrix: ZᵀZ / (n − 1).
  const correlations = crossProduct(standardized).map((row) => row.map((value) => value / (sampleCount - 1)));

  // 3. Eigenvalues and eigenvectors. An axis may point either way; we choose the direction in which
  //    its weights add up to a positive number, so that the plots always look the same.
  const { values: eigenvalues, vectors } = symmetricEigen(correlations);
  const axes = vectors.map((vector) => (sum(vector) < 0 ? vector.map((weight) => -weight) : vector));

  return {
    eigenvalues,
    /** Share of the total variance per component. The variance of p standardized variables is p. */
    explained: eigenvalues.map((eigenvalue) => eigenvalue / variableCount),
    axes,
    /** loadings[component][variable] = the correlation between them = weight · √eigenvalue. */
    loadings: axes.map((axis, component) => {
      const scale = Math.sqrt(Math.max(0, eigenvalues[component]));
      return axis.map((weight) => weight * scale);
    }),
    /** scores[sample][component]. */
    scores: standardized.map((row) => axes.map((axis) => dotProduct(row, axis))),
  };
}

/**
 * Eigenvalues and eigenvectors of a symmetric matrix, largest eigenvalue first (Jacobi's method,
 * Numerical Recipes chapter 11). The matrix is rotated again and again, each time making one
 * off-diagonal value zero. When all of them are zero, the diagonal holds the eigenvalues, and the
 * accumulated rotations are the eigenvectors.
 */
export function symmetricEigen(matrix: Matrix): { values: number[]; vectors: Matrix } {
  const size = matrix.length;
  const a = matrix.map((row) => [...row]);
  const rotations = identity(size);
  const MAX_SWEEPS = 100;

  for (let sweep = 0; sweep < MAX_SWEEPS; sweep++) {
    let offDiagonal = 0;
    for (let p = 0; p < size; p++) {
      for (let q = p + 1; q < size; q++) offDiagonal += a[p][q] ** 2;
    }
    if (offDiagonal < 1e-22) break;

    for (let p = 0; p < size; p++) {
      for (let q = p + 1; q < size; q++) {
        if (Math.abs(a[p][q]) < 1e-300) continue; // already zero

        // The rotation angle that makes a[p][q] zero.
        const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
        const sign = theta >= 0 ? 1 : -1;
        const tangent = sign / (Math.abs(theta) + Math.sqrt(theta ** 2 + 1));
        const cosine = 1 / Math.sqrt(tangent ** 2 + 1);
        const sine = tangent * cosine;

        rotateColumns(a, p, q, cosine, sine);
        rotateRows(a, p, q, cosine, sine);
        rotateColumns(rotations, p, q, cosine, sine);
      }
    }
  }

  const order = a.map((_, i) => i).sort((i, j) => a[j][j] - a[i][i]);
  return {
    values: order.map((i) => a[i][i]),
    vectors: order.map((i) => getColumn(rotations, i)),
  };
}

function rotateColumns(matrix: Matrix, p: number, q: number, cosine: number, sine: number) {
  for (const row of matrix) {
    const oldP = row[p];
    const oldQ = row[q];
    row[p] = cosine * oldP - sine * oldQ;
    row[q] = sine * oldP + cosine * oldQ;
  }
}

function rotateRows(matrix: Matrix, p: number, q: number, cosine: number, sine: number) {
  for (let column = 0; column < matrix.length; column++) {
    const oldP = matrix[p][column];
    const oldQ = matrix[q][column];
    matrix[p][column] = cosine * oldP - sine * oldQ;
    matrix[q][column] = sine * oldP + cosine * oldQ;
  }
}
