import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { findTemplate } from "../../../emails";
import { fillSampleValues, renderComponent } from ".";

async function message() {
  const template = findTemplate("event.message");
  assert.ok(template);
  const rendered = await renderComponent(template.Component);
  assert.ok(rendered.ok);
  return { meta: template.meta, ...rendered };
}

describe("event.message", () => {
  it("keeps the full subject and message, limiting only the event name in the inbox", async () => {
    const { meta } = await message();
    assert.deepEqual(meta.variables, ["EventId", "EventName", "Title", "Message", "Paragraphs", "OrganizerName", "TicketUrl", "PreferencesUrl"]);
    assert.equal(meta.contentSensitive, true);
    assert.deepEqual(meta.sensitiveVariables, ["TicketUrl"]);
    assert.deepEqual(meta.notification, {
      category: "event.messages",
      required: false,
      lane: "system",
      defaultChannels: ["email", "inbox"],
      inbox: {
        title: '{{printf "%.118s" .EventName}}: {{.Title}}',
        summary: "{{.Message}}",
        link: "/events/{{.EventId}}",
      },
    });
    const vars = { EventName: "İ🌙".repeat(100), Title: "Ş".repeat(80), Message: "Ğ".repeat(1000) };
    assert.equal(fillSampleValues(meta.subject, vars, { as: "text" }), vars.EventName + ": " + vars.Title);
    const inbox = meta.notification.inbox;
    assert.equal(fillSampleValues(inbox.summary, vars, { as: "text" }), vars.Message);
    // Go printf counts code points, including a supplementary character as one.
    const limit = Number(inbox.title.match(/%\.(\d+)s/)?.[1]);
    assert.equal([...vars.EventName].slice(0, limit).length + 2 + [...vars.Title].length, 200);
  });

  it("renders each line as escaped text without interpreting the message as HTML", async () => {
    const { meta, html, plainText } = await message();
    for (const body of [html, plainText]) {
      assert.match(body, /{{range \.Paragraphs}}[\s\S]*?{{\.}}[\s\S]*?{{end}}/);
      assert.doesNotMatch(body, /safeHTML/);
    }
    // The preview leaves range blocks intact. Fill each line in the actual paragraph.
    const paragraph = html.match(/{{range \.Paragraphs}}\s*(<p[^>]+>{{\.}}<\/p>)\s*{{end}}/)?.[1];
    assert.ok(paragraph);
    const lines = ["Birinci satır", "<b>İkinci</b> & son"];
    const filled = lines.map((Line) => fillSampleValues(paragraph.replace("{{.}}", "{{.Line}}"), { Line })).join("");
    assert.match(filled, /Birinci satır<\/p><p[^>]+>&lt;b&gt;İkinci&lt;\/b&gt; &amp; son<\/p>/);
    assert.equal(meta.sample.Message, (meta.sample.Paragraphs as string[]).join("\n"));
  });

  it("shows the member's preferences or the guest's ticket and never an empty action", async () => {
    const { meta, html, plainText } = await message();
    for (const [body, as] of [[html, "html"], [plainText, "text"]] as const) {
      const preferences = "https://example.org/preferences";
      const fill = (vars: Record<string, unknown>) =>
        fillSampleValues(body, { ...meta.sample, PreferencesUrl: preferences, ...vars }, { as }).replace(/\s+/g, " ");
      const member = fill({});
      const reason = "Bu postayı GECEKODU 2026 etkinliğinde kaydın ya da bekleme listesinde yerin olduğu için aldın.";
      assert.ok(member.includes(reason));
      assert.ok(member.includes(preferences));
      assert.match(member, /Etkinlik mesajı postalarını kapat/);
      assert.doesNotMatch(member, /Kaydını görüntüle/);
      assert.ok(!member.includes(String(meta.sample.TicketUrl)));
      const guest = fill({ PreferencesUrl: "" });
      assert.ok(guest.includes(reason));
      assert.match(guest, /Kaydını görüntüle/);
      // The registration can no longer be cancelled once the event has started; the message can still come.
      assert.doesNotMatch(guest, /[iİ]ptal/);
      assert.ok(guest.includes(String(meta.sample.TicketUrl)));
      assert.ok(!guest.includes(preferences));
      assert.doesNotMatch(guest, /Etkinlik mesajı postalarını kapat/);
      assert.doesNotMatch(fill({ PreferencesUrl: "", TicketUrl: "" }), /Kaydını görüntüle|Etkinlik mesajı postalarını kapat/);
    }
  });
});
