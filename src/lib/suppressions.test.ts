import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ApiError, apiErrorFromResponse } from "./api/errors";
import { TEST_BASE_URL, json, scriptedClient } from "./api/testing";
import { accessOf, ROLE } from "./roles";
import {
  REASON_LABEL,
  exemptNote,
  fetchBounceSummary,
  fetchReactivationPage,
  fetchSoftBouncePage,
  fetchSuppressionPage,
  reactivate,
  reactivateRefusal,
  reactivatedBy,
  reasonProblem,
  readerProblem,
  reasonText,
  removeRefusal,
  removeSuppression,
  rowAction,
  rowDetail,
  searchProblem,
  searchRefusal,
  sectionParts,
  shortTime,
  suppressionsCsv,
  softBounceReason,
  sourceLabel,
  type Suppression,
} from "./suppressions";

describe("the suppression list", () => {
  it("asks for one reason, or both, a page at a time", async () => {
    const { api, calls } = scriptedClient(json(200, [], { "X-Total-Count": "0" }), json(200, [], { "X-Total-Count": "0" }));
    await fetchSuppressionPage(api, { reason: "unsubscribed", page: 2 });
    await fetchSuppressionPage(api, { reason: "all", page: 1 });
    assert.equal(calls[0].url, `${TEST_BASE_URL}/suppressions?reason=unsubscribed&_start=50&_end=100`);
    assert.equal(calls[1].url, `${TEST_BASE_URL}/suppressions?_start=0&_end=50`);
  });

  it("searches by part of an address, trimmed, and leaves an empty search out", async () => {
    const { api, calls } = scriptedClient(json(200, [], { "X-Total-Count": "0" }), json(200, [], { "X-Total-Count": "0" }));
    await fetchSuppressionPage(api, { reason: "bounce", page: 1, q: "  ali@ " });
    await fetchSuppressionPage(api, { reason: "bounce", page: 1, q: "   " });
    assert.equal(calls[0].url, `${TEST_BASE_URL}/suppressions?reason=bounce&q=ali%40&_start=0&_end=50`);
    assert.equal(calls[1].url, `${TEST_BASE_URL}/suppressions?reason=bounce&_start=0&_end=50`);
  });

  it("asks for the same addresses as a file, with the reason and the search and no page", () => {
    assert.deepEqual(suppressionsCsv({ reason: "bounce", q: "  ali@ " }), { path: "/suppressions.csv", query: { reason: "bounce", q: "ali@" }, name: "engellenen-adresler.csv" });
    assert.deepEqual(suppressionsCsv({ reason: "all" }).query, {});
  });

  it("does not search for more than the API takes, counted in bytes", () => {
    const tooLong = "Arama çok uzun. Adresin daha kısa bir bölümünü yaz.";
    assert.equal(searchProblem(""), null);
    assert.equal(searchProblem(` ${"a".repeat(254)} `), null);
    assert.equal(searchProblem("a".repeat(255)), tooLong);
    assert.equal(searchProblem("ş".repeat(127)), null);
    assert.equal(searchProblem("ş".repeat(128)), tooLong);
  });

  it("tells a refused search from a list that could not be read", () => {
    assert.equal(searchRefusal(new ApiError(400, "suppression.query_too_long")), "Arama çok uzun. Adresin daha kısa bir bölümünü yaz.");
    assert.equal(searchRefusal(new ApiError(400, "suppression.reason_invalid")), null);
    assert.equal(searchRefusal(new ApiError(503, "server.service_unavailable")), null);
  });

  it("says where a row came from with its codes, never a text", () => {
    assert.equal(sourceLabel({ source: "dsn", reason_code: "5.1.10" }), "Teslim raporu · 5.1.10");
    assert.equal(sourceLabel({ source: "smtp", reason_code: "RCPT TO 550 5.1.1" }), "Gönderimde ret · RCPT TO 550 5.1.1");
    assert.equal(sourceLabel({ source: "dsn", reason_code: "" }), "Teslim raporu");
    assert.equal(sourceLabel({ source: "link", reason_code: null }), "Çıkış bağlantısı");
  });

  it("flags a bounce that account mail still went to", () => {
    assert.equal(exemptNote({ exempt_flagged_at: null }), null);
    assert.equal(exemptNote({}), null);
    assert.match(exemptNote({ exempt_flagged_at: "2026-10-26T09:30:00Z" }) ?? "", /^Hesap postası gitti · /);
  });

  it("says each row's reason as a person reads it, from the bounce's code", () => {
    const bounce = (reason_code: string | null, count = 1) => reasonText({ reason: "bounce", reason_code, count });
    assert.equal(bounce("5.1.1"), "Adres yok");
    assert.equal(bounce("RCPT TO 550 5.1.1"), "Adres yok");
    assert.equal(bounce("5.4.1 AS(201806281)"), "Adres yok");
    assert.equal(bounce("5.1.2"), "Alan adı bulunamadı");
    assert.equal(bounce("5.1.10"), "Adres yok");
    assert.equal(bounce("RCPT TO 550"), "Adres yok");
    assert.equal(bounce("RCPT TO 551"), "Adres yok");
    assert.equal(bounce("RCPT TO 553"), "Adres yok");
    assert.equal(bounce("RCPT TO 554"), "Ulaşmadı");
    assert.equal(bounce("DATA 550"), "Ulaşmadı");
    assert.equal(bounce("5.2.2", 3), "Posta kutusu dolu (3 kez)");
    assert.equal(bounce("550 5.7.1 rejected"), "Alıcının sunucusu reddetti");
    assert.equal(bounce("5.3.0"), REASON_LABEL.bounce);
    assert.equal(bounce(""), "Ulaşmadı");
    assert.equal(bounce(null, 2), "Ulaşmadı (2 kez)");
    assert.equal(reasonText({ reason: "unsubscribed", reason_code: null, count: 1 }), "Abonelikten çıktı");
  });

  it("says a time by day, month and hour, with the year only when it is not this year's", () => {
    const now = new Date("2026-12-01T12:00:00Z");
    assert.match(shortTime("2026-11-20T08:00:00Z", now), /^20 Kas \d\d:\d\d$/);
    assert.match(shortTime("2025-03-04T08:00:00Z", now), /^4 Mar 2025 \d\d:\d\d$/);
    assert.equal(shortTime(null, now), "—");
    assert.equal(shortTime("bozuk", now), "—");
  });

  it("keeps a row's source, codes and first time for its detail", () => {
    assert.match(rowDetail({ source: "smtp", reason_code: "550 5.1.1", first_seen: "2026-11-11T08:00:00Z" }), /^Gönderimde ret · 550 5\.1\.1 · ilk 11 Kas( 2026)? \d\d:\d\d$/);
    assert.equal(rowDetail({ source: "link", reason_code: null, first_seen: "" }), "Çıkış bağlantısı · ilk —");
  });
});

describe("reversing an unsubscribe", () => {
  it("does not go without a reason of 10 to 500 characters that names no address", () => {
    assert.equal(reasonProblem(""), "Gerekçe 10–500 karakter olmalı.");
    assert.equal(reasonProblem("   kısa    "), "Gerekçe 10–500 karakter olmalı.");
    assert.equal(reasonProblem("ş".repeat(501)), "Gerekçe 10–500 karakter olmalı.");
    assert.equal(reasonProblem("Kişi ayse@example.com adresinden yazdı"), "Gerekçeye adres yazma.");
    assert.equal(reasonProblem("Kişi bilgi kutusuna yazıp istedi."), null);
    assert.equal(reasonProblem("  Kişi bilgi kutusuna yazıp istedi.\n"), null);
    assert.equal(reasonProblem("Kişi bilgi kutusuna\nyazıp istedi."), "Gerekçe tek satır olmalı.");
    assert.equal(reasonProblem("Kişi bilgi kutusuna\tyazıp istedi."), "Gerekçe tek satır olmalı.");
    assert.equal(reasonProblem("Kişi bilgi kutusuna\u00a0yazıp istedi."), "Gerekçede görünmeyen bir karakter var.");
    assert.equal(reasonProblem("Kişi bilgi kutusuna\u200byazıp istedi."), "Gerekçede görünmeyen bir karakter var.");
  });

  it("sends the reason trimmed, the row named by its id", async () => {
    const { api, calls } = scriptedClient(new Response(null, { status: 204 }));
    await reactivate(api, "a1/b", "  Kişi yeniden abone olmak istedi.  ");
    assert.equal(calls[0].method, "POST");
    assert.equal(calls[0].url, `${TEST_BASE_URL}/suppressions/a1%2Fb/reactivate`);
    assert.deepEqual(JSON.parse(calls[0].body ?? ""), { reason: "Kişi yeniden abone olmak istedi." });
  });

  it("says the backend's 400, 403 and 409 in words", () => {
    const refusal = (status: number, code: string) => reactivateRefusal(apiErrorFromResponse(status, JSON.stringify({ code })));
    assert.deepEqual(refusal(400, "suppression.reason_required"), { text: "Gerekçe tek satır ve 10–500 karakter olmalı.", reload: false, atReason: true });
    assert.deepEqual(refusal(400, "suppression.reason_has_address"), { text: "Gerekçeye adres yazma.", reload: false, atReason: true });
    assert.deepEqual(refusal(403, "server.forbidden"), { text: "Geri alma yetkin yok.", reload: false, atReason: false });
    assert.deepEqual(refusal(409, "suppression.use_delete"), { text: "Bu kayıt kalıcı ret; geri alınmaz, kaldırılır.", reload: true, atReason: false });
    assert.equal(refusal(404, "server.not_found").reload, true);
    // Not about the reason: said in the dialog, not under the field. The older backend has no code of its own for it.
    assert.equal(refusal(400, "suppression.id_invalid").atReason, false);
    assert.equal(refusal(400, "server.unknown_error").atReason, false);
  });

  it("lists who reversed one, without an address", async () => {
    const row = {
      id: 1,
      actor: "operator",
      actor_sub: "5b0c1d2e-3f40-4a5b-8c6d-7e8f9a0b1c2d",
      reason: "Kişi istedi, kayıt hatalıydı.",
      stream: "duyuru",
      source: "link",
      unsubscribed_at: "2026-10-20T10:00:00Z",
      reactivated_at: "2026-10-22T10:00:00Z",
    };
    const { api, calls } = scriptedClient(json(200, [row], { "X-Total-Count": "1" }));
    const page = await fetchReactivationPage(api, 1);
    assert.equal(calls[0].url, `${TEST_BASE_URL}/suppressions/reactivations?_start=0&_end=50`);
    assert.equal(page.total, 1);
    assert.ok(!JSON.stringify(page.rows).includes("@"));
    assert.equal(reactivatedBy({ actor: "recipient", actor_sub: null }), "Kişinin kendisi");
    assert.equal(reactivatedBy({ actor: "operator", actor_sub: "00000000-0000-4000-8000-000000000000" }), "Silinmiş kullanıcı");
  });
});

describe("removing a bounce", () => {
  it("deletes the row by its id, never by the address", async () => {
    const { api, calls } = scriptedClient(new Response(null, { status: 204 }));
    await removeSuppression(api, "a1/b");
    assert.equal(calls[0].method, "DELETE");
    assert.equal(calls[0].url, `${TEST_BASE_URL}/suppressions/a1%2Fb`);
  });

  it("says the backend's 403, 404 and 409 in words", () => {
    const refusal = (status: number, code: string) => removeRefusal(apiErrorFromResponse(status, JSON.stringify({ code })));
    assert.deepEqual(refusal(403, "server.forbidden"), { text: "Engeli kaldırma yetkin yok.", reload: false });
    assert.deepEqual(refusal(404, "server.not_found"), { text: "Bu adres artık engelli değil.", reload: true });
    assert.deepEqual(refusal(409, "suppression.use_reactivate"), { text: "Bu kayıt abonelikten çıkış; kaldırılmaz, geri alınır.", reload: true });
  });
});

describe("the bounce rate", () => {
  const summary = {
    days: 30,
    sent: 1200,
    hard: 6,
    soft: 2,
    delay: 1,
    hard_rate: 0.005,
    reader: [],
  };

  it("asks for the window it shows", async () => {
    const { api, calls } = scriptedClient(json(200, summary));
    const got = await fetchBounceSummary(api, 30);
    assert.equal(calls[0].url, `${TEST_BASE_URL}/suppressions/bounces?days=30`);
    assert.equal(got.hard, 6);
  });

  it("says a sender mailbox whose reports could not be read, with its error, and nothing when the read went well", () => {
    const state = {
      mailbox: "hesap@bildirim.yildizskylab.com",
      mode: "on" as const,
      last_polled_at: null,
      last_error: null,
    };
    assert.equal(readerProblem(state), null);
    assert.equal(readerProblem({ ...state, mode: "dry-run", last_polled_at: "2026-10-27T10:00:00Z" }), null);
    assert.equal(readerProblem({ ...state, last_error: "graph: 401" }), "hesap@bildirim.yildizskylab.com teslim raporları okunamadı: graph: 401");
    const read = readerProblem({ ...state, last_polled_at: "2026-10-27T10:00:00Z", last_error: "graph: 403 ErrorAccessDenied" });
    assert.match(read ?? "", /^hesap@bildirim\.yildizskylab\.com teslim raporları okunamadı, son okuma .+: graph: 403 ErrorAccessDenied$/);
  });
});

describe("what each viewer may do on the list", () => {
  const holding = (name: string, ...roles: string[]) => ({
    name,
    canManage: roles.includes(ROLE.suppressionsManage),
    canReactivate: roles.includes(ROLE.unsubscribesReactivate),
    can: accessOf([ROLE.access, ...roles]).can,
  });
  const VIEWERS = [
    holding("none"),
    holding("manage", ROLE.suppressionsManage),
    holding("reactivate", ROLE.unsubscribesReactivate),
    holding("both", ROLE.suppressionsManage, ROLE.unsubscribesReactivate),
    holding("reads the sends (DK)", ROLE.mailsRead),
  ];
  const ROWS: ReadonlyArray<Pick<Suppression, "reason" | "source" | "reason_code">> = [
    { reason: "bounce", source: "dsn", reason_code: "5.1.10" },
    { reason: "bounce", source: "dsn", reason_code: "5.4.1 AS(201806281)" },
    { reason: "bounce", source: "smtp", reason_code: "RCPT TO 550 5.1.1" },
    { reason: "bounce", source: "dsn", reason_code: "" },
    { reason: "unsubscribed", source: "link", reason_code: null },
  ];

  // skynotify-backend main.go: DELETE needs manage, a bounce only (409 otherwise);
  // POST reactivate needs reactivate, an unsubscribe only. Source and code never decide.
  it("offers Kaldır only on a bounce to manage, Geri al only on an unsubscribe to reactivate", () => {
    for (const viewer of VIEWERS) {
      for (const row of ROWS) {
        const expected =
          row.reason === "bounce" ? (viewer.canManage ? "remove" : null) : viewer.canReactivate ? "reactivate" : null;
        assert.equal(rowAction(row, viewer.can), expected, `${viewer.name} × ${row.reason}/${row.source}/${row.reason_code}`);
      }
    }
  });

  it("shows the bounce rate and the soft bounces to manage, the reversals to reactivate, and an action column to either; all but the actions to DK", () => {
    assert.deepEqual(sectionParts(VIEWERS[0].can), { bounceRate: false, softBounces: false, reactivations: false, actions: false });
    assert.deepEqual(sectionParts(VIEWERS[1].can), { bounceRate: true, softBounces: true, reactivations: false, actions: true });
    assert.deepEqual(sectionParts(VIEWERS[2].can), { bounceRate: false, softBounces: false, reactivations: true, actions: true });
    assert.deepEqual(sectionParts(VIEWERS[3].can), { bounceRate: true, softBounces: true, reactivations: true, actions: true });
    assert.deepEqual(sectionParts(VIEWERS[4].can), { bounceRate: true, softBounces: true, reactivations: true, actions: false });
  });
});

describe("the repeated soft bounces", () => {
  it("are read by the role that removes a bounce, and not by the one that reverses an unsubscribe", () => {
    assert.equal(sectionParts(accessOf([ROLE.access, ROLE.suppressionsManage]).can).softBounces, true);
    assert.equal(sectionParts(accessOf([ROLE.access, ROLE.unsubscribesReactivate]).can).softBounces, false);
  });

  it("say why the last one came back, with its code", () => {
    assert.equal(softBounceReason({ last_code: "5.2.2" }), "Posta kutusu dolu · 5.2.2");
    assert.equal(softBounceReason({ last_code: "5.7.1" }), "Alıcının sunucusu reddetti · 5.7.1");
    assert.equal(softBounceReason({ last_code: "4.4.7" }), "4.4.7");
    assert.equal(softBounceReason({ last_code: "" }), "—");
  });

  it("ask the API for a page, with the search only when there is one", async () => {
    const { api, calls } = scriptedClient(json(200, [], { "X-Total-Count": "0" }), json(200, [], { "X-Total-Count": "0" }));
    await fetchSoftBouncePage(api, { page: 2, q: " ali " });
    await fetchSoftBouncePage(api, { page: 1 });
    assert.equal(calls[0].url, `${TEST_BASE_URL}/suppressions/soft-bounces?q=ali&_start=50&_end=100`);
    assert.equal(calls[1].url, `${TEST_BASE_URL}/suppressions/soft-bounces?_start=0&_end=50`);
  });
});
