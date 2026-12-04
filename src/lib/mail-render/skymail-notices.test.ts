/**
 * The mails skymail-backend sends as Notifications (internal/mailnotify,
 * ortak kutu bilet 19). It passes exactly these variables, by these names:
 * a template that reads another prints nothing where SkyMail's value should
 * be. The person's choice (daily, instant, off) is SkyMail's, so the types
 * are optional and SkyMail sends allowed_channels ["email"].
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { findTemplate } from "../../../emails";
import { referencedVariables, renderComponent } from ".";

const SKYMAIL_SENDS: Record<string, string[]> = {
  "skymail.digest": ["UnreadCount", "NewCount", "Items", "MailUrl"],
  "skymail.new": ["UnreadCount", "NewCount", "Items", "MailUrl"],
  "skymail.team-digest": ["OpenCount", "QuestionCount", "TeamUrl", "QuestionsUrl"],
  // internal/mailboxsize (ticket 20): YK, when info@ passes its threshold.
  "skymail.mailbox-size": ["UsedGb", "QuotaGb", "Percent", "AlertPercent", "TeamUrl"],
};

async function rendered(key: string) {
  const template = findTemplate(key);
  assert.ok(template, `${key} is not in emails/index.ts`);
  const result = await renderComponent(template.Component);
  assert.ok(result.ok, `${key} does not render`);
  return { meta: template.meta, html: result.html };
}

describe("the SkyMail new mail notices", () => {
  for (const [key, sends] of Object.entries(SKYMAIL_SENDS)) {
    it(`${key} declares and reads exactly what skymail-backend sends`, async () => {
      const { meta, html } = await rendered(key);
      assert.deepEqual([...meta.variables].sort(), [...sends].sort());
      assert.deepEqual(Object.keys(meta.sample).sort(), [...sends].sort());
      for (const { name } of meta.requiredVariables ?? []) assert.ok(sends.includes(name), `${key}: ${name} is not sent`);
      const referenced = [...referencedVariables(html)].filter((name) => !["Email", "FullName", "UnsubscribeUrl"].includes(name));
      assert.deepEqual(referenced.sort(), [...sends].sort());
    });

    it(`${key} is an optional type, by e-mail only, on the system lane, in the skymail category`, async () => {
      const { meta } = await rendered(key);
      assert.deepEqual(meta.notification, { category: "skymail", required: false, defaultChannels: ["email"], lane: "system" });
    });
  }

  it("the team digest offers info@ / Sahipsiz only when something is open there", async () => {
    const { html } = await rendered("skymail.team-digest");
    const open = html.indexOf("{{if .OpenCount}}");
    const button = html.indexOf("{{.TeamUrl}}");
    assert.ok(open >= 0 && open < button, "the button is not inside {{if .OpenCount}}");
    assert.ok(html.indexOf("{{end}}", button) > button);
  });
});
