/**
 * What a person may do in Notify, and what the panel offers them for it.
 *
 * The permissions are the ones SkyNotify itself answers with (`GET
 * /v1/me/access`). Notify's own site works them out from the token's roles
 * (roles.ts); the admin panel's module asks SkyNotify. A screen asks for a
 * permission and never for a role.
 */

export const PERMISSIONS = [
  /** The templates, their versions and the notification types. */
  "template.read",
  "template.write",
  /** The mailing lists and their recipients. */
  "list.read",
  "list.write",
  /** Every send, its recipients and content, the summary, and a person's mail history. */
  "send.read",
  /** Who opened a sensitive send's content. */
  "send.read_content_views",
  /** Send at once, without approval: to a list or a form's respondents, and to named people. */
  "send.to_list",
  "send.to_people",
  /** Keep a send being written as a draft on the server. */
  "send.draft",
  /** Pause, resume and cancel: their own sends, and anyone's. */
  "send.control_own",
  "send.control_any",
  /** Retry the failures: of their own sends, of anyone's, and of the mail that may already have gone out. */
  "send.retry_own",
  "send.retry_any",
  "send.retry_uncertain",
  /** A News send: its preview, test mail and count; and sending it. */
  "news.prepare",
  "news.send",
  /** The approval requests they submitted, and everyone's. */
  "approval.read_own",
  "approval.read_any",
  /** Compose a send: what they may not send at once goes for approval. */
  "approval.submit",
  "approval.submit_to_list",
  "approval.decide",
  "suppression.read",
  "suppression.read_bounces",
  "suppression.read_reactivations",
  /** Remove a bounced address from the list. */
  "suppression.remove",
  /** Reverse an unsubscribe at the person's request. */
  "suppression.reactivate",
  /** What people did, for the auditor: who downloaded a CSV file, and who sent a test mail. */
  "csv_download.read",
  "test_mail.read",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export type Can = Readonly<Record<Permission, boolean>>;

/**
 * `entry`: how they get in. `team_seat` is a Leader without
 * `skynotify:access`: Team mail and their own requests only. `none` may do
 * nothing here.
 */
export type Access = Readonly<{ entry: "roles" | "team_seat" | "none"; can: Can }>;

export type NavItem = Readonly<{
  href: string;
  label: string;
  /** What opens this section; the home screen and the mail approvals need only access. */
  requires?: Permission;
  /** Who finds it in the menu, when that is fewer than `requires` opens it for. */
  menu?: Permission;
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
 * one (`approval.submit`, send-form/access.ts): a team leader holds only that,
 * and has no send list to reach it from.
 *
 * The menu: the day's work on top, then Yönetim:
 * templates, lists and blocked addresses. Every section the viewer may open
 * is in their menu, and none they may not: Şablonlar for a reader of the
 * templates as well as their writer. Özet alone is narrower: it is in the
 * menu of one who reads the sends, and anyone else's home screen leads on
 * (homeScreen). Kişi geçmişi (every mail to one address) is a reading of
 * the sends, and Raporlar compares them, so both sit with them. Reading a section changes nothing in it:
 * each page decides its buttons by the write permissions.
 *
 * Yeni gönderim is not in the menu: it is the top bar's button, where
 * SkyMail has Yeni posta (`composeAction`).
 */
export const NAVIGATION: readonly NavItem[] = [
  { href: "/", label: "Özet", menu: "send.read" },
  { href: "/mail-tasks/create", label: "Yeni gönderim", requires: "approval.submit", topBar: true },
  { href: "/mail-tasks", label: "Gönderimler", requires: "send.read" },
  { href: "/mail-approvals", label: "Onaylar" },
  { href: "/people", label: "Kişi geçmişi", requires: "send.read" },
  { href: "/reports", label: "Raporlar", requires: "send.read" },
  { href: "/templates", label: "Şablonlar", requires: "template.read", admin: true },
  { href: "/mailing-lists", label: "Listeler", requires: "list.read", admin: true },
  { href: "/suppressions", label: "Engellenen adresler", requires: "suppression.read", admin: true },
];

/** The mail approvals' name for one who only submits: their own requests are all they see there. */
export const OWN_REQUESTS_LABEL = "Onaya sunduklarım";

export type SectionHref = "/" | "/mail-tasks/create" | "/templates" | "/mailing-lists" | "/mail-tasks" | "/mail-approvals" | "/people" | "/reports" | "/suppressions";

/** A section's label, for the menu, the breadcrumbs, the tab title and the page header. */
export function sectionLabel(href: SectionHref): string {
  const section = NAVIGATION.find((item) => item.href === href);
  if (!section) throw new Error(`no section at ${href}`);
  return section.label;
}

/** Whether someone in Notify by their roles may use what `permission` opens; nothing asked for is only access. */
export function mayOpen({ entry, can }: Access, permission: Permission | null): boolean {
  return entry === "roles" && (permission === null || can[permission]);
}

/**
 * Whether the mail approvals show the viewer only what they submitted: one
 * who neither decides requests nor reads the sends (a team leader, the team
 * seat). Their menu names the page Onaya sunduklarım.
 */
export function seesOwnRequestsOnly(can: Can): boolean {
  return !can["approval.read_any"];
}

/** The mail approvals' name for this viewer: Onaylar, or Onaya sunduklarım to one who only submits. */
export function approvalsLabel(can: Can): string {
  return seesOwnRequestsOnly(can) ? OWN_REQUESTS_LABEL : sectionLabel("/mail-approvals");
}

/**
 * The menu. A Leader without skynotify:access (`team_seat`) gets their own
 * requests, and the send form (their Teams only) in the top bar: nothing
 * else of Notify answers them. The mail approvals carry the viewer's name
 * for them (approvalsLabel).
 */
export function visibleNavigation(access: Access): NavItem[] {
  const items =
    access.entry === "team_seat"
      ? NAVIGATION.filter((item) => TEAM_SEAT_SECTIONS.includes(item.href))
      : NAVIGATION.filter((item) => !item.topBar && mayOpen(access, item.menu ?? item.requires ?? null));
  return items.map((item) => (item.href === "/mail-approvals" ? { ...item, label: approvalsLabel(access.can) } : item));
}

/** The top bar's name for the News send, for one who may prepare it and not compose a send. */
export const NEWS_SEND_LABEL = "Haberden gönder";

/** The team seat's name for the send form: their Teams are all it sends to. */
export const TEAM_SEAT_COMPOSE_LABEL = "Ekibime gönder";

/** The News send's form without a record (news-send.ts newsSendHref("")): the record's address is typed there. */
const NEWS_SEND_START = "/mail-tasks/create?source=news";

/**
 * The top bar's button to the send form: for one who may compose a send
 * (`approval.submit`, send-form/access.ts sendAccess) and for the team seat,
 * whose form sends to their Teams ("Ekibime gönder"). One who may prepare a
 * News send (`news.prepare`) but not compose one gets "Haberden gönder"
 * instead (/ROLLER/SKYNOTIFY-MAILS-WRITE without TEMPLATES-READ; spec §6).
 * Null for anyone else: DK, a reader of the sends alone, an approver alone.
 */
export function composeAction(access: Access): Readonly<{ href: string; label: string }> | null {
  const compose = NAVIGATION.find((item) => item.topBar);
  if (!compose) return null;
  if (access.entry === "team_seat") return { href: compose.href, label: TEAM_SEAT_COMPOSE_LABEL };
  if (mayOpen(access, compose.requires ?? null)) return { href: compose.href, label: compose.label };
  return access.can["news.prepare"] ? { href: NEWS_SEND_START, label: NEWS_SEND_LABEL } : null;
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
 * list (`send.read`); one who may compose a send but not read the list —
 * a team leader — goes on to their own requests (Onaya sunduklarım), where a
 * new send starts; and that there is nothing here only to one who can do
 * neither.
 */
export function homeView(can: Can): "summary" | "composer" | "none" {
  if (can["send.read"]) return "summary";
  return can["approval.submit"] ? "composer" : "none";
}

/**
 * The home screen once the permissions are known: `homeView`, except that
 * one who can do neither waits for them to be read once more (a role may
 * have been granted since) before the lock shows; and an approver's lock
 * leads to the mail approvals, which they can decide.
 */
export function homeScreen(
  can: Can,
  { confirmed }: { confirmed: boolean },
): "summary" | "composer" | "checking" | "locked" | "lockedApprover" {
  const view = homeView(can);
  if (view !== "none") return view;
  if (!confirmed) return "checking";
  return can["approval.decide"] ? "lockedApprover" : "locked";
}

/**
 * Pages that need something else than their section does. The send form
 * (`/mail-tasks/create`) sends what the viewer may send and submits the rest
 * for approval, so it needs only access; a sender need not read the send
 * list. It asks for `approval.submit` itself, to offer a template. The
 * drafts are the viewer's own, for whoever may keep one.
 */
const PAGE_NEEDS: ReadonlyArray<Readonly<{ path: string; permission: Permission | null }>> = [
  { path: "/mail-tasks/create", permission: null },
  { path: "/mail-tasks/drafts", permission: "send.draft" },
];

/**
 * What a page needs: its own permission, or that of the section its address
 * sits under; null, only access, for the home screen.
 */
export function requiredPermission(pathname: string): Permission | null {
  const page = PAGE_NEEDS.find((entry) => entry.path === pathname);
  if (page) return page.permission;
  const section = NAVIGATION.find(
    (item) => item.href !== "/" && (pathname === item.href || pathname.startsWith(`${item.href}/`)),
  );
  return section?.requires ?? null;
}
