/**
 * Ecological models used by the app. LIBRARIES: none, every formula is written out here.
 *
 * 1. Logistic growth (lecture 1):        dN/dt = r·N·(1 − N/K)
 *    Its exact solution (exercise 5):    N(t) = K / (1 + ((K − N₀)/N₀)·e^(−r·t))
 *
 * 2. Lotka–Volterra predator–prey (lecture 1), solved numerically with the Runge–Kutta method:
 *    dB/dt = r·B − a·B·P          B = bacteria (prey)
 *    dP/dt = b·a·B·P − d·P        P = protozoa that graze on them (predator)
 *
 * 3. Seasonal model: the typical level of a calendar month is the median of past samples.
 *
 * What the logistic model can and cannot say here. In ecology K is the largest population the
 * environment can support. Fecal bacteria do not really grow in a stream: they arrive with sewage and
 * mostly die off. We have no way to measure a true K, so we use the typical level of the month in its
 * place. The curve therefore means "a return to the usual level", and not the growth of a population.
 */
import { severityOf } from './quality';
import { median } from './stats/basics';
import { DAY_MS, dayValue, israelDay } from './time';
import type { Sample, Station } from './types';

// ── 1. Logistic growth ───────────────────────────────────────────────────

/** Population after `t` days: starts at `n0`, moves toward `k`, at rate `r` per day. */
export function logistic(t: number, n0: number, r: number, k: number): number {
  if (n0 <= 0) return 0; // an empty population stays empty
  return k / (1 + ((k - n0) / n0) * Math.exp(-r * t));
}

/** The logistic curve for a chart, four points per day. */
export function logisticSeries(n0: number, r: number, k: number, days: number) {
  const POINTS_PER_DAY = 4;
  const series = [];
  for (let i = 0; i <= days * POINTS_PER_DAY; i++) {
    const t = i / POINTS_PER_DAY;
    series.push({ t, value: logistic(t, n0, r, k) });
  }
  return series;
}

// ── 2. Lotka–Volterra ────────────────────────────────────────────────────

/** The letters follow the lecture. All rates are per day; B and P are in relative units. */
export interface LotkaVolterraParams {
  /** r: growth rate of the bacteria. */
  r: number;
  /** a: attack rate, how fast one predator catches prey. */
  a: number;
  /** b: efficiency, the share of the eaten prey that becomes new predators. */
  b: number;
  /** d: death rate of the predator. */
  d: number;
  initialPrey: number;
  initialPredator: number;
  days: number;
}

interface Populations { prey: number; predator: number }

/** The two equations: how fast each population changes right now. */
function lotkaVolterraRates({ prey, predator }: Populations, { r, a, b, d }: LotkaVolterraParams): Populations {
  return {
    prey: r * prey - a * prey * predator,
    predator: b * a * prey * predator - d * predator,
  };
}

/** populations + rates · time */
function advance(populations: Populations, rates: Populations, time: number): Populations {
  return {
    prey: populations.prey + rates.prey * time,
    predator: populations.predator + rates.predator * time,
  };
}

/**
 * One step of the classic fourth-order Runge–Kutta method (RK4): the rate is sampled at the start, twice
 * in the middle and at the end of the step, and averaged with the weights 1, 2, 2, 1.
 */
function rungeKuttaStep(current: Populations, params: LotkaVolterraParams, dt: number): Populations {
  const k1 = lotkaVolterraRates(current, params);
  const k2 = lotkaVolterraRates(advance(current, k1, dt / 2), params);
  const k3 = lotkaVolterraRates(advance(current, k2, dt / 2), params);
  const k4 = lotkaVolterraRates(advance(current, k3, dt), params);
  const averageRate = {
    prey: (k1.prey + 2 * k2.prey + 2 * k3.prey + k4.prey) / 6,
    predator: (k1.predator + 2 * k2.predator + 2 * k3.predator + k4.predator) / 6,
  };
  return advance(current, averageRate, dt);
}

export function lotkaVolterra(params: LotkaVolterraParams): { t: number; prey: number; predator: number }[] {
  const STEPS_PER_DAY = 20;
  const STEPS_PER_POINT = 5; // the chart gets a point every quarter of a day
  const dt = 1 / STEPS_PER_DAY;

  let current: Populations = { prey: params.initialPrey, predator: params.initialPredator };
  const series = [{ t: 0, ...current }];
  for (let step = 1; step <= params.days * STEPS_PER_DAY; step++) {
    current = rungeKuttaStep(current, params, dt);
    if (step % STEPS_PER_POINT === 0) series.push({ t: step / STEPS_PER_DAY, ...current });
  }
  return series;
}

/** The point where neither population changes: B* = d/(a·b), P* = r/a. */
export function lotkaVolterraEquilibrium({ r, a, b, d }: Pick<LotkaVolterraParams, 'r' | 'a' | 'b' | 'd'>) {
  return { prey: d / (a * b), predator: r / a };
}

// ── 3. Seasonal model and forecast ───────────────────────────────────────

/** Enough bacteria history to model in the Models lab (≥ 8 months with data, ≥ 20 samples). */
export function hasModelHistory(station: Pick<Station, 'fcoliMonthly' | 'sampleCount'>): boolean {
  const monthsWithData = (station.fcoliMonthly ?? []).filter((value) => value != null).length;
  return monthsWithData >= 8 && station.sampleCount >= 20;
}

export interface TypicalLevel {
  value: number;
  /** 'month' = median of this calendar month; 'year' = no samples in this month, so the median of all months. */
  basis: 'month' | 'year';
}

/** The usual fecal-coliform level of a station at this time of the year, from all the years of sampling. */
export function typicalLevel(station: Pick<Station, 'fcoliMonthly'>, date: Date): TypicalLevel | null {
  const monthly = station.fcoliMonthly;
  if (!monthly) return null;

  const thisMonth = monthly[date.getUTCMonth()];
  if (thisMonth != null) return { value: thisMonth, basis: 'month' };

  const known = monthly.filter((value): value is number => value != null);
  if (!known.length) return null;
  return { value: median(known), basis: 'year' };
}

/**
 * How fast the forecast returns to the typical level, per day. This is an assumption, not a value fitted to
 * our data. With K = 500, half of the gap closes after 1.2 days from 1,000 and after 6.9 days from 50.
 */
export const FORECAST_RATE = 0.35;

/**
 * A forecast needs a recent sample. After two weeks only e^(−0.35·14) ≈ 0.7% of the starting term
 * (K − N₀)/N₀ is left, so from most samples the curve is already close to K: with K = 500 it is at 469
 * from a sample of 50 and at 502 from 1,000. Only a very low sample is still on its way (366 from 10).
 * There is little left to forecast, so for an older sample the app shows the typical level instead.
 */
export const FORECAST_MAX_AGE_DAYS = 14;

export interface Forecast {
  /** Today and the following days. */
  points: { date: string; value: number }[];
  /** The typical level that the forecast moves toward today. */
  k: number;
  /** The last measured value, and its date. */
  n0: number;
  fromDate: string;
}

/** Fecal-coliform forecast for today and the next `days` days, or null without a recent sample. */
export function forecastFcoli(
  station: Pick<Station, 'fcoliMonthly' | 'latest'>, now: Date = new Date(), days = 3,
): Forecast | null {
  const n0 = station.latest.v.Fcoli;
  if (n0 == null) return null;

  const sampleDay = dayValue(station.latest.d);
  // "Today" is the Israeli calendar day (UTC is 2–3 hours behind just after midnight).
  const today = dayValue(israelDay(now));
  const sampleAge = (today - sampleDay) / DAY_MS;
  if (sampleAge > FORECAST_MAX_AGE_DAYS) return null;

  const levelOn = (day: number) => typicalLevel(station, new Date(day))?.value ?? n0;
  const points = [];
  for (let i = 0; i <= days; i++) {
    const day = today + i * DAY_MS;
    const daysSinceSample = Math.max(0, sampleAge + i);
    // The formula needs positive numbers, so a level of 0 counts as 1.
    const value = logistic(daysSinceSample, Math.max(n0, 1), FORECAST_RATE, Math.max(levelOn(day), 1));
    points.push({ date: new Date(day).toISOString().slice(0, 10), value: Math.round(value) });
  }
  return { points, k: levelOn(today), n0, fromDate: station.latest.d };
}

/**
 * "Model vs. field": how good is the seasonal model? Each sample is predicted by the median of the same
 * calendar month in OTHER years, so a sample never helps to predict itself.
 *
 * `accuracy` = share of samples whose traffic-light color was predicted correctly.
 * `baselineAccuracy` = the same for a trivial "model" that always says the station's most common color.
 * The seasonal model is only useful where it beats that baseline.
 */
export function backtestSeasonal(samples: Sample[]) {
  const measuredSamples = samples.filter((sample) => sample.v.Fcoli != null);
  const yearOf = (sample: Sample) => sample.d.slice(0, 4);
  const monthOf = (sample: Sample) => sample.d.slice(5, 7);
  const colorOf = (value: number) => severityOf('Fcoli', value);

  const pairs: { date: string; measured: number; predicted: number }[] = [];
  for (const sample of measuredSamples) {
    const sameMonthOtherYears = measuredSamples.filter(
      (other) => monthOf(other) === monthOf(sample) && yearOf(other) !== yearOf(sample),
    );
    if (!sameMonthOtherYears.length) continue;
    const predicted = median(sameMonthOtherYears.map((other) => other.v.Fcoli));
    pairs.push({ date: sample.d, measured: sample.v.Fcoli, predicted });
  }
  if (!pairs.length) return { pairs, accuracy: null, baselineAccuracy: null };

  const correct = pairs.filter((pair) => colorOf(pair.measured) === colorOf(pair.predicted)).length;
  const colorCounts = { ok: 0, caution: 0, danger: 0 };
  for (const pair of pairs) colorCounts[colorOf(pair.measured)]++;
  const mostCommon = Math.max(colorCounts.ok, colorCounts.caution, colorCounts.danger);

  return { pairs, accuracy: correct / pairs.length, baselineAccuracy: mostCommon / pairs.length };
}
