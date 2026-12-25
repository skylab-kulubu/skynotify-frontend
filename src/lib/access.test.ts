/**
 * Who sees what. The API enforces the same roles on every route
 * (skynotify-backend `main.go`), so the panel's job is only to not offer a
 * screen that would answer 403.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as access from "./access";
import { NAVIGATION, TEAM_SEAT_COMPOSE_LABEL, activeNavHref, navigationSections, sectionLabel, teamSeatAllows } from "./access";
import { ROLE, accessOf, hasAccess, rolesFor } from "./roles";

// The viewers here are written as the roles their token carries: what each of them sees, through accessOf.
type Seat = { teamSeat?: boolean };
type Roles = readonly string[];
const visibleNavigation = (roles: Roles, seat?: Seat) => access.visibleNavigation(accessOf(roles, seat));
const composeAction = (roles: Roles, seat?: Seat) => access.composeAction(accessOf(roles, seat));
const approvalsLabel = (roles: Roles) => access.approvalsLabel(accessOf(roles).can);
const seesOwnRequestsOnly = (roles: Roles) => access.seesOwnRequestsOnly(accessOf(roles).can);
const homeView = (roles: Roles) => access.homeView(accessOf(roles).can);
const homeScreen = (roles: Roles, state: { confirmed: boolean }) => access.homeScreen(accessOf(roles).can, state);
/** The roles any one of which opens the page at `path`; none for a page that needs only access. */
const requiredRolesFor = (path: string) => rolesFor(access.requiredPermission(path));
const opens = (roles: Roles, path: string) => access.mayOpen(accessOf(roles), access.requiredPermission(path));

const hrefs = (roles: string[]) => visibleNavigation(roles).map((item) => item.href);
const labels = (roles: string[]) => visibleNavigation(roles).map((item) => item.label);
const EVERY_ROLE = Object.values(ROLE);

/**
 * The people as Keycloak maps them (e-skylab-keycloak
 * reconcile-account-center.sh, role-groups.json), as the browser tests'
 * profiles have them (tests/e2e/fixtures/session.ts).
 */
const PEOPLE = {
  yk: [
    ROLE.access, ROLE.templatesRead, ROLE.listsRead, ROLE.mailsRead, ROLE.mailsWrite, ROLE.mailsSend, ROLE.mailsApprove,
    "skynotify:system-mails:read", ROLE.suppressionsManage, ROLE.unsubscribesReactivate,
  ],
  admin: [
    ROLE.access, ROLE.templatesRead, ROLE.listsRead, ROLE.mailsRead, ROLE.mailsWrite, ROLE.mailsSend,
    "skynotify:system-mails:read", ROLE.suppressionsManage, ROLE.unsubscribesReactivate,
  ],
  dk: [ROLE.access, ROLE.mailsRead, "skynotify:system-mails:read", ROLE.auditRead],
  leader: [ROLE.access, ROLE.templatesRead],
  approverOnly: [ROLE.access, ROLE.mailsApprove],
  mailsReader: [ROLE.access, ROLE.mailsRead],
  newsWriter: [ROLE.access, ROLE.mailsWrite],
  bounceKeeper: [ROLE.access, ROLE.suppressionsManage],
  accessOnly: [ROLE.access],
} as const satisfies Record<string, readonly string[]>;

describe("the menu", () => {
  // Anyone who can use Notify may submit a send for approval, and sees their
  // own requests (ticket 20).
  it("shows only their own requests to someone with access and no read roles", () => {
    assert.deepEqual(hrefs(["skynotify:access"]), ["/mail-approvals"]);
  });

  it("adds each section for its read role", () => {
    assert.deepEqual(hrefs(["skynotify:access", "skynotify:templates:read"]), ["/mail-approvals", "/templates"]);
    assert.deepEqual(hrefs(["skynotify:access", "skynotify:lists:read"]), ["/mail-approvals", "/mailing-lists"]);
    // Who reads the sends reads Yönetim too, and changes nothing there (DK; skynotify-backend #188).
    assert.deepEqual(hrefs(["skynotify:access", "skynotify:mails:read"]), [
      "/",
      "/mail-tasks",
      "/mail-approvals",
      "/people",
      "/reports",
      "/templates",
      "/mailing-lists",
      "/suppressions",
    ]);
  });

  // The day's work on top, then Yönetim. Yeni gönderim is the top bar's (spec §6).
  it("shows every section to someone with every role, in a fixed order, Yönetim last, without Yeni gönderim", () => {
    const items = visibleNavigation(EVERY_ROLE);
    assert.deepEqual(
      items.map((item) => item.href),
      ["/", "/mail-tasks", "/mail-approvals", "/people", "/reports", "/templates", "/mailing-lists", "/suppressions"],
    );
    const { main, admin } = navigationSections(items);
    assert.deepEqual(main.map((item) => item.label), ["Özet", "Gönderimler", "Onaylar", "Kişi geçmişi", "Raporlar"]);
    assert.deepEqual(admin.map((item) => item.label), ["Şablonlar", "Listeler", "Engellenen adresler"]);
  });

  // The menu of each person Keycloak knows (spec §6, §7, S1a and S1b).
  it("gives YK and ADMIN every section, and DK the same to read", () => {
    const all = ["Özet", "Gönderimler", "Onaylar", "Kişi geçmişi", "Raporlar", "Şablonlar", "Listeler", "Engellenen adresler"];
    assert.deepEqual(labels([...PEOPLE.yk]), all);
    assert.deepEqual(labels([...PEOPLE.admin]), all);
    assert.deepEqual(labels([...PEOPLE.dk]), all);
    assert.deepEqual(navigationSections(visibleNavigation([...PEOPLE.dk])).admin.map((item) => item.label), ["Şablonlar", "Listeler", "Engellenen adresler"]);
  });

  // A team leader (LIDERLER, KOORDINATORLER, ALGOLAB) reads the templates they send from (S1a).
  it("gives a team leader Onaya sunduklarım and Şablonlar", () => {
    assert.deepEqual(labels([...PEOPLE.leader]), ["Onaya sunduklarım", "Şablonlar"]);
    assert.deepEqual(labels([ROLE.access, ROLE.templatesRead, ROLE.mailsSend]), ["Onaya sunduklarım", "Şablonlar"]);
    assert.deepEqual(navigationSections(visibleNavigation([...PEOPLE.leader])).main.map((item) => item.label), ["Onaya sunduklarım"]);
  });

  it("gives an approver who holds nothing else Onaylar alone", () => {
    assert.deepEqual(labels([...PEOPLE.approverOnly]), ["Onaylar"]);
  });

  it("has no Yönetim section for one who may read none of it", () => {
    assert.deepEqual(navigationSections(visibleNavigation([ROLE.access, ROLE.mailsApprove, ROLE.mailsWrite, ROLE.mailsSend])).admin, []);
  });

  // Spec §6: "açabildiğin her bölüm menüdedir, açamadığın hiçbiri değildir".
  it("lists every section the viewer may open, and none they may not, for each person", () => {
    for (const [who, roles] of Object.entries(PEOPLE)) {
      const menu = hrefs([...roles]);
      for (const item of NAVIGATION) {
        if (item.topBar || item.href === "/") continue;
        assert.equal(menu.includes(item.href), opens(roles, item.href), `${who} ${item.href}`);
      }
    }
  });

  it("lists Özet for one who reads the sends; anyone else's home screen leads on", () => {
    assert.ok(!hrefs([ROLE.access, ROLE.templatesRead, ROLE.listsRead]).includes("/"));
    assert.ok(hrefs([ROLE.access, ROLE.mailsRead]).includes("/"));
  });

  it("names the mail approvals Onaylar for one who decides them or reads the sends", () => {
    assert.equal(approvalsLabel([ROLE.access, ROLE.mailsApprove]), "Onaylar");
    assert.equal(approvalsLabel([ROLE.access, ROLE.mailsRead]), "Onaylar");
    assert.equal(approvalsLabel([ROLE.access, ROLE.templatesRead]), "Onaya sunduklarım");
    assert.equal(seesOwnRequestsOnly([ROLE.access, ROLE.templatesRead, ROLE.listsRead]), true);
    assert.equal(seesOwnRequestsOnly([ROLE.access, ROLE.mailsRead]), false);
  });

  it("does not count a write role as permission to read the list", () => {
    assert.deepEqual(hrefs(["skynotify:access", "skynotify:mails:write", "skynotify:mails:send"]), ["/mail-approvals"]);
  });

  it("is empty without skynotify:access, whatever else the token carries", () => {
    assert.deepEqual(hrefs(["skynotify:templates:read", "skynotify:lists:read"]), []);
    assert.equal(hasAccess(["skynotify:templates:read"]), false);
    assert.equal(hasAccess(["skynotify:access"]), true);
  });

  it("labels the sections in Turkish", () => {
    assert.deepEqual(
      visibleNavigation([
        "skynotify:access",
        "skynotify:templates:read",
        "skynotify:lists:read",
        "skynotify:mails:read",
      ]).map((item) => item.label),
      ["Özet", "Gönderimler", "Onaylar", "Kişi geçmişi", "Raporlar", "Şablonlar", "Listeler", "Engellenen adresler"],
    );
    assert.equal(sectionLabel("/"), "Özet");
    assert.equal(sectionLabel("/mail-tasks/create"), "Yeni gönderim");
    assert.equal(sectionLabel("/templates"), "Şablonlar");
    assert.equal(sectionLabel("/mailing-lists"), "Listeler");
    assert.equal(sectionLabel("/mail-approvals"), "Onaylar");
    assert.equal(sectionLabel("/suppressions"), "Engellenen adresler");
    assert.equal(sectionLabel("/people"), "Kişi geçmişi");
    assert.equal(sectionLabel("/reports"), "Raporlar");
  });

  // Raporlar compares every send: GET /mail_tasks/report asks for the same role as the list.
  it("shows Raporlar only to one who reads the sends", () => {
    assert.ok(hrefs([ROLE.access, ROLE.mailsRead]).includes("/reports"));
    assert.ok(!hrefs([ROLE.access, ROLE.templatesRead, ROLE.mailsSend, ROLE.mailsApprove]).includes("/reports"));
    assert.ok(!visibleNavigation([], { teamSeat: true }).some((item) => item.href === "/reports"));
    assert.deepEqual(requiredRolesFor("/reports"), [ROLE.mailsRead]);
  });

  // Kişi geçmişi reads every mail to an address: whoever reads the sends, nobody else.
  it("shows Kişi geçmişi only to one who reads the sends", () => {
    assert.ok(hrefs([ROLE.access, ROLE.mailsRead]).includes("/people"));
    assert.ok(!hrefs([ROLE.access, ROLE.templatesRead, ROLE.templatesWrite, ROLE.listsRead, ROLE.mailsSend, ROLE.mailsApprove]).includes("/people"));
    assert.ok(!hrefs([ROLE.mailsRead]).includes("/people"));
    assert.ok(!visibleNavigation([], { teamSeat: true }).some((item) => item.href === "/people"));
    assert.deepEqual(requiredRolesFor("/people"), [ROLE.mailsRead]);
  });

  // GET /suppressions takes either write role, and mails:read since #188 (skynotify-backend main.go).
  it("shows the suppression list to one who may remove a bounce or reverse an unsubscribe, or reads the sends", () => {
    assert.ok(hrefs(["skynotify:access", "skynotify:mails:read"]).includes("/suppressions"));
    assert.ok(!hrefs(["skynotify:access", "skynotify:templates:read", "skynotify:mails:write"]).includes("/suppressions"));
    assert.ok(hrefs(["skynotify:access", "skynotify:unsubscribes:reactivate"]).includes("/suppressions"));
    assert.ok(hrefs(["skynotify:access", "skynotify:suppressions:manage"]).includes("/suppressions"));
    assert.ok(!hrefs(["skynotify:suppressions:manage"]).includes("/suppressions"));
    assert.deepEqual(requiredRolesFor("/suppressions"), ["skynotify:suppressions:manage", "skynotify:unsubscribes:reactivate", "skynotify:mails:read"]);
  });
});

// Spec §6: Yeni gönderim is the top bar's button, where SkyMail has Yeni posta.
describe("the top bar's Yeni gönderim", () => {
  it("is offered to whoever may compose a send, templates:read", () => {
    const send = { href: "/mail-tasks/create", label: "Yeni gönderim" };
    assert.deepEqual(composeAction([...PEOPLE.yk]), send);
    assert.deepEqual(composeAction([...PEOPLE.admin]), send);
    assert.deepEqual(composeAction([...PEOPLE.leader]), send);
    assert.deepEqual(composeAction([ROLE.access, ROLE.templatesRead, ROLE.templatesWrite]), send);
  });

  // /ROLLER/SKYNOTIFY-MAILS-WRITE without TEMPLATES-READ prepares News sends and composes nothing (spec §6).
  it("is Haberden gönder to one who may prepare a News send and not compose one", () => {
    const news = { href: "/mail-tasks/create?source=news", label: "Haberden gönder" };
    assert.deepEqual(composeAction([...PEOPLE.newsWriter]), news);
    assert.deepEqual(composeAction([ROLE.access, ROLE.mailsWrite, ROLE.mailsRead]), news);
  });

  it("is not offered to DK, a reader of the sends, an approver alone, or one who keeps the blocked addresses", () => {
    for (const roles of [PEOPLE.dk, PEOPLE.mailsReader, PEOPLE.approverOnly, PEOPLE.bounceKeeper, PEOPLE.accessOnly]) {
      assert.equal(composeAction([...roles]), null, roles.join(" "));
    }
    assert.equal(composeAction([ROLE.templatesRead]), null);
  });

  it("is Ekibime gönder to the team seat, whatever role their token carries", () => {
    assert.deepEqual(composeAction([], { teamSeat: true }), { href: "/mail-tasks/create", label: TEAM_SEAT_COMPOSE_LABEL });
    assert.deepEqual(composeAction([ROLE.mailsApprove], { teamSeat: true }), { href: "/mail-tasks/create", label: "Ekibime gönder" });
    assert.equal(composeAction([]), null);
  });
});

describe("a page opened by its address", () => {
  // Any one of the roles opens it.
  it("needs the read role of the section it belongs to", () => {
    assert.deepEqual(requiredRolesFor("/templates"), ["skynotify:templates:read", "skynotify:mails:read"]);
    assert.deepEqual(requiredRolesFor("/templates/edit/123"), ["skynotify:templates:read", "skynotify:mails:read"]);
    assert.deepEqual(requiredRolesFor("/mailing-lists/show/abc"), ["skynotify:lists:read", "skynotify:mails:read"]);
    assert.deepEqual(requiredRolesFor("/mail-tasks/show/abc"), ["skynotify:mails:read"]);
    assert.deepEqual(requiredRolesFor("/mail-tasks"), ["skynotify:mails:read"]);
    // Posta takibi (spec §8.3b) sits under the send, with its role.
    assert.deepEqual(requiredRolesFor("/mail-tasks/show/abc/recipients/1"), ["skynotify:mails:read"]);
  });

  // DK reads Yönetim by its address too, and none of its write pages answer (each wraps its own RoleGate).
  it("opens the templates, the lists and the blocked addresses to DK, and the sends to no team leader", () => {
    for (const path of ["/templates", "/templates/show/1", "/templates/history/1", "/mailing-lists", "/mailing-lists/show/1", "/suppressions"]) {
      assert.ok(opens(PEOPLE.dk, path), path);
    }
    for (const path of ["/mail-tasks", "/mail-tasks/show/1", "/people", "/reports", "/mailing-lists", "/suppressions"]) {
      assert.ok(!opens(PEOPLE.leader, path), path);
    }
    assert.ok(opens(PEOPLE.leader, "/templates/show/1"));
  });

  // The send form submits for approval what the viewer may not send
  // (ticket 20): it asks for templates:read itself, to offer a template.
  it("needs only access on the send form, not the send list's read role or a send role", () => {
    assert.deepEqual(requiredRolesFor("/mail-tasks/create"), []);
  });

  it("needs only access on the mail approvals: the API shows each viewer what they may see", () => {
    assert.deepEqual(requiredRolesFor("/mail-approvals"), []);
    assert.deepEqual(requiredRolesFor("/mail-approvals/show/abc"), []);
    assert.deepEqual(requiredRolesFor("/mail-approvals/edit/abc"), []);
  });

  it("needs nothing beyond access on the home screen or an unknown address", () => {
    assert.deepEqual(requiredRolesFor("/"), []);
    assert.deepEqual(requiredRolesFor("/templatesx"), []);
  });
});

describe("the menu's current section", () => {
  const all = visibleNavigation([ROLE.access, ROLE.templatesRead, ROLE.templatesWrite, ROLE.listsRead, ROLE.mailsRead]);

  it("is the most specific section the address sits under", () => {
    assert.equal(activeNavHref("/mail-tasks", all), "/mail-tasks");
    assert.equal(activeNavHref("/mail-tasks/show/abc/recipients/1", all), "/mail-tasks");
    assert.equal(activeNavHref("/mail-tasks/show/abc", all), "/mail-tasks");
    assert.equal(activeNavHref("/templates/edit/1", all), "/templates");
  });

  // The send form is the top bar's: it lights no menu item, Gönderimler neither.
  it("is none on the send form", () => {
    assert.equal(activeNavHref("/mail-tasks/create", all), null);
    assert.equal(activeNavHref("/mail-tasks/create", visibleNavigation([...PEOPLE.leader])), null);
  });

  it("is the home screen only at its own address, and none for an unknown one", () => {
    assert.equal(activeNavHref("/", all), "/");
    assert.equal(activeNavHref("/nowhere", all), null);
    assert.equal(activeNavHref("/mail-tasksx", all), null);
  });
});

describe("the home screen", () => {
  it("shows the send summary to one who reads the send list", () => {
    assert.equal(homeView([ROLE.access, ROLE.mailsRead]), "summary");
    assert.equal(homeView([ROLE.access, ROLE.mailsRead, ROLE.templatesRead]), "summary");
  });

  // A team leader (access + templates:read) composes and submits for
  // approval: their home leads there and lists their own requests.
  it("leads one who may compose but not read the send list to a new send and their own requests", () => {
    assert.equal(homeView([ROLE.access, ROLE.templatesRead]), "composer");
    assert.equal(homeView([ROLE.access, ROLE.templatesRead, ROLE.mailsSend]), "composer");
  });

  it("says there is nothing to do only to one who can neither read the sends nor compose", () => {
    assert.equal(homeView([ROLE.access]), "none");
    assert.equal(homeView([ROLE.access, ROLE.listsRead]), "none");
  });
});

describe("the home screen once the token is checked", () => {
  // Before the lock, the token is refreshed once: a role granted after it was
  // issued opens the screen it gives instead.
  it("waits for the check before saying there is nothing to do", () => {
    assert.equal(homeScreen([ROLE.access], { confirmed: false }), "checking");
    assert.equal(homeScreen([ROLE.access], { confirmed: true }), "locked");
  });

  it("shows what a refreshed token opens", () => {
    assert.equal(homeScreen([ROLE.access, ROLE.templatesRead], { confirmed: true }), "composer");
    assert.equal(homeScreen([ROLE.access, ROLE.mailsRead], { confirmed: true }), "summary");
  });

  it("needs no check for one who can read the sends or compose", () => {
    assert.equal(homeScreen([ROLE.access, ROLE.mailsRead], { confirmed: false }), "summary");
    assert.equal(homeScreen([ROLE.access, ROLE.templatesRead], { confirmed: false }), "composer");
  });

  // An approver with nothing else decides requests: the lock leads there.
  it("locks an approver who can do nothing else with a way to the mail approvals", () => {
    assert.equal(homeScreen([ROLE.access, ROLE.mailsApprove], { confirmed: true }), "lockedApprover");
  });
});

describe("an approver", () => {
  const decides = (roles: Roles) => accessOf(roles).can["approval.decide"];

  it("holds skynotify:mails:approve, apart from sending, with access", () => {
    assert.equal(ROLE.mailsApprove, "skynotify:mails:approve");
    assert.equal(decides([ROLE.access, ROLE.mailsApprove]), true);
    assert.equal(decides([ROLE.access, ROLE.mailsWrite, ROLE.mailsSend]), false);
    assert.equal(decides([ROLE.mailsApprove]), false);
  });
});

describe("a page that needs a permission", () => {
  it("opens to one who has it, with access", () => {
    const { mayOpen } = access;
    assert.equal(mayOpen(accessOf([ROLE.access, ROLE.mailsSend]), "send.to_people"), true);
    assert.equal(mayOpen(accessOf([ROLE.access, ROLE.mailsRead]), "send.to_people"), false);
    assert.equal(mayOpen(accessOf([ROLE.mailsSend]), "send.to_people"), false);
    assert.equal(mayOpen(accessOf([ROLE.access]), null), true);
    assert.equal(mayOpen(accessOf([]), null), false);
  });
});

// A Leader without skynotify:access (ekip-postasi 06): SkyNotify's team chain
// answers them only for Team mail, the free announcement and their requests.
describe("the team seat", () => {
  it("shows their own requests, whatever other Notify role the token carries; the send form is in the top bar", () => {
    const seat = (roles: string[]) => visibleNavigation(roles, { teamSeat: true }).map((item) => [item.href, item.label]);
    const expected = [["/mail-approvals", "Onaya sunduklarım"]];
    assert.deepEqual(seat([]), expected);
    assert.deepEqual(seat([ROLE.mailsApprove, ROLE.listsRead]), expected);
    assert.deepEqual(visibleNavigation([ROLE.mailsApprove]), []);
  });

  it("keeps a viewer with access on their roles' menu", () => {
    assert.deepEqual(
      visibleNavigation([ROLE.access], { teamSeat: true }).map((item) => item.href),
      ["/mail-approvals"],
    );
  });

  it("opens only those pages", () => {
    for (const path of ["/", "/mail-tasks/create", "/mail-approvals", "/mail-approvals/show/1", "/mail-approvals/edit/1"]) assert.ok(teamSeatAllows(path), path);
    for (const path of ["/templates", "/mail-tasks", "/mail-tasks/show/1", "/mailing-lists", "/suppressions"]) assert.ok(!teamSeatAllows(path), path);
  });
});

// The rewrite's reading helpers (#248): a list's or a template's name is a link for one who reads it.
describe("who reads what a send is made of", () => {
  const dk = [ROLE.access, ROLE.mailsRead, "skynotify:system-mails:read", ROLE.auditRead];
  const readsTemplates = (roles: Roles) => accessOf(roles).can["template.read"];
  const readsLists = (roles: Roles) => accessOf(roles).can["list.read"];

  it("lets one who reads the sends (DK) read the templates and the lists", () => {
    assert.equal(readsTemplates(dk), true);
    assert.equal(readsLists(dk), true);
  });

  it("lets each reading role read its own part only", () => {
    assert.equal(readsTemplates([ROLE.access, ROLE.templatesRead]), true);
    assert.equal(readsLists([ROLE.access, ROLE.templatesRead]), false);
    assert.equal(readsLists([ROLE.access, ROLE.listsRead]), true);
    assert.equal(readsTemplates([ROLE.access, ROLE.listsRead]), false);
  });

  it("gives an approver without mails:read none of them", () => {
    assert.equal(readsTemplates([ROLE.access, ROLE.mailsApprove]), false);
    assert.equal(readsLists([ROLE.access, ROLE.mailsApprove]), false);
  });

  it("needs skynotify:access, as every role does", () => {
    assert.equal(readsTemplates([ROLE.mailsRead]), false);
    assert.equal(readsLists([ROLE.mailsRead]), false);
  });
});
