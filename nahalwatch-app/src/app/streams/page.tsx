import { Suspense } from 'react';
import type { Metadata } from 'next';
import StreamsList from '@/components/Streams/StreamsList';

export const metadata: Metadata = { title: 'נחלים ואתרי רחצה' };

export default function StreamsPage() {
  // useSearchParams (?view=) needs a Suspense boundary for static rendering.
  return (
    <Suspense>
      <StreamsList />
    </Suspense>
  );
}
