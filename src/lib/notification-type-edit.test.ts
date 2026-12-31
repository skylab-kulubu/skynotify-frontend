import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { templates } from "../../emails";
import { ApiError } from "./api/errors";
import { json, scriptedClient } from "./api/testing";
import {
  INBOX_FIELDS,
  changeOf,
  channelLock,
  channelsOf,
  characterCount,
  changeNotificationType,
  draftOf,
  fetchNotificationType,
  fetchTypeRevisions,
  insertableVariables,
  parseNotificationType,
  previewVariables,
  pushHint,
  revisionFacts,
  textProblems,
  typeProblem,
  withChannel,
  type InboxText,
  type NotificationTypeDetail,
  type TypeSnapshot,
} from "./notification-type-edit";
import { FIXED_PHONE_BODY, mayGoToPhone, PUSH_TYPES } from "./notification-types";
import type { VariableLabel } from "./variable-labels";

const TITLE = "{{.EventName}} biletin hazır";
const raw = {
  key: "event.ticket-created",
  category: null,
  required: true,
  default_channels: ["email", "inbox"],
  lane: "system",
  archived_at: null,
  inbox: { title: TITLE, summary: "", link: "/events/{{.EventId}}" },
  revision: 3,
  operator_changed_at: "2026-12-22T09:00:00Z",
  operator_changed_by_name: "Zeynep Arslan",
  sample_variables: { EventName: "GECEKODU 2026", EventId: "e1", Seats: 2, Sessions: ["a"], Place: { Name: "x" } },
};
const typeOf = (fields: Record<string, unknown> = {}): NotificationTypeDetail => {
  const type = parseNotificationType({ ...raw, ...fields });
  assert.ok(type);
  return type;
};

describe("one Notification type", () => {
  it("is read with what a change starts from", () => {
    const type = typeOf();
    assert.equal(type.revision, 3);
    assert.equal(type.changedBy, "Zeynep Arslan");
    assert.deepEqual(type.inbox, { title: TITLE, summary: "", link: "/events/{{.EventId}}" });
    assert.deepEqual(insertableVariables(typeOf({ key: "team.poll-opened" })), ["EventId", "EventName", "Seats"]);
  });

  it("has no revision from a server that cannot change one", () => {
    const old = parseNotificationType({ ...raw, revision: undefined, operator_changed_at: undefined, operator_changed_by_name: undefined, sample_variables: undefined });
    assert.equal(old?.revision, null);
    assert.equal(old?.sample, null);
    assert.equal(old?.changedAt, null);
    assert.equal(parseNotificationType([]), null);
  });
});

describe("a change", () => {
  it("sends only what changed", () => {
    const type = typeOf();
    const stored = draftOf(type);
    assert.equal(changeOf(type, stored), null);
    assert.equal(changeOf(type, { ...stored, channels: ["inbox", "email"] }), null);
    assert.deepEqual(changeOf(type, { ...stored, channels: ["email"] }), { default_channels: ["email"] });
    const inbox = { ...stored.inbox, title: "Bilet" };
    assert.deepEqual(changeOf(type, { ...stored, inbox }), { inbox });
  });

  it("keeps a channel this console does not know", () => {
    assert.deepEqual(withChannel(["sms", "email"], "inbox", true), ["email", "inbox", "sms"]);
    assert.deepEqual(withChannel(["email", "inbox", "sms"], "push", true), ["email", "inbox", "push", "sms"]);
    assert.deepEqual(withChannel(["email", "inbox", "sms"], "inbox", false), ["email", "sms"]);
  });

  it("offers push where the app takes it and the text may stand on a lock screen, or where it is open", () => {
    assert.deepEqual(channelsOf(typeOf()), ["email", "inbox", "push"]);
    for (const key of ["core.event-cancelled", "forms.status-changed"]) assert.deepEqual(channelsOf(typeOf({ key })), ["email", "inbox"]);
    assert.deepEqual(channelsOf(typeOf({ key: "core.event-cancelled", default_channels: ["email", "inbox", "push"] })), ["email", "inbox", "push"]);
  });

  it("keeps push and the inbox together, as the server does", () => {
    const pushed = typeOf({ default_channels: ["email", "inbox", "push"] });
    assert.match(channelLock(pushed, draftOf(pushed), "inbox", {}) ?? "", /Anlık bildirim açıkken/);
    assert.equal(channelLock(pushed, draftOf(pushed), "push", {}), null);
    const mailOnly = typeOf({ default_channels: ["email"] });
    assert.match(channelLock(mailOnly, draftOf(mailOnly), "push", {}) ?? "", /kutuyu aç/);
  });

  it("says why a channel stays as it is", () => {
    const required = typeOf();
    assert.match(channelLock(required, draftOf(required), "email", {}) ?? "", /Zorunlu/);
    assert.equal(channelLock(required, draftOf(required), "inbox", {}), null);

    const inboxOnly = typeOf({ required: false, default_channels: ["inbox"] });
    assert.match(channelLock(inboxOnly, draftOf(inboxOnly), "email", null) ?? "", /posta şablonu yok/);
    assert.equal(channelLock(inboxOnly, draftOf(inboxOnly), "email", {}), null);
    // Not known is not "none": the server says it, if so.
    assert.equal(channelLock(inboxOnly, draftOf(inboxOnly), "email", undefined), null);
    assert.match(channelLock(inboxOnly, draftOf(inboxOnly), "inbox", {}) ?? "", /En az bir kanal/);
  });
});

describe("the inbox text's length", () => {
  // The same texts and counts as Go's utf8.RuneCountInString gives.
  const COUNTS: readonly [string, number][] = [
    ["", 0],
    ["Çağrı değişti", 13],
    ["İıŞşĞğ", 6],
    ["🎉 Hazır", 7],
    // A family emoji: four people and three joiners.
    ["👨‍👩‍👧‍👦", 7],
    // e and a combining acute accent, and the one letter.
    ["e\u0301", 2],
    ["\u00e9", 1],
    ["🇹🇷", 2],
  ];
  it("is counted as the server counts it: by code point", () => {
    for (const [text, count] of COUNTS) assert.equal(characterCount(text), count, JSON.stringify(text));
  });

  it("is refused past what the server takes, by field", () => {
    const type = typeOf();
    const { inbox, channels } = draftOf(type);
    assert.deepEqual(textProblems(type, { channels, inbox: { ...inbox, title: "🎉".repeat(1000) } }), {});
    assert.match(textProblems(type, { channels, inbox: { ...inbox, title: "🎉".repeat(1001) } }).title ?? "", /1000/);
    assert.match(textProblems(type, { channels, inbox: { ...inbox, summary: "a".repeat(4001) } }).summary ?? "", /4000/);
    assert.match(textProblems(type, { channels, inbox: { ...inbox, link: `/${"a".repeat(2048)}` } }).link ?? "", /2048/);
  });

  it("needs a title once there is a text or the inbox is open", () => {
    const none = { title: "", summary: "", link: "" };
    const emailOnly = typeOf({ default_channels: ["email"], inbox: null });
    assert.deepEqual(textProblems(emailOnly, draftOf(emailOnly)), {});
    assert.ok(textProblems(emailOnly, { channels: ["email", "inbox"], inbox: none }).title);
    assert.ok(textProblems(emailOnly, { channels: ["email"], inbox: { ...none, summary: "Özet" } }).title);
    assert.ok(textProblems(typeOf(), { channels: ["email"], inbox: { ...none, title: "  " } }).title);
  });
});

describe("a text that goes to the phone too", () => {
  const refused = (name: string) => new RegExp(`^“${name}” kullanılamaz; bu metin telefonda da görünür\\.$`);
  const pushed = templates.filter(({ meta }) => PUSH_TYPES.has(meta.key));
  assert.equal(pushed.length, 28);

  for (const { meta } of pushed) {
    const n = meta.notification!;
    const labels = meta.variables.map((name) => ({ name, label: name, source: "seed" }) as VariableLabel);
    // As the type is after the seed, and as it was before it: with the template's whole sample.
    for (const [when, sample] of [["seeded", n.sample!], ["as before", meta.sample]] as const) {
      it(`${meta.key}, ${when}: offers and takes only what may stand on a lock screen`, () => {
        const type = typeOf({ key: meta.key, default_channels: n.defaultChannels, inbox: n.inbox, sample_variables: sample });
        const draft = draftOf(type);
        assert.deepEqual(textProblems(type, draft, labels), {});
        assert.deepEqual(insertableVariables(type).filter((name) => !INBOX_FIELDS.some((field) => mayGoToPhone(meta.key, field, name))), []);
        assert.ok(meta.variables.some((name) => !mayGoToPhone(meta.key, "title", name)));
        for (const name of meta.variables) {
          for (const field of INBOX_FIELDS.filter((part) => !mayGoToPhone(meta.key, part, name))) {
            const inbox = { ...draft.inbox, [field]: `${draft.inbox[field]}{{if .EventName}}{{.${name}}}{{end}}` };
            assert.match(textProblems(type, { ...draft, inbox }, labels)[field] ?? "", refused(name), `${field}: ${name}`);
          }
        }
      });
    }
  }

  it("takes an id in the link alone, and a task's title in the summary the phone does not show", () => {
    const text = (key: string, inbox: Partial<InboxText>) => {
      const type = typeOf({ key, sample_variables: { Serial: "S-1", TaskTitle: "Afiş", DueAt: "10.01.2027", GroupName: "YK" } });
      return textProblems(type, { channels: ["email", "inbox", "push"], inbox: { title: "Görev", summary: "", link: "", ...inbox } });
    };
    assert.deepEqual(text("core.certificate", { link: "https://yildizskylab.com/sertifika/{{.Serial}}" }), {});
    assert.match(text("core.certificate", { title: "{{.Serial}}" }).title ?? "", refused("Serial"));
    for (const key of FIXED_PHONE_BODY) {
      assert.deepEqual(text(key, { summary: "{{.TaskTitle}} · {{.DueAt}}" }), {});
      assert.match(text(key, { title: "{{.TaskTitle}}" }).title ?? "", refused("TaskTitle"));
      assert.match(text(key, { link: "/t?c={{.TaskTitle}}" }).link ?? "", refused("TaskTitle"));
    }
    assert.match(text("event.updated", { title: "{{.GroupName}}" }).title ?? "", refused("GroupName"));
    assert.notEqual(pushHint(typeOf({ key: "team.task.assigned" })), pushHint(typeOf()));
  });

  it("takes a feedback form's title, not its personal link", () => {
    const { meta } = templates.find((entry) => entry.meta.key === "core.feedback-request")!;
    const type = typeOf({ key: meta.key, inbox: meta.notification!.inbox, sample_variables: meta.sample });
    const { channels, inbox } = draftOf(type);
    for (const summary of ["{{range $i, $item := .Items}}{{$item.URL}}{{end}}", "{{range .Items}}{{.URL}}{{end}}"]) {
      assert.equal(textProblems(type, { channels, inbox: { ...inbox, summary } }).summary, "“URL” kullanılamaz. Anlık bildirim açılırsa bu metin telefonda da görünür.");
    }
  });

  it("leaves a mistyped name to the server, and a type that cannot go by push alone", () => {
    const type = typeOf();
    const { channels, inbox } = draftOf(type);
    assert.deepEqual(textProblems(type, { channels, inbox: { ...inbox, summary: "{{.Salon}}" } }), {});
    const other = typeOf({ key: "core.event-cancelled", sample_variables: { CancelReason: "Salon bakımda" } });
    assert.deepEqual(textProblems(other, { channels, inbox: { ...inbox, summary: "{{.CancelReason}}" } }), {});
    assert.deepEqual(insertableVariables(other), ["CancelReason"]);
  });

  it("holds back opening push over a stored text, not closing it", () => {
    const stored = { inbox: { title: "{{.TicketCode}}", summary: "", link: "" }, sample_variables: { TicketCode: "K7M2" } };
    const closed = typeOf(stored);
    assert.match(textProblems(closed, { ...draftOf(closed), channels: ["email", "inbox", "push"] }).title ?? "", refused("TicketCode"));
    const open = typeOf({ ...stored, default_channels: ["email", "inbox", "push"] });
    assert.match(textProblems(open, draftOf(open)).title ?? "", refused("TicketCode"));
    assert.deepEqual(textProblems(open, { ...draftOf(open), channels: ["email", "inbox"] }), {});
  });

  it("checks each unchanged field even without the template's labels or the old sample", () => {
    const type = typeOf({ inbox: { ...raw.inbox, summary: "{{.TicketCode}}" } });
    const { inbox } = draftOf(type);
    const channels = ["email", "inbox", "push"];
    for (const labels of [undefined, null, []]) {
      assert.match(textProblems(type, { channels, inbox }, labels).summary ?? "", refused("TicketCode"));
      const edited = { ...inbox, title: "{{.Salon}}" };
      const problems = textProblems(type, { channels, inbox: edited }, labels);
      assert.match(problems.summary ?? "", refused("TicketCode"));
      assert.equal(problems.title, undefined);
    }
  });
});

describe("what the server refused", () => {
  it("is said at the field it is about", () => {
    const invalid = typeProblem(
      new ApiError(422, "notification_type.inbox_variant_invalid", undefined, {
        errors: [
          { field: "title", code: "unknown_variable", name: "Evnt" },
          { field: "title", code: "too_long" },
          { field: "summary", code: "not_allowed", name: "printf" },
          { field: "link", code: "link_not_allowed" },
          { field: "body", code: "syntax" },
          null,
        ],
      }),
    );
    assert.deepEqual(Object.keys(invalid.fields), ["title", "summary", "link"]);
    assert.match(invalid.fields.title ?? "", /“Evnt”/);
    assert.match(invalid.fields.summary ?? "", /“printf”/);
    assert.match(invalid.fields.link ?? "", /yildizskylab\.com/);
    assert.equal(invalid.conflict, false);

    const unknown = typeProblem(new ApiError(422, "notification_type.unknown_variable", undefined, { name: "Yok", field: "summary" }));
    assert.match(unknown.fields.summary ?? "", /“Yok”/);
  });

  it("names a conflict, and leaves anything else to its sentence", () => {
    assert.equal(typeProblem(new ApiError(409, "notification_type.revision_conflict", undefined, { revision: 4 })).conflict, true);
    const locked = typeProblem(new ApiError(422, "notification_type.required_email_locked"));
    assert.deepEqual(locked.fields, {});
    assert.match(locked.message, /Zorunlu/);
    assert.deepEqual(typeProblem(new ApiError(422, "notification_type.inbox_variant_invalid", undefined, { errors: "x" })).fields, {});
  });
});

describe("the type's addresses", () => {
  const notFound = () => json(404, { code: "server.not_found", message: "Not Found" });

  it("read it from the list, to be shown only, where its own is not answered", async () => {
    const { api, calls } = scriptedClient(notFound(), json(200, [{ ...raw, key: "other" }, raw]));
    const type = await fetchNotificationType(api, raw.key);
    assert.equal(type.key, raw.key);
    assert.equal(type.revision, null);
    assert.match(calls[0].url, /\/notification_types\/event\.ticket-created$/);
  });

  it("say it is not there when the list has none either", async () => {
    const { api } = scriptedClient(notFound(), json(200, []));
    await assert.rejects(fetchNotificationType(api, "yok"), (error: ApiError) => error.status === 404);
  });

  it("take a change with the revision it was made from, and say the names went unchecked", async () => {
    const { api, calls } = scriptedClient(json(200, { ...raw, revision: 4, warnings: ["no_sample"] }));
    const changed = await changeNotificationType(api, raw.key, 3, { default_channels: ["email"] });
    assert.deepEqual([calls[0].method, JSON.parse(calls[0].body ?? "")], ["PATCH", { revision: 3, default_channels: ["email"] }]);
    assert.deepEqual([changed.type.revision, changed.unchecked], [4, true]);
  });

  it("page the revisions, the seed's as the repo's", async () => {
    const row = {
      revision: 1,
      author: { kind: "seed", sub: null, name: null },
      created_at: "2026-12-01T09:00:00Z",
      current: false,
      snapshot: { category: null, required: true, lane: "system", default_channels: ["email"], inbox: null, sample_variables: null },
    };
    const { api, calls } = scriptedClient(json(200, [row], { "X-Total-Count": "11" }));
    const page = await fetchTypeRevisions(api, raw.key, 2);
    assert.match(calls[0].url, /revisions\?_start=10&_end=20$/);
    assert.equal(page.total, 11);
    assert.equal(page.revisions[0].author.kind, "template_seed");
    assert.deepEqual(page.revisions[0].snapshot, { category: null, required: true, lane: "system", channels: ["email"], inbox: null });
  });
});

describe("the preview", () => {
  it("leaves the sample to the server, and stands names in for a type without one", () => {
    const text = { title: "{{.EventName}}", summary: "{{if .Seat}}{{.Seat}}{{end}}", link: "/events/{{.EventId}}" };
    assert.equal(previewVariables({ sample: {} }, text), undefined);
    assert.deepEqual(previewVariables({ sample: null }, text), { EventName: "«EventName»", Seat: "«Seat»", EventId: "«EventId»" });
  });
});

describe("two revisions side by side", () => {
  const older: TypeSnapshot = { category: null, required: true, lane: "system", channels: ["email"], inbox: null };
  it("say the channels and the text, and what the seed writes only where it differs", () => {
    const newer: TypeSnapshot = { ...older, channels: ["email", "inbox"], inbox: { title: "Bilet", summary: "", link: "" } };
    const facts = revisionFacts(older, newer);
    assert.deepEqual(facts.map(({ label, same }) => [label, same]), [["Kanallar", false], ["Başlık", false], ["Özet", true], ["Bağlantı", true]]);
    assert.equal(facts[0].newer, "E-posta, Uygulama içi kutu");
    assert.equal(revisionFacts(older, { ...older, lane: "bulk" }).at(-1)?.newer, "Toplu");
  });
});
