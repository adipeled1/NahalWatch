import { describe, expect, it } from 'vitest';
import { ANALYSIS } from './analysis';
import { COLS, HOURS, ROWS, SPILL_START, baselineProfile, colOf, simulate, summarize, type SimParams } from './streamAutomaton';

const p: SimParams = { speed: 1, decay: 0.35, spillIndex: 2, spillFactor: 1, repairAfter: 48, restoration: 0.3 };

describe.each(ANALYSIS.streams)('stream automaton: $key', ({ stations }) => {
  const base = baselineProfile(stations);
  const stress = simulate(stations, p, 'stress');
  const recovery = simulate(stations, p, 'recovery');

  it('orders the stations downstream', () => {
    stations.slice(1).forEach((s, i) => expect(s.km).toBeGreaterThan(stations[i].km));
  });
  it('keeps the measured profile steady when nothing happens', () => {
    simulate(stations, p, 'base').along[HOURS].forEach((x, i) => expect(x / base[i]).toBeCloseTo(1, 6));
  });
  it('never carries a spill upstream, and never goes negative or infinite', () => {
    const col = colOf(stations, stations[p.spillIndex].km);
    stress.along[HOURS].slice(0, col).forEach((x, i) => expect(x / base[i]).toBeCloseTo(1, 6));
    expect(stress.frames.every((f) => f.length === COLS * ROWS && f.every((x) => x >= 0 && Number.isFinite(x)))).toBe(true);
    expect(summarize(stations, p, 'stress', stress, 400).peakRatio).toBeGreaterThan(1.5);
  });
  it('is the same as the disturbance until the repair, then lower', () => {
    const t = SPILL_START + p.repairAfter;
    expect(recovery.overall[t]).toBeCloseTo(stress.overall[t], 6);
    expect(recovery.overall[HOURS]).toBeLessThan(stress.overall[HOURS]);
  });
  it('settles at the reduced sources once the water has been replaced', () => {
    const fast = simulate(stations, { ...p, speed: 3, repairAfter: 12 }, 'recovery');
    expect(fast.overall[HOURS] / fast.overall[0]).toBeCloseTo(0.7, 1);
  });
});
