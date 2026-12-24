'use client';
import Link from 'next/link';
import { ChevronLeft, MapPin, Waves, X } from 'lucide-react';
import { BATHING_SOURCE, overLimitPercent } from '@/lib/bathing';
import { fmt } from '@/lib/quality';
import type { BathingSite } from '@/lib/types';
import { BathingHistory, BathingVerdict } from './BathingLive';

/** The map card of a bathing site: latest result, how often it crossed the limit, links, history. */
export default function BathingSummary({ site, onClose }: { site: BathingSite; onClose: () => void }) {
  return (
    <div className="flex flex-col gap-3 p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-water">
            <MapPin className="size-3.5" aria-hidden />
            {site.stream}
          </div>
          <h2 className="mt-0.5 text-base font-bold leading-tight">{site.name}</h2>
          <div className="mt-1 flex items-center gap-1.5 text-xs text-muted">
            <Waves className="size-3.5" aria-hidden />
            אתר רחצה · {BATHING_SOURCE}
          </div>
        </div>
        <button type="button" onClick={onClose} aria-label="סגירה" className="grid size-9 shrink-0 place-items-center rounded-full hover:bg-surface-hover">
          <X className="size-5 text-muted" />
        </button>
      </div>

      <BathingVerdict site={site} />

      <p className="text-sm">
        מעל הסף ב-<b className="num">{overLimitPercent(site)}%</b> מהבדיקות
        <span className="text-muted"> ({fmt(site.overLimit)} מתוך {fmt(site.sampleCount)}, מאז {site.firstSample.slice(0, 4)})</span>
      </p>

      <div className="grid grid-cols-2 gap-2">
        <Link href={`/bathing/${site.id}`} className="flex items-center justify-center gap-1 rounded-xl bg-accent py-2.5 text-sm font-bold text-accent-fg hover:bg-accent-hover">
          לעמוד האתר <ChevronLeft className="size-4" aria-hidden />
        </Link>
        <Link href="/streams" className="flex items-center justify-center gap-1 rounded-xl border border-border py-2.5 text-sm font-bold hover:bg-surface-hover">
          כל אתרי הרחצה
        </Link>
      </div>

      <div className="-mx-2 border-t border-border pt-3">
        <h3 className="mb-2 px-2 text-sm font-bold">היסטוריית הבדיקות</h3>
        <BathingHistory site={site} />
      </div>
    </div>
  );
}
