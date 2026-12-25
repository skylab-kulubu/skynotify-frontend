/**
 * What the screens asked while they still read the token's roles, and what the
 * same questions come to with the permissions: every set of roles, with and
 * without the team seat. A permission that asks for one role more or less
 * than its screen did shows up here by the screen's name.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { composeAction, homeView, mayOpen, requiredPermission, seesOwnRequestsOnly, visibleNavigation, type Access } from "./access";
import { readsContentViews } from "./content-views";
import { readsCsvDownloads } from "./csv-download-records";
import { approvalViewer } from "./mail-approvals/actions";
import { readsTeams } from "./mail-approvals/team-names";
import { listActions, type ListRow } from "./mailing-lists";
import { newsAccess } from "./news-send";
import { accessOf, ROLE, type Role } from "./roles";
import { sendControls } from "./send-controls";
import { sendAccess } from "./send-form/access";
import { mayRetry, offersUncertain } from "./send-retry";
import type { Send } from "./sends";
import { readsTestMails } from "./test-mail-records";
import { templateActions, type TemplateRow } from "./templates";
import { mayReadTrackingRecipients } from "./tracking-report";

/** Whether the token had the role, with `skynotify:access` beside it: no role counted without. */
type Has = (role: Role) => boolean;

const ME = "me";
const SEND = { audience: { kind: "list" }, recipient_counts: { pending: 1, processing: 0 }, sent_by: ME, retryable_uncertain: 1 } as unknown as Send;
const LIST = { id: "1", archivedAt: null, external: false } as unknown as ListRow;
const TEMPLATE = { id: "1", archivedAt: null, system: false } as unknown as TemplateRow;

const direct = (has: Has) => has(ROLE.mailsWrite) && has(ROLE.mailsSend);
const readsTemplates = (has: Has) => has(ROLE.templatesRead) || has(ROLE.mailsRead);
const readsLists = (has: Has) => has(ROLE.listsRead) || has(ROLE.mailsRead);
const readsSuppressions = (has: Has) => has(ROLE.suppressionsManage) || has(ROLE.unsubscribesReactivate) || has(ROLE.mailsRead);

/** The sections and who opened each; `/mail-approvals` and the send form asked for access alone. */
const SECTIONS: Readonly<Record<string, (has: Has) => boolean>> = {
  "/mail-tasks": (has) => has(ROLE.mailsRead),
  "/mail-approvals": (has) => has(ROLE.access),
  "/people": (has) => has(ROLE.mailsRead),
  "/reports": (has) => has(ROLE.mailsRead),
  "/templates": readsTemplates,
  "/mailing-lists": readsLists,
  "/suppressions": readsSuppressions,
};

type Question = readonly [screen: string, before: (has: Has) => unknown, now: (access: Access) => unknown];

const QUESTIONS: readonly Question[] = [
  ...Object.entries(SECTIONS).flatMap(([path, before]): Question[] => [
    [`${path} opens`, before, (access) => mayOpen(access, requiredPermission(path))],
    [`${path}'s record opens`, before, (access) => mayOpen(access, requiredPermission(`${path}/show/1`))],
  ]),
  ["the send form opens", (has) => has(ROLE.access), (access) => mayOpen(access, requiredPermission("/mail-tasks/create"))],
  ["composing a send", (has) => has(ROLE.templatesRead), (access) => mayOpen(access, "approval.submit")],
  ["writing a template", (has) => has(ROLE.templatesWrite), (access) => mayOpen(access, "template.write")],
  ["writing a list", (has) => has(ROLE.listsWrite), (access) => mayOpen(access, "list.write")],
  ["the home screen", (has) => (has(ROLE.mailsRead) ? "summary" : has(ROLE.templatesRead) ? "composer" : "none"), ({ can }) => homeView(can)],
  [
    "the send form offers",
    (has) => {
      const [templates, write] = [has(ROLE.templatesRead), has(ROLE.mailsWrite)];
      const list = templates && has(ROLE.listsRead);
      return [templates, list, list && write, templates && (write || has(ROLE.mailsSend)), templates && write, has(ROLE.mailsRead)];
    },
    ({ can }) => {
      const { people, list, send, detail } = sendAccess(can);
      return [people, list, send.list, send.people, send.form, detail];
    },
  ],
  ["starting a send from a list", (has) => has(ROLE.templatesRead) && has(ROLE.listsRead), ({ can }) => listActions(LIST, can).compose],
  ["changing a list", (has) => has(ROLE.listsWrite), ({ can }) => listActions(LIST, can).change],
  ["archiving a template", (has) => has(ROLE.templatesWrite), ({ can }) => templateActions(TEMPLATE, can).archive],
  ["a News send", (has) => [has(ROLE.mailsWrite), direct(has)], ({ can }) => [newsAccess(can).prepare, newsAccess(can).send]],
  ["pausing one's own send", (has) => has(ROLE.mailsWrite), ({ can }) => sendControls(SEND, { can, sub: ME }).length > 0],
  ["pausing another's send", direct, ({ can }) => sendControls(SEND, { can, sub: "other" }).length > 0],
  ["retrying one's own send", (has) => has(ROLE.mailsApprove) || has(ROLE.mailsWrite), ({ can }) => mayRetry(SEND, { can, sub: ME })],
  ["retrying another's send", (has) => has(ROLE.mailsApprove) || direct(has), ({ can }) => mayRetry(SEND, { can, sub: "other" })],
  ["retrying what may have gone out", (has) => has(ROLE.mailsApprove), ({ can }) => offersUncertain(SEND, can)],
  ["a send's recipients in its report", (has) => has(ROLE.mailsRead), ({ can }) => mayReadTrackingRecipients(can, "other", SEND)],
  ["who opened a send's content", (has) => has(ROLE.auditRead), ({ can }) => readsContentViews(can)],
  ["who downloaded a CSV file", (has) => has(ROLE.auditRead), ({ can }) => readsCsvDownloads(can)],
  ["who sent a test mail", (has) => has(ROLE.auditRead), ({ can }) => readsTestMails(can)],
  ["the sends beside a request or an address", (has) => has(ROLE.mailsRead), ({ can }) => can["send.read"]],
  ["a request's template", (has) => has(ROLE.templatesRead), ({ can }) => can["approval.submit"]],
  ["a template's name as a link", readsTemplates, ({ can }) => can["template.read"]],
  ["a list's name as a link", readsLists, ({ can }) => can["list.read"]],
  ["deciding a request", (has) => has(ROLE.mailsApprove), ({ can }) => approvalViewer(can, { sub: ME }).approver],
  ["bounces", (has) => has(ROLE.suppressionsManage) || has(ROLE.mailsRead), ({ can }) => can["suppression.read_bounces"]],
  ["removing a bounce", (has) => has(ROLE.suppressionsManage), ({ can }) => can["suppression.remove"]],
  ["reversals", (has) => has(ROLE.unsubscribesReactivate) || has(ROLE.mailsRead), ({ can }) => can["suppression.read_reactivations"]],
  ["reversing an unsubscribe", (has) => has(ROLE.unsubscribesReactivate), ({ can }) => can["suppression.reactivate"]],
  // Asked for lists:read alone; SkyNotify gives the lists to one who reads the sends as well (DK), and now so does this
  ["a Team's name on a request", readsLists, ({ can }) => readsTeams(can)],
];

const ROLES: readonly Role[] = Object.values(ROLE);

/** Every set of the roles, as tokens carry them. */
function* roleSets(): Generator<Role[]> {
  for (let bits = 0; bits < 1 << ROLES.length; bits += 1) yield ROLES.filter((_, at) => bits & (1 << at));
}

const hasIn = (roles: readonly Role[]): Has => (role) => roles.includes(ROLE.access) && roles.includes(role);

/** The questions a set of roles answers differently now. */
function changed(roles: readonly Role[], teamSeat: boolean): string[] {
  const access = accessOf(roles, { teamSeat });
  const has = hasIn(roles);
  return QUESTIONS.filter(([, before, now]) => JSON.stringify(before(has)) !== JSON.stringify(now(access))).map(([screen]) => screen);
}

describe("the permissions against the roles the screens asked for", () => {
  it("open and offer the same for every set of roles", () => {
    for (const roles of roleSets()) {
      for (const teamSeat of [false, true]) assert.deepEqual(changed(roles, teamSeat), [], `${roles.join(" ")}${teamSeat ? " with the team seat" : ""}`);
    }
  });

  it("give the same menu, top bar button and own requests", () => {
    for (const roles of roleSets()) {
      const has = hasIn(roles);
      const access = accessOf(roles);
      const sections = Object.keys(SECTIONS).filter((path) => SECTIONS[path](has));
      assert.deepEqual(visibleNavigation(access).map(({ href }) => href), has(ROLE.mailsRead) ? ["/", ...sections] : sections, roles.join(" "));
      const compose = has(ROLE.templatesRead) ? "Yeni gönderim" : has(ROLE.mailsWrite) ? "Haberden gönder" : undefined;
      assert.equal(composeAction(access)?.label, compose, roles.join(" "));
      assert.equal(seesOwnRequestsOnly(access.can), !has(ROLE.mailsApprove) && !has(ROLE.mailsRead), roles.join(" "));
    }
  });
});

describe("one who only decides requests", () => {
  const approver = accessOf([ROLE.access, ROLE.mailsApprove]);
  const listReader = accessOf([ROLE.access, ROLE.mailsApprove, ROLE.listsRead]);

  it("opens the requests and nothing else, and reads no Team's name", () => {
    assert.deepEqual(visibleNavigation(approver).map(({ href }) => href), ["/mail-approvals"]);
    assert.equal(readsTeams(approver.can), false);
  });

  it("reads the lists and the Teams' names with lists:read, and still submits nothing", () => {
    assert.deepEqual(visibleNavigation(listReader).map(({ href }) => href), ["/mail-approvals", "/mailing-lists"]);
    assert.equal(readsTeams(listReader.can), true);
    assert.equal(listReader.can["approval.submit_to_list"], false);
  });
});
