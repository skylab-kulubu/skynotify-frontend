import type { Metadata } from 'next';
import { SendReports } from '@/components/reports/SendReports';
import { sectionLabel } from '@/lib/access';

export const metadata: Metadata = { title: sectionLabel('/reports') };

export default function Page() {
  return <SendReports />;
}
