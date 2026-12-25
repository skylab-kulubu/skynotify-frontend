// First copied from superadmin (ADR-0017); the labels are Notify's sections, from
// the one list the menu uses. Unlike the copy, a crumb says whether its
// address is a page, so a segment without one is shown as text, not a link
// to a 404.
import { NAVIGATION, NEWS_SEND_LABEL, OWN_REQUESTS_LABEL, TEAM_SEAT_COMPOSE_LABEL } from '@/lib/access';

export const CHROME_CRUMB_LABELS: Readonly<Record<string, string>> = Object.fromEntries(
  NAVIGATION.map((item) => [item.href, item.label]),
);

/** The team seat's send form: its address and its name in the top bar, the trail and the tab. */
export const TEAM_SEAT_SEND_PATH = '/mail-tasks/create';
export const TEAM_SEAT_SEND_LABEL = TEAM_SEAT_COMPOSE_LABEL;

export type ChromeCrumb = Readonly<{
  href: string;
  label: string;
  /** Whether `href` is a page of its own; if not, the crumb is plain text. */
  isPage: boolean;
}>;

function formatSegment(part: string): string {
  if (/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(part) || /^[0-9a-f-]{8,}$/i.test(part)) {
    return 'Kayıt';
  }
  if (/^\d+$/.test(part)) return 'Kayıt';
  const known: Record<string, string> = {
    create: 'Yeni',
    edit: 'Düzenle',
    show: 'Detay',
    history: 'Sürüm geçmişi',
    types: 'Bildirim türleri',
    drafts: 'Taslaklar',
  };
  if (known[part]) return known[part];
  return part.replace(/[-_]/g, ' ').replace(/^\S/u, (ch) => ch.toLocaleUpperCase('tr-TR'));
}

/**
 * The address contract: a section (`/mailing-lists`) and, under it,
 * `create`, `edit/:id` and `show/:id` — and a Mail template's
 * `history/:id`, the Notification types (`types`, `types/:key`) and the
 * drafts of the sends (`/mail-tasks/drafts`).
 * `show` or `edit` alone, or an id alone, has no page.
 */
function isPage(parts: readonly string[]): boolean {
  if (!(`/${parts[0]}` in CHROME_CRUMB_LABELS)) return false;
  if (parts.length === 1) return true;
  if (parts[0] === 'templates' && parts[1] === 'types') return parts.length <= 3;
  if (parts.length === 2) return parts[1] === 'create' || (parts[0] === 'mail-tasks' && parts[1] === 'drafts');
  if (parts.length === 3) return parts[1] === 'edit' || parts[1] === 'show' || (parts[0] === 'templates' && parts[1] === 'history');
  return false;
}

export function chromeCrumbs(pathname: string): ChromeCrumb[] {
  const parts = (pathname || '/').split('/').filter(Boolean);
  if (parts.length === 0) return [{ href: '/', label: CHROME_CRUMB_LABELS['/'], isPage: true }];
  return parts.map((part, index) => {
    const href = `/${parts.slice(0, index + 1).join('/')}`;
    return {
      href,
      label: CHROME_CRUMB_LABELS[href] ?? formatSegment(part),
      isPage: isPage(parts.slice(0, index + 1)),
    };
  });
}

/**
 * The trail skylcn's Breadcrumbs draws, where every crumb but the last is a
 * link (and on a phone the one before the last is the way back). A segment
 * without a page of its own is left out; the action segment of a record's
 * address (Detay, Düzenle, Sürüm geçmişi) names the record's page instead of
 * the id's "Kayıt" until the page gives its heading (`recordTitle`), which
 * then ends the trail: "Gönderimler › Kasım bülteni".
 *
 * `ownRequests`: one who only submits (access.ts seesOwnRequestsOnly; a team
 * leader, the team seat): their menu is Onaya sunduklarım (and the templates
 * they read), the send form theirs from the top bar. The mail approvals carry
 * that name, and the send form and the drafts stand alone: Gönderimler is
 * not theirs.
 */
export function shellCrumbs(
  pathname: string,
  {
    teamSeat = false,
    ownRequests = teamSeat,
    recordTitle,
    newsSend = false,
  }: {
    teamSeat?: boolean;
    ownRequests?: boolean;
    recordTitle?: string;
    /** The send form opened on a News send (`?source=news`): it is "Haberden gönder". */
    newsSend?: boolean;
  } = {},
): { href: string; label: string }[] {
  if (newsSend && !teamSeat && pathname === TEAM_SEAT_SEND_PATH) {
    const news = { href: TEAM_SEAT_SEND_PATH, label: NEWS_SEND_LABEL };
    return ownRequests ? [news] : [{ href: '/mail-tasks', label: CHROME_CRUMB_LABELS['/mail-tasks'] }, news];
  }
  // A Leader without skynotify:access (ekip-postasi 06): the send form is "Ekibime gönder".
  if (teamSeat && pathname === TEAM_SEAT_SEND_PATH) return [{ href: TEAM_SEAT_SEND_PATH, label: TEAM_SEAT_SEND_LABEL }];
  if (ownRequests && pathname === '/mail-tasks/drafts') return [{ href: pathname, label: 'Taslaklar' }];
  if (ownRequests && pathname === TEAM_SEAT_SEND_PATH) return [{ href: TEAM_SEAT_SEND_PATH, label: CHROME_CRUMB_LABELS[TEAM_SEAT_SEND_PATH] }];
  // Posta takibi, one recipient's mail: Gönderimler › Gönderim › the recipient's name.
  const mail = /^\/mail-tasks\/show\/([^/]+)\/recipients\/[^/]+$/.exec(pathname);
  if (mail) {
    return [
      { href: '/mail-tasks', label: CHROME_CRUMB_LABELS['/mail-tasks'] },
      { href: `/mail-tasks/show/${mail[1]}`, label: 'Gönderim' },
      { href: pathname, label: recordTitle?.trim() || 'Posta takibi' },
    ];
  }
  // A Notification type has a key, not an id: Şablonlar › Bildirim türleri › the key, as it is written.
  const type = /^\/templates\/types\/([^/]+)$/.exec(pathname);
  if (type) {
    return [
      { href: '/templates', label: CHROME_CRUMB_LABELS['/templates'] },
      { href: '/templates/types', label: 'Bildirim türleri' },
      { href: pathname, label: recordTitle?.trim() || type[1] },
    ];
  }
  const crumbs = chromeCrumbs(pathname);
  const last = crumbs[crumbs.length - 1];
  const beforeLast = crumbs[crumbs.length - 2];
  const record = beforeLast && !beforeLast.isPage && last.label === 'Kayıt';
  // A record's page ends the trail in its heading (the list's or template's name) once it has one.
  const named = record && last.isPage ? recordTitle?.trim() : undefined;
  const label = named || (record ? beforeLast.label : last.label);
  return [
    ...crumbs.slice(0, -1).filter((crumb) => crumb.isPage),
    { href: last.href, label },
  ].map(({ href, label: name }) => ({ href, label: ownRequests && href === '/mail-approvals' ? OWN_REQUESTS_LABEL : name }));
}
