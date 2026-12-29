/** Spatial autocorrelation: do nearby stations have similar values? */
import { mean, shuffle, sumOfSquares } from './basics';

/**
 * Moran's I with row-standardized weights (each of the k neighbors of a station weighs 1/k):
 *
 *   I = Σᵢ zᵢ · (mean of z over the neighbors of i) / Σᵢ zᵢ²        zᵢ = xᵢ − x̄
 *
 * Without any spatial pattern I is close to −1/(n−1). A positive I means that neighbors are alike.
 *
 * p value by permutation: the values are shuffled between the stations many times, and we count the
 * shuffles whose I is at least as large as the real one (one-sided: clustering).
 *
 *   p = (count + 1) / (permutations + 1)
 *
 * The +1 counts the real arrangement as one of the possible ones, so p is never exactly 0.
 *
 * `neighbors[i]` lists the positions of the neighbors of station i.
 */
export function moransI(values: number[], neighbors: number[][], permutations: number, random: () => number) {
  const average = mean(values);
  const deviations = values.map((value) => value - average);
  const totalSquares = sumOfSquares(values);

  const computeI = (z: number[]) => {
    let total = 0;
    for (let station = 0; station < z.length; station++) {
      const neighborValues = neighbors[station].map((neighbor) => z[neighbor]);
      total += z[station] * mean(neighborValues);
    }
    return total / totalSquares;
  };

  const observed = computeI(deviations);
  let atLeastAsLarge = 0;
  for (let round = 0; round < permutations; round++) {
    if (computeI(shuffle(deviations, random)) >= observed) atLeastAsLarge++;
  }
  return {
    i: observed,
    expected: -1 / (values.length - 1),
    p: (atLeastAsLarge + 1) / (permutations + 1),
  };
}
