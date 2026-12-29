/**
 * Hypothesis tests: Kruskal–Wallis, Mann–Whitney, Wilcoxon, chi-square, and Holm's correction.
 * The first three are the non-parametric (rank) tests: our values are skewed and have ties, so we do
 * not assume a normal distribution.
 */
import { rankValues, shuffle, sum } from './basics';
import { chiSquarePValue, normalPValue } from './distributions';

/**
 * Kruskal–Wallis: do several independent groups have the same distribution?
 *
 *   H = 12 / (n(n+1)) · Σ(Rᵢ² / nᵢ) − 3(n+1)
 *
 * Rᵢ = sum of the ranks in group i, nᵢ = its size, n = all values together.
 * H is divided by 1 − Σ(t³ − t)/(n³ − n) to correct for ties, and compared with χ² (groups − 1 df).
 * Effect size: ε² = H / (n − 1), from 0 (no difference) to 1.
 */
export function kruskalWallis(groups: number[][]) {
  const allValues = groups.flat();
  const n = allValues.length;
  const { ranks, tieTerm } = rankValues(allValues);

  let sumOfSquaredRankSums = 0;
  let groupStart = 0;
  for (const group of groups) {
    const groupRanks = ranks.slice(groupStart, groupStart + group.length);
    sumOfSquaredRankSums += sum(groupRanks) ** 2 / group.length;
    groupStart += group.length;
  }

  const uncorrectedH = (12 / (n * (n + 1))) * sumOfSquaredRankSums - 3 * (n + 1);
  const tieCorrection = 1 - tieTerm / (n ** 3 - n);
  const h = uncorrectedH / tieCorrection;
  const df = groups.length - 1;
  return { h, df, p: chiSquarePValue(h, df), epsilon2: h / (n - 1), n };
}

/**
 * Mann–Whitney U: do two independent groups have the same distribution?
 *
 *   U = R₁ − n₁(n₁+1)/2        z = (U − n₁n₂/2) / σ
 *   σ = √( n₁n₂/12 · (n + 1 − Σ(t³ − t) / (n(n−1))) )
 *
 * p comes from the normal approximation, without a continuity correction.
 */
export function mannWhitney(first: number[], second: number[]) {
  const n1 = first.length;
  const n2 = second.length;
  const n = n1 + n2;
  const { ranks, tieTerm } = rankValues([...first, ...second]);

  const rankSumOfFirst = sum(ranks.slice(0, n1));
  const u = rankSumOfFirst - (n1 * (n1 + 1)) / 2;
  const expectedU = (n1 * n2) / 2;
  const standardDeviation = Math.sqrt(((n1 * n2) / 12) * (n + 1 - tieTerm / (n * (n - 1))));
  const z = (u - expectedU) / standardDeviation;
  return { u, z, p: normalPValue(z) };
}

/**
 * Wilcoxon signed-rank: are paired differences centered on zero?
 *
 *   Rank |dᵢ|, then W⁺ = sum of the ranks of the positive differences.
 *   z = (W⁺ − n(n+1)/4) / √( n(n+1)(2n+1)/24 − Σ(t³ − t)/48 )
 *
 * Zero differences are dropped. W = the smaller of W⁺ and W⁻.
 * Effect size: rank-biserial correlation (W⁺ − W⁻) / (W⁺ + W⁻), from −1 to 1.
 */
export function wilcoxon(differences: number[]) {
  // Equal differences can differ in the 16th digit after a subtraction (0.3 − 0.1 ≠ 0.2).
  // Rounding lets them count as the tie they are.
  const rounded = differences.map((difference) => Number(difference.toFixed(9)));
  const nonZero = rounded.filter((difference) => difference !== 0);
  const n = nonZero.length;
  const { ranks, tieTerm } = rankValues(nonZero.map((difference) => Math.abs(difference)));

  const positiveRankSum = sum(ranks.filter((_, i) => nonZero[i] > 0));
  const totalRankSum = (n * (n + 1)) / 2;
  const negativeRankSum = totalRankSum - positiveRankSum;

  const standardDeviation = Math.sqrt((n * (n + 1) * (2 * n + 1)) / 24 - tieTerm / 48);
  const z = (positiveRankSum - totalRankSum / 2) / standardDeviation;
  return {
    w: Math.min(positiveRankSum, negativeRankSum),
    z,
    p: normalPValue(z),
    rankBiserial: (positiveRankSum - negativeRankSum) / totalRankSum,
    n,
  };
}

/**
 * Chi-square test of a table of counts: are the rows and the columns independent?
 *
 *   χ² = Σ (O − E)² / E        E = row total · column total / n
 *
 * Effect size: Cramér's V = √( χ² / (n · min(rows − 1, columns − 1)) ), from 0 to 1.
 */
export function chiSquareTest(table: number[][]) {
  const rowTotals = table.map((row) => sum(row));
  const columnTotals = table[0].map((_, column) => sum(table.map((row) => row[column])));
  const n = sum(rowTotals);

  let chiSquare = 0;
  let minExpected = Infinity;
  for (let row = 0; row < rowTotals.length; row++) {
    for (let column = 0; column < columnTotals.length; column++) {
      const observed = table[row][column];
      const expected = (rowTotals[row] * columnTotals[column]) / n;
      chiSquare += (observed - expected) ** 2 / expected;
      minExpected = Math.min(minExpected, expected);
    }
  }

  const df = (rowTotals.length - 1) * (columnTotals.length - 1);
  const smallerSide = Math.min(rowTotals.length, columnTotals.length) - 1;
  return {
    chiSquare,
    df,
    p: chiSquarePValue(chiSquare, df),
    minExpected,
    cramersV: Math.sqrt(chiSquare / (n * smallerSide)),
    n,
  };
}

/**
 * Permutation p value for the same table. The χ² distribution is only accurate when every expected
 * count is about 5 or more. Otherwise we shuffle the column labels between the rows many times and
 * count how often chance alone gives a χ² at least as large as the real one.
 *
 *   p = (count + 1) / (permutations + 1)
 *
 * The +1 counts the real table as one of the possible ones, so p is never exactly 0.
 */
export function chiSquarePermutationP(table: number[][], permutations: number, random: () => number): number {
  const observed = chiSquareTest(table).chiSquare;
  const rowTotals = table.map((row) => sum(row));

  // One entry per counted item, holding the number of its column.
  const columnLabels: number[] = [];
  for (const row of table) {
    row.forEach((count, column) => {
      for (let i = 0; i < count; i++) columnLabels.push(column);
    });
  }

  let atLeastAsLarge = 0;
  for (let round = 0; round < permutations; round++) {
    const shuffled = shuffle(columnLabels, random);
    const shuffledTable = table.map((row) => row.map(() => 0));
    let next = 0;
    for (let row = 0; row < rowTotals.length; row++) {
      for (let i = 0; i < rowTotals[row]; i++) {
        shuffledTable[row][shuffled[next]]++;
        next++;
      }
    }
    if (chiSquareTest(shuffledTable).chiSquare >= observed - 1e-9) atLeastAsLarge++;
  }
  return (atLeastAsLarge + 1) / (permutations + 1);
}

/**
 * Holm's correction for testing several hypotheses at once. The smallest p is multiplied by the
 * number of tests m, the next by m − 1, and so on; a corrected p is never smaller than the one before
 * it and never above 1. The results are returned in the order of the input.
 */
export function holm(pValues: number[]): number[] {
  const sorted = pValues
    .map((p, originalIndex) => ({ p, originalIndex }))
    .sort((a, b) => a.p - b.p);

  const corrected: number[] = new Array(pValues.length);
  let largestSoFar = 0;
  sorted.forEach(({ p, originalIndex }, position) => {
    const multiplied = Math.min(1, p * (pValues.length - position));
    largestSoFar = Math.max(largestSoFar, multiplied);
    corrected[originalIndex] = largestSoFar;
  });
  return corrected;
}
