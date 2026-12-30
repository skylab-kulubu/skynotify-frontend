/**
 * The Event status mails (core-backend docs/event-cancel.md#mails):
 * core.event-cancelled and core.event-reinstated. A guest gets the mail by
 * address, without EventId; a member's may come as a Notification of the same
 * key, which also lands in the inbox. SkyNotify renders the inbox text with
 * missingkey=error, so it reads only what core always sends.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { findTemplate } from "../../../emails";
import { fillSampleValues, referencedVariables, renderComponent } from ".";

/** What core-backend sends with the Notification: internal/eventstatusmail vars, FirstName and EventId. */
const CORE: Record<string, string[]> = {
  "core.event-cancelled": ["CancelReason", "EventBannerUrl", "EventId", "EventName", "EventStart", "FirstName", "Theme"],
  "core.event-reinstated": ["EventBannerUrl", "EventId", "EventName", "EventStart", "FirstName", "Theme"],
};

function inboxItem(key: string, vars: Record<string, unknown> = {}) {
  const meta = findTemplate(key)?.meta;
  const inbox = meta?.notification?.inbox;
  assert.ok(meta && inbox, `${key}: kutu metni yok`);
  const all = { ...meta.sample, ...vars };
  const fill = (part: string) => fillSampleValues(part, all, { as: "text" });
  return { title: fill(inbox.title), summary: fill(inbox.summary), link: fill(inbox.link) };
}

describe("core.event-cancelled and core.event-reinstated", () => {
  for (const key of Object.keys(CORE)) {
    it(`${key} reads what core sends, and EventId only for the inbox`, async () => {
      const template = findTemplate(key);
      assert.ok(template, `${key} yok`);
      const { meta, Component } = template;
      const result = await renderComponent(Component);
      assert.ok(result.ok, `${key} render edilmedi`);
      assert.deepEqual([...meta.variables].sort(), CORE[key]);
      assert.deepEqual(Object.keys(meta.sample).sort(), CORE[key]);
      const referenced = [...referencedVariables(result.html)].filter((name) => name !== "UnsubscribeUrl");
      assert.deepEqual(referenced.sort(), CORE[key].filter((name) => name !== "EventId"));
      const inbox = meta.notification?.inbox;
      assert.ok(inbox, `${key}: kutu metni yok`);
      assert.equal(inbox.title, meta.subject);
      for (const name of [inbox.title, inbox.summary, inbox.link].flatMap((part) => referencedVariables(part))) {
        assert.ok(CORE[key].includes(name), `${key}: kutu metni ${name} okuyor, core göndermiyor`);
      }
    });
  }

  it("the cancellation's reason is in the mail, never in the inbox item", async () => {
    const item = {
      title: "GECEKODU 2026 iptal edildi",
      summary: "14.03.2026 19:00 için planlanan etkinlik iptal edildi.",
      link: "/events/6f1c2b9e-4d3a-4b7e-9a51-0c8d2e7f4a19",
    };
    assert.deepEqual(inboxItem("core.event-cancelled"), item);
    assert.deepEqual(inboxItem("core.event-cancelled", { CancelReason: "" }), item);
    assert.deepEqual(inboxItem("core.event-cancelled", { EventStart: "" }), { ...item, summary: "Etkinlik iptal edildi." });

    const template = findTemplate("core.event-cancelled");
    assert.ok(template);
    const mail = await renderComponent(template.Component);
    assert.ok(mail.ok);
    for (const body of [mail.html, mail.plainText]) assert.ok(referencedVariables(body).includes("CancelReason"));
  });

  it("the undone cancellation's inbox item says the ticket holds", () => {
    assert.deepEqual(inboxItem("core.event-reinstated"), {
      title: "GECEKODU 2026 yeniden yayında",
      summary: "İptal geri alındı. Biletin geçerli.",
      link: "/events/6f1c2b9e-4d3a-4b7e-9a51-0c8d2e7f4a19",
    });
  });
});
