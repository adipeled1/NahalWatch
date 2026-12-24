/** Full history of a station (/data/series/<id>.json) or a bathing site (/data/bathing/<id>.json), fetched on demand (browser only). */
import type { Sample } from './types';

export type SeriesFolder = 'series' | 'bathing';

const seriesCache = new Map<string, Promise<Sample[]>>();

export function loadSeries(id: string, folder: SeriesFolder = 'series'): Promise<Sample[]> {
  const key = `${folder}/${id}`;
  if (!seriesCache.has(key)) {
    const p = fetch(`/data/${folder}/${encodeURIComponent(id)}.json`).then((r) => {
      if (!r.ok) throw new Error(`${key}: ${r.status}`);
      return r.json() as Promise<Sample[]>;
    });
    p.catch(() => seriesCache.delete(key));
    seriesCache.set(key, p);
  }
  return seriesCache.get(key)!;
}
