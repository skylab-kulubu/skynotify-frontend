import type { Metadata } from 'next';
import { HomeV2 } from '@/components/v2/HomeV2';
import { sectionLabel } from '@/lib/access';

export const metadata: Metadata = { title: sectionLabel('/') };

export default function HomePage() {
  return <HomeV2 />;
}
