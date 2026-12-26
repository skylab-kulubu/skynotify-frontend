/**
 * What an approver is told before approving: each channel with at most how
 * many people, and when it goes. A backend that gives none of it leaves the
 * page as it was.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ApiClient } from "../api/client";
import type { ApprovalSchedule } from "./approvals";
import {
  approvedScheduleWords,
  channelReach,
  channelsOffered,
  deliveryChanges,
  deliveryInput,
  editedDelivery,
  goesWhen,
  inboxTextMissing,
  reachText,
  timePassed,
} from "./plan";

const NOW = new Date("2026-12-25T09:00:00Z");
const LATER = "2026-12-28T15:00:00Z";
const EARLIER = "2026-12-25T08:00:00Z";
const INBOX = { title: "Başvurular açıldı", summary: "Son gün 7 Nisan.", link: "/events/gecekodu" };

const template = { name: "Duyuru", republished: false };

const schedule = (over: Partial<ApprovalSchedule> = {}): ApprovalSchedule => ({
  scheduled_at: LATER,
  state: "proposed",
  fired_at: null,
  attempts: 0,
  error: null,
  next_attempt_at: null,
  ...over,
});

describe("the channels of a request", () => {
  const texts = (approval: Parameters<typeof channelReach>[0]) => channelReach(approval)?.map(reachText) ?? null;

  it("each say at most how many people it reaches while it can still go", () => {
    assert.deepEqual(texts({ state: "pending", channels: ["inbox", "email"], channel_counts: { email: 1318, inbox: 1204 } }), [
      "E-posta: en çok 1.318 kişi",
      "Uygulama içi kutu: en çok 1.204 kişi",
    ]);
  });

  it("say who of a form's respondents gets an item, in the words of Gözden geçir, until it went", () => {
    const inbox = (over: Partial<Parameters<typeof channelReach>[0]>) =>
      channelReach({ state: "pending", channels: ["email", "inbox"], channel_counts: { email: 24, inbox: 24 }, audience: { kind: "form" } as never, purpose: "duyuru", ...over })?.at(-1)?.notes;
    const members = "Yalnız hesabı olan ve duyuruyu alabilen yanıtlayanlara yazılır.";
    assert.deepEqual(inbox({}), [members]);
    assert.deepEqual(inbox({ channels: ["inbox"] }), [members, "E-posta gitmez; hesabı olmayan yanıtlayanlar hiçbir şey almaz."]);
    assert.deepEqual(inbox({ purpose: "islem" }), ["Yalnız hesabı olan yanıtlayanlara yazılır."]);
    assert.deepEqual(inbox({ state: "approved" }), []);
    assert.deepEqual(inbox({ audience: { kind: "mailing_list" } as never }), []);
  });

  it("say so when the number could not be read", () => {
    assert.deepEqual(texts({ state: "pending", channels: ["inbox"], channel_counts: { email: null, inbox: null } }), ["Uygulama içi kutu: kişi sayısı bilinmiyor"]);
  });

  it("carry no estimate once it went, and nothing on a backend before the channels", () => {
    assert.deepEqual(texts({ state: "approved", channels: ["email"], channel_counts: { email: 12, inbox: null } }), ["E-posta"]);
    assert.equal(texts({ state: "pending" }), null);
  });
});

describe("when a request goes", () => {
  it("is the time asked for, on the club's clock, or on approval", () => {
    assert.match(goesWhen({ state: "pending", schedule: schedule() }, NOW)!, /18:00.*İstanbul/);
    assert.equal(goesWhen({ state: "pending", schedule: null }, NOW), "Onaylanınca hemen");
    assert.equal(goesWhen({ state: "pending" }, NOW), null);
  });

  it("says when that time passed before anyone approved", () => {
    const passed = { state: "pending", schedule: schedule({ scheduled_at: EARLIER }) } as const;
    assert.equal(timePassed(passed, NOW), true);
    assert.match(goesWhen(passed, NOW)!, /, geçti$/);
    assert.equal(timePassed({ state: "pending", schedule: schedule({ state: "fire_failed", error: "approval_missing" }) }, NOW), true);
    assert.equal(timePassed({ state: "approved", schedule: schedule({ state: "scheduled", scheduled_at: EARLIER }) }, NOW), false);
  });

  it("once approved, tells where the send stands", () => {
    const words = (over: Partial<ApprovalSchedule>) => approvedScheduleWords({ state: "approved", schedule: schedule(over), template }, { mine: true, now: NOW })?.title ?? null;
    assert.equal(words({ state: "scheduled" }), "Onaylandı, gidiş saatini bekliyor");
    assert.equal(words({ state: "scheduled", scheduled_at: EARLIER }), "Onaylandı, gönderiliyor");
    assert.equal(words({ state: "scheduled", error: "audience_unavailable", next_attempt_at: LATER }), "Zamanında gönderilemedi, yeniden denenecek");
    assert.equal(words({ state: "fire_failed", error: "template_republished" }), "Gönderim başlatılamadı");
    assert.equal(words({ state: "cancelled" }), "Gönderim iptal edildi");
    assert.equal(words({ state: "fired" }), null);
    assert.equal(approvedScheduleWords({ state: "pending", schedule: schedule(), template }, { mine: true, now: NOW }), null);
  });

  it("says that one whose template was published again will not go, and what to do", () => {
    const item = { state: "approved", schedule: schedule({ state: "scheduled" }), template: { ...template, republished: true } } as const;
    const words = approvedScheduleWords(item, { mine: true, now: NOW })!;
    assert.equal(words.title, "Bu gönderim yapılmayacak");
    assert.equal(words.tone, "warning");
    assert.match(words.text, /“Duyuru”.*yeni sürümü yayımlandı.*Gönderimi iptal et ve yeni sürümle yeniden sun\.$/);
    assert.match(approvedScheduleWords(item, { mine: false, now: NOW })!.text, /isteyen yeni sürümle yeniden sunabilir\.$/);
    // Given up already: its reason is said.
    assert.equal(approvedScheduleWords({ ...item, schedule: schedule({ state: "fire_failed", error: "template_republished" }) }, { mine: true, now: NOW })!.title, "Gönderim başlatılamadı");
  });
});

describe("the edit of the channels and the inbox text", () => {
  const item = { channels: ["email", "inbox"] as const, inbox: INBOX };
  const input = deliveryInput(item)!;

  it("sends only what changed", () => {
    const body = (over: object) => {
      const edit = editedDelivery(item, { ...input, ...over });
      assert.ok(edit.ok);
      return edit.body;
    };
    assert.deepEqual(body({}), {});
    assert.deepEqual(body({ title: " Yeni başlık " }), { inbox: { ...INBOX, title: "Yeni başlık" } });
    assert.deepEqual(body({ inbox: false }), { channels: ["email"] });
    assert.deepEqual(body({ link: "" }), { inbox: { ...INBOX, link: null } });
  });

  it("needs a channel, and a title within the inbox's length", () => {
    assert.deepEqual(editedDelivery(item, { ...input, email: false, inbox: false }), { ok: false, problems: { channels: "En az bir kanal seç." } });
    assert.deepEqual(editedDelivery(item, { ...input, title: "  " }), { ok: false, problems: { title: "Kutu başlığını yaz." } });
    assert.deepEqual(editedDelivery(item, { ...input, title: "a".repeat(201) }), { ok: false, problems: { title: "En çok 200 karakter." } });
    assert.equal(editedDelivery(item, { ...input, title: "ş".repeat(200) }).ok, true);
  });

  it("reads as one row per part that differs", () => {
    assert.deepEqual(deliveryChanges({ channels: ["email"], inbox: null }, { channels: ["email", "inbox"], inbox: { ...INBOX, link: null } }), [
      { key: "channels", label: "Kanallar", before: "E-posta", after: "E-posta, Uygulama içi kutu" },
      { key: "title", label: "Kutu başlığı", before: null, after: INBOX.title },
      { key: "summary", label: "Kutu özeti", before: null, after: INBOX.summary },
    ]);
  });

  it("knows an erased inbox text from a request without the inbox", () => {
    assert.equal(inboxTextMissing({ channels: ["inbox"], inbox: null }), true);
    assert.equal(inboxTextMissing({ channels: ["email"], inbox: null }), false);
    assert.equal(inboxTextMissing({}), false);
  });
});

describe("whether the edit offers the channels", () => {
  const audience = (source: string | null) => ({ kind: "mailing_list", mail_list_id: "l", name: "x", source, recipient_full_name: null, recipient_email: null }) as never;
  const api = (mode: unknown) => ({ get: async () => mode }) as unknown as ApiClient;

  it("is for a club group, Teams or a form's respondents, while SkyNotify takes the inbox", async () => {
    const group = { channels: ["email"] as const, audience: audience("keycloak") };
    assert.equal(await channelsOffered(api({ inbox_available: true }), group), true);
    assert.equal(await channelsOffered(api({ inbox_available: false }), group), false);
    assert.equal(await channelsOffered(api({}), group), false);
    assert.equal(await channelsOffered(api({ inbox_available: true }), { channels: ["email"], audience: audience("operator") }), false);
    const form = { channels: ["email"] as const, audience: { kind: "form", source: "forms" } as never };
    assert.equal(await channelsOffered(api({ inbox_available: true }), form), true);
  });

  it("is always for a request with the inbox, never on a backend before the channels", async () => {
    const broken = { get: async () => Promise.reject(new Error("x")) } as unknown as ApiClient;
    assert.equal(await channelsOffered(broken, { channels: ["inbox"], audience: audience("keycloak") }), true);
    assert.equal(await channelsOffered(broken, { channels: ["email"], audience: audience("keycloak") }), false);
    assert.equal(await channelsOffered(api({ inbox_available: true }), { audience: audience("keycloak") }), false);
  });
});
