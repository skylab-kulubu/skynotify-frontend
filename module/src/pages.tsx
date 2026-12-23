import type { ReactNode } from 'react';
import { MailingListCreate } from '@/app/(console)/mailing-lists/_components/MailingListCreate';
import { MailingListEdit } from '@/app/(console)/mailing-lists/_components/MailingListEdit';
import { MailingListShow } from '@/app/(console)/mailing-lists/_components/MailingListShow';
import { MailingListsPage } from '@/app/(console)/mailing-lists/_components/MailingListsPage';
import { SuppressionsPage } from '@/app/(console)/suppressions/_components/SuppressionsPage';
import { HomeScreen } from '@/components/home/HomeScreen';
import { ApprovalDetail } from '@/components/mail-approvals/ApprovalDetail';
import { ApprovalList } from '@/components/mail-approvals/ApprovalList';
import { PersonHistory } from '@/components/people/PersonHistory';
import { RecipientMail } from '@/components/recipient/RecipientMail';
import { SendDetail } from '@/components/sends/SendDetail';
import { SendList } from '@/components/sends/SendList';
import { ResubmitForm, SendForm } from '@/components/sends/compose/SendForm';
import { sectionLabel } from '@/lib/access';

type Page = Readonly<{
  /** The address from the module's root, as SkyNotify's own site has it under src/app/(console); `:id` is a record's. */
  path: string;
  /** What the browser tab calls it until the page gives its own heading, as the site's metadata does. */
  title: string;
  /** Drawn with the records of the address, in its order. */
  draw: (...ids: string[]) => ReactNode;
}>;

/** The pages the module has. The menu shows a section only when its page is here. */
const PAGES: readonly Page[] = [
  { path: '/', title: sectionLabel('/'), draw: () => <HomeScreen /> },
  { path: '/mail-tasks', title: sectionLabel('/mail-tasks'), draw: () => <SendList /> },
  { path: '/mail-tasks/create', title: sectionLabel('/mail-tasks/create'), draw: () => <SendForm /> },
  { path: '/mail-tasks/show/:id', title: 'Gönderim', draw: (id) => <SendDetail id={id} /> },
  { path: '/mail-tasks/show/:id/recipients/:id', title: 'Posta takibi', draw: (sendId, rowId) => <RecipientMail sendId={sendId} rowId={rowId} /> },
  { path: '/mail-approvals', title: sectionLabel('/mail-approvals'), draw: () => <ApprovalList /> },
  { path: '/mail-approvals/show/:id', title: 'Onay isteği', draw: (id) => <ApprovalDetail id={id} /> },
  { path: '/mail-approvals/edit/:id', title: 'İsteği yeniden sun', draw: (id) => <ResubmitForm id={id} /> },
  { path: '/people', title: sectionLabel('/people'), draw: () => <PersonHistory /> },
  { path: '/mailing-lists', title: sectionLabel('/mailing-lists'), draw: () => <MailingListsPage /> },
  { path: '/mailing-lists/create', title: 'Yeni liste', draw: () => <MailingListCreate /> },
  { path: '/mailing-lists/show/:id', title: 'Liste', draw: (id) => <MailingListShow id={id} /> },
  { path: '/mailing-lists/edit/:id', title: 'Listeyi düzenle', draw: (id) => <MailingListEdit id={id} /> },
  { path: '/suppressions', title: sectionLabel('/suppressions'), draw: () => <SuppressionsPage /> },
];

/** The page at an address, by its decoded segments; null when the module has none there. */
export function pageAt(segments: readonly string[]): { title: string; content: ReactNode } | null {
  for (const { path, title, draw } of PAGES) {
    const pattern = path.split('/').filter(Boolean);
    if (pattern.length !== segments.length || !pattern.every((part, at) => part === ':id' || part === segments[at])) continue;
    return { title, content: draw(...segments.filter((_, at) => pattern[at] === ':id')) };
  }
  return null;
}
