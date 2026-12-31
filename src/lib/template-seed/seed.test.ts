/**
 * The Template seed, driven with a scripted fetch that answers the way
 * skynotify-backend's by-key upsert does (`PUT /v1/templates/by-key/{key}`,
 * ticket 09): what each request carries, which templates it forces, and what
 * a run prints and exits with when SkyNotify refuses a template an operator
 * changed.
 */
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { templates as repoTemplates } from "../../../emails";
import { inboxTypes } from "../../../emails/inbox-types";
import type { TemplateMeta } from "../../../emails/types";
import { json, scriptedFetch, type RecordedCall } from "../api/testing";
import { referencedVariables } from "../mail-render/go-template";
import { FIXED_PHONE_BODY, mayGoToPhone, PUSH_TYPES } from "../notification-types";
import { parseSeedArgs, runSeed, templateSources, type SeedRun, type RepoTemplate } from ".";

const BASE_URL = "https://skynotify.example.test";

function template(key: string, text: string, overrides: Partial<TemplateMeta> = {}): RepoTemplate {
  return {
    meta: {
      key,
      name: `Ad ${key}`,
      subject: `Konu ${key}`,
      system: false,
      contentSensitive: false,
      brand: "skylab",
      trigger: "test",
      variables: [],
      sample: {},
      ...overrides,
    },
    source: `import { Text } from "@react-email/components";\n\nexport default () => <Text>${text}</Text>;\n`,
  };
}

/** A template as the upsert answers with it. */
const seeded = (key: string) => json(200, { id: `id-${key}`, key, subject: `Konu ${key}` });

const operator = (name: string) => ({ kind: "operator", sub: `sub-${name}`, name });
const templateSeed = { kind: "template_seed", sub: "sub-seed", name: "service-account-skynotify-seed" };

/** A version as skynotify-backend's version routes summarise it. */
function summary(
  seq: number,
  author: { kind: string; sub: string; name: string },
  publishedAt: string | null,
  subject = "Konu",
  createdAt = publishedAt ?? "2026-09-20T09:00:00Z",
) {
  return {
    id: `v${seq}`,
    template_id: "id-template",
    seq,
    name: "Ad",
    subject,
    requested_subject: null,
    main_mode: "html",
    author,
    created_at: createdAt,
    published_at: publishedAt,
    base_version_id: null,
    current: false,
    discarded: false,
  };
}

/** skynotify-backend's refusal of a template an operator changed since the last seed. */
function refused(key: string, params: Record<string, unknown>): Response {
  return json(409, {
    code: "template.seed_conflict",
    message:
      "An operator changed this template since the last Template seed, so nothing was written. To overwrite it, seed with ?force=true.",
    params: {
      key,
      template_id: `id-${key}`,
      published_version: null,
      last_seed_version: null,
      operator_versions: [],
      subject: `Konu ${key}`,
      requested_subject: `Konu ${key}`,
      ...params,
    },
  });
}

/** Runs the seed and collects what it printed. */
async function run(options: Partial<SeedRun> & Pick<SeedRun, "templates" | "fetch">) {
  const lines: string[] = [];
  const exitCode = await runSeed({
    baseUrl: BASE_URL,
    token: "seed-token",
    dryRun: false,
    force: { all: false, keys: [] },
    print: (line) => lines.push(line),
    ...options,
  });
  return { exitCode, output: lines.join("\n") };
}

const bodyOf = (call: RecordedCall) => JSON.parse(call.body ?? "null") as Record<string, unknown>;

describe("the Template seed", () => {
  it("sends each template's own source as its JSX source, with the render the module makes of it", async () => {
    const welcome = template("core.welcome", "Hoş geldin", {
      system: true,
      contentSensitive: true,
      requiredVariables: [{ name: "link", reason: "Bağlantı." }],
    });
    const { fetch, calls } = scriptedFetch(seeded("core.welcome"));

    const { exitCode, output } = await run({ templates: [welcome], fetch });

    assert.equal(exitCode, 0, output);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].method, "PUT");
    assert.equal(calls[0].url, `${BASE_URL}/v1/templates/by-key/core.welcome`);
    assert.equal(calls[0].headers.get("Authorization"), "Bearer seed-token");
    const body = bodyOf(calls[0]);
    assert.equal(body.react_email_content, welcome.source);
    assert.equal(body.plain_text_content, "Hoş geldin");
    assert.match(String(body.html_content), /<p[^>]*>\s*Hoş geldin\s*<\/p>/);
    assert.deepEqual(
      {
        name: body.name,
        subject: body.subject,
        system: body.system,
        content_sensitive: body.content_sensitive,
        contract: body.contract_required_variables,
      },
      {
        name: "Ad core.welcome",
        subject: "Konu core.welcome",
        system: true,
        content_sensitive: true,
        contract: [{ name: "link", reason: "Bağlantı." }],
      },
    );
    assert.match(output, /✓ core\.welcome\s+id-core\.welcome/);
    assert.match(output, /1 şablon https:\/\/skynotify\.example\.test üzerine yazıldı\./);
  });

  it("sends the repo's labels of the variables a template declares, requires, samples or references, sorted", async () => {
    const templates = [
      template("core.certificate", '{"{{.EventName}}"} sertifikan', {
        subject: "{{.FullName}} için sertifika",
        variables: ["VerifyURL"],
        requiredVariables: [{ name: "VerifyURL", reason: "Doğrulama." }],
        sample: { Preheader: "Kısa", Unlabelled: "x" },
      }),
      template("core.welcome", "Hoş geldin"),
    ];
    const { fetch, calls } = scriptedFetch(seeded("core.certificate"), seeded("core.welcome"));

    const { exitCode, output } = await run({ templates, fetch });

    assert.equal(exitCode, 0, output);
    assert.deepEqual(bodyOf(calls[0]).variable_labels, [
      { name: "EventName", label: "Etkinlik adı" },
      { name: "FullName", label: "Alıcının adı" },
      { name: "Preheader", label: "Önizleme metni", description: "Posta kutusunda konunun yanında görünen kısa metin." },
      { name: "VerifyURL", label: "Doğrulama bağlantısı" },
    ]);
    // None is a decision too: SkyNotify then holds no repo labels for it.
    assert.deepEqual(bodyOf(calls[1]).variable_labels, []);
  });

  it("sends the sensitive variables a template lists, an empty list too, and leaves the field out when it lists none", async () => {
    const templates = [
      template("keycloak.verify-email", "Doğrula", { sensitiveVariables: ["link"] }),
      template("account.deletion-completed", "Silindi", { sensitiveVariables: [] }),
      template("core.welcome", "Hoş geldin"),
    ];
    const { fetch, calls } = scriptedFetch(
      seeded("keycloak.verify-email"),
      seeded("account.deletion-completed"),
      seeded("core.welcome"),
    );

    const { exitCode, output } = await run({ templates, fetch });

    assert.equal(exitCode, 0, output);
    assert.deepEqual(bodyOf(calls[0]).sensitive_variables, ["link"]);
    // [] clears the template's list on SkyNotify; it is a decision, so it is sent.
    assert.deepEqual(bodyOf(calls[1]).sensitive_variables, []);
    // Left out, SkyNotify keeps the list the template has — and a SkyNotify from
    // before the field never sees it.
    assert.equal("sensitive_variables" in bodyOf(calls[2]), false);
  });

  it("goes on past a template SkyNotify refuses, then lists it with why and how to force it, and fails", async () => {
    const templates = [
      template("free.basic", "Serbest"),
      template("keycloak.reset-password", "Parola"),
      template("core.welcome", "Hoş geldin"),
      template("core.certificate", "Sertifika"),
    ];
    const { fetch, calls } = scriptedFetch(
      seeded("free.basic"),
      refused("keycloak.reset-password", {
        rules: ["published_by_operator", "newer_operator_version"],
        published_version: { id: "v3", seq: 3, author: operator("Ada Yılmaz"), published_at: "2026-09-20T09:00:00Z" },
        last_seed_version: { id: "v1", seq: 1, author: templateSeed, published_at: "2026-09-01T09:00:00Z" },
        operator_versions: [
          { id: "v2", seq: 2, author: operator("Ada Yılmaz"), published_at: null },
          { id: "v3", seq: 3, author: operator("Ada Yılmaz"), published_at: "2026-09-20T09:00:00Z" },
          { id: "v4", seq: 4, author: operator("Can Demir"), published_at: null },
        ],
      }),
      refused("core.welcome", {
        rules: ["operator_subject"],
        subject: "Aramıza hoş geldin",
        requested_subject: "SKY LAB'e hoş geldin",
      }),
      seeded("core.certificate"),
    );

    const { exitCode, output } = await run({ templates, fetch });

    assert.equal(exitCode, 1, output);
    assert.equal(calls.length, 4, "the templates after a refused one are still seeded");
    assert.match(output, /✓ free\.basic/);
    assert.match(output, /✗ keycloak\.reset-password\s+reddedildi/);
    assert.match(output, /✓ core\.certificate/);
    assert.match(output, /2 şablon https:\/\/skynotify\.example\.test üzerine yazıldı\./);
    assert.match(output, /2 şablon reddedildi/);

    // Why, in the words of each rule that held, with the versions involved.
    assert.match(output, /Gönderilen sürüm #3 bir operatörün \(Ada Yılmaz\); son seed #1\./);
    assert.match(output, /Son seed'den sonra operatör sürümleri var: #2 taslak \(Ada Yılmaz\), #3 yayımlı \(Ada Yılmaz\), #4 taslak \(Can Demir\)\./);
    assert.match(output, /Konu operatörün: şu an "Aramıza hoş geldin", repo "SKY LAB'e hoş geldin" istiyor\./);

    // How to force each, and all of them at once.
    assert.match(output, /^ {4}Zorlamak için: corepack yarn emails:seed --force=keycloak\.reset-password$/m);
    assert.match(output, /^ {4}Zorlamak için: corepack yarn emails:seed --force=core\.welcome$/m);
    assert.match(output, /^Reddedilenlerin hepsini zorlamak için: corepack yarn emails:seed --force=keycloak\.reset-password,core\.welcome$/m);
    assert.match(output, /corepack yarn emails:seed --force-all/);
    assert.match(output, /geçmiş/, "says the operator's versions stay in the history");

    // The skipped ones in one line, and that they kept their old text, footer included,
    // so the operator is told (the SkyNotify rename window seeds without forcing).
    assert.match(output, /^Atlanan şablonlar: keycloak\.reset-password, core\.welcome$/m);
    assert.match(output, /alt bilgi dahil.*operatöre bildir/);
  });

  it("forces only the templates it is told to, and says what each force wrote over", async () => {
    const templates = [
      template("free.basic", "Serbest"),
      template("core.welcome", "Hoş geldin"),
      template("core.certificate", "Sertifika"),
      template("keycloak.reset-password", "Parola"),
    ];
    const named = scriptedFetch(
      seeded("free.basic"),
      json(200, {
        id: "id-core.welcome",
        overrode: {
          rules: ["published_by_operator", "newer_operator_version"],
          published_version: summary(3, operator("Can Demir"), "2026-09-22T09:00:00Z", "Aramıza hoş geldin"),
          operator_versions: [
            summary(3, operator("Can Demir"), "2026-09-22T09:00:00Z", "Aramıza hoş geldin"),
            summary(4, operator("Ada Yılmaz"), null, "Taslak", "2026-09-23T08:00:00Z"),
          ],
        },
      }),
      json(200, {
        id: "id-core.certificate",
        overrode: {
          rules: ["operator_subject"],
          published_version: summary(2, templateSeed, "2026-09-10T09:00:00Z", "Sertifikan hazır 🎓"),
          operator_versions: [],
        },
      }),
      seeded("keycloak.reset-password"),
    );

    const { exitCode, output } = await run({
      templates,
      fetch: named.fetch,
      force: { all: false, keys: ["core.welcome", "core.certificate", "keycloak.reset-password"] },
    });

    assert.equal(exitCode, 0, output);
    assert.deepEqual(
      named.calls.map(({ url }) => url),
      [
        `${BASE_URL}/v1/templates/by-key/free.basic`,
        `${BASE_URL}/v1/templates/by-key/core.welcome?force=true`,
        `${BASE_URL}/v1/templates/by-key/core.certificate?force=true`,
        `${BASE_URL}/v1/templates/by-key/keycloak.reset-password?force=true`,
      ],
    );
    assert.match(output, /✓ free\.basic\s+id-free\.basic$/m);
    assert.match(
      output,
      /✓ core\.welcome\s+id-core\.welcome {2}\(zorlandı: #3 yayımlanmış sürüm, Can Demir, 22 Eyl; #4 taslak, Ada Yılmaz, 23 Eyl — geçmişte duruyor, geri getirilebilir\)$/m,
    );
    assert.match(
      output,
      /✓ core\.certificate\s+id-core\.certificate {2}\(zorlandı: operatörün konusu "Sertifikan hazır 🎓" — geçmişte duruyor, geri getirilebilir\)$/m,
    );
    assert.match(output, /✓ keycloak\.reset-password\s+id-keycloak\.reset-password {2}\(zorlandı, ezilen yok\)$/m);

    const all = scriptedFetch(seeded("free.basic"), seeded("core.welcome"));
    await run({ templates, fetch: all.fetch, force: { all: true, keys: [] } });
    assert.ok(all.calls.every(({ url }) => url.endsWith("?force=true")), "--force-all forces every template");
  });

  // The Actions logs of this public repo are public: a run there names nobody,
  // while a person seeding in their own terminal still sees who changed what.
  it("names no operator when told to hide names, and says the same thing otherwise", async () => {
    const templates = [template("keycloak.reset-password", "Parola"), template("core.welcome", "Hoş geldin")];
    const { fetch } = scriptedFetch(
      refused("keycloak.reset-password", {
        rules: ["published_by_operator", "newer_operator_version"],
        published_version: { id: "v3", seq: 3, author: operator("Ada Yılmaz"), published_at: "2026-09-20T09:00:00Z" },
        last_seed_version: { id: "v1", seq: 1, author: templateSeed, published_at: "2026-09-01T09:00:00Z" },
        operator_versions: [
          { id: "v2", seq: 2, author: operator("Ada Yılmaz"), published_at: null },
          { id: "v4", seq: 4, author: operator("Can Demir"), published_at: null },
        ],
      }),
      json(200, {
        id: "id-core.welcome",
        overrode: {
          rules: ["published_by_operator"],
          published_version: summary(3, operator("Can Demir"), "2026-09-22T09:00:00Z", "Aramıza hoş geldin"),
          operator_versions: [summary(3, operator("Can Demir"), "2026-09-22T09:00:00Z", "Aramıza hoş geldin")],
        },
      }),
    );

    const { output } = await run({ templates, fetch, force: { all: false, keys: ["core.welcome"] }, hideNames: true });

    assert.doesNotMatch(output, /Ada Yılmaz|Can Demir/);
    assert.match(output, /Gönderilen sürüm #3 bir operatörün \(bir operatör\); son seed #1\./);
    assert.match(output, /Son seed'den sonra operatör sürümleri var: #2 taslak \(bir operatör\), #4 taslak \(bir operatör\)\./);
    assert.match(output, /zorlandı: #3 yayımlanmış sürüm, bir operatör, 22 Eyl/);
  });

  // A report must not be more fragile than what it reports on: one malformed
  // timestamp in an answer must not throw away the list of refused templates.
  it("says a missing or malformed date instead of losing the report to it", async () => {
    const templates = [template("core.welcome", "Hoş geldin"), template("core.certificate", "Sertifika")];
    const scripted = scriptedFetch(
      json(200, {
        id: "id-core.welcome",
        overrode: {
          rules: ["published_by_operator"],
          published_version: summary(3, operator("Can Demir"), "bozuk", "Konu", ""),
          operator_versions: [summary(4, operator("Ada Yılmaz"), null, "Taslak", "")],
        },
      }),
      refused("core.certificate", { rules: ["published_by_operator"] }),
    );

    const { exitCode, output } = await run({
      templates,
      fetch: scripted.fetch,
      force: { all: false, keys: ["core.welcome"] },
    });

    assert.equal(exitCode, 1, output);
    assert.match(output, /#3 yayımlanmış sürüm, Can Demir, tarih yok; #4 taslak, Ada Yılmaz, tarih yok/);
    assert.match(output, /core\.certificate/, "the refused template is still reported");
  });

  it("stops at an answer that is not a refusal, says why, and still lists what was refused before it", async () => {
    const templates = [template("free.basic", "Serbest"), template("core.welcome", "Hoş geldin"), template("core.certificate", "Sertifika")];
    const { fetch, calls } = scriptedFetch(
      refused("free.basic", { rules: ["newer_operator_version"], operator_versions: [{ id: "v2", seq: 2, author: operator("Ada Yılmaz"), published_at: null }] }),
      json(401, { code: "server.unauthorized", message: "Unauthorized" }),
    );

    const { exitCode, output } = await run({ templates, fetch });

    assert.equal(exitCode, 1, output);
    assert.equal(calls.length, 2, "nothing is sent after a failure that is not a refusal");
    assert.match(output, /✗ core\.welcome\s+yazılamadı: HTTP 401 server\.unauthorized/);
    assert.match(output, /Oturumun sona erdi/, "says why in Turkish");
    assert.match(output, /core\.certificate/, "names what was not tried");
    assert.match(output, /1 şablon reddedildi/);
    assert.match(output, /--force=free\.basic/);
  });

  it("reports what it refused before an answer it cannot read, and fails", async () => {
    const templates = [template("free.basic", "Serbest"), template("core.welcome", "Hoş geldin"), template("core.certificate", "Sertifika")];
    const { fetch, calls } = scriptedFetch(
      refused("free.basic", { rules: ["newer_operator_version"], operator_versions: [summary(2, operator("Ada Yılmaz"), null)] }),
      new Response("<html>Bad Gateway</html>", { status: 200, headers: { "Content-Type": "text/html" } }),
    );

    const { exitCode, output } = await run({ templates, fetch });

    assert.equal(exitCode, 1, output);
    assert.equal(calls.length, 2);
    assert.match(output, /✗ core\.welcome\s+yazılamadı: sunucudan okunamayan bir yanıt geldi \(HTTP 200\)/);
    assert.match(output, /denenmeyenler: core\.certificate/);
    assert.match(output, /1 şablon reddedildi/);
    assert.match(output, /--force=free\.basic/);
  });

  it("sends nothing when a template's source does not render, and says which", async () => {
    const broken = { ...template("core.welcome", "Hoş geldin"), source: "export default () => <p>Kırık</p" };
    const { fetch, calls } = scriptedFetch();

    const { exitCode, output } = await run({ templates: [template("free.basic", "Serbest"), broken], fetch });

    assert.equal(exitCode, 1, output);
    assert.equal(calls.length, 0);
    assert.match(output, /core\.welcome: Kod derlenemedi/);
  });

  it("sends nothing in a dry run, and lists each template with what the run would force", async () => {
    const templates = [template("free.basic", "Serbest"), template("core.welcome", "Hoş geldin", { system: true })];
    const { fetch, calls } = scriptedFetch();

    const { exitCode, output } = await run({ templates, fetch, dryRun: true, token: "", force: { all: false, keys: ["core.welcome"] } });

    assert.equal(exitCode, 0, output);
    assert.equal(calls.length, 0);
    assert.match(output, /kuru çalışma/);
    assert.match(output, /^· free\.basic\s+"Konu free\.basic"$/m);
    assert.match(output, /^· core\.welcome\s+\[sistem\] \[zorla\] "Konu core\.welcome"$/m);
    assert.doesNotMatch(output, /yazıldı/);
  });
});

describe("the Template seed's Notification types", () => {
  const ticket = () =>
    template("event.ticket-created", "Biletin hazır", {
      sample: { EventName: "Kodlama Gecesi", Venue: "Davutpaşa", EventId: "evt-1", FullName: "Ayşe Kaya" },
      notification: {
        category: null,
        required: true,
        defaultChannels: ["email", "inbox", "push"],
        lane: "system",
        inbox: { title: "{{.EventName}} biletin hazır", summary: "{{.Venue}}", link: "/events/{{.EventId}}" },
      },
    });

  it("writes a template's Notification type after the template, and none for a template without one", async () => {
    const { fetch, calls } = scriptedFetch(seeded("event.ticket-created"), json(200, {}), seeded("core.welcome"));

    const { exitCode, output } = await run({ templates: [ticket(), template("core.welcome", "Hoş geldin")], fetch });

    assert.equal(exitCode, 0, output);
    assert.deepEqual(
      calls.map((call) => `${call.method} ${call.url}`),
      [
        `PUT ${BASE_URL}/v1/templates/by-key/event.ticket-created`,
        `PUT ${BASE_URL}/v1/notification_types/event.ticket-created`,
        `PUT ${BASE_URL}/v1/templates/by-key/core.welcome`,
      ],
    );
    assert.equal(calls[1].headers.get("Authorization"), "Bearer seed-token");
    assert.deepEqual(bodyOf(calls[1]), {
      category: null,
      required: true,
      default_channels: ["email", "inbox", "push"],
      lane: "system",
      inbox: { title: "{{.EventName}} biletin hazır", summary: "{{.Venue}}", link: "/events/{{.EventId}}" },
      // Without the recipient's own name: an inbox text cannot read it.
      sample_variables: { EventName: "Kodlama Gecesi", Venue: "Davutpaşa", EventId: "evt-1" },
    });
    assert.match(output, /2 şablon ve 1 bildirim türü/);
  });

  it("writes the type of a template SkyNotify refused: the template is there, with the operator's text", async () => {
    const { fetch, calls } = scriptedFetch(refused("event.ticket-created", { rules: ["operator_subject"] }), json(200, {}));

    const { exitCode, output } = await run({ templates: [ticket()], fetch });

    assert.equal(exitCode, 1, output);
    assert.equal(calls[1].url, `${BASE_URL}/v1/notification_types/event.ticket-created`);
    assert.match(output, /bildirim türü/);
  });

  it("stops and fails when SkyNotify refuses a type, and says why", async () => {
    const { fetch, calls } = scriptedFetch(
      seeded("event.ticket-created"),
      json(400, { code: "notification_type.inbox_variant_invalid", message: "bad link", params: { part: "link" } }),
    );

    const { exitCode, output } = await run({ templates: [ticket(), template("core.welcome", "Hoş geldin")], fetch });

    assert.equal(exitCode, 1, output);
    assert.equal(calls.length, 2);
    assert.match(output, /bildirim türü yazılamadı: HTTP 400 notification_type\.inbox_variant_invalid/);
    assert.match(output, /denenmeyenler: core\.welcome/);
  });

  const inboxText = { title: "Eklendi", summary: "{{.Count}} kayıt", link: "" };
  const inboxOnly = (key: string) => ({
    key,
    trigger: "test",
    variables: ["Count"],
    notification: { category: null, required: true, defaultChannels: ["inbox"] as ["inbox"], lane: "system" as const, inbox: inboxText, sample: { Count: 2 } },
  });

  it("writes a type that goes to the inbox alone after the templates, with no template of its own", async () => {
    const { fetch, calls } = scriptedFetch(seeded("core.welcome"), json(200, {}));

    const { exitCode, output } = await run({ templates: [template("core.welcome", "Hoş geldin")], inboxTypes: [inboxOnly("core.linked")], fetch });

    assert.equal(exitCode, 0, output);
    assert.deepEqual(calls.map(({ url }) => url), [`${BASE_URL}/v1/templates/by-key/core.welcome`, `${BASE_URL}/v1/notification_types/core.linked`]);
    assert.deepEqual(bodyOf(calls[1]), { category: null, required: true, default_channels: ["inbox"], lane: "system", inbox: inboxText, sample_variables: { Count: 2 } });
    assert.match(output, /1 şablon ve 1 bildirim türü/);
  });

  it("stops at an inbox type SkyNotify refuses, and tries none once a template failed", async () => {
    const inboxTypes = [inboxOnly("core.linked"), inboxOnly("core.later")];
    const refusedType = scriptedFetch(json(400, { code: "notification_type.inbox_variant_invalid", message: "bad link" }));
    const first = await run({ templates: [], inboxTypes, fetch: refusedType.fetch });
    assert.equal(first.exitCode, 1, first.output);
    assert.equal(refusedType.calls.length, 1);
    assert.match(first.output, /core\.linked\s+bildirim türü yazılamadı[\s\S]*denenmeyenler: core\.later/);

    const failedTemplate = scriptedFetch(json(500, { code: "server.internal", message: "x" }));
    const second = await run({ templates: [template("core.welcome", "Hoş geldin")], inboxTypes, fetch: failedTemplate.fetch });
    assert.equal(second.exitCode, 1, second.output);
    assert.equal(failedTemplate.calls.length, 1);
    assert.match(second.output, /denenmeyenler: core\.linked, core\.later/);
  });

  const typeConflict = (params: Record<string, unknown> = {}) =>
    json(409, {
      code: "notification_type.seed_conflict",
      message: "An operator changed this notification type since the last Template seed, so nothing was written.",
      params: { changed_by_name: "Deniz Operatör", changed_at: "2026-12-20T09:00:00Z", fields: ["default_channels", "inbox.title"], ...params },
    });

  it("goes on past a type an operator changed, lists it and fails at the end", async () => {
    const { fetch, calls } = scriptedFetch(
      seeded("event.ticket-created"),
      typeConflict(),
      seeded("core.welcome"),
      typeConflict({ fields: ["inbox.link"] }),
      json(200, {}),
    );

    const { exitCode, output } = await run({
      templates: [ticket(), template("core.welcome", "Hoş geldin")],
      inboxTypes: [inboxOnly("core.linked"), inboxOnly("core.later")],
      fetch,
    });

    assert.equal(exitCode, 1, output);
    assert.equal(calls.length, 5);
    assert.ok(calls.every(({ url }) => !url.includes("force")));
    assert.match(output, /2 şablon ve 1 bildirim türü/);
    assert.match(output, /2 bildirim türü reddedildi: .*yalnız örnek değişkenleri yazıldı\./);
    assert.match(output, /event\.ticket-created\n\s+Deniz Operatör, 20 Ara; repodan farklı: kanallar, kutu başlığı\n.*--force=event\.ticket-created/);
    assert.match(output, /core\.linked\n.*repodan farklı: kutu bağlantısı\n.*--force=core\.linked/);
    assert.doesNotMatch(output, /Seed durdu/);

    const hidden = scriptedFetch(typeConflict());
    const inPublic = await run({ templates: [], inboxTypes: [inboxOnly("core.linked")], fetch: hidden.fetch, hideNames: true });
    assert.match(inPublic.output, /bir operatör, 20 Ara/);
    assert.doesNotMatch(inPublic.output, /Deniz/);
  });

  it("forces a type with its key, one without a template too", async () => {
    const { fetch, calls } = scriptedFetch(seeded("event.ticket-created"), json(200, {}), json(200, {}), json(200, {}));
    const { exitCode, output } = await run({
      templates: [ticket()],
      inboxTypes: [inboxOnly("core.linked"), inboxOnly("core.later")],
      fetch,
      force: { all: false, keys: ["event.ticket-created", "core.linked"] },
    });
    assert.equal(exitCode, 0, output);
    assert.deepEqual(calls.map(({ url }) => url.endsWith("?force=true")), [true, true, true, false]);
  });

  it("have a sample for every variable their inbox text reads", () => {
    const typed = [
      ...repoTemplates.map(({ meta }) => ({ key: meta.key, sample: meta.notification?.sample ?? meta.sample, inbox: meta.notification?.inbox })),
      ...inboxTypes.map(({ key, notification }) => ({ key, sample: notification.sample, inbox: notification.inbox })),
    ];
    for (const { key, sample, inbox } of typed) {
      for (const text of inbox ? [inbox.title, inbox.summary, inbox.link] : []) {
        for (const name of referencedVariables(text)) assert.ok(name in sample, `${key}: ${name}`);
      }
    }
  });

  // SkyNotify writes no inbox item whose text reads a variable the sender left
  // out, and an operator writes the text by the sample: what a sender never
  // sends, or sends only at times, is not in it.
  it("sample no variable their sender may leave out", () => {
    const ticketPage = ["TicketUrl", "TicketQrUrl", "TicketCode"];
    const leftOut: Record<string, string[]> = {
      "account.primary-email-changed": ["SecureAccountUrl"],
      "account.security-alert": ["DeviceLabel", "IpAddress", "Location", "SecureAccountUrl"],
      "event.changed": ticketPage,
      "event.ticket-created": [...ticketPage, "EventUrl"],
      "event.updated": [...ticketPage, "EventUrl"],
      "event.waitlist-promoted": ticketPage,
      "forms.attempt-update": ["deadlineAt", "minutes", "duration", "nextFormId"],
      "forms.status-changed": ["reviewedAt", "nextFormId", "questionCount", "linkedFormId"],
    };
    for (const [key, names] of Object.entries(leftOut)) {
      const meta = repoTemplates.find((entry) => entry.meta.key === key)!.meta;
      const sample = meta.notification?.sample ?? meta.sample;
      assert.deepEqual(names.filter((name) => name in sample), [], key);
    }
  });

  it("have no template for the types that go to the inbox alone, and list them in a dry run", async () => {
    for (const { key } of inboxTypes) assert.ok(!repoTemplates.some(({ meta }) => meta.key === key), key);
    const { fetch, calls } = scriptedFetch();
    const { output } = await run({ templates: [], inboxTypes, fetch, dryRun: true });
    assert.equal(calls.length, 0);
    assert.match(output, /core\.guest-items-linked.*\[bildirim türü\] yalnız kutu/);
  });

  it("marks the types in a dry run", async () => {
    const { fetch, calls } = scriptedFetch();
    const { exitCode, output } = await run({ templates: [ticket()], fetch, dryRun: true });
    assert.equal(exitCode, 0, output);
    assert.equal(calls.length, 0);
    assert.match(output, /event\.ticket-created.*\[bildirim türü\]/);
  });

  it("are stated in the repo with an inbox text exactly when they go to the inbox", () => {
    const typed = repoTemplates.filter(({ meta }) => meta.notification);
    assert.ok(typed.some(({ meta }) => meta.key === "event.ticket-created"));
    for (const { meta } of typed) {
      const n = meta.notification!;
      assert.equal(n.inbox !== undefined, n.defaultChannels.includes("inbox"), meta.key);
      assert.ok(n.inbox === undefined || /^\/[^/]/.test(n.inbox.link) || n.inbox.link.startsWith("https://"), meta.key);
      assert.ok(!/\.(FullName|Email)\b/.test(JSON.stringify(n.inbox ?? {})), `${meta.key}: the inbox text reads no person`);
    }
    const ticketType = typed.find(({ meta }) => meta.key === "event.ticket-created")!.meta.notification!;
    assert.deepEqual(
      { required: ticketType.required, lane: ticketType.lane, channels: ticketType.defaultChannels, category: ticketType.category },
      { required: true, lane: "system", channels: ["email", "inbox", "push"], category: null },
    );
    assert.equal(ticketType.inbox?.link, "/events/{{.EventId}}");
    // core-backend tells Ticket holders of an Event's new time or place
    // (EVENT_UPDATED_NOTIFICATION): a required type, like the ticket.
    const updatedType = typed.find(({ meta }) => meta.key === "event.updated")?.meta.notification;
    assert.deepEqual(
      updatedType && { required: updatedType.required, lane: updatedType.lane, channels: updatedType.defaultChannels, category: updatedType.category },
      { required: true, lane: "system", channels: ["email", "inbox", "push"], category: null },
    );
    assert.equal(updatedType?.inbox?.link, "/events/{{.EventId}}");
  });

  it("go by push only for the types whose inbox text may stand on a lock screen", () => {
    const pushed = [...repoTemplates.map(({ meta }) => meta), ...inboxTypes].filter((meta) => (meta.notification?.defaultChannels as string[] | undefined)?.includes("push"));
    assert.deepEqual(pushed.map(({ key }) => key).sort(), [...PUSH_TYPES].sort());
    // Every name in a sample, an item's too: an operator's inbox text is
    // checked by it, here and on the server.
    const names = (value: unknown): string[] =>
      Array.isArray(value) ? value.flatMap(names) : value && typeof value === "object" ? Object.entries(value).flatMap(([name, inner]) => [name, ...names(inner)]) : [];
    for (const { key, notification } of pushed) {
      const { inbox } = notification!;
      for (const part of ["title", "summary", "link"] as const) {
        assert.deepEqual(referencedVariables(inbox![part]).filter((name) => !mayGoToPhone(key, part, name)), [], `${key} ${part}`);
      }
      assert.ok(notification!.sample, `${key}: the template's whole sample would be offered`);
      // A task's title and date are for the summary, which the phone does not show.
      assert.deepEqual(names(notification!.sample).filter((name) => !(["title", "link"] as const).some((part) => mayGoToPhone(key, part, name))), FIXED_PHONE_BODY.has(key) ? ["TaskTitle", "DueAt"] : [], key);
      // The phone opens the Event, and iOS groups an Event's notifications by
      // it; SkyNotify asks core about a task's push by the Team in its link.
      if (/^(event\.|competition\.|core\.(event|feedback)-)/.test(key)) assert.equal(inbox!.link, "/events/{{.EventId}}", key);
      if (FIXED_PHONE_BODY.has(key)) assert.equal(inbox!.link, "https://admin.yildizskylab.com/my-teams/{{.TeamId}}/tasks/{{.TeamTaskId}}", key);
    }
  });

  it("register the four Forms mails as required, e-mail only, system lane types", async () => {
    const keys = ["forms.form-copy", "forms.status-changed", "forms.attempt-update", "forms.pending-reminder"];
    for (const key of keys) {
      const n = repoTemplates.find(({ meta }) => meta.key === key)?.meta.notification;
      assert.deepEqual(
        n && { required: n.required, lane: n.lane, channels: n.defaultChannels, category: n.category, inbox: n.inbox },
        { required: true, lane: "system", channels: ["email"], category: null, inbox: undefined },
        key,
      );
    }
    const { fetch, calls } = scriptedFetch();
    const forms = repoTemplates
      .filter(({ meta }) => keys.includes(meta.key))
      .map(({ meta }) => template(meta.key, meta.name, { notification: meta.notification }));
    const { exitCode, output } = await run({ templates: forms, fetch, dryRun: true });
    assert.equal(exitCode, 0, output);
    assert.equal(calls.length, 0);
    for (const key of keys) assert.match(output, new RegExp(`${key.replace(".", "\\.")}.*\\[bildirim türü\\]`));
  });
  it("register the Ticket status, reminder, event change, event status and door mails as required, system lane types by e-mail and the inbox", async () => {
    const keys = [
      "event.ticket-cancelled", "event.waitlist-joined", "event.waitlist-promoted", "event.registration-full", "event.reminder",
      "event.attendance-welcome", "event.attendance-recorded", "event.attendance-day-summary",
      "event.changed", "event.door-staff-added",
      "core.event-cancelled", "core.event-reinstated",
    ];
    for (const key of keys) {
      const n = repoTemplates.find(({ meta }) => meta.key === key)?.meta.notification;
      assert.deepEqual(
        n && { required: n.required, lane: n.lane, channels: n.defaultChannels, category: n.category, link: n.inbox?.link },
        { required: true, lane: "system", channels: PUSH_TYPES.has(key) ? ["email", "inbox", "push"] : ["email", "inbox"], category: null, link: "/events/{{.EventId}}" },
        key,
      );
    }
    const { fetch, calls } = scriptedFetch();
    const typed = repoTemplates
      .filter(({ meta }) => keys.includes(meta.key))
      .map(({ meta }) => template(meta.key, meta.name, { notification: meta.notification }));
    const { exitCode, output } = await run({ templates: typed, fetch, dryRun: true });
    assert.equal(exitCode, 0, output);
    assert.equal(calls.length, 0);
    for (const key of keys) assert.match(output, new RegExp(`${key.replace(".", "\\.")}.*\\[bildirim türü\\]`));
  });

  it("register the certificate, club address, management and account security mails as required, system lane types by e-mail and the inbox, some by push too", () => {
    const keys = [
      "core.certificate", "skymail.club-address-added", "skymail.club-address-removed",
      "club.management-term", "club.privilege-change", "account.security-alert",
    ];
    for (const key of keys) {
      const n = repoTemplates.find(({ meta }) => meta.key === key)?.meta.notification;
      assert.deepEqual(
        n && { required: n.required, lane: n.lane, channels: n.defaultChannels, category: n.category },
        { required: true, lane: "system", channels: PUSH_TYPES.has(key) ? ["email", "inbox", "push"] : ["email", "inbox"], category: null },
        key,
      );
    }
  });

  it("register the approval, problem report, app role, competition, award certificate, revoked certificate and club membership mails as required, system lane types by e-mail and the inbox, some by push too", () => {
    const keys = [
      "mail.approval-requested", "mail.approval-resolved", "app.problem-reported", "club.app-role",
      "competition.entry-added", "competition.entry-removed", "competition.result-published", "core.certificate-revoked",
      "core.award-certificate", "club.membership-recorded", "club.membership-cancelled",
    ];
    for (const key of keys) {
      const n = repoTemplates.find(({ meta }) => meta.key === key)?.meta.notification;
      assert.deepEqual(
        n && { required: n.required, lane: n.lane, channels: n.defaultChannels, category: n.category },
        { required: true, lane: "system", channels: PUSH_TYPES.has(key) ? ["email", "inbox", "push"] : ["email", "inbox"], category: null },
        key,
      );
    }
  });

  it("register every team work mail as an optional type of the team work category, by e-mail and the inbox, the tasks by push too", () => {
    const teamWork = repoTemplates.filter(({ meta }) => meta.key.startsWith("team."));
    assert.equal(teamWork.length, 13);
    for (const { meta: { key, notification: n } } of teamWork) {
      assert.deepEqual(
        n && { required: n.required, lane: n.lane, channels: n.defaultChannels, category: n.category },
        { required: false, lane: "system", channels: PUSH_TYPES.has(key) ? ["email", "inbox", "push"] : ["email", "inbox"], category: "team.calisma" },
        key,
      );
    }
  });

  it("name only categories SkyNotify takes: it refuses any other, and the seed stops there", () => {
    for (const meta of [...repoTemplates.map(({ meta }) => meta), ...inboxTypes]) {
      const category = meta.notification?.category ?? null;
      // skynotify-backend notification_types_category_format.
      assert.ok(category === null || /^[a-z0-9][a-z0-9._-]{0,62}[a-z0-9]$/.test(category), `${meta.key}: ${category}`);
    }
  });

  it("registers the old address's notice of a changed primary address by e-mail only: its reader may have lost the inbox", () => {
    const n = repoTemplates.find(({ meta }) => meta.key === "account.primary-email-changed")?.meta.notification;
    assert.deepEqual(
      n && { category: n.category, required: n.required, defaultChannels: n.defaultChannels, lane: n.lane, inbox: n.inbox },
      { category: null, required: true, defaultChannels: ["email"], lane: "system", inbox: undefined },
    );
  });
});

describe("the seed's command line", () => {
  const keys = ["free.basic", "core.welcome", "keycloak.reset-password"];

  it("forces nothing, checks freshness and writes by default", () => {
    assert.deepEqual(parseSeedArgs([], keys, keys), { ok: true, dryRun: false, allowStale: false,
      hideNames: false, force: { all: false, keys: [] } });
  });

  it("reads --dry-run, --force=<key>[,<key>] (repeatable), --force-all, --allow-stale and --hide-names", () => {
    assert.deepEqual(parseSeedArgs(["--dry-run"], keys, keys), { ok: true, dryRun: true, allowStale: false,
      hideNames: false, force: { all: false, keys: [] } });
    assert.deepEqual(parseSeedArgs(["--force=core.welcome,keycloak.reset-password"], keys, keys), {
      ok: true,
      dryRun: false,
      allowStale: false,
      hideNames: false,
      force: { all: false, keys: ["core.welcome", "keycloak.reset-password"] },
    });
    assert.deepEqual(parseSeedArgs(["--force=core.welcome", "--force=free.basic,core.welcome", "--"], keys, keys), {
      ok: true,
      dryRun: false,
      allowStale: false,
      hideNames: false,
      force: { all: false, keys: ["core.welcome", "free.basic"] },
    });
    assert.deepEqual(parseSeedArgs(["--force-all", "--dry-run"], keys, keys), {
      ok: true,
      dryRun: true,
      allowStale: false,
      hideNames: false,
      force: { all: true, keys: [] },
    });
    assert.deepEqual(parseSeedArgs(["--allow-stale"], keys, keys), { ok: true, dryRun: false, allowStale: true, hideNames: false, force: { all: false, keys: [] } });
    assert.deepEqual(parseSeedArgs(["--hide-names"], keys, keys), { ok: true, dryRun: false, allowStale: false, hideNames: true, force: { all: false, keys: [] } });
  });

  // A mistyped key would otherwise run a seed that forces nothing, and a
  // mistyped flag one that is not what was asked for.
  for (const [argv, says] of [
    [["--force=core.welcom"], /core\.welcom/],
    [["--force"], /--force=/],
    [["--force="], /--force=/],
    [["--forse=core.welcome"], /--forse/],
  ] as const) {
    it(`refuses ${argv.join(" ")}`, () => {
      const parsed = parseSeedArgs([...argv], keys, keys);
      assert.equal(parsed.ok, false);
      assert.ok(!parsed.ok);
      assert.match(parsed.message, says);
    });
  }
});

describe("the Template seed of named templates only", () => {
  it("writes the named template alone: no other template and no Notification type, its own included", async () => {
    const templates = await templateSources(repoTemplates);
    const key = "event.ticket-created";
    assert.ok(repoTemplates.find(({ meta }) => meta.key === key)?.meta.notification);
    assert.ok(PUSH_TYPES.size > 0);
    const { fetch, calls } = scriptedFetch(seeded(key));

    const { exitCode, output } = await run({ templates, inboxTypes, fetch, only: [key] });

    assert.equal(exitCode, 0, output);
    assert.deepEqual(calls.map((call) => `${call.method} ${call.url}`), [`PUT ${BASE_URL}/v1/templates/by-key/${key}`]);
    for (const type of PUSH_TYPES) assert.ok(!calls.some(({ url }) => url.includes(`/notification_types/${type}`)), type);
    assert.match(output, /^Yazılan anahtarlar: event\.ticket-created$/m);
    assert.match(output, /^1 şablon https:/m);
  });

  it("lists the named template alone in a dry run", async () => {
    const templates = [template("free.basic", "Serbest"), template("core.welcome", "Hoş geldin")];
    const { fetch, calls } = scriptedFetch();

    const { exitCode, output } = await run({ templates, inboxTypes, fetch, dryRun: true, only: ["core.welcome"] });

    assert.equal(exitCode, 0, output);
    assert.equal(calls.length, 0);
    assert.deepEqual(output.split("\n").filter((line) => line.startsWith("·")).length, 1);
    assert.match(output, /^· core\.welcome/m);
    assert.doesNotMatch(output, /\[bildirim türü\]/);
  });

  it("names no written key for a refused template, and keeps --only in the commands that force it", async () => {
    const { fetch } = scriptedFetch(refused("core.welcome", { rules: ["operator_subject"] }));

    const { exitCode, output } = await run({ templates: [template("core.welcome", "Hoş geldin")], fetch, only: ["core.welcome"] });

    assert.equal(exitCode, 1, output);
    assert.match(output, /^Yazılan anahtarlar: yok$/m);
    const commands = output.split("\n").filter((line) => line.includes("emails:seed"));
    assert.equal(commands.length, 3);
    for (const line of commands) assert.match(line, /emails:seed --only=core\.welcome --force/);
    assert.match(output, /^Seçilenlerin hepsini zorlamak için:/m);
    assert.doesNotMatch(output, /Her şablonu/);
  });

  it("reads --only=<key>[,<key>] (repeatable), with a force inside it", () => {
    const keys = ["free.basic", "core.welcome", "core.inbox-alone"];
    const read = (...argv: string[]) => {
      const parsed = parseSeedArgs(argv, keys, ["free.basic", "core.welcome"]);
      return parsed.ok ? parsed.only : parsed.message;
    };
    assert.deepEqual(read("--only=core.welcome"), ["core.welcome"]);
    assert.deepEqual(read("--only=core.welcome,core.welcome", "--only=free.basic,core.welcome"), ["core.welcome", "free.basic"]);
    assert.deepEqual(read("--only=core.welcome", "--force=core.welcome"), ["core.welcome"]);
    assert.equal(read(), undefined);
    for (const empty of ["--only", "--only=", "--only=,", "--only=core.welcome,", "--only=core.welcome,,free.basic"]) {
      assert.match(String(read(empty)), /boş anahtar/, empty);
    }
    assert.match(String(read("--only=core.welcom")), /core\.welcom/);
    // A type without a template is no template: the run writes no type.
    assert.match(String(read("--only=core.inbox-alone")), /core\.inbox-alone/);
    assert.match(String(read("--only=core.welcome", "--force=free.basic")), /free\.basic/);
  });
});

describe("the sources the seed sends", () => {
  it("are each registered template's own file, found by the key it declares", async () => {
    const sources = await templateSources(repoTemplates);

    assert.equal(sources.length, repoTemplates.length);
    for (const [index, { meta, source }] of sources.entries()) {
      assert.equal(meta, repoTemplates[index].meta);
      assert.match(source, new RegExp(`\\bkey:\\s*"${meta.key.replaceAll(".", "\\.")}"`), meta.key);
      assert.match(source, /export default function/, meta.key);
    }
  });

  it("refuse two files that declare one key, and a template with no file", async (t) => {
    const dir = await mkdtemp(join(tmpdir(), "seed-sources-"));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const declaring = (key: string) => `export const meta = { key: "${key}" };\nexport default () => null;\n`;
    await writeFile(join(dir, "one.tsx"), declaring("core.welcome"));
    await writeFile(join(dir, "theme.tsx"), "export const colors = {};\n");

    const welcome = { meta: template("core.welcome", "").meta };
    assert.equal((await templateSources([welcome], dir))[0].source, declaring("core.welcome"));
    await assert.rejects(templateSources([{ meta: template("free.basic", "").meta }], dir), /free\.basic/);

    await writeFile(join(dir, "two.tsx"), declaring("core.welcome"));
    await assert.rejects(templateSources([welcome], dir), /one\.tsx.*two\.tsx/);
  });
});

