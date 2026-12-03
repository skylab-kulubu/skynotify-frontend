import type { Metadata } from 'next';
import { PersonHistory } from '@/components/people/PersonHistory';
import { sectionLabel } from '@/lib/access';

export const metadata: Metadata = { title: sectionLabel('/people') };

export default function Page() {
  return <PersonHistory />;
}
