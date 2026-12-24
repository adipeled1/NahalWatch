import { Suspense } from 'react';
import type { Metadata } from 'next';
import StreamSimulation from '@/components/Models/StreamSimulation';
import { ANALYSIS } from '@/lib/analysis';
import ModelsLab from '@/components/Models/ModelsLab';

export const metadata: Metadata = { title: 'מעבדת מודלים' };

export default function ModelsPage() {
  // useSearchParams (?station=) needs a Suspense boundary for static rendering.
  return (
    <div className="flex flex-col gap-4">
      <Suspense>
        <ModelsLab />
      </Suspense>
      <StreamSimulation streams={ANALYSIS.streams} limit={ANALYSIS.limit} profileFrom={ANALYSIS.profileFrom} />
    </div>
  );
}
