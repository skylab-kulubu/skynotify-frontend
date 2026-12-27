/**
 * Everything the Template seed sends, held to what SkyNotify takes
 * (server-rules.ts): every template and every Notification type of the repo,
 * as runSeed puts them on the wire.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { templates } from "../../../emails";
import { inboxTypes } from "../../../emails/inbox-types";
import { json } from "../api/testing";
import { runSeed, templateSources } from ".";
import { templateRefusals, typeRefusals, type TemplateWrite, type TypeWrite } from "./server-rules";

const sent: { key: string; type: boolean; body: unknown }[] = [];
await runSeed({
  baseUrl: "https://skynotify.example.test",
  token: "seed-token",
  templates: await templateSources(templates),
  inboxTypes,
  dryRun: false,
  force: { all: false, keys: [] },
  print: () => {},
  fetch: async (url, init) => {
    const path = new URL(String(url)).pathname;
    sent.push({ key: decodeURIComponent(path.split("/").at(-1) ?? ""), type: path.startsWith("/v1/notification_types/"), body: JSON.parse(String(init?.body)) });
    return json(200, { id: "id" });
  },
});

describe("what the seed sends", () => {
  it("is every template and every Notification type", () => {
    const keys = (type: boolean) => sent.filter((write) => write.type === type).map(({ key }) => key);
    assert.deepEqual(keys(false), templates.map(({ meta }) => meta.key));
    assert.deepEqual(keys(true), [...templates.filter(({ meta }) => meta.notification).map(({ meta }) => meta.key), ...inboxTypes.map(({ key }) => key)]);
  });

  for (const { key, type, body } of sent) {
    it(`${key}: SkyNotify takes the ${type ? "type" : "template"}`, () => {
      assert.deepEqual(type ? typeRefusals(key, body as TypeWrite) : templateRefusals(key, body as TemplateWrite), []);
    });
  }
});

describe("what SkyNotify refuses", () => {
  const type = (inbox: Partial<NonNullable<TypeWrite["inbox"]>> = {}, change: Partial<TypeWrite> = {}): TypeWrite => ({
    category: null,
    default_channels: ["email", "inbox"],
    lane: "system",
    inbox: { title: "{{.Name}}", summary: "", link: "", ...inbox },
    sample_variables: { Name: "Ada", Items: [] },
    ...change,
  });
  const mail = (change: Partial<TemplateWrite> = {}): TemplateWrite => ({
    name: "Ad",
    subject: "{{printf `%.60s` .Name}}",
    html_content: "<p>{{range $i, $x := .Items}}{{add1 $i}} {{$x.Title}}{{else}}{{safeHTML .Name}}{{end}}</p>",
    plain_text_content: "{{if and .Name (eq .Name `a`)}}a{{else if .Name}}b{{end}}",
    react_email_content: "x",
    contract_required_variables: [{ name: "Name" }],
    variable_labels: [],
    ...change,
  });

  it("nothing of a sound type and template", () => {
    assert.deepEqual(typeRefusals("team.poll.opened", type({ title: "{{if index . `Name`}}{{if le (len .Name) 60}}{{.Name}}{{end}}{{end}}", link: "/events/{{.Name}}" })), []);
    assert.deepEqual(templateRefusals("team.poll.opened", mail()), []);
  });

  const types: [string, string, TypeWrite, RegExp][] = [
    ["a key with an underscore", "team.task.due_soon", type(), /key/],
    ["a function that builds text", "a.b", type({ title: "{{printf `%.60s` .Name}}" }), /title: printf/],
    ["one in a condition", "a.b", type({ title: "{{.Name}}{{if ne (printf `%.60s` .Name) .Name}}…{{end}}" }), /title: printf/],
    ["one in a pipeline", "a.b", type({ summary: "{{.Name | html}}" }), /summary: html/],
    ["a block that does not end", "a.b", type({ title: "{{if .Name}}x" }), /title: if is not ended/],
    ["a template of its own", "a.b", type({ title: "{{define `x`}}y{{end}}z" }), /title: define/],
    ["a range inside a range", "a.b", type({ summary: "{{range .Items}}{{range $.Items}}x{{end}}{{end}}" }), /range/],
    ["a range over a number", "a.b", type({ summary: "{{range 9}}x{{end}}" }), /range/],
    ["a variable the sample does not have", "a.b", type({ title: "{{.Name}} {{.Other}}" }), /Other/],
    ["a title that renders empty", "a.b", type({ title: "{{if not .Name}}x{{end}}" }), /empty/],
    ["a title that renders too long", "a.b", type({}, { sample_variables: { Name: "ğ".repeat(201) } }), /too long/],
    ["another domain", "a.b", type({ link: "https://yildizskylab.com.example.com/" }), /link/],
    ["a host made of a variable", "a.b", type({ link: "https://{{.Name}}.yildizskylab.com/" }), /link/],
    ["an inbox without a text", "a.b", type({}, { inbox: undefined }), /inbox/],
    ["a text without the inbox", "a.b", type({}, { default_channels: ["email"] }), /inbox/],
    ["push without the inbox", "a.b", type({}, { default_channels: ["email", "push"], inbox: undefined }), /push/],
    ["a category's shape", "a.b", type({}, { category: "Etkinlik" }), /category/],
    ["a lane it does not know", "a.b", type({}, { lane: "fast" }), /lane/],
  ];
  for (const [what, key, body, why] of types) {
    it(what, () => assert.match(typeRefusals(key, body).join("\n"), why));
  }

  const mails: [string, TemplateWrite, RegExp][] = [
    ["a subject with a function the mailer does not have", mail({ subject: "{{upper .Name}}" }), /subject: upper/],
    ["a plain text with an unclosed action", mail({ plain_text_content: "{{.Name" }), /plain_text_content: an action/],
    ["an HTML with an end too many", mail({ html_content: "{{.Name}}{{end}}" }), /html_content: an end/],
    ["an HTML without a Required variable", mail({ html_content: "<p>x</p>" }), /Required variable Name/],
    ["an empty subject", mail({ subject: "" }), /subject is empty/],
    ["a blank label", mail({ variable_labels: [{ name: "Name", label: " " }] }), /label of Name/],
  ];
  for (const [what, body, why] of mails) {
    it(what, () => assert.match(templateRefusals("a.b.c", body).join("\n"), why));
  }
});
