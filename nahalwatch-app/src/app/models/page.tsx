import { Suspense } from 'react';
import type { Metadata } from 'next';
import ModelsLab from '@/components/Models/ModelsLab';

export const metadata: Metadata = { title: 'מעבדת מודלים' };

export default function ModelsPage() {
  // useSearchParams (?station=) needs a Suspense boundary for static rendering.
  return (
    <Suspense>
      <ModelsLab />
    </Suspense>
  );
}
