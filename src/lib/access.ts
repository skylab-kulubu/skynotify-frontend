/**
 * The `skynotify` client roles and what each one opens in the panel.
 *
 * Keycloak names them with the client prefix — `skynotify:templates:read`, not
 * `templates:read` — and skynotify-backend checks exactly these strings.
 * `skynotify:access` is the gate: without it nothing else counts.
 */

export const ROLE = {
  access: "skynotify:access",
  templatesRead: "skynotify:templates:read",
  templatesWrite: "skynotify:templates:write",
  listsRead: "skynotify:lists:read",
  listsWrite: "skynotify:lists:write",
  mailsRead: "skynotify:mails:read",
  mailsWrite: "skynotify:mails:write",
  mailsSend: "skynotify:mails:send",
  /** Mail onayı (ticket 18): decides sends submitted for approval; apart from sending. */
  mailsApprove: "skynotify:mails:approve",
  /** Reverses an address's unsubscribe at the person's request, with a reason (abonelik-cikisi 04, Keycloak ticket 10). */
  unsubscribesReactivate: "skynotify:unsubscribes:reactivate",
  /** Removes a bounce from the suppression list and reads the bounce rate (skymail-bounce-isleme 08, Keycloak ticket 06). */
  suppressionsManage: "skynotify:suppressions:manage",
  /** Who opened a sensitive send's content (ticket 32; DK alone): not the roles that open it. */
  auditRead: "skynotify:audit:read",
} as const;

export type Role = (typeof ROLE)[keyof typeof ROLE];

export type NavItem = Readonly<{
  href: string;
  label: string;
  /** The role that opens this section, or the roles any one of which does; the home screen needs only access. */
  requires?: Role | readonly Role[];
  /** Who finds it in the menu, when that is fewer than `requires` opens it for. */
  menu?: Role | readonly Role[];
  /** The menu's Yönetim section: what sets Notify up, not the day's sends. */
  admin?: true;
  /** Not in the menu: the top bar's button (as SkyMail's Yeni posta), for whoever may open it (`composeAction`). */
  topBar?: true;
}>;

/**
 * Today's addresses: superadmin links to `/mailing-lists/show/:id` and
 * `/mail-tasks/create`; the approval mails to `/mail-approvals/show/:id`.
 * The mail approvals need nothing beyond access: anyone may submit, and the
 * API lists each viewer what they may see — an approver everyone's, anyone
 * else their own. Yeni gönderim is the send form, for whoever may compose
 * one (`templates:read`, send-form/access.ts): a team leader holds only that
 * and access, and has no send list to reach it from.
 *
 * The menu: the day's work on top, then Yönetim:
 * templates, lists and blocked addresses. Every section the viewer may open
 * is in their menu, and none they may not (hub spec
 * skynotify-frontend-rewrite §6, S1a): Şablonlar for a
 * reader of the templates as well as their writer. Özet alone is narrower:
 * it is in the menu of one who reads the sends, and anyone else's home
 * screen leads on (homeScreen). Kişi geçmişi (every mail to one address) is
 * a reading of the sends, so it sits with them.
 *
 * Who reads the sends (`mails:read`) also reads what they are made of and
 * whom they skip (templates, lists, blocked addresses) and changes none of
 * it (skynotify-backend #188): that is how DK, who holds `mails:read` and
 * none of the other reading roles, reads everything in Notify and writes
 * nothing. Each page decides its buttons by the write roles.
 * DK reads everything and writes nothing: https://github.com/skylab-kulubu/e-skylab/blob/main/docs/adr/0077-dk-reads-everything-and-writes-nothing.md
 *
 * Yeni gönderim is not in the menu: it is the top bar's button, where
 * SkyMail has Yeni posta (`composeAction`).
 */
export const NAVIGATION: readonly NavItem[] = [
  { href: "/", label: "Özet", menu: ROLE.mailsRead },
  { href: "/mail-tasks/create", label: "Yeni gönderim", requires: ROLE.templatesRead, topBar: true },
  { href: "/mail-tasks", label: "Gönderimler", requires: ROLE.mailsRead },
  { href: "/mail-approvals", label: "Onaylar" },
  { href: "/people", label: "Kişi geçmişi", requires: ROLE.mailsRead },
  { href: "/templates", label: "Şablonlar", requires: [ROLE.templatesRead, ROLE.mailsRead], admin: true },
  { href: "/mailing-lists", label: "Listeler", requires: [ROLE.listsRead, ROLE.mailsRead], admin: true },
  {
    href: "/suppressions",
    label: "Engellenen adresler",
    requires: [ROLE.suppressionsManage, ROLE.unsubscribesReactivate, ROLE.mailsRead],
    admin: true,
  },
];

/** The mail approvals' name for one who only submits: their own requests are all they see there. */
export const OWN_REQUESTS_LABEL = "Onaya sunduklarım";

export type SectionHref = "/" | "/mail-tasks/create" | "/templates" | "/mailing-lists" | "/mail-tasks" | "/mail-approvals" | "/people" | "/suppressions";

/** A section's label, for the menu, the breadcrumbs, the tab title and the page header. */
export function sectionLabel(href: SectionHref): string {
  const section = NAVIGATION.find((item) => item.href === href);
  if (!section) throw new Error(`no section at ${href}`);
  return section.label;
}

export function hasAccess(roles: readonly string[]): boolean {
  return roles.includes(ROLE.access);
}

export function hasRole(roles: readonly string[], role: Role): boolean {
  return hasAccess(roles) && roles.includes(role);
}

/** The roles any one of which opens a section; none beyond access when it names none. */
function sectionRoles(item: NavItem): readonly Role[] {
  if (!item.requires) return [];
  return typeof item.requires === "string" ? [item.requires] : item.requires;
}

/** The roles any one of which shows a section in the menu. */
function menuRoles(item: NavItem): readonly Role[] {
  if (!item.menu) return sectionRoles(item);
  return typeof item.menu === "string" ? [item.menu] : item.menu;
}

/**
 * Whether the mail approvals show the viewer only what they submitted: one
 * who neither decides requests nor reads the sends (a team leader, the team
 * seat). Their menu names the page Onaya sunduklarım.
 */
export function seesOwnRequestsOnly(roles: readonly string[]): boolean {
  return !isApprover(roles) && !hasRole(roles, ROLE.mailsRead);
}

/** The mail approvals' name for this viewer: Onaylar, or Onaya sunduklarım to one who only submits. */
export function approvalsLabel(roles: readonly string[]): string {
  return seesOwnRequestsOnly(roles) ? OWN_REQUESTS_LABEL : sectionLabel("/mail-approvals");
}

/**
 * The menu. A Leader without skynotify:access (`teamSeat`, ekip-postasi 06)
 * gets their own requests, and the send form (their Teams only) in the top
 * bar: nothing else of Notify answers them. The mail approvals carry the
 * viewer's name for them (approvalsLabel).
 */
export function visibleNavigation(roles: readonly string[], { teamSeat = false }: { teamSeat?: boolean } = {}): NavItem[] {
  const items = hasAccess(roles)
    ? NAVIGATION.filter((item) => !item.topBar && hasAnyRole(roles, menuRoles(item)))
    : teamSeat
      ? NAVIGATION.filter((item) => TEAM_SEAT_SECTIONS.includes(item.href))
      : [];
  return items.map((item) => (item.href === "/mail-approvals" ? { ...item, label: approvalsLabel(roles) } : item));
}

/** The top bar's name for the News send, for one who may prepare it and not compose a send. */
export const NEWS_SEND_LABEL = "Haberden gönder";

/** The team seat's name for the send form: their Teams are all it sends to. */
export const TEAM_SEAT_COMPOSE_LABEL = "Ekibime gönder";

/** The News send's form without a record (news-send.ts newsSendHref("")): the record's address is typed there. */
const NEWS_SEND_START = "/mail-tasks/create?source=news";

/**
 * The top bar's button to the send form: for one who may compose a send
 * (`templates:read`, send-form/access.ts sendAccess) and for the team seat,
 * whose form sends to their Teams ("Ekibime gönder"). One who may prepare a
 * News send (`mails:write`) but not compose one gets "Haberden gönder"
 * instead (/ROLLER/SKYNOTIFY-MAILS-WRITE without TEMPLATES-READ; spec §6).
 * Null for anyone else: DK, a reader of the sends alone, an approver alone.
 */
export function composeAction(roles: readonly string[], { teamSeat = false }: { teamSeat?: boolean } = {}): Readonly<{ href: string; label: string }> | null {
  const compose = NAVIGATION.find((item) => item.topBar);
  if (!compose) return null;
  if (hasAccess(roles)) {
    if (hasAnyRole(roles, sectionRoles(compose))) return { href: compose.href, label: compose.label };
    return hasRole(roles, ROLE.mailsWrite) ? { href: NEWS_SEND_START, label: NEWS_SEND_LABEL } : null;
  }
  return teamSeat ? { href: compose.href, label: TEAM_SEAT_COMPOSE_LABEL } : null;
}

/** The menu in its two parts: the day's work, and Yönetim (empty for one who may change none of it). */
export function navigationSections(items: readonly NavItem[]): { main: NavItem[]; admin: NavItem[] } {
  return { main: items.filter((item) => !item.admin), admin: items.filter((item) => item.admin) };
}

/** The team seat's menu: their requests (the send form is in the top bar); the home screen leads them on. */
const TEAM_SEAT_SECTIONS: readonly string[] = ["/mail-approvals"];

/** Whether a Leader without skynotify:access may open `pathname`: the home screen, the send form, and their requests. */
export function teamSeatAllows(pathname: string): boolean {
  return pathname === "/" || pathname === "/mail-tasks/create" || pathname === "/mail-approvals" || pathname.startsWith("/mail-approvals/");
}

/**
 * The menu item the address sits under: the most specific one. The home
 * screen only at `/`; none for an address no item covers, nor for the send
 * form, which is the top bar's and lights no item (not Gönderimler either).
 */
export function activeNavHref(pathname: string, items: readonly NavItem[]): string | null {
  let active: string | null = null;
  for (const { href } of [...items, ...NAVIGATION.filter((item) => item.topBar)]) {
    const under = href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
    if (under && (active === null || href.length > active.length)) active = href;
  }
  return items.some((item) => item.href === active) ? active : null;
}

/**
 * What the home screen shows: the send summary to one who reads the send
 * list (`mails:read`); one who may compose a send but not read the list —
 * a team leader — goes on to their own requests (Onaya sunduklarım), where a
 * new send starts; and that there is nothing here only to one who can do
 * neither.
 */
export function homeView(roles: readonly string[]): "summary" | "composer" | "none" {
  if (hasRole(roles, ROLE.mailsRead)) return "summary";
  return hasRole(roles, ROLE.templatesRead) ? "composer" : "none";
}

/**
 * The home screen once the token's roles are known: `homeView`, except that
 * one who can do neither waits for the token to be refreshed once (a role
 * may have been granted after it was issued) before the lock shows; and an
 * approver's lock leads to the mail approvals, which they can decide.
 */
export function homeScreen(
  roles: readonly string[],
  { confirmed }: { confirmed: boolean },
): "summary" | "composer" | "checking" | "locked" | "lockedApprover" {
  const view = homeView(roles);
  if (view !== "none") return view;
  if (!confirmed) return "checking";
  return isApprover(roles) ? "lockedApprover" : "locked";
}

/** Whether the viewer decides sends submitted for approval (Mail onayı). */
export function isApprover(roles: readonly string[]): boolean {
  return hasRole(roles, ROLE.mailsApprove);
}

/**
 * Reading helpers for the rewrite's screens (skynotify-frontend #248, hub
 * spec skynotify-frontend-rewrite §7): who reads the sends (`mails:read`, DK
 * among them) also reads what they are made of and whom they skip, and
 * changes none of it (skynotify-backend #188). A screen uses these to make a
 * list's or a template's name a link; its write buttons still go by the
 * write roles. DK reads everything and writes nothing: https://github.com/skylab-kulubu/e-skylab/blob/main/docs/adr/0077-dk-reads-everything-and-writes-nothing.md
 */

/** Whether the viewer reads the templates: with `templates:read`, or as one who reads the sends (DK). Reading opens no send form. */
export function readsTemplates(roles: readonly string[]): boolean {
  return hasRole(roles, ROLE.templatesRead) || hasRole(roles, ROLE.mailsRead);
}

/** Whether the viewer reads the mailing lists and their recipients: with `lists:read`, or as one who reads the sends (DK). */
export function readsLists(roles: readonly string[]): boolean {
  return hasRole(roles, ROLE.listsRead) || hasRole(roles, ROLE.mailsRead);
}

/**
 * Whether the viewer sends at once to everyone and controls every send: both
 * `mails:write` and `mails:send`, which Keycloak maps together to ADMIN and
 * YK only: YK sends directly, without a request for approval.
 * skynotify-backend handlers.DirectSender asks the same, and a person
 * besides. The old `skynotify:announcements:send` left Keycloak's seed and
 * opens nothing. News and announcements go out through Notify: https://github.com/skylab-kulubu/e-skylab/blob/main/docs/adr/0067-news-and-announcements-are-mailed-through-skymail-and-core-picks-the-audience.md
 */
export function isDirectSender(roles: readonly string[]): boolean {
  return hasRole(roles, ROLE.mailsWrite) && hasRole(roles, ROLE.mailsSend);
}

/** Whether `roles` hold any one of `anyOf` (and `skynotify:access`); none asked for is only access. */
export function hasAnyRole(roles: readonly string[], anyOf: readonly Role[]): boolean {
  return hasAccess(roles) && (anyOf.length === 0 || anyOf.some((role) => roles.includes(role)));
}

/**
 * Pages whose roles are not their section's read role. The send form
 * (`/mail-tasks/create`, ticket 16) sends what the viewer may send and
 * submits the rest for approval (ticket 20), so it needs only access; a
 * sender need not read the send list. It asks for `templates:read` itself,
 * to offer a template.
 */
const PAGE_ROLES: ReadonlyArray<Readonly<{ path: string; anyOf: readonly Role[] }>> = [{ path: "/mail-tasks/create", anyOf: [] }];

/**
 * The roles a page needs, any one of them: its own, or the read role of the
 * section its address sits under; none beyond access for the home screen.
 */
export function requiredRolesFor(pathname: string): readonly Role[] {
  const page = PAGE_ROLES.find((entry) => entry.path === pathname);
  if (page) return page.anyOf;
  const section = NAVIGATION.find(
    (item) => item.href !== "/" && (pathname === item.href || pathname.startsWith(`${item.href}/`)),
  );
  return section ? sectionRoles(section) : [];
}
