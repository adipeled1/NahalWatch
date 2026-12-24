import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { BATHING_SITES } from '@/lib/bathing';
import type { Sample } from '@/lib/types';
import BathingDetail from '@/components/Bathing/BathingDetail';

type Props = { params: Promise<{ id: string }> };

// Pre-built like the station pages; any other id is a plain 404.
export const dynamicParams = false;

export function generateStaticParams() {
  return BATHING_SITES.map((s) => ({ id: s.id }));
}

const find = (id: string) => BATHING_SITES.find((s) => s.id === id);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const s = find((await params).id);
  if (!s) return {};
  const title = `${s.stream} — ${s.name}`;
  const description = `אתר הרחצה ${s.name} ב${s.stream}: תוצאות הבדיקות של משרד הבריאות לאורך השנים.`;
  return {
    title,
    description,
    alternates: { canonical: `/bathing/${s.id}` },
    openGraph: { title, description, type: 'article', locale: 'he_IL' },
  };
}

export default async function BathingPage({ params }: Props) {
  const site = find((await params).id);
  if (!site) notFound();
  // Read at build time only (every page is pre-rendered).
  const samples = JSON.parse(readFileSync(path.join(process.cwd(), 'public/data/bathing', `${site.id}.json`), 'utf8')) as Sample[];
  return <BathingDetail site={site} samples={samples} />;
}
