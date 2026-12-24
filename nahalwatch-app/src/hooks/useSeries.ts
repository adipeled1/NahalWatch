import { useCallback, useEffect, useState } from 'react';
import { loadSeries, type SeriesFolder } from '@/lib/series';
import type { Sample } from '@/lib/types';

/** The full history of a station or a bathing site. `error` is set when it can't be loaded (e.g. offline); `retry` tries again. */
export function useSeries(id: string | null, folder: SeriesFolder = 'series') {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ key: string | null; data: Sample[] | null; error: string | null }>({
    key: null, data: null, error: null,
  });
  const key = id ? `${folder}/${id}#${attempt}` : null;
  useEffect(() => {
    if (!id || !key) return;
    let alive = true;
    loadSeries(id, folder)
      .then((data) => alive && setState({ key, data, error: null }))
      .catch((e: Error) => alive && setState({ key, data: null, error: e.message || 'load failed' }));
    return () => { alive = false; };
  }, [id, folder, key]);
  const retry = useCallback(() => setAttempt((a) => a + 1), []);
  const current = state.key === key;
  return { data: current ? state.data : null, error: current ? state.error : null, loading: !!id && !current, retry };
}
