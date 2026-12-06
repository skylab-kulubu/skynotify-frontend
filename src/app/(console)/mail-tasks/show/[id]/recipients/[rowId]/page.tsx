import type { Metadata } from 'next';
import { RecipientMailV2 } from '@/components/v2/RecipientMailV2';

export const metadata: Metadata = { title: 'Posta takibi' };

export default async function Page({ params }: PageProps<'/mail-tasks/show/[id]/recipients/[rowId]'>) {
  const { id, rowId } = await params;
  return <RecipientMailV2 sendId={id} rowId={rowId} />;
}
