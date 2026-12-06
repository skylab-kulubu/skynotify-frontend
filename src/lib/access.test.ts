/**
 * Who sees what. The API enforces the same roles on every route
 * (skynotify-backend `main.go`), so the panel's job is only to not offer a
 * screen that would answer 403.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ROLE,
  activeNavHref,
  approvalsLabel,
  hasAccess,
  hasAnyRole,
  homeScreen,
  homeView,
  isApprover,
  navigationSections,
  readsLists,
  readsSuppressions,
  readsTemplates,
  requiredRolesFor,
  sectionLabel,
  seesOwnRequestsOnly,
  teamSeatAllows,
  visibleNavigation,
} from "./access";

const hrefs = (roles: string[]) => visibleNavigation(roles).map((item) => item.href);
const labels = (roles: string[]) => visibleNavigation(roles).map((item) => item.label);
const EVERY_ROLE = Object.values(ROLE);

describe("the menu", () => {
  // Anyone who can use Notify may submit a send for approval, and sees their
  // own requests (ticket 20).
  it("shows only their own requests to someone with access and no read roles", () => {
    assert.deepEqual(hrefs(["skynotify:access"]), ["/mail-approvals"]);
  });

  it("adds each section for its read role", () => {
    assert.deepEqual(hrefs(["skynotify:access", "skynotify:templates:read"]), ["/mail-tasks/create", "/mail-approvals"]);
    assert.deepEqual(hrefs(["skynotify:access", "skynotify:lists:read"]), ["/mail-approvals", "/mailing-lists"]);
    assert.deepEqual(hrefs(["skynotify:access", "skynotify:mails:read"]), ["/", "/mail-tasks", "/mail-approvals", "/people"]);
  });

  // Fatih, Yusuf 2026-12-01: the day's work on top, then Yönetim.
  it("shows every section to someone with every role, in a fixed order, Yönetim last", () => {
    const items = visibleNavigation(EVERY_ROLE);
    assert.deepEqual(
      items.map((item) => item.href),
      ["/", "/mail-tasks/create", "/mail-tasks", "/mail-approvals", "/people", "/templates", "/mailing-lists", "/suppressions"],
    );
    const { main, admin } = navigationSections(items);
    assert.deepEqual(main.map((item) => item.label), ["Özet", "Yeni gönderim", "Gönderimler", "Onaylar", "Kişi geçmişi"]);
    assert.deepEqual(admin.map((item) => item.label), ["Şablonlar", "Listeler", "Engellenen adresler"]);
  });

  it("has no Yönetim section for one who may change none of it", () => {
    const { admin } = navigationSections(visibleNavigation([ROLE.access, ROLE.templatesRead, ROLE.mailsRead, ROLE.mailsApprove]));
    assert.deepEqual(admin, []);
  });

  // A team leader (ALGOLAB today) picks a template in the send form; the
  // template list is for whoever writes them.
  it("lists Şablonlar for one who writes templates, while a reader still opens them by their address", () => {
    assert.ok(!hrefs([ROLE.access, ROLE.templatesRead]).includes("/templates"));
    assert.ok(hrefs([ROLE.access, ROLE.templatesRead, ROLE.templatesWrite]).includes("/templates"));
    assert.deepEqual(requiredRolesFor("/templates"), [ROLE.templatesRead]);
  });

  it("lists Özet for one who reads the sends", () => {
    assert.ok(!hrefs([ROLE.access, ROLE.templatesRead, ROLE.listsRead]).includes("/"));
    assert.ok(hrefs([ROLE.access, ROLE.mailsRead]).includes("/"));
  });

  // maket-07: a team leader's menu is a new send and their own requests.
  it("gives a team leader only Yeni gönderim and Onaya sunduklarım", () => {
    assert.deepEqual(labels([ROLE.access, ROLE.templatesRead]), ["Yeni gönderim", "Onaya sunduklarım"]);
    assert.deepEqual(labels([ROLE.access, ROLE.templatesRead, ROLE.mailsSend]), ["Yeni gönderim", "Onaya sunduklarım"]);
  });

  it("names the mail approvals Onaylar for one who decides them or reads the sends", () => {
    assert.equal(approvalsLabel([ROLE.access, ROLE.mailsApprove]), "Onaylar");
    assert.equal(approvalsLabel([ROLE.access, ROLE.mailsRead]), "Onaylar");
    assert.equal(approvalsLabel([ROLE.access, ROLE.templatesRead]), "Onaya sunduklarım");
    assert.equal(seesOwnRequestsOnly([ROLE.access, ROLE.templatesRead, ROLE.listsRead]), true);
    assert.equal(seesOwnRequestsOnly([ROLE.access, ROLE.mailsRead]), false);
  });

  // A team leader holds access and templates:read only (ALGOLAB today): the
  // menu itself leads to the send form, not only the mail approvals' button.
  it("offers the send form to whoever may compose one, templates:read", () => {
    assert.ok(hrefs(["skynotify:access", "skynotify:templates:read"]).includes("/mail-tasks/create"));
    assert.ok(!hrefs(["skynotify:access"]).includes("/mail-tasks/create"));
    assert.ok(!hrefs(["skynotify:access", "skynotify:mails:write"]).includes("/mail-tasks/create"));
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
      ["Özet", "Yeni gönderim", "Gönderimler", "Onaylar", "Kişi geçmişi", "Listeler"],
    );
    assert.equal(sectionLabel("/"), "Özet");
    assert.equal(sectionLabel("/templates"), "Şablonlar");
    assert.equal(sectionLabel("/mailing-lists"), "Listeler");
    assert.equal(sectionLabel("/mail-approvals"), "Onaylar");
    assert.equal(sectionLabel("/suppressions"), "Engellenen adresler");
    assert.equal(sectionLabel("/people"), "Kişi geçmişi");
  });

  // Kişi geçmişi reads every mail to an address: whoever reads the sends, nobody else.
  it("shows Kişi geçmişi only to one who reads the sends", () => {
    assert.ok(hrefs([ROLE.access, ROLE.mailsRead]).includes("/people"));
    assert.ok(!hrefs([ROLE.access, ROLE.templatesRead, ROLE.templatesWrite, ROLE.listsRead, ROLE.mailsSend, ROLE.mailsApprove]).includes("/people"));
    assert.ok(!hrefs([ROLE.mailsRead]).includes("/people"));
    assert.ok(!visibleNavigation([], { teamSeat: true }).some((item) => item.href === "/people"));
    assert.deepEqual(requiredRolesFor("/people"), [ROLE.mailsRead]);
  });

  // GET /suppressions takes either role (skynotify-backend main.go).
  it("shows the suppression list to one who may remove a bounce or reverse an unsubscribe", () => {
    assert.ok(!hrefs(["skynotify:access", "skynotify:mails:read"]).includes("/suppressions"));
    assert.ok(hrefs(["skynotify:access", "skynotify:unsubscribes:reactivate"]).includes("/suppressions"));
    assert.ok(hrefs(["skynotify:access", "skynotify:suppressions:manage"]).includes("/suppressions"));
    assert.ok(!hrefs(["skynotify:suppressions:manage"]).includes("/suppressions"));
    assert.deepEqual(requiredRolesFor("/suppressions"), ["skynotify:suppressions:manage", "skynotify:unsubscribes:reactivate"]);
  });
});

describe("a page opened by its address", () => {
  // Any one of the roles opens it.
  it("needs the read role of the section it belongs to", () => {
    assert.deepEqual(requiredRolesFor("/templates"), ["skynotify:templates:read"]);
    assert.deepEqual(requiredRolesFor("/templates/edit/123"), ["skynotify:templates:read"]);
    assert.deepEqual(requiredRolesFor("/mailing-lists/show/abc"), ["skynotify:lists:read"]);
    assert.deepEqual(requiredRolesFor("/mail-tasks/show/abc"), ["skynotify:mails:read"]);
    assert.deepEqual(requiredRolesFor("/mail-tasks"), ["skynotify:mails:read"]);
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
    assert.equal(activeNavHref("/mail-tasks/create", all), "/mail-tasks/create");
    assert.equal(activeNavHref("/mail-tasks", all), "/mail-tasks");
    assert.equal(activeNavHref("/mail-tasks/show/abc", all), "/mail-tasks");
    assert.equal(activeNavHref("/templates/edit/1", all), "/templates");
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
  it("holds skynotify:mails:approve, apart from sending, with access", () => {
    assert.equal(ROLE.mailsApprove, "skynotify:mails:approve");
    assert.equal(isApprover([ROLE.access, ROLE.mailsApprove]), true);
    assert.equal(isApprover([ROLE.access, ROLE.mailsWrite, ROLE.mailsSend]), false);
    assert.equal(isApprover([ROLE.mailsApprove]), false);
  });
});

describe("any of some roles", () => {
  it("is held when one is, with access", () => {
    assert.equal(hasAnyRole([ROLE.access, ROLE.mailsSend], [ROLE.mailsSend, ROLE.mailsWrite]), true);
    assert.equal(hasAnyRole([ROLE.access, ROLE.mailsRead], [ROLE.mailsSend, ROLE.mailsWrite]), false);
    assert.equal(hasAnyRole([ROLE.mailsSend], [ROLE.mailsSend]), false);
    assert.equal(hasAnyRole([ROLE.access], []), true);
  });
});

// A Leader without skynotify:access (ekip-postasi 06): SkyNotify's team chain
// answers them only for Team mail, the free announcement and their requests.
describe("the team seat", () => {
  it("shows the send form and their own requests, whatever other Notify role the token carries", () => {
    const seat = (roles: string[]) => visibleNavigation(roles, { teamSeat: true }).map((item) => [item.href, item.label]);
    const expected = [
      ["/mail-tasks/create", "Yeni gönderim"],
      ["/mail-approvals", "Onaya sunduklarım"],
    ];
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

  it("lets one who reads the sends (DK) read the templates, the lists and the blocked addresses", () => {
    assert.equal(readsTemplates(dk), true);
    assert.equal(readsLists(dk), true);
    assert.equal(readsSuppressions(dk), true);
  });

  it("lets each reading role read its own part only", () => {
    assert.equal(readsTemplates([ROLE.access, ROLE.templatesRead]), true);
    assert.equal(readsLists([ROLE.access, ROLE.templatesRead]), false);
    assert.equal(readsLists([ROLE.access, ROLE.listsRead]), true);
    assert.equal(readsTemplates([ROLE.access, ROLE.listsRead]), false);
    assert.equal(readsSuppressions([ROLE.access, ROLE.suppressionsManage]), true);
    assert.equal(readsSuppressions([ROLE.access, ROLE.unsubscribesReactivate]), true);
    assert.equal(readsSuppressions([ROLE.access, ROLE.templatesRead, ROLE.listsRead]), false);
  });

  it("gives an approver without mails:read none of them", () => {
    assert.equal(readsTemplates([ROLE.access, ROLE.mailsApprove]), false);
    assert.equal(readsLists([ROLE.access, ROLE.mailsApprove]), false);
    assert.equal(readsSuppressions([ROLE.access, ROLE.mailsApprove]), false);
  });

  it("needs skynotify:access, as every role does", () => {
    assert.equal(readsTemplates([ROLE.mailsRead]), false);
    assert.equal(readsLists([ROLE.mailsRead]), false);
    assert.equal(readsSuppressions([ROLE.suppressionsManage]), false);
  });
});
