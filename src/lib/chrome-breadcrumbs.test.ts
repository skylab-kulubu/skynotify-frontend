/**
 * The breadcrumb names every segment of the address, but only a segment that
 * is a page of its own may be a link. The address contract gives each section
 * a list, `create`, `edit/:id` and `show/:id` pages; `show` and `edit` alone,
 * or an id alone, are not pages.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { chromeCrumbs, shellCrumbs } from "./chrome-breadcrumbs";

const ID = "1a2b3c4d-0000-4000-8000-000000000001";
const crumbs = (path: string) => chromeCrumbs(path).map((c) => [c.label, c.href, c.isPage]);

describe("the breadcrumb", () => {
  it("is the home screen alone at the root", () => {
    assert.deepEqual(crumbs("/"), [["Özet", "/", true]]);
  });

  it("links a section and its create page", () => {
    assert.deepEqual(crumbs("/mailing-lists/create"), [
      ["Listeler", "/mailing-lists", true],
      ["Yeni", "/mailing-lists/create", true],
    ]);
  });

  it("does not link the show or edit segment of a record's address", () => {
    assert.deepEqual(crumbs(`/mailing-lists/show/${ID}`), [
      ["Listeler", "/mailing-lists", true],
      ["Detay", "/mailing-lists/show", false],
      ["Kayıt", `/mailing-lists/show/${ID}`, true],
    ]);
    assert.deepEqual(crumbs(`/mail-tasks/show/${ID}`)[1], ["Detay", "/mail-tasks/show", false]);
    assert.deepEqual(crumbs(`/templates/edit/${ID}`)[1], ["Düzenle", "/templates/edit", false]);
  });

  it("names a template's version history, and links only the page itself", () => {
    assert.deepEqual(crumbs(`/templates/history/${ID}`), [
      ["Şablonlar", "/templates", true],
      ["Sürüm geçmişi", "/templates/history", false],
      ["Kayıt", `/templates/history/${ID}`, true],
    ]);
  });

  // Only a template has a version history.
  it("has no history page under another section", () => {
    assert.deepEqual(crumbs(`/mailing-lists/history/${ID}`)[2], ["Kayıt", `/mailing-lists/history/${ID}`, false]);
    assert.deepEqual(crumbs(`/mail-tasks/history/${ID}`)[2], ["Kayıt", `/mail-tasks/history/${ID}`, false]);
  });

  it("does not link a segment outside the address contract", () => {
    assert.deepEqual(crumbs("/nope/missing"), [
      ["Nope", "/nope", false],
      ["Missing", "/nope/missing", false],
    ]);
    assert.deepEqual(crumbs(`/mailing-lists/${ID}`)[1], ["Kayıt", `/mailing-lists/${ID}`, false]);
  });
});

describe("the trail in the shell header", () => {
  const trail = (path: string) => shellCrumbs(path).map((c) => [c.label, c.href]);

  it("links only pages, and names a record's page after what it shows", () => {
    assert.deepEqual(trail(`/mailing-lists/show/${ID}`), [
      ["Listeler", "/mailing-lists"],
      ["Detay", `/mailing-lists/show/${ID}`],
    ]);
    assert.deepEqual(trail(`/templates/edit/${ID}`), [
      ["Şablonlar", "/templates"],
      ["Düzenle", `/templates/edit/${ID}`],
    ]);
    assert.deepEqual(trail(`/templates/history/${ID}`), [
      ["Şablonlar", "/templates"],
      ["Sürüm geçmişi", `/templates/history/${ID}`],
    ]);
  });

  it("leads to a Notification type through the types, named by its key until its page gives a heading", () => {
    assert.deepEqual(trail("/templates/types"), [
      ["Şablonlar", "/templates"],
      ["Bildirim türleri", "/templates/types"],
    ]);
    assert.deepEqual(trail("/templates/types/event.ticket-created"), [
      ["Şablonlar", "/templates"],
      ["Bildirim türleri", "/templates/types"],
      ["event.ticket-created", "/templates/types/event.ticket-created"],
    ]);
    assert.equal(shellCrumbs("/templates/types/event.ticket-created", { recordTitle: "Biletin hazır" }).at(-1)?.label, "Biletin hazır");
  });

  it("ends a record's trail in the heading its page shows, once it shows one", () => {
    const named = (path: string, recordTitle: string) => shellCrumbs(path, { recordTitle }).map((c) => [c.label, c.href]);
    assert.deepEqual(named(`/mail-tasks/show/${ID}`, "Kasım bülteni"), [
      ["Gönderimler", "/mail-tasks"],
      ["Kasım bülteni", `/mail-tasks/show/${ID}`],
    ]);
    assert.deepEqual(named(`/mailing-lists/edit/${ID}`, " Listeyi düzenle "), [
      ["Listeler", "/mailing-lists"],
      ["Listeyi düzenle", `/mailing-lists/edit/${ID}`],
    ]);
    // Not a record's page: the section's own name stays.
    assert.deepEqual(named("/mail-tasks", "Gönderimler listesi"), [["Gönderimler", "/mail-tasks"]]);
    assert.deepEqual(named("/mailing-lists/create", "Yeni liste"), [
      ["Listeler", "/mailing-lists"],
      ["Yeni", "/mailing-lists/create"],
    ]);
    // A blank heading leaves the page kind.
    assert.deepEqual(named(`/mail-approvals/show/${ID}`, "  ").at(-1), ["Detay", `/mail-approvals/show/${ID}`]);
  });

  it("keeps a section, its create page and the home screen as they are", () => {
    assert.deepEqual(trail("/"), [["Özet", "/"]]);
    assert.deepEqual(trail("/mailing-lists"), [["Listeler", "/mailing-lists"]]);
    assert.deepEqual(trail("/mailing-lists/create"), [
      ["Listeler", "/mailing-lists"],
      ["Yeni", "/mailing-lists/create"],
    ]);
  });

  it("names the team seat's send form Ekibime gönder, without Gönderimler", () => {
    assert.deepEqual(trail("/mail-tasks/create"), [
      ["Gönderimler", "/mail-tasks"],
      ["Yeni gönderim", "/mail-tasks/create"],
    ]);
    assert.deepEqual(trail("/mail-tasks/drafts"), [
      ["Gönderimler", "/mail-tasks"],
      ["Taslaklar", "/mail-tasks/drafts"],
    ]);
    assert.deepEqual(
      shellCrumbs("/mail-tasks/create", { teamSeat: true }).map((c) => [c.label, c.href]),
      [["Ekibime gönder", "/mail-tasks/create"]],
    );
    assert.deepEqual(trail("/mail-approvals"), [["Onaylar", "/mail-approvals"]]);
    assert.deepEqual(
      shellCrumbs("/mail-approvals", { teamSeat: true }).map((c) => [c.label, c.href]),
      [["Onaya sunduklarım", "/mail-approvals"]],
    );
  });

  // A team leader's menu is Yeni gönderim and Onaya sunduklarım (maket-07).
  it("names the mail approvals Onaya sunduklarım to one who only submits, and leaves Gönderimler off the send form", () => {
    const own = (path: string) => shellCrumbs(path, { ownRequests: true }).map((c) => [c.label, c.href]);
    assert.deepEqual(own("/mail-tasks/create"), [["Yeni gönderim", "/mail-tasks/create"]]);
    assert.deepEqual(own("/mail-tasks/drafts"), [["Taslaklar", "/mail-tasks/drafts"]]);
    assert.deepEqual(own(`/mail-approvals/show/${ID}`), [
      ["Onaya sunduklarım", "/mail-approvals"],
      ["Detay", `/mail-approvals/show/${ID}`],
    ]);
  });

  // Posta takibi: one recipient's mail under its send.
  it("leads Posta takibi back through the send to Gönderimler, ending in the recipient's name", () => {
    const path = `/mail-tasks/show/${ID}/recipients/42`;
    assert.deepEqual(trail(path), [
      ["Gönderimler", "/mail-tasks"],
      ["Gönderim", `/mail-tasks/show/${ID}`],
      ["Posta takibi", path],
    ]);
    assert.deepEqual(
      shellCrumbs(path, { recordTitle: " Ayşe Yılmaz " }).map((c) => [c.label, c.href]),
      [
        ["Gönderimler", "/mail-tasks"],
        ["Gönderim", `/mail-tasks/show/${ID}`],
        ["Ayşe Yılmaz", path],
      ],
    );
  });

  // The send form opened on a News send is Haberden gönder in the trail, as its header says.
  it("names the News send's form Haberden gönder", () => {
    assert.deepEqual(
      shellCrumbs("/mail-tasks/create", { newsSend: true }).map((c) => [c.label, c.href]),
      [
        ["Gönderimler", "/mail-tasks"],
        ["Haberden gönder", "/mail-tasks/create"],
      ],
    );
    assert.deepEqual(
      shellCrumbs("/mail-tasks/create", { newsSend: true, ownRequests: true }).map((c) => [c.label, c.href]),
      [["Haberden gönder", "/mail-tasks/create"]],
    );
    assert.deepEqual(shellCrumbs("/mail-tasks/create", { newsSend: true, teamSeat: true }).map((c) => c.label), ["Ekibime gönder"]);
  });

  it("links nothing outside the address contract", () => {
    assert.deepEqual(trail("/nope/missing"), [["Missing", "/nope/missing"]]);
    assert.deepEqual(trail(`/mailing-lists/${ID}`), [
      ["Listeler", "/mailing-lists"],
      ["Kayıt", `/mailing-lists/${ID}`],
    ]);
  });
});
