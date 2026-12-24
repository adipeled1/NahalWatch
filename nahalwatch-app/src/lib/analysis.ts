/** Results written by scripts/build-analysis.mjs (statistics) and the wording that depends on them. */
import analysisJson from '../../public/data/analysis.json';
import type { ProfileStation } from './streamAutomaton';
import type { Region } from './types';

export type Scope = Region | 'all';

export interface DashboardData {
  samples: number;
  stations: number;
  recentN: number;
  recentMedian: number;
  recentAbove: number;
  years: { year: number; n: number; median: number; above: number }[];
  params: { key: string; n: number; share: number }[];
  streams: { stream: string; n: number; median: number; above: number }[];
}

export interface PcaPoint { id: string; name: string; stream: string; region: Region; n: number; pc1: number; pc2: number; fcoli: number }

export interface Analysis {
  generatedFrom: string;
  limit: number;
  lastYear: number;
  recentFrom: number;
  minYearN: number;
  dropped: number;
  dashboard: Record<Scope, DashboardData>;
  seasons: { region: Region; spring: number; springN: number; autumn: number; autumnN: number }[];
  pca: { n: number; stations: number; vars: string[]; kept: number; explained: number[]; eigen: number[]; loadings: number[][]; robustness: number[]; points: PcaPoint[] };
  tests: {
    region: { h: number; df: number; p: number; pAdj: number; epsilon2: number; n: number; groups: { region: Region; n: number; median: number }[]; pairs: { a: Region; b: Region; p: number }[]; perStream: { h: number; p: number; n: number } };
    moran: { i: number; expected: number; p: number; pAdj: number; n: number; k: number; perms: number; within: number; withinP: number; medianKm: number; r2: number };
    season: { w: number; z: number; p: number; pAdj: number; n: number; rankBiserial: number; ratio: number };
    pcs: { f: number; df1: number; df2: number; p: number; pAdj: number; n: number; stations: number; r2: number; cvR2: number; cvR2NoPcs: number; coef: { name: string; b: number; se: number; t: number; p: number }[] };
    status: { x2: number; df: number; p: number; pAdj: number; n: number; v: number; minExpected: number; table: number[][] };
  };
  physical: { key: string; n: number; rho: number }[];
  profileFrom: number;
  streams: StreamProfile[];
}

/** One stream of the spatial simulation, with its sensitivity analysis. */
export interface StreamProfile {
  key: string;
  name: string;
  /** Id of the station where the spill enters by default. */
  spillAt: string;
  stations: ProfileStation[];
  sensitivity: { decay: number; speed: number; affectedKm: number; recoveryHours: number | null }[];
}

export const ANALYSIS = analysisJson as unknown as Analysis;
export const ALPHA = 0.05;

export const fmtP = (p: number) => (p < 0.001 ? 'p < 0.001' : `p = ${p.toFixed(3)}`);
export const pct = (x: number, digits = 0) => `${(x * 100).toFixed(digits)}%`;

/** What each kept component means, read from its loadings. analysis.test.ts fails if the data stops supporting this. */
export const COMPONENTS = [
  { title: 'עומס ביוב וחומר אורגני', text: 'צח"ב, צח"כ, אמוניום, חנקן קילדל וזרחן עולים יחד. ציון גבוה מתאים לנחל שמגיעים אליו שפכים או קולחין באיכות נמוכה.' },
  { title: 'חנקן מחומצן', text: 'חנקה וחנקית עולות יחד. זה חנקן שכבר עבר חמצון, למשל מדישון חקלאי או מקולחין מטופלים.' },
  { title: 'מליחות ומוצקים מרחפים', text: 'כלוריד ומוצקים מרחפים עולים יחד, בנפרד מהעומס האורגני שכבר נתפס ב-PC1.' },
];
