/**
 * The `skynotify` client roles, and what each opens: Notify's own site reads
 * them in the session's token and turns them into permissions (access.ts),
 * which is all a screen asks. In the admin panel SkyNotify gives the same
 * permissions itself (`GET /v1/me/access`), and no role is seen.
 *
 * Keycloak names them with the client prefix — `skynotify:templates:read`, not
 * `templates:read` — and skynotify-backend checks exactly these strings.
 * `skynotify:access` is the gate: without it nothing else counts.
 */
import { PERMISSIONS, type Access, type Can, type Permission } from "./access";

export const ROLE = {
  access: "skynotify:access",
  templatesRead: "skynotify:templates:read",
  templatesWrite: "skynotify:templates:write",
  listsRead: "skynotify:lists:read",
  listsWrite: "skynotify:lists:write",
  mailsRead: "skynotify:mails:read",
  mailsWrite: "skynotify:mails:write",
  mailsSend: "skynotify:mails:send",
  /** Mail onayı: decides sends submitted for approval; apart from sending. */
  mailsApprove: "skynotify:mails:approve",
  /** Reverses an address's unsubscribe at the person's request, with a reason. */
  unsubscribesReactivate: "skynotify:unsubscribes:reactivate",
  /** Removes a bounce from the suppression list and reads the bounce rate. */
  suppressionsManage: "skynotify:suppressions:manage",
  /** Who opened a sensitive send's content, downloaded a CSV file or sent a test mail (DK alone): not the roles that do. */
  auditRead: "skynotify:audit:read",
} as const;

export type Role = (typeof ROLE)[keyof typeof ROLE];

/**
 * The role sets any one of which gives a permission, beside `skynotify:access`,
 * as skynotify-backend decides them (internal/handlers/access_rules.go and
 * access.go).
 *
 * Who reads the sends (`mails:read`) also reads what they are made of and whom
 * they skip (templates, lists, blocked addresses) and changes none of it
 * (skynotify-backend #188): that is how DK, who holds `mails:read` and none of
 * the other reading roles, reads everything in Notify and writes nothing:
 * https://github.com/skylab-kulubu/e-skylab/blob/main/docs/adr/0077-dk-reads-everything-and-writes-nothing.md
 *
 * `mails:write` and `mails:send` together send at once to everyone and control
 * every send; Keycloak maps them together to ADMIN and YK only. News and
 * announcements go out through Notify: https://github.com/skylab-kulubu/e-skylab/blob/main/docs/adr/0067-news-and-announcements-are-mailed-through-skymail-and-core-picks-the-audience.md
 */
const GIVEN_BY: Readonly<Record<Permission, readonly (readonly Role[])[]>> = {
  "template.read": [[ROLE.templatesRead], [ROLE.mailsRead]],
  "template.write": [[ROLE.templatesWrite]],
  "list.read": [[ROLE.listsRead], [ROLE.mailsRead]],
  "list.write": [[ROLE.listsWrite]],
  "send.read": [[ROLE.mailsRead]],
  "send.read_content_views": [[ROLE.auditRead]],
  "send.to_list": [[ROLE.mailsWrite]],
  "send.to_people": [[ROLE.mailsSend], [ROLE.mailsWrite]],
  "send.draft": [[ROLE.mailsWrite], [ROLE.mailsSend], [ROLE.templatesRead]],
  "send.control_own": [[ROLE.mailsWrite]],
  "send.control_any": [[ROLE.mailsWrite, ROLE.mailsSend]],
  "send.retry_own": [[ROLE.mailsWrite], [ROLE.mailsApprove]],
  "send.retry_any": [[ROLE.mailsApprove], [ROLE.mailsWrite, ROLE.mailsSend]],
  "send.retry_uncertain": [[ROLE.mailsApprove]],
  "news.prepare": [[ROLE.mailsWrite]],
  "news.send": [[ROLE.mailsWrite, ROLE.mailsSend]],
  "approval.read_own": [[]],
  "approval.read_any": [[ROLE.mailsApprove], [ROLE.mailsRead]],
  "approval.submit": [[ROLE.templatesRead]],
  "approval.submit_to_list": [[ROLE.templatesRead, ROLE.listsRead]],
  "approval.decide": [[ROLE.mailsApprove]],
  "suppression.read": [[ROLE.suppressionsManage], [ROLE.unsubscribesReactivate], [ROLE.mailsRead]],
  "suppression.read_bounces": [[ROLE.suppressionsManage], [ROLE.mailsRead]],
  "suppression.read_reactivations": [[ROLE.unsubscribesReactivate], [ROLE.mailsRead]],
  "suppression.remove": [[ROLE.suppressionsManage]],
  "suppression.reactivate": [[ROLE.unsubscribesReactivate]],
  "csv_download.read": [[ROLE.auditRead]],
  "test_mail.read": [[ROLE.auditRead]],
};

export function hasAccess(roles: readonly string[]): boolean {
  return roles.includes(ROLE.access);
}

/**
 * What a token's roles come to. `teamSeat`: a Leader without
 * `skynotify:access`, who gets Team mail and their own requests whatever other
 * role the token carries.
 */
export function accessOf(roles: readonly string[], { teamSeat = false }: { teamSeat?: boolean } = {}): Access {
  const entry = hasAccess(roles) ? "roles" : teamSeat ? "team_seat" : "none";
  const may = (permission: Permission) =>
    entry === "roles"
      ? GIVEN_BY[permission].some((set) => set.every((role) => roles.includes(role)))
      : entry === "team_seat" && permission === "approval.read_own";
  return { entry, can: Object.fromEntries(PERMISSIONS.map((permission) => [permission, may(permission)])) as Can };
}

/** The roles that give a permission, for the page that says which one is missing. */
export function rolesFor(permission: Permission | null): string[] {
  return permission ? GIVEN_BY[permission].map((set) => set.join(" ve ")) : [];
}
