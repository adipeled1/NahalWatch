/**
 * Spatial simulation of fecal bacteria moving down a stream: a cellular automaton in the spirit of
 * Game of Life. The stream is a grid (COLS cells along the flow × ROWS across it) and every cell is
 * updated from its neighbors only, by the same local rule. Unlike Game of Life, the state of a cell is a
 * concentration (cfu/100ml) and not alive/dead.
 *
 * The rule, for each time step:
 *   1. flow:   a share of the cell is replaced by water from the cell upstream (faster mid-stream);
 *   2. mixing: the cell moves toward the mean of its two neighbors across the stream;
 *   3. decay:  bacteria die off at rate k (first-order, C = C0·e^(−kt));
 *   4. local gain or loss: calibrated per cell so that the measured station medians are a steady state.
 *      Where the profile rises there is a source; where it falls faster than decay there is dilution.
 *
 * From the data: the profile (station medians) and the spill level (each station's 95th percentile).
 * Assumptions, adjustable in the UI: flow speed, decay rate, spill duration, reduction of sources.
 */
export const COLS = 60;
export const ROWS = 7;
export const HOURS = 168;
/** The spill starts here, in both the disturbance and the recovery scenario. */
export const SPILL_START = 12;
/** The spill enters from one bank and covers this many rows. */
const SPILL_ROWS = 3;
/** Cross-stream mixing per hour. */
const MIX = 0.3;
/** Flow speed of each row relative to the mean: slow by the banks, fast in the middle. */
const ROW_SPEED = Array.from({ length: ROWS }, (_, j) => {
  const y = (2 * (j + 0.5)) / ROWS - 1;
  return 0.5 + 0.75 * (1 - y * y);
});
const V_MAX = Math.max(...ROW_SPEED);

export interface ProfileStation { id: string; name: string; km: number; median: number; p95: number; n: number }
export type Scenario = 'base' | 'stress' | 'recovery';

export interface SimParams {
  /** km/h */
  speed: number;
  /** per day */
  decay: number;
  spillIndex: number;
  /** Spill level, as a multiple of the station's 95th percentile. */
  spillFactor: number;
  /** Hours until the spill is repaired (recovery scenario only). */
  repairAfter: number;
  /** Share of the regular sources removed once the spill is repaired, 0..1 (recovery only). */
  restoration: number;
}

export interface SimResult {
  /** frames[hour][col * ROWS + row] */
  frames: Float64Array[];
  /** along[hour][col]: mean across the stream. */
  along: number[][];
  /** Geometric mean along the whole stream, per hour. */
  overall: number[];
}

export const cellKm = (stations: ProfileStation[]) => stations[stations.length - 1].km / COLS;
export const colOf = (stations: ProfileStation[], km: number) =>
  Math.min(COLS - 1, Math.floor(km / cellKm(stations)));

/** Measured medians interpolated along the stream, on a log scale. */
export function baselineProfile(stations: ProfileStation[]): number[] {
  const dx = cellKm(stations);
  return Array.from({ length: COLS }, (_, i) => {
    const x = (i + 0.5) * dx;
    const next = Math.max(1, stations.findIndex((s) => s.km >= x));
    const a = stations[next - 1];
    const b = stations[next];
    const w = (x - a.km) / (b.km - a.km);
    return 10 ** (Math.log10(a.median) * (1 - w) + Math.log10(b.median) * w);
  });
}

export function simulate(stations: ProfileStation[], p: SimParams, scenario: Scenario): SimResult {
  const base = baselineProfile(stations);
  // Enough sub-steps that water never crosses more than one cell at a time.
  const sub = Math.max(1, Math.ceil((p.speed * V_MAX) / cellKm(stations)));
  const h = 1 / sub;
  const flow = ROW_SPEED.map((v) => (v * p.speed * h) / cellKm(stations));
  const survive = Math.exp((-p.decay * h) / 24);

  const move = (c: Float64Array, inflow: number) => {
    const a = new Float64Array(c.length);
    for (let i = 0; i < COLS; i++) {
      for (let j = 0; j < ROWS; j++) {
        const up = i === 0 ? inflow : c[(i - 1) * ROWS + j];
        a[i * ROWS + j] = c[i * ROWS + j] + flow[j] * (up - c[i * ROWS + j]);
      }
    }
    const out = new Float64Array(c.length);
    for (let i = 0; i < COLS; i++) {
      for (let j = 0; j < ROWS; j++) {
        const at = i * ROWS + j;
        const side = (a[i * ROWS + Math.max(0, j - 1)] + a[i * ROWS + Math.min(ROWS - 1, j + 1)]) / 2;
        out[at] = (a[at] + MIX * h * (side - a[at])) * survive;
      }
    }
    return out;
  };

  const start = Float64Array.from({ length: COLS * ROWS }, (_, at) => base[Math.floor(at / ROWS)]);
  const moved = move(start, base[0]);
  const gain = start.map((t, at) => Math.max(0, t - moved[at]));
  const dilute = start.map((t, at) => Math.min(1, t / moved[at]));

  const spill = stations[p.spillIndex];
  const spillCol = colOf(stations, spill.km);
  const level = spill.p95 * p.spillFactor;
  const repaired = SPILL_START + p.repairAfter;

  let c = start;
  const frames = [start];
  for (let t = 0; t < HOURS; t++) {
    const spilling = scenario !== 'base' && t >= SPILL_START && (scenario === 'stress' || t < repaired);
    const sources = scenario === 'recovery' && t >= repaired ? 1 - p.restoration : 1;
    for (let s = 0; s < sub; s++) {
      c = move(c, base[0] * sources).map((x, at) => x * dilute[at] + gain[at] * sources);
      if (spilling) for (let j = 0; j < SPILL_ROWS; j++) c[spillCol * ROWS + j] = Math.max(c[spillCol * ROWS + j], level);
    }
    frames.push(c);
  }
  const along = frames.map((f) => Array.from({ length: COLS }, (_, i) => f.slice(i * ROWS, (i + 1) * ROWS).reduce((a, b) => a + b, 0) / ROWS));
  const overall = along.map((xs) => 10 ** (xs.reduce((s, x) => s + Math.log10(Math.max(x, 1)), 0) / COLS));
  return { frames, along, overall };
}

export interface SimSummary {
  /** Highest value reached anywhere, relative to the usual level at the same place. */
  peakRatio: number;
  /** Longest stretch (km) that was at least twice its usual level at one time. */
  affectedKm: number;
  /** Share of the stream above the bathing limit at the end, 0..1. */
  aboveLimit: number;
  /** Hours from the end of the spill until the whole stream is back within 10% of usual; null = not within the run. */
  recoveryHours: number | null;
  /** Geometric mean at the end relative to the start. */
  endRatio: number;
}

export function summarize(stations: ProfileStation[], p: SimParams, scenario: Scenario, r: SimResult, limit: number): SimSummary {
  const base = r.along[0];
  const ratio = r.along.map((xs) => xs.map((x, i) => x / base[i]));
  const repaired = SPILL_START + p.repairAfter;
  // The first hour after which the stream stays recovered until the end of the run.
  let back = ratio.length;
  while (back > 0 && ratio[back - 1].every((x) => x <= 1.1)) back--;
  return {
    peakRatio: Math.max(...ratio.flat()),
    affectedKm: Math.max(...ratio.map((xs) => xs.filter((x) => x >= 2).length)) * cellKm(stations),
    aboveLimit: r.along[HOURS].filter((x) => x > limit).length / COLS,
    recoveryHours: scenario === 'recovery' && back < ratio.length ? Math.max(0, back - repaired) : null,
    endRatio: r.overall[HOURS] / r.overall[0],
  };
}
