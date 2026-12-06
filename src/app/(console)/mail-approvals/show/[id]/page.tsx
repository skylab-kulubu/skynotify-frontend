import type { Metadata } from 'next';
import { ApprovalDetailV2 } from '@/components/v2/ApprovalDetailV2';

export const metadata: Metadata = { title: 'Onay isteği' };

export default async function Page({ params }: PageProps<'/mail-approvals/show/[id]'>) {
  const { id } = await params;
  return <ApprovalDetailV2 id={id} />;
}
