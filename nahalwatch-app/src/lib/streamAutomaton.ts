/**
 * Spatial simulation of fecal bacteria moving down a stream: a cellular automaton in the spirit of
 * Game of Life. LIBRARIES: none, everything is in this file.
 *
 * The stream is a grid: COLS cells along the flow × ROWS cells across it. Every cell is updated from
 * its neighbors only, by the same local rule. Unlike Game of Life, the state of a cell is a
 * concentration (cfu/100ml) and not alive/dead.
 *
 * The rule, for each time step (one function per part, below):
 *   1. applyFlow      water arrives from the cell upstream, faster in the middle of the stream
 *   2. applyMixing    the cell moves toward the mean of its two neighbors across the stream
 *   3. applyDecay     bacteria die off at a constant rate k (first order, C = C₀·e^(−kt))
 *   4. applyLocalSourcesAndDilution   bacteria or clean water that enter along the way
 *
 * Part 4 is calibrated, so that the measured medians are a steady state (see `calibrate`). Therefore:
 *   - The base scenario stays constant by construction. It is not evidence that the model is right.
 *   - The calibration compensates for the decay rate, so the rate hardly changes the usual level. It
 *     does change how far a spill travels.
 *
 * From the data: the profile (station medians) and the spill level (a station's 95th percentile).
 * Assumptions, adjustable in the UI: flow speed, decay rate, spill duration, reduction of sources.
 *
 * Known limits: distances are straight lines between stations, so real travel times are longer; stations
 * closer than one cell are merged; and the simple flow step blurs the front of the spill a little
 * more than the real mixing would ("numerical diffusion").
 */
export const COLS = 60;
export const ROWS = 7;
/** Length of a run: one week. */
export const HOURS = 168;
/** The spill starts here, in both the disturbance and the recovery scenario. */
export const SPILL_START = 12;
/** The spill enters from one bank and covers this many rows. */
const SPILL_ROWS = 3;
/** Share of the difference between a cell and its side neighbors that disappears per hour. */
const MIXING_PER_HOUR = 0.3;
const HOURS_PER_DAY = 24;

/** Flow speed of each row relative to the average: slow by the banks, fast in the middle (a parabola). */
const ROW_SPEED = Array.from({ length: ROWS }, (_, row) => {
  const distanceFromMiddle = (2 * (row + 0.5)) / ROWS - 1; // −1 at one bank, 0 in the middle, 1 at the other
  return 0.5 + 0.75 * (1 - distanceFromMiddle ** 2);
});
const FASTEST_ROW = Math.max(...ROW_SPEED);

export interface ProfileStation { id: string; name: string; km: number; median: number; p95: number; n: number }

/** base = nothing happens; stress = a spill that is never repaired; recovery = the spill is repaired. */
export type Scenario = 'base' | 'stress' | 'recovery';

export interface SimParams {
  /** Flow speed, km per hour. */
  speed: number;
  /** Decay rate k, per day. */
  decay: number;
  /** Position of the spill in the list of stations. */
  spillIndex: number;
  /** Spill level, as a multiple of the station's 95th percentile. */
  spillFactor: number;
  /** Hours until the spill is repaired (recovery scenario only). */
  repairAfter: number;
  /** Share of the regular sources removed once the spill is repaired, 0..1 (recovery only). */
  restoration: number;
}

/** One concentration per cell, column after column. Use `cellIndex` to find a cell. */
type Grid = Float64Array;
const CELL_COUNT = COLS * ROWS;
const cellIndex = (col: number, row: number) => col * ROWS + row;

export interface SimResult {
  /** The whole grid at every hour. */
  frames: Grid[];
  /** along[hour][col]: mean across the stream. */
  along: number[][];
  /** Geometric mean along the whole stream, per hour. */
  overall: number[];
}

/** Length of one cell in km. */
export const cellKm = (stations: ProfileStation[]) => stations[stations.length - 1].km / COLS;

/** The column in which a point `km` down the stream lies. */
export const colOf = (stations: ProfileStation[], km: number) =>
  Math.min(COLS - 1, Math.floor(km / cellKm(stations)));

/** The usual level of every column: station medians, interpolated between stations on a log scale. */
export function baselineProfile(stations: ProfileStation[]): number[] {
  const profile: number[] = [];
  for (let col = 0; col < COLS; col++) {
    const km = (col + 0.5) * cellKm(stations); // middle of the cell
    const nextIndex = Math.max(1, stations.findIndex((station) => station.km >= km));
    const previous = stations[nextIndex - 1];
    const next = stations[nextIndex];
    const weight = (km - previous.km) / (next.km - previous.km);
    const logLevel = Math.log10(previous.median) * (1 - weight) + Math.log10(next.median) * weight;
    profile.push(10 ** logLevel);
  }
  return profile;
}

// ── The rule ─────────────────────────────────────────────────────────────

/** Part 1. `flowShare[row]` = the share of the cell that is replaced by water from upstream in one step. */
function applyFlow(grid: Grid, flowShare: number[], inflow: number): Grid {
  const result = new Float64Array(CELL_COUNT);
  for (let col = 0; col < COLS; col++) {
    for (let row = 0; row < ROWS; row++) {
      const current = grid[cellIndex(col, row)];
      const upstream = col === 0 ? inflow : grid[cellIndex(col - 1, row)];
      result[cellIndex(col, row)] = current + flowShare[row] * (upstream - current);
    }
  }
  return result;
}

/** Part 2. A cell at the bank counts itself in place of the missing neighbor. */
function applyMixing(grid: Grid, mixingShare: number): Grid {
  const result = new Float64Array(CELL_COUNT);
  for (let col = 0; col < COLS; col++) {
    for (let row = 0; row < ROWS; row++) {
      const current = grid[cellIndex(col, row)];
      const oneSide = grid[cellIndex(col, Math.max(0, row - 1))];
      const otherSide = grid[cellIndex(col, Math.min(ROWS - 1, row + 1))];
      const sideMean = (oneSide + otherSide) / 2;
      result[cellIndex(col, row)] = current + mixingShare * (sideMean - current);
    }
  }
  return result;
}

/** Part 3. `survivingShare` = e^(−k·Δt), the share of the bacteria that is still alive after one step. */
function applyDecay(grid: Grid, survivingShare: number): Grid {
  return grid.map((concentration) => concentration * survivingShare);
}

/** Local conditions of every cell: what enters along the way. */
interface LocalConditions {
  /** Concentration added per step. */
  source: Grid;
  /** Multiplier for clean water that joins the stream: 1 = none, 0.9 = 10% lower. */
  dilution: Grid;
}

/** Part 4. `sourceStrength` is 1 normally, and less after part of the sources were removed. */
function applyLocalSourcesAndDilution(grid: Grid, local: LocalConditions, sourceStrength: number): Grid {
  return grid.map((concentration, cell) =>
    concentration * local.dilution[cell] + local.source[cell] * sourceStrength,
  );
}

/** Everything that depends on the length of a time step. */
interface StepSettings { stepsPerHour: number; flowShare: number[]; mixingShare: number; survivingShare: number }

function stepSettings(stations: ProfileStation[], params: SimParams): StepSettings {
  // Several steps per hour, so that water never crosses more than one cell in a step (the CFL condition).
  const fastestCellsPerHour = (params.speed * FASTEST_ROW) / cellKm(stations);
  const stepsPerHour = Math.max(1, Math.ceil(fastestCellsPerHour));
  const stepHours = 1 / stepsPerHour;
  return {
    stepsPerHour,
    flowShare: ROW_SPEED.map((rowSpeed) => (rowSpeed * params.speed * stepHours) / cellKm(stations)),
    mixingShare: MIXING_PER_HOUR * stepHours,
    survivingShare: Math.exp((-params.decay * stepHours) / HOURS_PER_DAY),
  };
}

/** Parts 1 to 3 together. */
function flowMixAndDecay(grid: Grid, step: StepSettings, inflow: number): Grid {
  const afterFlow = applyFlow(grid, step.flowShare, inflow);
  const afterMixing = applyMixing(afterFlow, step.mixingShare);
  return applyDecay(afterMixing, step.survivingShare);
}

/**
 * Finds the local conditions that keep the usual level steady. Run parts 1 to 3 once on the usual level:
 *   - a cell that came out too low must have a source that adds the difference;
 *   - a cell that came out too high must have dilution that lowers it back.
 */
function calibrate(usualGrid: Grid, step: StepSettings, inflow: number): LocalConditions {
  const afterStep = flowMixAndDecay(usualGrid, step, inflow);
  return {
    source: usualGrid.map((usual, cell) => Math.max(0, usual - afterStep[cell])),
    dilution: usualGrid.map((usual, cell) => Math.min(1, usual / afterStep[cell])),
  };
}

/** The spill keeps the cells next to one bank at least at `level`. Changes the grid in place. */
function addSpill(grid: Grid, col: number, level: number) {
  for (let row = 0; row < SPILL_ROWS; row++) {
    const cell = cellIndex(col, row);
    grid[cell] = Math.max(grid[cell], level);
  }
}

// ── A full run ───────────────────────────────────────────────────────────

export function simulate(stations: ProfileStation[], params: SimParams, scenario: Scenario): SimResult {
  const usualLevel = baselineProfile(stations);
  const usualInflow = usualLevel[0];
  const usualGrid: Grid = new Float64Array(CELL_COUNT);
  for (let col = 0; col < COLS; col++) {
    for (let row = 0; row < ROWS; row++) usualGrid[cellIndex(col, row)] = usualLevel[col];
  }

  const step = stepSettings(stations, params);
  const local = calibrate(usualGrid, step, usualInflow);

  const spillStation = stations[params.spillIndex];
  const spillCol = colOf(stations, spillStation.km);
  const spillLevel = spillStation.p95 * params.spillFactor;
  const repairHour = SPILL_START + params.repairAfter;

  let grid = usualGrid;
  const frames = [grid];
  for (let hour = 0; hour < HOURS; hour++) {
    const isRepaired = scenario === 'recovery' && hour >= repairHour;
    const isSpilling = scenario !== 'base' && hour >= SPILL_START && !isRepaired;
    const sourceStrength = isRepaired ? 1 - params.restoration : 1;

    for (let i = 0; i < step.stepsPerHour; i++) {
      grid = flowMixAndDecay(grid, step, usualInflow * sourceStrength);
      grid = applyLocalSourcesAndDilution(grid, local, sourceStrength);
      if (isSpilling) addSpill(grid, spillCol, spillLevel);
    }
    frames.push(grid);
  }

  const along = frames.map(meanAcrossStream);
  return { frames, along, overall: along.map(geometricMean) };
}

/** For every column: the mean of its rows. */
function meanAcrossStream(grid: Grid): number[] {
  const means: number[] = [];
  for (let col = 0; col < COLS; col++) {
    let total = 0;
    for (let row = 0; row < ROWS; row++) total += grid[cellIndex(col, row)];
    means.push(total / ROWS);
  }
  return means;
}

/** 10^(mean of log10). Suits concentrations that range over several orders of magnitude. */
function geometricMean(values: number[]): number {
  let totalLog = 0;
  for (const value of values) totalLog += Math.log10(Math.max(value, 1));
  return 10 ** (totalLog / values.length);
}

// ── Summary of a run ─────────────────────────────────────────────────────

/** A cell counts as affected when it reaches this multiple of its usual level. */
const AFFECTED_RATIO = 2;
/** The stream counts as recovered when every cell is at most this multiple of its usual level. */
const RECOVERED_RATIO = 1.1;

export interface SimSummary {
  /** Highest value reached anywhere, relative to the usual level at the same place. */
  peakRatio: number;
  /** Total length (km) that was at least twice its usual level, at the worst hour. */
  affectedKm: number;
  /** Share of the stream above the bathing limit at the end, 0..1. */
  aboveLimit: number;
  /** Hours from the end of the spill until the whole stream is back within 10% of usual; null = not within the run. */
  recoveryHours: number | null;
  /** Geometric mean at the end relative to the start. */
  endRatio: number;
}

export function summarize(
  stations: ProfileStation[], params: SimParams, scenario: Scenario, result: SimResult, limit: number,
): SimSummary {
  const usualLevel = result.along[0];
  // ratios[hour][col]: the level relative to the usual level at the same place.
  const ratios = result.along.map((levels) => levels.map((level, col) => level / usualLevel[col]));

  let peakRatio = 0;
  let mostAffectedCells = 0;
  let lastHourNotRecovered = -1;
  ratios.forEach((ratiosAtHour, hour) => {
    const highest = Math.max(...ratiosAtHour);
    const affectedCells = ratiosAtHour.filter((ratio) => ratio >= AFFECTED_RATIO).length;
    peakRatio = Math.max(peakRatio, highest);
    mostAffectedCells = Math.max(mostAffectedCells, affectedCells);
    if (highest > RECOVERED_RATIO) lastHourNotRecovered = hour;
  });

  const repairHour = SPILL_START + params.repairAfter;
  const recoveredAt = lastHourNotRecovered + 1;
  const hasRecovered = scenario === 'recovery' && recoveredAt <= HOURS;

  const cellsAboveLimit = result.along[HOURS].filter((level) => level > limit).length;
  return {
    peakRatio,
    affectedKm: mostAffectedCells * cellKm(stations),
    aboveLimit: cellsAboveLimit / COLS,
    recoveryHours: hasRecovered ? Math.max(0, recoveredAt - repairHour) : null,
    endRatio: result.overall[HOURS] / result.overall[0],
  };
}
