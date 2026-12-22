import type { Metadata } from 'next';
import { NotificationTypePage } from '../../_components/types/NotificationTypePage';

export const metadata: Metadata = { title: 'Bildirim türü' };

export default async function Page({ params }: PageProps<'/templates/types/[key]'>) {
  const { key } = await params;
  return <NotificationTypePage typeKey={key} />;
}
