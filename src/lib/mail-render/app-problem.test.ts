import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { findTemplate } from "../../../emails";
import { fillSampleValues, renderComponent } from ".";

describe("app.problem-answered", () => {
  it("keeps the plain-text answer in the mail and links the report from the inbox", async () => {
    const template = findTemplate("app.problem-answered");
    assert.ok(template);
    const { meta, Component } = template;
    const rendered = await renderComponent(Component);
    assert.ok(rendered.ok);
    assert.equal(meta.contentSensitive, true);
    assert.equal(meta.sensitiveVariables, undefined);
    assert.deepEqual(meta.variables, ["AppName", "ReportDate", "Answer", "ReportId"]);
    assert.deepEqual(meta.notification, {
      category: null, required: true, defaultChannels: ["email", "inbox"], lane: "system",
      inbox: {
        title: meta.subject,
        summary: "{{.ReportDate}} tarihli bildirimin yanıtlandı.",
        link: "/settings/problem-reports/{{.ReportId}}",
      },
    });
    const vars = { ...meta.sample, Answer: "İlk satır\n<b>Yanıt</b> & son" };
    const html = fillSampleValues(rendered.html, vars);
    assert.match(html, /İlk satır\n&lt;b&gt;Yanıt&lt;\/b&gt; &amp; son/);
    assert.match(html, /white-space:pre-wrap/);
    assert.ok(fillSampleValues(rendered.plainText, vars, { as: "text" }).includes(vars.Answer));
    assert.doesNotMatch(meta.subject, /Answer/);
    assert.doesNotMatch(JSON.stringify(meta.notification.inbox), /Answer/);
  });
});
