import type { ReactNode } from 'react';
import { MailingListCreate } from '@/app/(console)/mailing-lists/_components/MailingListCreate';
import { MailingListEdit } from '@/app/(console)/mailing-lists/_components/MailingListEdit';
import { MailingListShow } from '@/app/(console)/mailing-lists/_components/MailingListShow';
import { MailingListsPage } from '@/app/(console)/mailing-lists/_components/MailingListsPage';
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
  { path: '/mailing-lists', title: sectionLabel('/mailing-lists'), draw: () => <MailingListsPage /> },
  { path: '/mailing-lists/create', title: 'Yeni liste', draw: () => <MailingListCreate /> },
  { path: '/mailing-lists/show/:id', title: 'Liste', draw: (id) => <MailingListShow id={id} /> },
  { path: '/mailing-lists/edit/:id', title: 'Listeyi düzenle', draw: (id) => <MailingListEdit id={id} /> },
];

export const hasPage = (path: string): boolean => PAGES.some((page) => page.path === path);

/** The page at an address, by its decoded segments; null when the module has none there. */
export function pageAt(segments: readonly string[]): { title: string; content: ReactNode } | null {
  for (const { path, title, draw } of PAGES) {
    const pattern = path.split('/').filter(Boolean);
    if (pattern.length !== segments.length || !pattern.every((part, at) => part === ':id' || part === segments[at])) continue;
    return { title, content: draw(...segments.filter((_, at) => pattern[at] === ':id')) };
  }
  return null;
}
