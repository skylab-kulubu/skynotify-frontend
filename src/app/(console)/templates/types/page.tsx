import type { Metadata } from 'next';
import { NotificationTypesPage } from '../_components/types/NotificationTypesPage';

export const metadata: Metadata = { title: 'Bildirim türleri' };

export default function Page() {
  return <NotificationTypesPage />;
}
