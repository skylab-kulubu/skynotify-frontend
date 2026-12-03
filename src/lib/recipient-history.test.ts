import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ApiError } from "./api/errors";
import { TEST_BASE_URL, json, scriptedClient } from "./api/testing";
import {
  addressProblem,
  clickedText,
  LAST_SEARCH_KEY,
  failureReason,
  forgetSearch,
  fetchHistoryPage,
  historyFacts,
  historyFailure,
  historyStatus,
  isReturn,
  openHistory,
  openedText,
  personName,
  recalledSearch,
  rememberSearch,
  sendKindLabel,
  subjectText,
  type HistoryItem,
} from "./recipient-history";

const item = (over: Partial<HistoryItem> = {}): HistoryItem => ({
  id: "q1",
  task_id: "0f5b8a52-1c1d-4f7e-9d61-3a2b1c0d9e8f",
  recipient_email: "ayse@ornek.com",
  recipient_full_name: "Ayşe Yılmaz",
  status: "sent",
  error: null,
  attempts: 1,
  skipped: false,
  undelivered: false,
  suppressed_but_sent: false,
  queued_at: "2026-11-24T07:12:00Z",
  sent_at: "2026-11-24T07:12:05Z",
  subject: "SKY LAB Kasım bülteni",
  content: "available",
  tracking: { tracked: true, first_open_at: null, first_likely_human_open_at: null, opens: 0, clicks: 0, last_clicked_at: null },
  send: { kind: "bulk", purpose: "duyuru", template_name: "Kasım bülteni", mail_list_name: "GECEKODU üyeleri" },
  ...over,
});

describe("Kişi geçmişi", () => {
  it("asks for one address a page at a time, trimmed", async () => {
    const { api, calls } = scriptedClient(json(200, [item()], { "X-Total-Count": "30" }), json(200, [], { "X-Total-Count": "30" }));
    const first = await fetchHistoryPage(api, "  ayse@ornek.com ", 1);
    await fetchHistoryPage(api, "ayse@ornek.com", 2);
    assert.equal(calls[0].url, `${TEST_BASE_URL}/recipients/history?email=ayse%40ornek.com&_start=0&_end=25`);
    assert.equal(calls[1].url, `${TEST_BASE_URL}/recipients/history?email=ayse%40ornek.com&_start=25&_end=50`);
    assert.equal(first.total, 30);
    assert.equal(first.items.length, 1);
  });

  it("counts the rows it got when the total does not reach the browser", async () => {
    const { api } = scriptedClient(json(200, [item(), item({ id: "q2" })]));
    assert.equal((await fetchHistoryPage(api, "ayse@ornek.com", 1)).total, 2);
  });

  it("does not ask about what is not an address: every read is recorded", () => {
    assert.equal(addressProblem(""), "Bir e-posta adresi yaz.");
    assert.equal(addressProblem("   "), "Bir e-posta adresi yaz.");
    assert.equal(addressProblem("ayse"), "Geçerli bir e-posta adresi yaz.");
    assert.equal(addressProblem("ayse@ornek"), "Geçerli bir e-posta adresi yaz.");
    assert.equal(addressProblem("ay se@ornek.com"), "Geçerli bir e-posta adresi yaz.");
    assert.equal(addressProblem(`${"a".repeat(311)}@ornek.com`), "Geçerli bir e-posta adresi yaz.");
    assert.equal(addressProblem(" Ayse.Yilmaz@Ornek.com "), null);
  });

  it("puts a refused address under the box, a missing role and the rest on a card", () => {
    assert.deepEqual(historyFailure(new ApiError(400, "validation.error")), { kind: "address", text: "Geçerli bir e-posta adresi yaz." });
    assert.equal(historyFailure(new ApiError(403, "server.forbidden")).kind, "forbidden");
    assert.equal(historyFailure(new ApiError(500, "server.internal_server_error")).kind, "other");
  });

  it("shows a mail sent to an address that does not exist as not reached", () => {
    assert.equal(historyStatus({ status: "sent", undelivered: false }), "sent");
    assert.equal(historyStatus({ status: "sent", undelivered: true }), "failed");
    assert.equal(historyStatus({ status: "processing" }), "processing");
    assert.equal(historyStatus({ status: "unknown" }), "pending");
  });

  it("names the send's kind and purpose, and an erased subject", () => {
    assert.equal(sendKindLabel({ kind: "bulk", purpose: "duyuru" }), "Toplu · duyuru");
    assert.equal(sendKindLabel({ kind: "system", purpose: "islem" }), "Sistem · işlem");
    assert.equal(sendKindLabel({ kind: "single" }), "Tek kişi");
    assert.equal(sendKindLabel(null), "");
    assert.equal(subjectText({ subject: "" }), "Konu yok");
  });

  it("says whether it was opened: a likely real opening's time, a prefetch, not seen, not tracked", () => {
    assert.match(openedText({ tracked: true, first_likely_human_open_at: "2026-11-24T07:31:00Z", first_open_at: "2026-11-24T07:20:00Z" }), /24 Kas 2026 10:31/);
    assert.equal(openedText({ tracked: true, first_open_at: "2026-11-24T07:20:00Z" }), "Otomatik");
    assert.equal(openedText({ tracked: true }), "Görülmedi");
    assert.equal(openedText({ tracked: false }), "—");
    assert.equal(openedText(null), "—");
    assert.equal(clickedText({ tracked: true, clicks: 2 }), "2");
    assert.equal(clickedText({ tracked: true, clicks: 0 }), "—");
    assert.equal(clickedText({ tracked: false, clicks: 3 }), "—");
  });

  it("says why a mail did not go in a few words", () => {
    assert.equal(failureReason("suppressed: dsn 5.1.10"), "Engellenen adres · dsn 5.1.10");
    assert.equal(failureReason("preference: opted_out"), "Duyuruları almak istemiyor");
    assert.equal(failureReason("preference: inactive"), "Hesap etkin değil");
    assert.equal(failureReason("reserved_domain: not sent, the address is in a domain reserved by RFC 2606/6761"), "Ayrılmış alan adı");
    assert.equal(failureReason("cancelled"), "Gönderim iptal edildi");
    assert.equal(failureReason("550 5.1.1 user unknown"), null);
    assert.equal(failureReason(null), null);
  });

  it("lists every fact of a mail its row opens to", () => {
    const facts = new Map(
      historyFacts(
        item({
          attempts: 3,
          send: { kind: "bulk", purpose: "duyuru", template_name: "Kasım bülteni", template_key: "kasim", mail_list_name: "GECEKODU üyeleri", category: "gecekodu" },
          tracking: { tracked: true, first_likely_human_open_at: "2026-11-24T07:31:00Z", opens: 4, clicks: 2, last_clicked_at: "2026-11-24T08:00:00Z" },
          content: "deleted",
        }),
      ),
    );
    assert.equal(facts.get("Gönderim"), "Kasım bülteni · Toplu · duyuru");
    assert.equal(facts.get("Liste"), "GECEKODU üyeleri");
    assert.equal(facts.get("Şablon kimliği"), "kasim");
    assert.equal(facts.get("Kategori"), "gecekodu");
    assert.equal(facts.get("Deneme"), "3");
    assert.equal(facts.get("Açılma sayısı"), "4");
    assert.match(facts.get("Tıklama") ?? "", /^2 · son: /);
    assert.equal(facts.get("İçerik"), "Silindi");
    assert.ok(facts.has("Sıraya alındı") && facts.has("Gönderildi"));
  });

  it("says why a skipped mail did not go, and why an untracked one was not followed", () => {
    const facts = new Map(
      historyFacts(item({ status: "failed", skipped: true, sent_at: null, error: "suppressed: dsn 5.1.1", tracking: { tracked: false, skip_reason: "not_delivered" } })),
    );
    assert.equal(facts.get("Neden"), "Engellenen adres · dsn 5.1.1");
    assert.equal(facts.get("Takip"), "Posta gitmedi");
    assert.ok(!facts.has("Gönderildi"));
    assert.ok(!facts.has("Açılma"));
  });

  it("names the person as the newest mail did, else by the address", () => {
    assert.equal(personName([item({ recipient_full_name: "" }), item({ recipient_full_name: "Ayşe Yılmaz" })], "ayse@ornek.com"), "Ayşe Yılmaz");
    assert.equal(personName([], " ayse@ornek.com "), "ayse@ornek.com");
  });

  describe("the remembered search", () => {
    const tab = () => {
      const items = new Map<string, string>();
      return {
        items,
        getItem: (key: string) => items.get(key) ?? null,
        setItem: (key: string, value: string) => void items.set(key, value),
        removeItem: (key: string) => void items.delete(key),
      };
    };
    const A = "0c9e4f6a-1b2d-4c3e-8f7a-9d0e1f2a3b4c";
    const B = "5d1f7a3b-2c4e-4d6f-8a9b-0c1d2e3f4a5b";

    it("gives the address back only to the person who searched it", () => {
      const store = tab();
      rememberSearch(A, "ayse@ornek.com", store);
      assert.equal(recalledSearch(A, store), "ayse@ornek.com");
      assert.equal(recalledSearch(B, store), null);
      assert.equal(recalledSearch(null, store), null);
    });

    it("keeps nothing for one without a subject, and ignores what is not its own record", () => {
      const store = tab();
      rememberSearch(null, "ayse@ornek.com", store);
      assert.equal(store.items.size, 0);
      store.setItem(LAST_SEARCH_KEY, "ayse@ornek.com");
      assert.equal(recalledSearch(A, store), null);
      store.setItem(LAST_SEARCH_KEY, JSON.stringify({ sub: A, email: "ayse" }));
      assert.equal(recalledSearch(A, store), null);
    });

    it("is gone after sign-out", () => {
      const store = tab();
      rememberSearch(A, "ayse@ornek.com", store);
      forgetSearch(store);
      assert.equal(store.items.has(LAST_SEARCH_KEY), false);
      assert.equal(recalledSearch(A, store), null);
    });

    it("counts a visit as the back button's return only by its flag", () => {
      assert.equal(isReturn(new URLSearchParams("geri=1")), true);
      assert.equal(isReturn(new URLSearchParams("")), false);
      assert.equal(isReturn(new URLSearchParams("geri=0")), false);
      assert.equal(isReturn(new URLSearchParams("email=ayse%40ornek.com")), false);
    });

    it("opens from a link with the address kept for the reader, never in the link", () => {
      const store = tab();
      const href = openHistory(A, " ayse@ornek.com ", store);
      assert.equal(href, "/people?geri=1");
      assert.equal(href?.includes("ayse"), false);
      assert.equal(recalledSearch(A, store), "ayse@ornek.com");
      assert.equal(recalledSearch(B, store), null);
    });

    it("opens nothing without a reader or an address", () => {
      const store = tab();
      assert.equal(openHistory(null, "ayse@ornek.com", store), null);
      assert.equal(openHistory(A, "", store), null);
      assert.equal(openHistory(A, "ayse", store), null);
      assert.equal(store.items.size, 0);
    });
  });
});
