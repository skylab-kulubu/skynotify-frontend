import type { Metadata } from 'next';
import { SendListV2 } from '@/components/v2/SendListV2';
import { sectionLabel } from '@/lib/access';

export const metadata: Metadata = { title: sectionLabel('/mail-tasks') };

export default function Page() {
  return <SendListV2 />;
}
