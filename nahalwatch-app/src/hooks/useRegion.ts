/**
 * The region the user is looking at (צפון / מרכז / דרום / כל הארץ), shared by the map and the
 * streams list and remembered in localStorage, so picking "מרכז" on one screen carries over.
 * Same pattern as useTheme: every storage access is guarded, and the server (and hydration) render
 * uses the default, 'north'.
 */
import { useSyncExternalStore } from 'react';
import type { Region } from '@/lib/types';

export type RegionChoice = Region | 'all';
export const REGION_CHOICES: RegionChoice[] = ['north', 'center', 'south', 'all'];
const KEY = 'nw-region';
const DEFAULT: RegionChoice = 'north';

const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  window.addEventListener('storage', l);
  return () => { listeners.delete(l); window.removeEventListener('storage', l); };
};

/** The saved choice, read directly (for one-off decisions on mount, e.g. where the map opens). */
export function storedRegion(): RegionChoice {
  if (memory) return memory;
  try {
    const v = localStorage.getItem(KEY);
    return REGION_CHOICES.includes(v as RegionChoice) ? (v as RegionChoice) : DEFAULT;
  } catch {
    return DEFAULT;
  }
}

// Fallback when storage is blocked: keep the choice in memory for this page load.
let memory: RegionChoice | null = null;

export function setRegion(r: RegionChoice) {
  memory = r;
  try { localStorage.setItem(KEY, r); } catch { /* storage unavailable */ }
  listeners.forEach((l) => l());
}

export function useRegion(): [RegionChoice, (r: RegionChoice) => void] {
  const region = useSyncExternalStore(subscribe, storedRegion, () => DEFAULT);
  return [region, setRegion];
}
