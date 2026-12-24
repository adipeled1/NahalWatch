/**
 * What the map shows: the bathing sites (default: the places people actually swim in), the monitoring
 * stations, or both. The choice is kept while moving between screens, but the app always opens on the
 * bathing sites. A deep link can open another layer without changing the choice.
 */
import { useCallback, useState } from 'react';

export type MapLayer = 'sites' | 'stations' | 'all';
export const MAP_LAYERS: { key: MapLayer; label: string }[] = [
  { key: 'sites', label: 'אתרי רחצה' },
  { key: 'stations', label: 'תחנות ניטור' },
  { key: 'all', label: 'הכול' },
];

let chosen: MapLayer = 'sites';

export function useMapLayer(linked?: MapLayer): [MapLayer, (l: MapLayer) => void] {
  const [layer, setState] = useState<MapLayer>(() => linked ?? chosen);
  const setLayer = useCallback((l: MapLayer) => {
    chosen = l;
    setState(l);
  }, []);
  return [layer, setLayer];
}
