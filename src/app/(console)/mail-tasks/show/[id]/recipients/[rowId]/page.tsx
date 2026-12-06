import type { Metadata } from 'next';
import { RecipientMail } from '@/components/recipient/RecipientMail';

export const metadata: Metadata = { title: 'Posta takibi' };

// Posta takibi (hub spec skynotify-frontend-rewrite §8.3b): one recipient's
// mail of a send. The page's gate is the send's, /mail-tasks/* (mails:read).
export default async function Page({ params }: PageProps<'/mail-tasks/show/[id]/recipients/[rowId]'>) {
  const { id, rowId } = await params;
  return <RecipientMail sendId={id} rowId={decoded(rowId)} />;
}

/** The segment as the row id it was made from (recipientMailHref encodes it); one that does not decode, as it came. */
function decoded(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}
