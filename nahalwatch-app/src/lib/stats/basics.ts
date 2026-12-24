/**
 * Basic building blocks shared by all the statistics: mean, median, correlation, ranks and
 * repeatable random numbers. No library is used here; every formula is written out.
 */

export function sum(values: number[]): number {
  let total = 0;
  for (const value of values) {
    total += value;
  }
  return total;
}

export function mean(values: number[]): number {
  return sum(values) / values.length;
}

/** Sum of squared distances from the mean: Σ(xᵢ − x̄)². */
export function sumOfSquares(values: number[]): number {
  const average = mean(values);
  let total = 0;
  for (const value of values) {
    total += (value - average) ** 2;
  }
  return total;
}

/**
 * The value below which a share `q` (0 to 1) of the data lies.
 * Between two data points the result is interpolated linearly (the default of NumPy and Excel).
 */
export function quantile(values: number[], q: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const position = (sorted.length - 1) * q;
  const lowerIndex = Math.floor(position);
  const lower = sorted[lowerIndex];
  const upper = sorted[lowerIndex + 1] ?? lower;
  return lower + (position - lowerIndex) * (upper - lower);
}

/** The middle value. With an even number of values: the mean of the two middle ones. */
export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const isOdd = sorted.length % 2 === 1;
  return isOdd ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** Pearson correlation: r = Σ(xᵢ − x̄)(yᵢ − ȳ) / √( Σ(xᵢ − x̄)² · Σ(yᵢ − ȳ)² ). */
export function pearson(x: number[], y: number[]): number {
  const meanX = mean(x);
  const meanY = mean(y);
  let sumXY = 0;
  for (let i = 0; i < x.length; i++) {
    sumXY += (x[i] - meanX) * (y[i] - meanY);
  }
  return sumXY / Math.sqrt(sumOfSquares(x) * sumOfSquares(y));
}

/** Spearman correlation: the Pearson correlation of the ranks. */
export function spearman(x: number[], y: number[]): number {
  return pearson(rankValues(x).ranks, rankValues(y).ranks);
}

/**
 * Ranks from 1 (smallest) to n (largest). Equal values share the average of their ranks.
 * `tieTerm` is Σ(t³ − t) over the groups of equal values (t = group size). The rank tests use it
 * to correct for ties.
 */
export function rankValues(values: number[]): { ranks: number[]; tieTerm: number } {
  const sorted = values
    .map((value, originalIndex) => ({ value, originalIndex }))
    .sort((a, b) => a.value - b.value);

  const ranks: number[] = new Array(values.length);
  let tieTerm = 0;
  let groupStart = 0;

  while (groupStart < sorted.length) {
    // Find the end of the group of equal values that begins at groupStart.
    let groupEnd = groupStart;
    while (groupEnd < sorted.length && sorted[groupEnd].value === sorted[groupStart].value) {
      groupEnd++;
    }

    // The group holds the ranks groupStart + 1 … groupEnd. Everyone gets their average.
    const averageRank = (groupStart + 1 + groupEnd) / 2;
    for (let i = groupStart; i < groupEnd; i++) {
      ranks[sorted[i].originalIndex] = averageRank;
    }

    const groupSize = groupEnd - groupStart;
    tieTerm += groupSize ** 3 - groupSize;
    groupStart = groupEnd;
  }

  return { ranks, tieTerm };
}

/**
 * Random numbers between 0 and 1 from a fixed seed (the public "mulberry32" generator).
 * Math.random() cannot be seeded, and we want a permutation test to give the same p every time.
 */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let bits = state;
    bits = Math.imul(bits ^ (bits >>> 15), bits | 1);
    bits ^= bits + Math.imul(bits ^ (bits >>> 7), bits | 61);
    return ((bits ^ (bits >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** A copy of the list in random order (Fisher–Yates shuffle). */
export function shuffle<T>(items: T[], random: () => number): T[] {
  const result = [...items];
  for (let last = result.length - 1; last > 0; last--) {
    const chosen = Math.floor(random() * (last + 1));
    const temporary = result[last];
    result[last] = result[chosen];
    result[chosen] = temporary;
  }
  return result;
}
