/**
 * From a test statistic to a p value: the chi-square, normal, t and F distributions.
 *
 * All four come from two classic functions, the incomplete gamma and the incomplete beta. They have
 * no closed form, so they are computed with the standard series and continued fractions from
 * Press et al., "Numerical Recipes", chapter 6 (Special Functions).
 * The results are compared with SciPy in stats.test.ts and in scripts/verify_stats.py.
 */

/** Stop adding terms when they no longer change the result. */
const PRECISION = 1e-15;
const MAX_TERMS = 1000;

/** p value of a chi-square statistic: P(χ² ≥ x) with `df` degrees of freedom. */
export function chiSquarePValue(x: number, df: number): number {
  return upperIncompleteGamma(df / 2, x / 2);
}

/** Two-sided p value of a z score. If Z is standard normal, Z² is chi-square with 1 degree of freedom. */
export function normalPValue(z: number): number {
  return chiSquarePValue(z * z, 1);
}

/** Two-sided p value of a t statistic with `df` degrees of freedom. */
export function tPValue(t: number, df: number): number {
  return incompleteBeta(df / (df + t * t), df / 2, 0.5);
}

/** p value of an F statistic: P(F ≥ f) with df1 and df2 degrees of freedom. */
export function fPValue(f: number, df1: number, df2: number): number {
  return incompleteBeta(df2 / (df2 + df1 * f), df2 / 2, df1 / 2);
}

/** ln Γ(x), Lanczos approximation. The constants are part of the published formula. */
function logGamma(x: number): number {
  const coefficients = [
    76.18009172947146, -86.50532032941677, 24.01409824083091,
    -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5,
  ];
  let series = 1.000000000190015;
  coefficients.forEach((coefficient, i) => {
    series += coefficient / (x + i + 1);
  });
  const shifted = x + 5.5;
  const squareRootOf2Pi = 2.5066282746310005;
  return (x + 0.5) * Math.log(shifted) - shifted + Math.log((squareRootOf2Pi * series) / x);
}

/** Upper regularized incomplete gamma function Q(a, x). */
function upperIncompleteGamma(a: number, x: number): number {
  if (x <= 0) return 1;
  const factor = Math.exp(-x + a * Math.log(x) - logGamma(a));

  // Small x: sum the series for the lower part P(a, x), then Q = 1 − P.
  if (x < a + 1) {
    let term = 1 / a;
    let series = term;
    for (let n = 1; n < MAX_TERMS; n++) {
      term *= x / (a + n);
      series += term;
      if (term < series * PRECISION) break;
    }
    return 1 - factor * series;
  }

  // Large x: a continued fraction converges faster (Lentz's method).
  let b = x + 1 - a;
  let c = 1e300; // stands for infinity
  let d = 1 / b;
  let fraction = d;
  for (let n = 1; n < MAX_TERMS; n++) {
    const numerator = -n * (n - a);
    b += 2;
    d = 1 / (numerator * d + b);
    c = b + numerator / c;
    fraction *= c * d;
    if (Math.abs(c * d - 1) < PRECISION) break;
  }
  return factor * fraction;
}

/** Regularized incomplete beta function I_x(a, b). */
function incompleteBeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  // The fraction below converges fast only for small x; otherwise use the symmetry of the function.
  if (x > (a + 1) / (a + b + 2)) return 1 - incompleteBeta(1 - x, b, a);

  const logFactor = logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x);
  const factor = Math.exp(logFactor) / a;

  // Continued fraction (Lentz's method). Each round adds one even and one odd term.
  let c = 1;
  let d = 1 / (1 - ((a + b) * x) / (a + 1));
  let fraction = d;
  for (let m = 1; m < MAX_TERMS; m++) {
    const evenTerm = (m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m));
    d = 1 / (1 + evenTerm * d);
    c = 1 + evenTerm / c;
    fraction *= c * d;

    const oddTerm = (-(a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1));
    d = 1 / (1 + oddTerm * d);
    c = 1 + oddTerm / c;
    fraction *= c * d;

    if (Math.abs(c * d - 1) < PRECISION) break;
  }
  return factor * fraction;
}
