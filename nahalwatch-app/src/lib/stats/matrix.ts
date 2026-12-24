/** The few matrix operations that PCA and the regression need. A matrix is a list of rows. */

export type Matrix = number[][];

export function dotProduct(a: number[], b: number[]): number {
  let total = 0;
  for (let i = 0; i < a.length; i++) {
    total += a[i] * b[i];
  }
  return total;
}

export function identity(size: number): Matrix {
  const result: Matrix = [];
  for (let row = 0; row < size; row++) {
    result.push(new Array(size).fill(0));
    result[row][row] = 1;
  }
  return result;
}

export function getColumn(matrix: Matrix, column: number): number[] {
  return matrix.map((row) => row[column]);
}

export function multiply(a: Matrix, b: Matrix): Matrix {
  const columnsOfB = b[0].map((_, column) => getColumn(b, column));
  return a.map((row) => columnsOfB.map((column) => dotProduct(row, column)));
}

/** XᵀX: the dot product of every pair of columns of X. */
export function crossProduct(x: Matrix): Matrix {
  const columns = x[0].map((_, column) => getColumn(x, column));
  return columns.map((first) => columns.map((second) => dotProduct(first, second)));
}

/**
 * Inverse of a square matrix by Gauss–Jordan elimination: write the identity next to the matrix, turn
 * the matrix into the identity with row operations, and the right half becomes the inverse.
 */
export function invert(matrix: Matrix): Matrix {
  const size = matrix.length;
  const right = identity(size);
  const rows = matrix.map((row, i) => [...row, ...right[i]]);

  for (let pivot = 0; pivot < size; pivot++) {
    // Move the row with the largest value in this column up (keeps rounding errors small).
    let best = pivot;
    for (let row = pivot + 1; row < size; row++) {
      if (Math.abs(rows[row][pivot]) > Math.abs(rows[best][pivot])) best = row;
    }
    if (Math.abs(rows[best][pivot]) < 1e-12) throw new Error('Singular matrix');
    const temporary = rows[pivot];
    rows[pivot] = rows[best];
    rows[best] = temporary;

    // Scale the pivot row so that its pivot is 1.
    const pivotValue = rows[pivot][pivot];
    rows[pivot] = rows[pivot].map((value) => value / pivotValue);

    // Subtract it from every other row so that the rest of the column is 0.
    for (let row = 0; row < size; row++) {
      if (row === pivot) continue;
      const factor = rows[row][pivot];
      rows[row] = rows[row].map((value, column) => value - factor * rows[pivot][column]);
    }
  }
  return rows.map((row) => row.slice(size));
}
