/**
 * Bathing sites sampled by the Ministry of Health (built by scripts/build-bathing.mjs).
 * A separate layer on the map: they are not stations and never enter the forecast or the analysis.
 */
import bathingJson from '../../public/data/bathing.json';
import { FCOLI_RULE, assess, type Status } from './quality';
import type { BathingSite, Sample } from './types';

export const BATHING_SITES = bathingJson as unknown as BathingSite[];

/** The Ministry's page with the results file and the official map. */
export const BATHING_SOURCE = 'משרד הבריאות';

/** Sites are sampled about every two weeks in season, so a month without a result is already old. */
export const BATHING_STALE_DAYS = 30;

/**
 * Status of the latest result. A "covered plate" has no number; it is most likely too many
 * bacteria to count, so it is shown as a warning and never as "no data".
 */
export function bathingStatus(site: Pick<BathingSite, 'latest'>): Status {
  return site.latest.v.Fcoli == null ? 'danger' : assess(site.latest).status;
}

/** Share of tests above the limit, in whole percent. */
export const overLimitPercent = (site: BathingSite) => Math.round((100 * site.overLimit) / site.sampleCount);

/** Same rule as scripts/build-bathing.mjs: an uncounted result is over the limit, "<x" never is. */
const isOver = (s: Sample) => s.v.Fcoli == null || (s.v.Fcoli > FCOLI_RULE.dangerAbove! && s.q?.Fcoli !== '<');

/** Months with fewer tests than this are not shown: one bad day would decide the percentage. */
export const MIN_MONTH_TESTS = 5;

/** For each calendar month (0-11), over all years: tests, tests over the limit, and the percentage. */
export function monthlyOverLimit(samples: Sample[]) {
  return Array.from({ length: 12 }, (_, month) => {
    const inMonth = samples.filter((s) => Number(s.d.slice(5, 7)) === month + 1);
    const over = inMonth.filter(isOver).length;
    return { month, tests: inMonth.length, over, percent: inMonth.length ? Math.round((100 * over) / inMonth.length) : 0 };
  });
}

/** Median result; an uncounted one sorts as the highest. */
export function medianFcoli(samples: Sample[]): number {
  const v = samples.map((s) => s.v.Fcoli ?? Infinity).sort((a, b) => a - b);
  const mid = v.length >> 1;
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

const lats = BATHING_SITES.map((s) => s.lat);
const lngs = BATHING_SITES.map((s) => s.lng);
/** The map view that holds every bathing site. */
export const BATHING_BOUNDS: [[number, number], [number, number]] = [
  [Math.min(...lats), Math.min(...lngs)],
  [Math.max(...lats), Math.max(...lngs)],
];
