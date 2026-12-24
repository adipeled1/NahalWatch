/** The analysis page describes the results in words. These fail if new data stops supporting the wording. */
import { describe, expect, it } from 'vitest';
import { ALPHA, ANALYSIS, COMPONENTS } from './analysis';

const { pca, tests } = ANALYSIS;
const load = (k: number, key: string) => pca.loadings[k][pca.vars.indexOf(key)];

describe('component names', () => {
  it('has a description for every kept component', () => expect(pca.kept).toBe(COMPONENTS.length));
  it('PC1 is sewage and organic load', () => ['BODt', 'CODt', 'NH4', 'TKN', 'Ptot'].forEach((k) => expect(load(0, k)).toBeGreaterThan(0.7)));
  it('PC2 is oxidized nitrogen', () => ['NO2', 'NO3'].forEach((k) => expect(load(1, k)).toBeGreaterThan(0.7)));
  it('PC3 is salinity and suspended solids', () => ['Cl', 'TSS105'].forEach((k) => expect(load(2, k)).toBeGreaterThan(0.6)));
});

describe('conclusions', () => {
  it('PC1 has a positive, significant and the strongest effect', () => {
    const c = Object.fromEntries(tests.pcs.coef.map((x) => [x.name, x]));
    expect(c.PC1.b).toBeGreaterThan(0);
    expect(c.PC1.p).toBeLessThan(ALPHA);
    ['PC2', 'PC3'].forEach((k) => expect(Math.abs(c[k].t)).toBeLessThan(c.PC1.t));
  });
  it('stations cluster in space, but neighbors predict worse than chemistry', () => {
    expect(tests.moran.pAdj).toBeLessThan(ALPHA);
    expect(tests.moran.r2).toBeLessThan(tests.pcs.cvR2);
  });
  it('chemistry adds a lot to region, season and year on the same samples', () => {
    expect(tests.pcs.cvR2).toBeGreaterThan(tests.pcs.cvR2NoPcs + 0.2);
  });
  it('the regions still differ with one value per stream', () => {
    expect(tests.region.perStream.p).toBeLessThan(ALPHA);
  });
  it('autumn is more polluted than spring', () => {
    expect(tests.season.pAdj).toBeLessThan(ALPHA);
    expect(tests.season.ratio).toBeGreaterThan(1);
  });
});
