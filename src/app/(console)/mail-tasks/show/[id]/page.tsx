import type { Metadata } from 'next';
import { SendDetailV2 } from '@/components/v2/SendDetailV2';

export const metadata: Metadata = { title: 'Gönderim' };

export default async function Page({ params }: PageProps<'/mail-tasks/show/[id]'>) {
  const { id } = await params;
  return <SendDetailV2 id={id} />;
}
