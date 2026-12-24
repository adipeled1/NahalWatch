import { describe, expect, it } from 'vitest';
import {
  FORECAST_MAX_AGE_DAYS, backtestSeasonal, forecastFcoli, logistic, lotkaVolterra, lotkaVolterraEquilibrium, typicalLevel,
} from './models';

describe('logistic growth', () => {
  // The example of exercise 5: K = 100, r = 0.5 and three starting populations.
  // Expected values: K / (1 + ((K − N0)/N0)·e^(−r·t)), calculated separately.
  it.each([
    [5, 2, 12.516],
    [5, 10, 88.649],
    [50, 2, 73.106],
    [150, 2, 113.978],
  ])('from %i after %i days gives %f', (n0, t, expected) => {
    expect(logistic(t, n0, 0.5, 100)).toBeCloseTo(expected, 2);
  });

  it('starts at N0, ends at K, and does not move when N0 = K', () => {
    expect(logistic(0, 10, 0.5, 1000)).toBeCloseTo(10);
    expect(logistic(100, 10, 0.5, 1000)).toBeCloseTo(1000, 6);
    expect(logistic(100, 5000, 0.5, 300)).toBeCloseTo(300, 6);
    expect(logistic(7, 100, 0.5, 100)).toBe(100);
  });

  it('solves dN/dt = r·N·(1 − N/K)', () => {
    const [n0, r, k, t, step] = [5, 0.5, 100, 4, 1e-5];
    const slope = (logistic(t + step, n0, r, k) - logistic(t - step, n0, r, k)) / (2 * step);
    const n = logistic(t, n0, r, k);
    expect(slope).toBeCloseTo(r * n * (1 - n / k), 5);
  });
});

describe('Lotka–Volterra', () => {
  const params = { r: 1, a: 0.1, b: 0.75, d: 1.5, days: 30 };

  it('stays still at the equilibrium', () => {
    const equilibrium = lotkaVolterraEquilibrium(params);
    expect(equilibrium.prey).toBeCloseTo(20);
    expect(equilibrium.predator).toBeCloseTo(10);
    const last = lotkaVolterra({ ...params, initialPrey: 20, initialPredator: 10 }).at(-1)!;
    expect(last.prey).toBeCloseTo(20, 6);
    expect(last.predator).toBeCloseTo(10, 6);
  });

  // In the exact solution V = b·a·B − d·ln(B) + a·P − r·ln(P) never changes, so it measures the numerical error.
  it('keeps the conserved quantity, stays positive and oscillates', () => {
    const series = lotkaVolterra({ ...params, initialPrey: 10, initialPredator: 5 });
    const conserved = ({ prey, predator }: { prey: number; predator: number }) =>
      params.b * params.a * prey - params.d * Math.log(prey) + params.a * predator - params.r * Math.log(predator);
    for (const point of series) expect(conserved(point)).toBeCloseTo(conserved(series[0]), 5);
    const preys = series.map((point) => point.prey);
    expect(Math.min(...preys)).toBeGreaterThan(0);
    expect(Math.max(...preys)).toBeGreaterThan(Math.min(...preys) * 2);
  });
});

describe('typical level', () => {
  it('uses the month, and the median of all months when the month has no data', () => {
    const monthly = [100, 300, 500, 900, null, null, null, null, null, null, null, null];
    expect(typicalLevel({ fcoliMonthly: monthly }, new Date('2026-02-10'))).toEqual({ value: 300, basis: 'month' });
    // Even number of months: the mean of the two middle values.
    expect(typicalLevel({ fcoliMonthly: monthly }, new Date('2026-06-10'))).toEqual({ value: 400, basis: 'year' });
    expect(typicalLevel({ fcoliMonthly: null }, new Date('2026-06-10'))).toBeNull();
  });
});

describe('forecast', () => {
  const monthly = Array(12).fill(300);

  it('moves the last sample toward the typical level', () => {
    const station = { fcoliMonthly: monthly, latest: { d: '2026-01-01', v: { Fcoli: 5000 } } };
    const values = forecastFcoli(station, new Date('2026-01-02T00:00:00Z'))!.points.map((point) => point.value);
    expect(values).toHaveLength(4);
    expect(values[0]).toBeLessThan(5000);
    expect(values[3]).toBeLessThan(values[0]);
    expect(values[3]).toBeGreaterThan(300);
  });

  it('starts on the Israeli calendar day', () => {
    const station = { fcoliMonthly: null, latest: { d: '2026-11-20', v: { Fcoli: 100 } } };
    const forecast = forecastFcoli(station, new Date('2026-11-25T23:00:00Z'));
    expect(forecast!.points[0].date).toBe('2026-11-26');
  });

  it('is not shown for an old sample: the curve would just repeat the typical level', () => {
    const station = { fcoliMonthly: monthly, latest: { d: '2026-01-01', v: { Fcoli: 5000 } } };
    const daysLater = (days: number) => new Date(Date.UTC(2026, 0, 1 + days, 12));
    expect(forecastFcoli(station, daysLater(FORECAST_MAX_AGE_DAYS))).not.toBeNull();
    expect(forecastFcoli(station, daysLater(FORECAST_MAX_AGE_DAYS + 1))).toBeNull();
  });
});

describe('backtest', () => {
  it('predicts each sample from other years and compares with a constant guess', () => {
    const samples = [
      { d: '2020-06-01', v: { Fcoli: 100 } },
      { d: '2021-06-01', v: { Fcoli: 150 } },
      { d: '2022-06-01', v: { Fcoli: 120 } },
      { d: '2023-06-01', v: { Fcoli: 5000 } },
    ];
    const result = backtestSeasonal(samples);
    expect(result.pairs).toHaveLength(4);
    // The 5000 spike is the one the seasonal model cannot foresee. "Always green" is just as good here.
    expect(result.accuracy).toBeCloseTo(3 / 4);
    expect(result.baselineAccuracy).toBeCloseTo(3 / 4);
  });
});
