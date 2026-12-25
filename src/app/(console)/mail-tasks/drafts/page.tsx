import type { Metadata } from 'next';
import { DraftList } from '@/components/sends/drafts/DraftList';

export const metadata: Metadata = { title: 'Taslaklar' };

export default function Page() {
  return <DraftList />;
}
