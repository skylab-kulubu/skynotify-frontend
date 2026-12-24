import type { ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import { MailingListCreate } from '@/app/(console)/mailing-lists/_components/MailingListCreate';
import { MailingListEdit } from '@/app/(console)/mailing-lists/_components/MailingListEdit';
import { MailingListShow } from '@/app/(console)/mailing-lists/_components/MailingListShow';
import { MailingListsPage } from '@/app/(console)/mailing-lists/_components/MailingListsPage';
import { SuppressionsPage } from '@/app/(console)/suppressions/_components/SuppressionsPage';
import { TemplateCreate } from '@/app/(console)/templates/_components/editor/TemplateCreate';
import { TemplateEditor } from '@/app/(console)/templates/_components/editor/TemplateEditor';
import { TemplateShow } from '@/app/(console)/templates/_components/editor/TemplateShow';
import { TemplateHistory } from '@/app/(console)/templates/_components/history/TemplateHistory';
import { TemplatesPage } from '@/app/(console)/templates/_components/TemplatesPage';
import { NotificationTypePage } from '@/app/(console)/templates/_components/types/NotificationTypePage';
import { NotificationTypesPage } from '@/app/(console)/templates/_components/types/NotificationTypesPage';
import { HomeScreen } from '@/components/home/HomeScreen';
import { ApprovalDetail } from '@/components/mail-approvals/ApprovalDetail';
import { ApprovalList } from '@/components/mail-approvals/ApprovalList';
import { PersonHistory } from '@/components/people/PersonHistory';
import { SendReports } from '@/components/reports/SendReports';
import { RecipientMail } from '@/components/recipient/RecipientMail';
import { SendDetail } from '@/components/sends/SendDetail';
import { SendList } from '@/components/sends/SendList';
import { DraftList } from '@/components/sends/drafts/DraftList';
import { ResubmitForm, SendForm } from '@/components/sends/compose/SendForm';
import { sectionLabel } from '@/lib/access';

type Page = Readonly<{
  /** The address from the module's root, as SkyNotify's own site has it under src/app/(console); `:id` is a record's id or key. */
  path: string;
  /** What the browser tab calls it until the page gives its own heading, as the site's metadata does. */
  title: string;
  /** Drawn with the records of the address, in its order. */
  draw: (...ids: string[]) => ReactNode;
}>;

/** A template just created to be written in Visual opens there (`?start=visual`, TemplateCreate). */
function EditTemplate({ id }: { id: string }) {
  return <TemplateEditor id={id} startVisual={useSearchParams().get('start') === 'visual'} />;
}

/** The pages the module has: every section of the menu (menu.ts), with what opens from it. */
const PAGES: readonly Page[] = [
  { path: '/', title: sectionLabel('/'), draw: () => <HomeScreen /> },
  { path: '/mail-tasks', title: sectionLabel('/mail-tasks'), draw: () => <SendList /> },
  { path: '/mail-tasks/create', title: sectionLabel('/mail-tasks/create'), draw: () => <SendForm /> },
  { path: '/mail-tasks/drafts', title: 'Taslaklar', draw: () => <DraftList /> },
  { path: '/mail-tasks/show/:id', title: 'Gönderim', draw: (id) => <SendDetail id={id} /> },
  { path: '/mail-tasks/show/:id/recipients/:id', title: 'Posta takibi', draw: (sendId, rowId) => <RecipientMail sendId={sendId} rowId={rowId} /> },
  { path: '/mail-approvals', title: sectionLabel('/mail-approvals'), draw: () => <ApprovalList /> },
  { path: '/mail-approvals/show/:id', title: 'Onay isteği', draw: (id) => <ApprovalDetail id={id} /> },
  { path: '/mail-approvals/edit/:id', title: 'İsteği yeniden sun', draw: (id) => <ResubmitForm id={id} /> },
  { path: '/people', title: sectionLabel('/people'), draw: () => <PersonHistory /> },
  { path: '/reports', title: sectionLabel('/reports'), draw: () => <SendReports /> },
  { path: '/templates', title: sectionLabel('/templates'), draw: () => <TemplatesPage /> },
  { path: '/templates/create', title: 'Yeni şablon', draw: () => <TemplateCreate /> },
  { path: '/templates/show/:id', title: 'Şablon', draw: (id) => <TemplateShow id={id} /> },
  { path: '/templates/edit/:id', title: 'Şablonu düzenle', draw: (id) => <EditTemplate id={id} /> },
  { path: '/templates/history/:id', title: 'Sürüm geçmişi', draw: (id) => <TemplateHistory id={id} /> },
  { path: '/templates/types', title: 'Bildirim türleri', draw: () => <NotificationTypesPage /> },
  { path: '/templates/types/:id', title: 'Bildirim türü', draw: (key) => <NotificationTypePage typeKey={key} /> },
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
