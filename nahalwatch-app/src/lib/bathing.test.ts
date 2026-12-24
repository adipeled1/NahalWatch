import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BATHING_SITES, bathingStatus, medianFcoli, monthlyOverLimit } from './bathing';
import { REGION_BOUNDS } from './geo';
import { FCOLI_RULE } from './quality';
import { STATION_BY_ID } from './stationIndex';
import type { BathingSite, Sample } from './types';

const history = (id: string): Sample[] => JSON.parse(readFileSync(`public/data/bathing/${id}.json`, 'utf8'));
const withLatest = (latest: Partial<Sample>) => ({ ...BATHING_SITES[0], latest: { d: '2026-09-01', v: {}, ...latest } }) as BathingSite;

describe('bathing sites data', () => {
  it('has unique ids that never clash with a station id', () => {
    expect(BATHING_SITES.length).toBeGreaterThan(0);
    expect(new Set(BATHING_SITES.map((s) => s.id)).size).toBe(BATHING_SITES.length);
    expect(BATHING_SITES.filter((s) => STATION_BY_ID[s.id])).toEqual([]);
  });

  it('places every site inside its region', () => {
    for (const s of BATHING_SITES) {
      const [[south, west], [north, east]] = REGION_BOUNDS[s.region];
      expect(s.lat > south && s.lat < north && s.lng > west && s.lng < east, s.name).toBe(true);
    }
  });

  it('has a sorted, one-per-day history that matches the index', () => {
    for (const s of BATHING_SITES) {
      const h = history(s.id);
      const days = h.map((x) => x.d);
      expect(days).toEqual([...new Set(days)].sort());
      expect(h).toHaveLength(s.sampleCount);
      expect(h.at(-1)).toEqual(s.latest);
      expect(h.filter((x) => x.v.Fcoli == null)).toHaveLength(s.uncounted);
      const over = h.filter((x) => x.v.Fcoli == null || (x.v.Fcoli > FCOLI_RULE.dangerAbove! && x.q?.Fcoli !== '<'));
      expect(over).toHaveLength(s.overLimit);
    }
  });
});

describe('site page numbers', () => {
  it('splits every test into months, and the months add up to the index', () => {
    for (const s of BATHING_SITES) {
      const m = monthlyOverLimit(history(s.id));
      expect(m.reduce((n, x) => n + x.tests, 0)).toBe(s.sampleCount);
      expect(m.reduce((n, x) => n + x.over, 0)).toBe(s.overLimit);
      expect(Number.isFinite(medianFcoli(history(s.id)))).toBe(true);
    }
  });
  it('takes the median with uncounted results on top', () => {
    const at = (Fcoli?: number) => ({ d: '2026-01-01', v: Fcoli == null ? {} : { Fcoli } }) as Sample;
    expect(medianFcoli([at(), at(10), at(30)])).toBe(30);
    expect(medianFcoli([at(10), at(30)])).toBe(20);
  });
});

describe('bathingStatus', () => {
  it('uses the Ministry limits', () => {
    expect(bathingStatus(withLatest({ v: { Fcoli: 200 } }))).toBe('safe');
    expect(bathingStatus(withLatest({ v: { Fcoli: 201 } }))).toBe('caution');
    expect(bathingStatus(withLatest({ v: { Fcoli: 401 } }))).toBe('danger');
  });
  it('treats a covered plate as a warning, not as missing data', () => {
    expect(bathingStatus(withLatest({ note: 'פלטה מכוסה' }))).toBe('danger');
  });
});
