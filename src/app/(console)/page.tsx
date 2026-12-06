import type { Metadata } from 'next';
import { HomeScreen } from '@/components/home/HomeScreen';
import { sectionLabel } from '@/lib/access';

export const metadata: Metadata = { title: sectionLabel('/') };

export default function HomePage() {
  return <HomeScreen />;
}
