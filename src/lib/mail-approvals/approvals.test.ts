/**
 * Mail onayı as the screens show it (ticket 20): where a request lives (the
 * approval mails link to `/mail-approvals/show/:id`, `#preview` for the
 * preview), which requests the list asks for, and how long one has left.
 * Times are the club's, Europe/Istanbul, on every screen. A request goes to
 * a list or to people, each with a send of their own once approved (ticket
 * 22).
 * An erased person reads as Silinmiş kullanıcı wherever the request names
 * them (ticket 27).
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { TEST_BASE_URL, json, scriptedClient } from "../api/testing";
import {
  answerBy,
  approvalTracking,
  approvedSchedule,
  type ApprovalSchedule,
  APPROVAL_PAGE_SIZE,
  APPROVAL_STATE_LABEL,
  approvalAudience,
  approvalHref,
  approvalListHref,
  approvalResultFacts,
  approvalSubject,
  approvalTabOf,
  approvalTabs,
  approvalTabView,
  copyApprovalHref,
  deadlineHint,
  decidedOwnRequest,
  effectiveState,
  eventActorName,
  eventLabel,
  fetchApprovalPage,
  notificationNote,
  pendingCount,
  previewFailureNote,
  previewNote,
  readApprovalListView,
  recipientName,
  resubmitHref,
  submitterAddress,
  submitterName,
  waitingCount,
  type ApprovalEvent,
  type ApprovalItem,
  type ApprovalState,
} from "./approvals";
import { ERASED_SUBJECT } from "../people";

const ID = "5d1e7c2a-0000-4000-8000-000000000001";
const NOW = new Date("2026-09-23T09:00:00Z");
const after = (ms: number) => new Date(NOW.getTime() + ms).toISOString();
const HOUR = 3600_000;
const DAY = 24 * HOUR;

describe("where a request lives", () => {
  it("is the address the approval mails link to", () => {
    assert.equal(approvalHref(ID), `/mail-approvals/show/${ID}`);
    assert.equal(resubmitHref(ID), `/mail-approvals/edit/${ID}`);
    assert.equal(copyApprovalHref(ID), `/mail-tasks/create?from_approval=${ID}`);
  });
});

describe("the list's view", () => {
  // An approver's work is what waits for them; anyone else follows their own.
  it("starts on everyone's pending ones for an approver, and on all of their own for anyone else", () => {
    assert.deepEqual(readApprovalListView(new URLSearchParams(""), { approver: true }), { state: "pending", mine: false, page: 1 });
    assert.deepEqual(readApprovalListView(new URLSearchParams(""), { approver: false }), { state: "all", mine: true, page: 1 });
  });

  it("reads a state, whose requests and a page from the address, and falls back on anything else", () => {
    assert.deepEqual(readApprovalListView(new URLSearchParams("state=expired&page=3"), { approver: true }), { state: "expired", mine: false, page: 3 });
    assert.deepEqual(readApprovalListView(new URLSearchParams("state=declined&mine=true"), { approver: true }), { state: "declined", mine: true, page: 1 });
    assert.deepEqual(readApprovalListView(new URLSearchParams("state=nope&page=-1&mine=no"), { approver: false }), { state: "all", mine: true, page: 1 });
  });

  it("reads and keeps a search, before the page, and leaves an empty one out", () => {
    assert.deepEqual(readApprovalListView(new URLSearchParams("q=%20gecekodu%20&page=2"), { approver: true }), {
      state: "pending",
      mine: false,
      page: 2,
      q: "gecekodu",
    });
    assert.equal(approvalListHref({ state: "all", mine: true, page: 2, q: "gecekodu" }, { approver: false }), "/mail-approvals?q=gecekodu&page=2");
    assert.equal(approvalListHref({ state: "pending", mine: false, page: 1, q: "" }, { approver: true }), "/mail-approvals");
  });

  it("leaves the viewer's default out of the address", () => {
    assert.equal(approvalListHref({ state: "pending", mine: false, page: 1 }, { approver: true }), "/mail-approvals");
    assert.equal(approvalListHref({ state: "all", mine: false, page: 1 }, { approver: true }), "/mail-approvals?state=all");
    assert.equal(approvalListHref({ state: "pending", mine: true, page: 1 }, { approver: true }), "/mail-approvals?mine=true");
    assert.equal(approvalListHref({ state: "all", mine: true, page: 2 }, { approver: false }), "/mail-approvals?page=2");
    assert.equal(approvalListHref({ state: "returned", mine: true, page: 1 }, { approver: false }), "/mail-approvals?state=returned");
  });

  it("offers an approver Kararını bekleyen · İsteklerim · Tümü, and anyone else Kararını bekleyen · Tümü", () => {
    assert.deepEqual(
      approvalTabs({ approver: true }).map((tab) => [tab.value, tab.label]),
      [
        ["waiting", "Kararını bekleyen"],
        ["mine", "İsteklerim"],
        ["all", "Tümü"],
      ],
    );
    assert.deepEqual(
      approvalTabs({ approver: false }).map((tab) => [tab.value, tab.label]),
      [
        ["waiting", "Kararını bekleyen"],
        ["all", "Tümü"],
      ],
    );
  });

  // An approver decides pending requests; a submitter answers the edits returned to them.
  it("takes a tab to its view and back, an approver's default being what waits for them", () => {
    const approver = { approver: true };
    const own = { approver: false };
    assert.deepEqual(approvalTabView("waiting", approver), { state: "pending", mine: false, page: 1 });
    assert.deepEqual(approvalTabView("mine", approver), { state: "all", mine: true, page: 1 });
    assert.deepEqual(approvalTabView("all", approver), { state: "all", mine: false, page: 1 });
    assert.deepEqual(approvalTabView("waiting", own), { state: "returned", mine: true, page: 1 });
    assert.deepEqual(approvalTabView("all", own), { state: "all", mine: true, page: 1 });
    for (const [viewer, tabs] of [[approver, ["waiting", "mine", "all"]], [own, ["waiting", "all"]]] as const) {
      for (const tab of tabs) assert.equal(approvalTabOf(approvalTabView(tab, viewer), viewer), tab);
    }
    assert.equal(approvalListHref(approvalTabView("waiting", approver), approver), "/mail-approvals");
    assert.equal(approvalListHref(approvalTabView("all", own), own), "/mail-approvals");
  });

  // S1b: one who reads the sends reads everyone's requests too, and decides none.
  it("offers one who reads the sends İsteklerim · Tümü, everyone's by default, and asks the API for everyone's", async () => {
    const reader = { approver: false, reader: true };
    assert.deepEqual(
      approvalTabs(reader).map((tab) => [tab.value, tab.label]),
      [
        ["mine", "İsteklerim"],
        ["all", "Tümü"],
      ],
    );
    assert.deepEqual(readApprovalListView(new URLSearchParams(""), reader), { state: "all", mine: false, page: 1 });
    assert.deepEqual(readApprovalListView(new URLSearchParams("state=all&mine=true"), reader), { state: "all", mine: true, page: 1 });
    assert.deepEqual(approvalTabView("mine", reader), { state: "all", mine: true, page: 1 });
    assert.deepEqual(approvalTabView("all", reader), { state: "all", mine: false, page: 1 });
    for (const tab of ["mine", "all"] as const) assert.equal(approvalTabOf(approvalTabView(tab, reader), reader), tab);
    assert.equal(approvalListHref(approvalTabView("all", reader), reader), "/mail-approvals");
    assert.equal(approvalListHref(approvalTabView("mine", reader), reader), "/mail-approvals?mine=true");
    // Their own returned requests are a state of İsteklerim, not a tab.
    assert.equal(approvalTabOf({ state: "returned", mine: true, page: 1 }, reader), null);

    const { api, calls } = scriptedClient(json(200, [], { "X-Total-Count": "3" }), json(200, []));
    await fetchApprovalPage(api, { state: "all", mine: false, page: 1 }, reader);
    assert.equal(calls[0].url, `${TEST_BASE_URL}/mail_approvals?_start=0&_end=${APPROVAL_PAGE_SIZE}`);
    await fetchApprovalPage(api, { state: "all", mine: true, page: 1 }, reader);
    assert.equal(calls[1].url, `${TEST_BASE_URL}/mail_approvals?mine=true&_start=0&_end=${APPROVAL_PAGE_SIZE}`);
  });

  // An older link to one state still narrows the list; no tab is it.
  it("is no tab for a view of one other state", () => {
    assert.equal(approvalTabOf({ state: "rejected", mine: false, page: 1 }, { approver: true }), null);
    assert.equal(approvalTabOf({ state: "pending", mine: true, page: 1 }, { approver: true }), null);
    assert.equal(approvalTabOf({ state: "expired", mine: true, page: 1 }, { approver: false }), null);
  });

  it("counts what waits: an approver's pending requests, anyone else's own returned ones", async () => {
    const { api, calls } = scriptedClient(json(200, [], { "X-Total-Count": "2" }), json(200, [], { "X-Total-Count": "1" }));
    assert.equal(await waitingCount(api, { approver: true }), 2);
    assert.equal(calls[0].url, `${TEST_BASE_URL}/mail_approvals?state=pending&_start=0&_end=1`);
    assert.equal(await waitingCount(api, { approver: false }), 1);
    assert.equal(calls[1].url, `${TEST_BASE_URL}/mail_approvals?state=returned&mine=true&_start=0&_end=1`);
  });

  it("names a request by the subject written for it, else by its template", () => {
    const template = { id: "t", version_id: "v", name: "Serbest Gönderim", key: "free.basic", republished: false };
    assert.equal(approvalSubject({ template, body_variables: { Subject: "  GECEKODU başvuruları  " } }), "GECEKODU başvuruları");
    assert.equal(approvalSubject({ template, body_variables: { Subject: " " } }), "Serbest Gönderim");
    assert.equal(approvalSubject({ template, body_variables: { Subject: 3 } }), "Serbest Gönderim");
    assert.equal(approvalSubject({ template, body_variables: null }), "Serbest Gönderim");
  });

  it("asks for everyone's requests or an approver's own, and the viewer's own for anyone else, a page at a time", async () => {
    const { api, calls } = scriptedClient(json(200, [], { "X-Total-Count": "30" }), json(200, null), json(200, null));
    const page = await fetchApprovalPage(api, { state: "pending", mine: false, page: 2 }, { approver: true });
    assert.equal(calls[0].url, `${TEST_BASE_URL}/mail_approvals?state=pending&_start=${APPROVAL_PAGE_SIZE}&_end=${2 * APPROVAL_PAGE_SIZE}`);
    assert.deepEqual(page, { items: [], total: 30 });

    await fetchApprovalPage(api, { state: "declined", mine: true, page: 1 }, { approver: true });
    assert.equal(calls[1].url, `${TEST_BASE_URL}/mail_approvals?state=declined&mine=true&_start=0&_end=${APPROVAL_PAGE_SIZE}`);

    await fetchApprovalPage(api, { state: "all", mine: true, page: 1 }, { approver: false });
    assert.equal(calls[2].url, `${TEST_BASE_URL}/mail_approvals?mine=true&_start=0&_end=${APPROVAL_PAGE_SIZE}`);
  });

  it("counts what waits for an approver from the list's total", async () => {
    const { api, calls } = scriptedClient(json(200, [{ id: ID }], { "X-Total-Count": "4" }));
    assert.equal(await pendingCount(api), 4);
    assert.equal(calls[0].url, `${TEST_BASE_URL}/mail_approvals?state=pending&_start=0&_end=1`);
  });
});

describe("how long a request has left", () => {
  it("counts whole days while there is a day or more", () => {
    assert.deepEqual(deadlineHint(after(7 * DAY), NOW), { text: "7 gün kaldı", urgent: false, passed: false });
    assert.deepEqual(deadlineHint(after(7 * DAY - 60_000), NOW), { text: "6 gün kaldı", urgent: false, passed: false });
    assert.deepEqual(deadlineHint(after(DAY + 5 * HOUR), NOW), { text: "1 gün kaldı", urgent: false, passed: false });
  });

  it("counts hours on the last day, and says so when under an hour is left", () => {
    assert.deepEqual(deadlineHint(after(23 * HOUR + 59 * 60_000), NOW), { text: "23 saat kaldı", urgent: true, passed: false });
    assert.deepEqual(deadlineHint(after(HOUR), NOW), { text: "1 saat kaldı", urgent: true, passed: false });
    assert.deepEqual(deadlineHint(after(59 * 60_000), NOW), { text: "1 saatten az kaldı", urgent: true, passed: false });
  });

  it("says the time is up once the deadline has passed", () => {
    assert.deepEqual(deadlineHint(after(0), NOW), { text: "Süresi doldu", urgent: false, passed: true });
    assert.deepEqual(deadlineHint(after(-DAY), NOW), { text: "Süresi doldu", urgent: false, passed: true });
  });

  it("is nothing for a time that is not one", () => {
    assert.equal(deadlineHint("", NOW), null);
    assert.equal(deadlineHint("dün", NOW), null);
  });

  // The API reads an overdue request as expired; a page left open past the
  // deadline does the same rather than offer an action it would refuse.
  it("reads a pending or returned request past its deadline as expired, and no other", () => {
    const at = (state: ApprovalState, ms: number) => effectiveState({ state, deadline_at: after(ms) }, NOW);
    assert.equal(at("pending", HOUR), "pending");
    assert.equal(at("pending", -1), "expired");
    assert.equal(at("returned", -1), "expired");
    assert.equal(at("rejected", -DAY), "rejected");
    assert.equal(at("approved", -DAY), "approved");
  });
});

describe("until when a request is answered", () => {
  const at = (state: ApprovalState, scheduled_at: string | null) =>
    answerBy({ state, deadline_at: "2026-10-01T09:00:00Z", schedule: scheduled_at ? { scheduled_at, state: "proposed" } : null }, new Date("2026-09-24T09:00:00Z"));

  it("is its deadline, or the time of a returned one that comes first", () => {
    assert.equal(at("returned", null), "2026-10-01T09:00:00Z");
    assert.equal(at("returned", "2026-09-26T15:00:00Z"), "2026-09-26T15:00:00Z");
    assert.equal(at("returned", "2026-10-05T15:00:00Z"), "2026-10-01T09:00:00Z");
    // Passed, it is still declined; pending, an approver gives it another time.
    assert.equal(at("returned", "2026-09-24T08:00:00Z"), "2026-10-01T09:00:00Z");
    assert.equal(at("pending", "2026-09-26T15:00:00Z"), "2026-10-01T09:00:00Z");
  });
});

describe("the words for a request", () => {
  it("names every state", () => {
    assert.deepEqual(APPROVAL_STATE_LABEL, {
      pending: "Onay bekliyor",
      returned: "İsteyene döndü",
      approved: "Onaylandı",
      rejected: "Reddedildi",
      declined: "Düzenleme kabul edilmedi",
      expired: "Süresi doldu",
      withdrawn: "Geri çekildi",
    });
  });

  const event = (kind: ApprovalEvent["kind"], actor: ApprovalEvent["actor"] = { sub: "s", name: "Ayşe Yılmaz" }): ApprovalEvent => ({
    seq: 1,
    kind,
    actor,
    note: null,
    changes: [],
    task_id: null,
    at: NOW.toISOString(),
  });

  it("says what each event was, and who did it; Notify expires a request", () => {
    assert.equal(eventLabel(event("submitted")), "Onaya sundu");
    assert.equal(eventLabel(event("resubmitted")), "Yeniden onaya sundu");
    assert.equal(eventLabel(event("edited")), "Alanları düzenledi");
    assert.equal(eventLabel(event("returned")), "Düzenleyip isteyene geri gönderdi");
    assert.equal(eventLabel(event("accepted")), "Düzenlemeyi kabul etti; gönderildi");
    assert.equal(eventLabel(event("declined")), "Düzenlemeyi kabul etmedi");
    assert.equal(eventLabel(event("approved")), "Onayladı; gönderildi");
    assert.equal(eventLabel(event("rejected")), "Reddetti");
    assert.equal(eventLabel(event("expired", null)), "7 gün içinde karar verilmedi; süresi doldu, gönderilmedi");
    assert.equal(eventActorName(event("approved")), "Ayşe Yılmaz");
    assert.equal(eventActorName(event("approved", { sub: "s", name: " " })), "Adı bilinmeyen üye");
    assert.equal(eventActorName(event("expired", null)), "Notify");
  });

  it("names the submitter by name, else by address", () => {
    assert.equal(submitterName({ sub: "s", name: "Ali Can", email: "ali@ornek.com" }), "Ali Can");
    assert.equal(submitterName({ sub: "s", name: null, email: "ali@ornek.com" }), "ali@ornek.com");
    assert.equal(submitterName({ sub: "s", name: "", email: null }), "Adı bilinmeyen üye");
  });

  it("shows the submitter's address, which the decision is mailed to", () => {
    assert.equal(submitterAddress({ sub: "s", name: "Ali Can", email: " ali@ornek.com " }), "ali@ornek.com");
    assert.equal(submitterAddress({ sub: "s", name: "Ali Can", email: null }), null);
  });

  // Account erasure (ADR-0051): the API keeps the stand-in's subject, with its name or none, and no address.
  it("names an erased submitter or actor Silinmiş kullanıcı, never someone unknown, and shows no address", () => {
    assert.equal(submitterName({ sub: ERASED_SUBJECT, name: "Silinmiş kullanıcı", email: null }), "Silinmiş kullanıcı");
    assert.equal(submitterName({ sub: ERASED_SUBJECT, name: null, email: null }), "Silinmiş kullanıcı");
    assert.equal(submitterAddress({ sub: ERASED_SUBJECT, name: null, email: "ayse@ornek.com" }), null);
    assert.equal(eventActorName(event("approved", { sub: ERASED_SUBJECT, name: "Silinmiş kullanıcı" })), "Silinmiş kullanıcı");
    assert.equal(eventActorName(event("edited", { sub: ERASED_SUBJECT, name: null })), "Silinmiş kullanıcı");
    assert.equal(eventActorName(event("rejected", { sub: ERASED_SUBJECT, name: " " })), "Silinmiş kullanıcı");
  });

  it("marks an approver's decision on their own request", () => {
    const submitter = { sub: "s", name: "Ayşe Yılmaz", email: "ayse@ornek.com" };
    const own = { sub: "s", name: "Ayşe Yılmaz" };
    assert.equal(decidedOwnRequest(event("approved", own), submitter), true);
    assert.equal(decidedOwnRequest(event("edited", own), submitter), true);
    assert.equal(decidedOwnRequest(event("submitted", own), submitter), false);
    assert.equal(decidedOwnRequest(event("rejected", { sub: "a", name: "Zeynep Arslan" }), submitter), false);
    assert.equal(decidedOwnRequest(event("expired", null), submitter), false);
  });

  // Everyone erased is the one subject: an erased approver did not decide an erased submitter's own request.
  it("never marks Silinmiş kullanıcı's decision as on their own request", () => {
    const erased = { sub: ERASED_SUBJECT, name: "Silinmiş kullanıcı" };
    const submitter = { ...erased, email: null };
    assert.equal(decidedOwnRequest(event("approved", erased), submitter), false);
    assert.equal(decidedOwnRequest(event("rejected", erased), submitter), false);
  });
});

describe("what an action's notification says", () => {
  it("is nothing when everyone it was for was told", () => {
    assert.equal(notificationNote(undefined), null);
    assert.equal(notificationNote({ template_key: "mail.approval-requested", notified: 3, problem: null }), null);
  });

  it("says who was not told, and why, in words", () => {
    assert.equal(
      notificationNote({ template_key: "mail.approval-requested", notified: 0, problem: "no_approvers" }),
      "Onaycılara bildirim gitmedi: e-posta adresi bilinen onaycı yok. İstek yine de bekliyor; bir onaycıya haber ver.",
    );
    assert.equal(
      notificationNote({ template_key: "mail.approval-requested", notified: 0, problem: "approver_lookup_failed" }),
      "Onaycılar zamanında bulunamadı; bildirim gitmedi. İstek yine de bekliyor; bir onaycıya haber ver.",
    );
    assert.equal(
      notificationNote({ template_key: "mail.approval-resolved", notified: 0, problem: "unverified_address" }),
      "İsteyenin e-posta adresi doğrulanmamış; karar ona e-postayla gitmedi, bu sayfada görür.",
    );
    assert.equal(
      notificationNote({ template_key: "mail.approval-resolved", notified: 0, problem: "template_unavailable" }),
      "Bildirim e-postası gönderilemedi: mail.approval-resolved şablonu yok.",
    );
    assert.match(notificationNote({ template_key: "mail.approval-resolved", notified: 0, problem: "something_new" }) ?? "", /bildirim/i);
  });
});

describe("who a request goes to", () => {
  const LIST_ID = "3f0c1a52-0000-4000-8000-000000000001";
  const PEOPLE = [
    { full_name: "Ali Can", email: "ali@ornek.com" },
    { full_name: "", email: "zeynep@ornek.com" },
    { full_name: "Mert Demir", email: "mert@ornek.com" },
    { full_name: "Ece Ak", email: "ece@ornek.com" },
  ];
  const nobody = { mail_list_id: null, name: null, source: null, recipient_full_name: null, recipient_email: null };
  const toList: ApprovalItem["audience"] = { ...nobody, kind: "mailing_list", mail_list_id: LIST_ID, name: "GECEKODU katılımcıları", source: "internal" };
  const toOne: ApprovalItem["audience"] = { ...nobody, kind: "single", recipient_full_name: "Ali Can", recipient_email: "ali@ornek.com" };
  const toMany: ApprovalItem["audience"] = { ...nobody, kind: "people" };

  it("is said as a send's list or group is, one person by name and address, and several by the first few and how many more", () => {
    assert.deepEqual(approvalAudience({ audience: toList, recipients: [] }), {
      kind: "list",
      name: "GECEKODU katılımcıları",
      detail: null,
      listId: LIST_ID,
    });
    assert.deepEqual(approvalAudience({ audience: toOne, recipients: [PEOPLE[0]] }), {
      kind: "person",
      name: "Ali Can",
      detail: "ali@ornek.com",
      listId: null,
    });
    assert.deepEqual(approvalAudience({ audience: toMany, recipients: PEOPLE }), {
      kind: "people",
      name: "Ali Can, zeynep@ornek.com",
      detail: null,
      listId: null,
      more: 2,
    });
    assert.deepEqual(approvalAudience({ audience: toMany, recipients: PEOPLE }, 3).name, "Ali Can, zeynep@ornek.com, Mert Demir");
    assert.equal(approvalAudience({ audience: toMany, recipients: PEOPLE }, 3).more, 1);
    assert.equal(approvalAudience({ audience: toMany, recipients: PEOPLE.slice(0, 2) }).more, 0);
  });

  it("says a Team request by its first Team and how many more", () => {
    const toTeam: ApprovalItem["audience"] = { ...nobody, kind: "mailing_list", mail_list_id: "web", name: "WEBLAB", source: "keycloak" };
    assert.deepEqual(approvalAudience({ audience: toTeam, recipients: [], team_ids: ["web", "algo", "front"] }), {
      kind: "team",
      name: "WEBLAB",
      detail: "Ekip postası",
      listId: null,
      more: 2,
    });
    assert.equal(approvalAudience({ audience: { ...toTeam, name: null }, recipients: [], team_ids: ["web"] }).name, "Ekip");
    assert.equal(approvalAudience({ audience: toTeam, recipients: [], team_ids: [] }).kind, "group");
  });

  it("says whose name the preview reads with, and that everyone gets their own", () => {
    // A list's preview is the submitter's, as if they were on it: the API names them.
    const submitter = { full_name: "Ayşe Yılmaz", email: "ayse@ornek.com" };
    assert.equal(
      previewNote({ recipients: [], preview_recipient: submitter }),
      "Önizleme Ayşe Yılmaz <ayse@ornek.com> için; listedeki herkes kendi adıyla alır.",
    );
    assert.equal(
      previewNote({ recipients: [], preview_recipient: submitter, audience: { kind: "form" } }),
      "Önizleme Ayşe Yılmaz <ayse@ornek.com> için; yanıtlayan herkes kendi adıyla alır.",
    );
    assert.equal(
      previewNote({ recipients: [PEOPLE[0]], preview_recipient: PEOPLE[0] }),
      "Önizleme Ali Can <ali@ornek.com> için.",
    );
    assert.equal(
      previewNote({ recipients: PEOPLE, preview_recipient: PEOPLE[0] }),
      "Önizleme ilk kişi, Ali Can <ali@ornek.com> için; herkes kendi adıyla alır.",
    );
    assert.equal(
      previewNote({ recipients: PEOPLE.slice(1), preview_recipient: PEOPLE[1] }),
      "Önizleme ilk kişi, zeynep@ornek.com için; herkes kendi adıyla alır.",
    );
  });

  // Account erasure keeps the person's place, so task_ids[i] is still their send: only the name changes.
  it("names an erased person Silinmiş kullanıcı in their place, never by the placeholder address", () => {
    const erased = { full_name: "Silinmiş kullanıcı", email: "silinmis-kullanici@invalid" };
    const people = [PEOPLE[0], erased, PEOPLE[2]];
    assert.equal(recipientName(erased), "Silinmiş kullanıcı");
    assert.equal(recipientName({ full_name: "", email: "silinmis-kullanici@invalid" }), "Silinmiş kullanıcı");
    assert.deepEqual(approvalAudience({ audience: toMany, recipients: people }), {
      kind: "people",
      name: "Ali Can, Silinmiş kullanıcı",
      detail: null,
      listId: null,
      more: 1,
    });
    const toErased = { ...toOne, recipient_full_name: erased.full_name, recipient_email: erased.email };
    assert.deepEqual(approvalAudience({ audience: toErased, recipients: [erased] }), { kind: "person", name: "Silinmiş kullanıcı", detail: null, listId: null });
  });

  it("says the preview reads as Silinmiş kullanıcı, with no address", () => {
    const erased = { full_name: "Silinmiş kullanıcı", email: "silinmis-kullanici@invalid" };
    const toPeople = { recipients: [erased, PEOPLE[0]], preview_recipient: erased };
    assert.equal(
      previewNote(toPeople),
      "Önizleme ilk kişi, Silinmiş kullanıcı için; herkes kendi adıyla alır.",
    );
    assert.equal(
      previewFailureNote({ ...toPeople, preview_error: null }),
      "Önizleme Silinmiş kullanıcı için oluşturulamadı. Şablon bu değerlerle oluşturulamıyor olabilir.",
    );
    // A list's preview is the submitter's, and an erased submitter has no address left.
    assert.equal(
      previewNote({ recipients: [], preview_recipient: { full_name: "Silinmiş kullanıcı", email: "" } }),
      "Önizleme Silinmiş kullanıcı için; listedeki herkes kendi adıyla alır.",
    );
  });

  // The API names who the preview was for even when it did not render.
  it("says whose preview did not render, and why", () => {
    const failed = { recipients: PEOPLE, preview_recipient: PEOPLE[0] };
    assert.equal(
      previewFailureNote({ ...failed, preview_error: "template: x:1: unexpected EOF" }),
      "Önizleme Ali Can <ali@ornek.com> için oluşturulamadı: template: x:1: unexpected EOF. Şablon bu değerlerle oluşturulamıyor olabilir.",
    );
    assert.equal(
      previewFailureNote({ ...failed, preview_error: null, preview_recipient: PEOPLE[1] }),
      "Önizleme zeynep@ornek.com için oluşturulamadı. Şablon bu değerlerle oluşturulamıyor olabilir.",
    );
  });
});

describe("whether a request asks for tracking", () => {
  const list = { kind: "mailing_list" } as const;
  it("says Açık for a request that got it, Kapalı for one to a list or to people that did not", () => {
    for (const kind of ["mailing_list", "single", "people"] as const) {
      assert.equal(approvalTracking({ tracking: true, audience: { kind } }), "Açık");
      assert.equal(approvalTracking({ tracking: false, audience: { kind } }), "Kapalı");
    }
  });
  it("says nothing of a Forms source that was not tracked: it has no box", () => {
    assert.equal(approvalTracking({ tracking: false, audience: { kind: "form" } }), null);
    assert.equal(approvalTracking({ tracking: true, audience: { kind: "form" } }), "Açık");
  });
  it("says nothing for a backend that does not give it", () => {
    assert.equal(approvalTracking({ audience: list }), null);
  });
  it("says Açık (onaylanınca) for a waiting request while every send is tracked, whatever it asked", () => {
    const now = new Date("2026-10-21T12:00:00Z");
    const later = "2026-10-28T12:00:00Z";
    for (const kind of ["mailing_list", "single", "people", "form"] as const) {
      for (const state of ["pending", "returned"] as const) {
        assert.equal(
          approvalTracking({ tracking: false, state, deadline_at: later, audience: { kind } }, { always: true, now }),
          "Açık (onaylanınca)",
        );
      }
    }
    // Decided, it says what the send got; past its deadline it is no longer waiting.
    assert.equal(approvalTracking({ tracking: true, state: "approved", deadline_at: later, audience: list }, { always: true, now }), "Açık");
    assert.equal(approvalTracking({ tracking: false, state: "rejected", deadline_at: later, audience: list }, { always: true, now }), "Kapalı");
    assert.equal(approvalTracking({ tracking: false, state: "pending", deadline_at: "2026-10-20T12:00:00Z", audience: list }, { always: true, now }), "Kapalı");
    // Not always, as before.
    assert.equal(approvalTracking({ tracking: false, state: "pending", deadline_at: later, audience: list }, { now }), "Kapalı");
  });
});

describe("an approved request's result", () => {
  const base = { sent: 1532, skipped: 3, failed: 1, pending: 0, undelivered: 0, returned: 0, tracking: null, tracking_withheld: false };
  it("lists who it reached, did not reach and was not sent to, and who waits only while there are any", () => {
    assert.deepEqual(approvalResultFacts(base), [
      { term: "Ulaştı", value: "1.532" },
      { term: "Ulaşmadı", value: "1" },
      { term: "Gönderilmedi", value: "3" },
    ]);
    assert.deepEqual(approvalResultFacts({ ...base, sent: 0, skipped: 0, failed: 0, pending: 4 })?.map((f) => `${f.term} ${f.value}`), [
      "Ulaştı 0",
      "Ulaşmadı 0",
      "Gönderilmedi 0",
      "Sırada 4",
    ]);
  });
  it("adds the summed opens and clicks when they are given", () => {
    const facts = approvalResultFacts({ ...base, tracking: { tracked_recipients: 1200, opened: 640, clicked: 85 } });
    assert.deepEqual(facts?.slice(3), [
      { term: "Takip edilen", value: "1.200" },
      { term: "Açılma görülen", value: "640" },
      { term: "Tıklayan", value: "85" },
    ]);
  });
  it("shows no tracking line when the backend could not read them, and says when it withholds them", () => {
    assert.deepEqual(approvalResultFacts({ ...base, tracking: null, tracking_withheld: false })?.map((f) => f.term), ["Ulaştı", "Ulaşmadı", "Gönderilmedi"]);
    assert.deepEqual(approvalResultFacts({ ...base, tracking: null, tracking_withheld: true })?.slice(3), [{ term: "Açılma ve tıklama", value: "10 kişiden az, gösterilmiyor", wide: true }]);
  });
  it("counts the returned mail as not reached, so 10 people add up", () => {
    const ten = { ...base, sent: 6, skipped: 2, failed: 2 };
    assert.deepEqual(approvalResultFacts({ ...ten, undelivered: 1, returned: 1 }), [
      { term: "Ulaştı", value: "5" },
      { term: "Ulaşmadı", value: "3", note: "1 geri döndü" },
      { term: "Gönderilmedi", value: "2" },
    ]);
    // Refused while sending: in failed already, so nothing moves and nothing came back.
    assert.deepEqual(approvalResultFacts({ ...ten, undelivered: 1, returned: 0 }), [
      { term: "Ulaştı", value: "6" },
      { term: "Ulaşmadı", value: "2" },
      { term: "Gönderilmedi", value: "2" },
    ]);
  });
  it("says it does not know who came back, and does not guess", () => {
    const notes = (more: object) => approvalResultFacts({ ...base, ...more })?.slice(0, 2);
    const unmoved = (note: string) => [
      { term: "Ulaştı", value: "1.532" },
      { term: "Ulaşmadı", value: "1", note },
    ];
    assert.deepEqual(notes({ undelivered: null, returned: null }), unmoved("geri dönen bilinmiyor"));
    // An older backend counts the refused, not which of them went out first; one before it neither.
    assert.deepEqual(notes({ undelivered: 2, returned: undefined }), unmoved("geri dönen bilinmiyor"));
    assert.deepEqual(notes({ undelivered: undefined, returned: undefined }), unmoved("geri dönen bilinmiyor"));
    assert.equal(notes({ undelivered: 0, returned: undefined })?.[1].note, undefined);
    assert.equal(notes({ sent: 0, undelivered: null, returned: null })?.[1].note, undefined);
  });
  it("does not say nobody clicked when the clicks are not known", () => {
    assert.deepEqual(approvalResultFacts({ ...base, tracking: { tracked_recipients: 12, opened: 4, clicked: null } })?.at(-1), { term: "Tıklayan", value: "Bilinmiyor" });
  });
  it("shows no block without a result: a request not approved, or an older backend", () => {
    assert.equal(approvalResultFacts(undefined), null);
    assert.equal(approvalResultFacts(null), null);
  });
});

describe("a request with channels and a time of its own", () => {
  const schedule = (state: ApprovalSchedule["state"]): ApprovalSchedule => ({ scheduled_at: "2026-12-28T15:00:00Z", state, fired_at: null, attempts: 0, error: null, next_attempt_at: null });

  it("stands apart from a sent one only once approved, until it goes", () => {
    assert.equal(approvedSchedule({ state: "pending", schedule: schedule("proposed") }), null);
    assert.equal(approvedSchedule({ state: "approved", schedule: schedule("scheduled") }), "scheduled");
    assert.equal(approvedSchedule({ state: "approved", schedule: schedule("cancelled") }), "cancelled");
    assert.equal(approvedSchedule({ state: "approved", schedule: schedule("fired") }), null);
    assert.equal(approvedSchedule({ state: "approved" }), null);
  });

  it("does not say an approval that waits was sent", () => {
    assert.doesNotMatch(eventLabel({ kind: "approved" }, { waits: true }), /gönder/i);
    assert.notEqual(eventLabel({ kind: "approved" }, { waits: false }), eventLabel({ kind: "approved" }, { waits: true }));
  });

  it("counts the inbox items beside the mail, or alone", () => {
    const result = { sent: 3, skipped: 0, failed: 0, pending: 0, tracking: null, inbox: { written: 5, skipped: { no_account: 1 } } } as never;
    assert.deepEqual(approvalResultFacts(result)?.map(({ term, value }) => `${term} ${value}`), ["Ulaştı 3", "Ulaşmadı 0", "Gönderilmedi 0", "Kutuya yazıldı 5", "Kutuya yazılmadı 1"]);
    assert.deepEqual(approvalResultFacts(result, { mail: false })?.map(({ term }) => term), ["Kutuya yazıldı", "Kutuya yazılmadı"]);
  });

  it("is named by its inbox title when it sends no mail", () => {
    const item = { body_variables: { Subject: "Konu" }, template: { name: "Duyuru" } as never, inbox: { title: "Kutu başlığı", summary: "", link: null } };
    assert.equal(approvalSubject({ ...item, channels: ["inbox"] }), "Kutu başlığı");
    assert.equal(approvalSubject({ ...item, channels: ["email", "inbox"] }), "Konu");
  });
});
