/**
 * The bodies the approval screens send (ticket 20), built from the same
 * variable fields as the send form (ticket 16):
 *
 *  - a submission and a resubmission are the send form's request, to a list
 *    or to 1..100 people as one request (`POST /mail_approvals`,
 *    `…/resubmit`, ticket 22);
 *  - an approver's edit is the request's variables, whole, with only the
 *    fields they changed in their new values: an untouched field goes back
 *    exactly as it came, a free announcement's body too, even where the
 *    Visual editor could not read it back exactly;
 *  - what an edit changed, variable by variable, before and after, for the
 *    confirmation and for the submitter a returned edit waits on;
 *  - the form filled from a request, to resubmit it or start a new one.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { freeBodyFromSource } from "../mail-render/free-body";
import { buildVisual as b, visualSource } from "../mail-render/visual-document";
import type { ListRow } from "../mailing-lists";
import { sendAccess } from "../send-form/access";
import type { FieldSource } from "../send-form/fields";
import { FREE_TEMPLATE_KEY, sendPlan, type SendDraft } from "../send-form/send";
import type { MailTemplate } from "../templates";
import { accessOf, ROLE } from "../roles";
import { TEST_BASE_URL, json, scriptedClient } from "../api/testing";
import type { ApprovalEvent, MailApproval } from "./approvals";
import {
  approvalFields,
  approvalRequest,
  composePrefill,
  approverEdit,
  editedVariables,
  fetchPinnedSource,
  inputFromVariables,
  pinnedSourceNote,
  resubmission,
  valueText,
  valuesBeforeEdit,
  variableChanges,
} from "./edit";

const LIST_ID = "3f0c1a52-0000-4000-8000-000000000001";
const FREE_ID = "7e3a1c00-0000-4000-8000-00000000f4ee";
const REMINDER_ID = "7e3a1c00-0000-4000-8000-000000000001";

const FREE_SOURCE: FieldSource = {
  subject: "{{.Subject}}",
  html_content:
    '{{if .Heading}}<h1>{{.Heading}}</h1>{{end}}<div>{{safeHTML .BodyHtml}}</div>{{if .CtaUrl}}<a href="{{.CtaUrl}}">{{.CtaLabel}}</a>{{end}}',
  contract_required_variables: [],
  operator_required_variables: [],
};

const BODY_HTML = "<h2>Başvurular açıldı</h2><p>Son gün <strong>5 Nisan</strong>.</p>";
const SUBMITTED = { Subject: "GECEKODU başvuruları", Heading: "", BodyHtml: BODY_HTML, CtaUrl: "", CtaLabel: "" };

function template(overrides: Partial<MailTemplate> = {}): MailTemplate {
  return {
    id: REMINDER_ID,
    name: "Etkinlik hatırlatması",
    key: "event.reminder",
    subject: "Yarın: {{.EventName}}",
    system: false,
    html_content: '<p>Merhaba {{.FullName}}, {{.EventName}} yarın. <a href="{{.TicketUrl}}">Biletini aç</a></p>',
    plain_text_content: "",
    react_email_content: "",
    created_at: "2026-09-01T10:00:00Z",
    updated_at: "2026-09-01T10:00:00Z",
    archived_at: null,
    archived_by: null,
    published_version_id: "9a1b2c00-0000-4000-8000-000000000001",
    main_mode: "html",
    drafts: [],
    contract_required_variables: [],
    operator_required_variables: ["EventName"],
    ...overrides,
  };
}

const FREE = template({ id: FREE_ID, name: "Serbest Gönderim", key: FREE_TEMPLATE_KEY, ...FREE_SOURCE, operator_required_variables: [] });

describe("the fields an approver edits", () => {
  it("are the send form's, from the version the request is pinned to, a free announcement's body in the Visual editor", () => {
    const fields = approvalFields(FREE_SOURCE, SUBMITTED, FREE_TEMPLATE_KEY);
    assert.deepEqual(
      fields.map((field) => [field.name, field.label, field.kind]),
      [
        ["Subject", "Konu", "text"],
        ["Heading", "Başlık", "text"],
        ["BodyHtml", "Gövde", "rich"],
        ["CtaUrl", "Buton bağlantısı", "url"],
        ["CtaLabel", "Buton yazısı", "text"],
      ],
    );
  });

  it("keep a value the request carries that the version does not use, and never ask for what the mailer fills", () => {
    const fields = approvalFields(FREE_SOURCE, { ...SUBMITTED, Extra: "x", FullName: "Ayşe", Email: "a@b.co" }, FREE_TEMPLATE_KEY);
    assert.deepEqual(fields.map((field) => field.name), ["Subject", "Heading", "BodyHtml", "CtaUrl", "CtaLabel", "Extra"]);
  });

  // An approver without templates:read, or a template gone since: the
  // request's own variables, by name. The API still checks Required variables.
  it("are the request's variables by name when the version cannot be read", () => {
    const fields = approvalFields(null, { ...SUBMITTED, FullName: "Ayşe" }, FREE_TEMPLATE_KEY);
    assert.deepEqual(
      fields.map((field) => [field.name, field.label, field.kind, field.required]),
      [
        ["Subject", "Konu", "text", false],
        ["Heading", "Başlık", "text", false],
        ["BodyHtml", "Gövde", "rich", false],
        ["CtaUrl", "Buton bağlantısı", "url", false],
        ["CtaLabel", "Buton yazısı", "text", false],
      ],
    );
    assert.equal(approvalFields(null, { BodyHtml: "<p>x</p>" }, "event.reminder")[0].kind, "text");
  });
});

describe("the form filled from a request's values", () => {
  it("holds each text as it is and a free announcement's body as a Visual source read from its HTML", () => {
    const fields = approvalFields(FREE_SOURCE, SUBMITTED, FREE_TEMPLATE_KEY);
    const { input, inexact } = inputFromVariables(fields, SUBMITTED);
    assert.deepEqual(input.values, { Subject: "GECEKODU başvuruları", Heading: "", CtaUrl: "", CtaLabel: "" });
    assert.deepEqual(Object.keys(input.rich), ["BodyHtml"]);
    const body = freeBodyFromSource(input.rich.BodyHtml);
    assert.ok(body.ok);
    assert.equal(body.html, BODY_HTML);
    assert.deepEqual(inexact, []);
  });

  it("names a body the editor cannot read back exactly", () => {
    const fields = approvalFields(FREE_SOURCE, SUBMITTED, FREE_TEMPLATE_KEY);
    const { inexact } = inputFromVariables(fields, { ...SUBMITTED, BodyHtml: '<div style="color:red">Merhaba</div>' });
    assert.deepEqual(inexact, ["BodyHtml"]);
  });

  it("writes a value that is not text as text, and a missing one as empty", () => {
    const fields = approvalFields(null, { Count: 3, Flag: true, Empty: null }, null);
    assert.deepEqual(inputFromVariables(fields, { Count: 3, Flag: true, Empty: null }).input.values, { Count: "3", Flag: "true", Empty: "" });
  });
});

describe("an approver's edit", () => {
  const fields = approvalFields(FREE_SOURCE, SUBMITTED, FREE_TEMPLATE_KEY);
  const initial = inputFromVariables(fields, SUBMITTED).input;
  const edited = (change: { values?: Record<string, string>; rich?: Record<string, string> }) =>
    editedVariables(fields, SUBMITTED, initial, {
      values: { ...initial.values, ...change.values },
      rich: { ...initial.rich, ...change.rich },
    });

  it("is the request's variables whole, with the changed field in its new value, trimmed", () => {
    assert.deepEqual(edited({ values: { Subject: "  GECEKODU 2026 başvuruları " } }), {
      ok: true,
      variables: { ...SUBMITTED, Subject: "GECEKODU 2026 başvuruları" },
      changed: ["Subject"],
    });
  });

  it("changes nothing when nothing was changed, or a change was taken back", () => {
    assert.deepEqual(edited({}), { ok: true, variables: SUBMITTED, changed: [] });
    assert.deepEqual(edited({ values: { Subject: "GECEKODU başvuruları " } }), { ok: true, variables: SUBMITTED, changed: [] });
  });

  it("sends a body written again in the editor as the editor renders it", () => {
    const rich = visualSource(b.document([b.paragraph([b.text("Yeni metin")])]));
    assert.deepEqual(edited({ rich: { BodyHtml: rich } }), {
      ok: true,
      variables: { ...SUBMITTED, BodyHtml: "<p>Yeni metin</p>" },
      changed: ["BodyHtml"],
    });
  });

  // The editor may write its source again without a change in the mail; the
  // body is changed only when it renders differently.
  it("keeps the body exactly as submitted while the editor's render of it is the same", () => {
    const odd = { ...SUBMITTED, BodyHtml: '<div style="color:red">Merhaba</div>' };
    const start = inputFromVariables(fields, odd).input;
    const rewritten = visualSource(b.document([b.paragraph([b.text("Merhaba")])]));
    const result = editedVariables(fields, odd, start, { ...start, rich: { BodyHtml: rewritten } });
    assert.deepEqual(result, { ok: true, variables: odd, changed: [] });
  });

  it("keeps variables no field asks for as they are", () => {
    const withExtra = { ...SUBMITTED, Secret: "x" };
    const only = fields.filter((field) => field.name === "Subject");
    const start = inputFromVariables(only, withExtra).input;
    const result = editedVariables(only, withExtra, start, { values: { Subject: "Yeni" }, rich: {} });
    assert.deepEqual(result, { ok: true, variables: { ...withExtra, Subject: "Yeni" }, changed: ["Subject"] });
  });

  it("does not empty a Required variable", () => {
    const reminder = approvalFields(template(), { EventName: "GECEKODU", TicketUrl: "" }, "event.reminder");
    const start = inputFromVariables(reminder, { EventName: "GECEKODU", TicketUrl: "" }).input;
    assert.deepEqual(editedVariables(reminder, { EventName: "GECEKODU", TicketUrl: "" }, start, { values: { EventName: " ", TicketUrl: "" }, rich: {} }), {
      ok: false,
      problems: { EventName: "Etkinlik adı boş bırakılamaz." },
    });
  });
});

describe("what an edit changed", () => {
  it("is each variable whose value differs, before and after, in the fields' order", () => {
    assert.deepEqual(
      variableChanges({ a: "1", b: "2", c: "3" }, { a: "1", b: "20", c: "30", d: "4" }, ["c", "b", "a"]),
      [
        { name: "c", before: "3", after: "30" },
        { name: "b", before: "2", after: "20" },
        { name: "d", before: null, after: "4" },
      ],
    );
    assert.deepEqual(variableChanges({ a: "1", b: "2" }, { a: "1" }, []), [{ name: "b", before: "2", after: null }]);
  });

  const event = (seq: number, kind: ApprovalEvent["kind"], changes: ApprovalEvent["changes"] = [], note: string | null = null): ApprovalEvent => ({
    seq,
    kind,
    actor: { sub: "approver", name: "Mehmet Kaya" },
    note,
    changes,
    task_id: null,
    at: "2026-09-23T09:00:00Z",
  });

  // What the submitter weighs when an edit is returned to them: the request
  // before the approver's last edit, beside it now.
  it("gives back the request before the last edit, from the history", () => {
    const approval: Pick<MailApproval, "body_variables" | "history"> = {
      body_variables: { Subject: "Yeni konu", Heading: "Başlık", Added: "x" },
      history: [
        event(1, "submitted"),
        event(2, "edited", [{ field: "variable", name: "Subject", before: "Eski", after: "Eski 2" }]),
        event(3, "rejected"),
        event(4, "resubmitted", [{ field: "variable", name: "Subject", before: "Eski 2", after: "Eski konu" }]),
        event(5, "edited", [
          { field: "variable", name: "Subject", before: "Eski konu", after: "Yeni konu" },
          { field: "variable", name: "Removed", before: "y", after: null },
          { field: "variable", name: "Added", before: null, after: "x" },
        ]),
        event(6, "returned", [], "Konuyu kısalttım."),
      ],
    };
    assert.deepEqual(valuesBeforeEdit(approval), {
      before: { Subject: "Eski konu", Heading: "Başlık", Removed: "y" },
      changes: [
        { name: "Subject", before: "Eski konu", after: "Yeni konu" },
        { name: "Removed", before: "y", after: null },
        { name: "Added", before: null, after: "x" },
      ],
      editor: { sub: "approver", name: "Mehmet Kaya" },
      note: "Konuyu kısalttım.",
      delivery: null,
    });
  });

  it("gives back where it went and what the inbox said before the edit, too", () => {
    const before = valuesBeforeEdit({
      body_variables: { Subject: "Konu" },
      channels: ["email", "inbox"],
      inbox: { title: "Yeni başlık", summary: "", link: null },
      history: [
        event(1, "submitted"),
        event(2, "edited", [
          { field: "channels", name: null, before: ["email"], after: ["email", "inbox"] },
          { field: "inbox", name: null, before: null, after: { title: "Yeni başlık", summary: "", link: null } },
        ]),
        event(3, "returned"),
      ],
    });
    assert.deepEqual(before?.delivery, { channels: ["email"], inbox: null });
    assert.deepEqual(before?.before, { Subject: "Konu" });
  });

  it("passes over what an erased account emptied, and a change of the time alone", () => {
    const edits: ApprovalEvent[] = [
      event(1, "submitted"),
      event(2, "edited", [{ field: "variable", name: "Subject", before: "Eski", after: "Yeni" }]),
      event(3, "returned", [], "Konuyu kısalttım."),
    ];
    const erased: ApprovalEvent = { ...event(4, "edited", [], "Hesap silindiği için içeriği boşaltıldı."), actor: null };
    const before = valuesBeforeEdit({ body_variables: {}, history: [...edits, erased] });
    assert.deepEqual(before?.changes, [{ name: "Subject", before: "Eski", after: "Yeni" }]);
    assert.equal(before?.editor?.name, "Mehmet Kaya");
    assert.equal(before?.note, "Konuyu kısalttım.");
    assert.equal(valuesBeforeEdit({ body_variables: {}, history: [event(1, "submitted"), { ...erased, changes: null }] }), null);

    const time = event(4, "edited", [{ field: "schedule", name: null, before: null, after: "2026-09-25T09:00:00Z" }]);
    assert.deepEqual(valuesBeforeEdit({ body_variables: { Subject: "Yeni" }, history: [...edits, time] })?.before, { Subject: "Eski" });
  });

  it("does not take back an older edit when the last one's changes were erased", () => {
    const before = valuesBeforeEdit({
      body_variables: { Subject: "Yeni" },
      history: [event(1, "submitted"), event(2, "edited", [{ field: "variable", name: "Subject", before: "Eski", after: "Ara" }]), event(3, "resubmitted"), event(4, "edited"), event(5, "returned")],
    });
    assert.deepEqual(before?.changes, []);
    assert.deepEqual(before?.before, { Subject: "Yeni" });
  });

  it("is nothing when nothing was edited", () => {
    assert.equal(valuesBeforeEdit({ body_variables: { a: "1" }, history: [event(1, "submitted")] }), null);
    assert.equal(valuesBeforeEdit({ body_variables: null, history: null }), null);
  });
});

describe("a submission from the send form", () => {
  const list: ListRow = { id: LIST_ID, name: "GECEKODU katılımcıları", external: false, groupPath: null, createdAt: null, archivedAt: null };
  const body = visualSource(b.document([b.paragraph([b.text("Merhaba.")])]));
  const draft = (overrides: Partial<SendDraft>): SendDraft => ({
    what: "free",
    template: FREE,
    fields: { values: { Subject: "Duyuru" }, rich: { BodyHtml: body } },
    audience: "list",
    list,
    people: [],
    ...overrides,
  });
  const planOf = (d: SendDraft) => {
    const check = sendPlan(d);
    assert.ok(check.ok);
    return check.plan;
  };

  it("to a list is the list send's own body", () => {
    assert.deepEqual(approvalRequest(planOf(draft({})), { lists: true }), {
      ok: true,
      request: {
        template_id: FREE_ID,
        mail_list_id: LIST_ID,
        body_variables: { Subject: "Duyuru", Heading: "", BodyHtml: "<p>Merhaba.</p>", CtaUrl: "", CtaLabel: "" },
      },
    });
  });

  it("to one person names them among the recipients, not in the fields for one", () => {
    const plan = planOf(draft({ audience: "people", list: null, people: [{ name: "Ayşe Yılmaz", email: " ayse@ornek.com " }] }));
    assert.deepEqual(approvalRequest(plan, { lists: true }), {
      ok: true,
      request: {
        template_id: FREE_ID,
        recipients: [{ email: "ayse@ornek.com", full_name: "Ayşe Yılmaz" }],
        body_variables: { Subject: "Duyuru", Heading: "", BodyHtml: "<p>Merhaba.</p>", CtaUrl: "", CtaLabel: "" },
      },
    });
  });

  it("says when a legacy Forms transfer brought the people, and of a list never", () => {
    const people = planOf(draft({ audience: "people", list: null, people: [{ name: "Ayşe Yılmaz", email: "ayse@ornek.com" }] }));
    const brought = approvalRequest(people, { lists: true, fromForm: true });
    assert.equal(brought.ok && "from_form" in brought.request && brought.request.from_form, true);
    const written = approvalRequest(people, { lists: true });
    assert.equal(written.ok && "from_form" in written.request, false);
    const list = approvalRequest(planOf(draft({})), { lists: true, fromForm: true });
    assert.equal(list.ok && "from_form" in list.request, false);
  });

  // Approvers decide it once; each person gets a send of their own.
  it("to several people is one request, each in the order the form has them, the empty rows left out", () => {
    const plan = planOf(
      draft({
        audience: "people",
        list: null,
        people: [
          { name: "", email: "b@ornek.com" },
          { name: "", email: "" },
          { name: " Ali Can ", email: "a@ornek.com" },
        ],
      }),
    );
    const submitted = approvalRequest(plan, { lists: true });
    assert.ok(submitted.ok);
    assert.deepEqual("recipients" in submitted.request && submitted.request.recipients, [
      { email: "b@ornek.com", full_name: "" },
      { email: "a@ornek.com", full_name: "Ali Can" },
    ]);
  });

  const crowd = (count: number) => Array.from({ length: count }, (_, index) => ({ name: "", email: `kisi${index + 1}@ornek.com` }));

  it("goes to 100 people at most, and points a crowd to a list", () => {
    const hundred = approvalRequest(planOf(draft({ audience: "people", list: null, people: crowd(100) })), { lists: true });
    assert.ok(hundred.ok);
    assert.equal("recipients" in hundred.request && hundred.request.recipients.length, 100);
    assert.deepEqual(approvalRequest(planOf(draft({ audience: "people", list: null, people: crowd(101) })), { lists: true }), {
      ok: false,
      problem: "Onaya en çok 100 kişi sunulur; burada 101 kişi var. Daha kalabalık bir gönderim için bir liste seç.",
    });
    assert.deepEqual(approvalRequest(planOf(draft({ audience: "people", list: null, people: crowd(101) })), { lists: false }), {
      ok: false,
      problem:
        "Onaya en çok 100 kişi sunulur; burada 101 kişi var. Daha kalabalık bir gönderim bir listeye gider; listeleri göremezsin.",
    });
  });
});

describe("the send form filled from a request", () => {
  const lists: ListRow[] = [{ id: LIST_ID, name: "GECEKODU katılımcıları", external: false, groupPath: null, createdAt: null, archivedAt: null }];
  const approval = (overrides: Partial<MailApproval> = {}): MailApproval => ({
    id: "5d1e7c2a-0000-4000-8000-000000000001",
    state: "rejected",
    submitter: { sub: "s", name: "Ayşe Yılmaz", email: "ayse@ornek.com" },
    template: { id: FREE_ID, version_id: "v", name: "Serbest Gönderim", key: FREE_TEMPLATE_KEY, republished: false },
    audience: { kind: "mailing_list", mail_list_id: LIST_ID, name: "GECEKODU katılımcıları", source: "internal", recipient_full_name: null, recipient_email: null },
    recipients: [],
    body_variables: SUBMITTED,
    created_at: "2026-09-20T09:00:00Z",
    submitted_at: "2026-09-20T09:00:00Z",
    deadline_at: "2026-09-27T09:00:00Z",
    updated_at: "2026-09-21T09:00:00Z",
    task_ids: [],
    last_event: null,
    recipient_count: 3,
    preview_recipient: { full_name: "Ayşe Yılmaz", email: "ayse@ornek.com" },
    preview: null,
    preview_error: null,
    history: [],
    ...overrides,
  });
  const member = sendAccess(accessOf([ROLE.access, ROLE.templatesRead, ROLE.listsRead]).can);

  it("keeps the request's tracking for the box, unticked when it had none", () => {
    assert.equal(composePrefill(approval({ tracking: true }), { templates: [FREE, template()], lists, access: member }).tracking, true);
    assert.equal(composePrefill(approval({ tracking: false }), { templates: [FREE, template()], lists, access: member }).tracking, false);
    assert.equal(composePrefill(approval(), { templates: [FREE, template()], lists, access: member }).tracking, false);
  });

  it("keeps the channels, the inbox text and the time it asked for", () => {
    const inbox = { title: "Bahar şenliği", summary: "Cuma 18.00", link: null };
    const schedule = { scheduled_at: "2026-12-26T10:00:00+03:00", state: "proposed" as const };
    const fill = (over: Partial<MailApproval>) =>
      composePrefill(approval(over), { templates: [FREE, template()], lists, access: member, now: new Date("2026-12-25T10:00:00+03:00") });
    const kept = fill({ channels: ["inbox"], inbox, schedule });
    assert.deepEqual(kept.delivery, { email: false, inbox: true, title: "Bahar şenliği", summary: "Cuma 18.00", link: "" });
    assert.equal(kept.scheduledAt, schedule.scheduled_at);
    assert.deepEqual(kept.notes, []);
    const mail = fill({ channels: ["email"], inbox: null, schedule: null });
    assert.deepEqual([mail.delivery, mail.scheduledAt], [undefined, undefined]);
    assert.match(fill({ channels: ["email", "inbox"], inbox: null }).notes.join(), /Kutu metni silindi/);
    assert.match(fill({ schedule: { ...schedule, scheduled_at: "2026-12-24T10:00:00+03:00" } }).notes.join(), /İstenen gidiş zamanı \(24 Ara 2026 10:00 \(İstanbul saati\)\) geçti/);
  });

  // Ekip postası: a Team request is resubmitted to the Teams the viewer still leads.
  it("picks a Team request's Teams the viewer still leads, and says the others", () => {
    const seat = sendAccess(accessOf([]).can);
    const team = (id: string) => ({ id, path: `/UYELER/${id}`, code: id, display_name: { tr: id }, parent_id: null, depth: 0, category: `team:${id}:duyuru`, recipient_count: 2 });
    const request = approval({ team_ids: ["web", "algo"], audience: { ...approval().audience, mail_list_id: "web", source: "keycloak", name: "WEB" } });
    const both = composePrefill(request, { templates: [FREE], lists: [], access: seat, teams: [team("web"), team("algo")] });
    assert.equal(both.audience, "team");
    assert.deepEqual(both.teamIds, ["web", "algo"]);
    assert.deepEqual(both.notes, []);
    const one = composePrefill(request, { templates: [FREE], lists: [], access: seat, teams: [team("algo")] });
    assert.deepEqual(one.teamIds, ["algo"]);
    assert.deepEqual(one.notes, ["İsteğin 1 ekibinin artık lideri görünmüyorsun; seçimden çıkarıldı."]);
    const other = composePrefill(request, { templates: [FREE], lists: [], access: seat, teams: [team("other")] });
    assert.deepEqual(other.teamIds, []);
    assert.deepEqual(other.notes, ["İsteğin ekiplerinin artık lideri görünmüyorsun. Bir ekip seç."]);
    // No Team at all: the form falls back to its start (formAudience); core not answering is said as that.
    const none = composePrefill(request, { templates: [FREE], lists: [], access: seat });
    assert.deepEqual(none.notes, ["İstek ekiplere gidiyordu, ama şu an gönderebileceğin bir ekip yok. Başka bir kitle seç."]);
    const unread = composePrefill(request, { templates: [FREE], lists: [], access: seat, teamsUnavailable: true });
    assert.deepEqual(unread.notes, ["İstek ekiplere gidiyordu, ama ekiplerin şu an okunamadı. Biraz sonra yeniden dene ya da başka bir kitle seç."]);
    assert.equal(composePrefill(approval({ team_ids: [] }), { templates: [FREE], lists, access: member }).audience, "list");
  });

  it("picks the free announcement, the list and the values again", () => {
    const prefill = composePrefill(approval(), { templates: [FREE, template()], lists, access: member });
    assert.equal(prefill.what, "free");
    assert.equal(prefill.templateId, FREE_ID);
    assert.equal(prefill.audience, "list");
    assert.equal(prefill.listId, LIST_ID);
    assert.deepEqual(prefill.people, []);
    assert.deepEqual(prefill.values, { Subject: "GECEKODU başvuruları", Heading: "", CtaUrl: "", CtaLabel: "" });
    const body = freeBodyFromSource(prefill.rich.BodyHtml);
    assert.ok(body.ok);
    assert.equal(body.html, BODY_HTML);
    assert.deepEqual(prefill.notes, []);
  });

  it("picks a template and the one person again", () => {
    const prefill = composePrefill(
      approval({
        template: { id: REMINDER_ID, version_id: "v", name: "Etkinlik hatırlatması", key: "event.reminder", republished: true },
        audience: { kind: "single", mail_list_id: null, name: null, source: null, recipient_full_name: "Ali Can", recipient_email: "ali@ornek.com" },
        recipients: [{ full_name: "Ali Can", email: "ali@ornek.com" }],
        body_variables: { EventName: "GECEKODU", TicketUrl: "https://yildizskylab.com/bilet/ORNEK" },
      }),
      { templates: [FREE, template()], lists, access: member },
    );
    assert.equal(prefill.what, "template");
    assert.equal(prefill.templateId, REMINDER_ID);
    assert.equal(prefill.audience, "people");
    assert.deepEqual(prefill.people, [{ name: "Ali Can", email: "ali@ornek.com" }]);
    assert.deepEqual(prefill.values, { EventName: "GECEKODU", TicketUrl: "https://yildizskylab.com/bilet/ORNEK" });
  });

  it("picks every person again, in the order submitted", () => {
    const people = [
      { full_name: "Ali Can", email: "ali@ornek.com" },
      { full_name: "", email: "zeynep@ornek.com" },
      { full_name: "Mert Demir", email: "mert@ornek.com" },
    ];
    const prefill = composePrefill(
      approval({
        audience: { kind: "people", mail_list_id: null, name: null, source: null, recipient_full_name: null, recipient_email: null },
        recipients: people,
      }),
      { templates: [FREE], lists, access: member },
    );
    assert.equal(prefill.audience, "people");
    assert.equal(prefill.listId, null);
    assert.deepEqual(prefill.people, [
      { name: "Ali Can", email: "ali@ornek.com" },
      { name: "", email: "zeynep@ornek.com" },
      { name: "Mert Demir", email: "mert@ornek.com" },
    ]);
    assert.deepEqual(prefill.notes, []);
  });

  // Account erasure (ticket 27): the erased person's place holds an address that never delivers, and the form would show it.
  it("leaves Silinmiş kullanıcı out of the people, and says so", () => {
    const erased = { full_name: "Silinmiş kullanıcı", email: "silinmis-kullanici@invalid" };
    const toPeople = { kind: "people" as const, mail_list_id: null, name: null, source: null, recipient_full_name: null, recipient_email: null };
    const several = composePrefill(
      approval({ audience: toPeople, recipients: [{ full_name: "Ali Can", email: "ali@ornek.com" }, erased, { full_name: "Mert Demir", email: "mert@ornek.com" }] }),
      { templates: [FREE], lists, access: member },
    );
    assert.deepEqual(several.people, [
      { name: "Ali Can", email: "ali@ornek.com" },
      { name: "Mert Demir", email: "mert@ornek.com" },
    ]);
    assert.deepEqual(several.notes, ["İsteğin kişilerinden biri Silinmiş kullanıcı: hesabı silindiği için forma alınmadı."]);

    const alone = composePrefill(
      approval({ audience: { ...toPeople, kind: "single", recipient_full_name: erased.full_name, recipient_email: erased.email }, recipients: [erased] }),
      { templates: [FREE], lists, access: member },
    );
    assert.equal(alone.audience, "people");
    assert.deepEqual(alone.people, []);
    assert.deepEqual(alone.notes, ["İsteğin tek kişisi Silinmiş kullanıcı: hesabı silindiği için forma alınmadı. Bir kişi seç."]);
  });

  it("says what it could not fill: a template or a list gone, a list the viewer cannot see, a body not read back exactly", () => {
    const gone = composePrefill(
      approval({
        template: { id: "7e3a1c00-0000-4000-8000-00000000dead", version_id: "v", name: "Eski duyuru", key: null, republished: false },
        audience: { kind: "mailing_list", mail_list_id: "3f0c1a52-0000-4000-8000-00000000dead", name: "Eski liste", source: "internal", recipient_full_name: null, recipient_email: null },
      }),
      { templates: [FREE], lists, access: member },
    );
    assert.equal(gone.templateId, null);
    assert.equal(gone.what, "template");
    assert.equal(gone.listId, null);
    assert.deepEqual(gone.notes, [
      "İsteğin şablonu (“Eski duyuru”) artık gönderilemiyor: arşivlenmiş ya da silinmiş. Bir şablon seç.",
      "İsteğin listesi (“Eski liste”) artık yok ya da arşivlenmiş. Bir liste seç.",
    ]);

    const blind = composePrefill(approval(), { templates: [FREE], lists: [], access: sendAccess(accessOf([ROLE.access, ROLE.templatesRead]).can) });
    assert.equal(blind.audience, "people");
    assert.deepEqual(blind.notes, ["İstek “GECEKODU katılımcıları” listesine gidiyordu; bu hesap mail listelerini göremez. Bir kişi seç."]);

    const odd = composePrefill(approval({ body_variables: { ...SUBMITTED, BodyHtml: "<div>x</div>" } }), { templates: [FREE], lists, access: member });
    assert.deepEqual(odd.notes, ["Gövde görsel düzenleyiciye birebir aktarılamadı: göndermeden önce bak."]);
  });
});

describe("a value as the page shows it", () => {
  it("is a text as it is, and none as nothing", () => {
    assert.equal(valueText("GECEKODU", "text"), "GECEKODU");
    assert.equal(valueText(3, "text"), "3");
    assert.equal(valueText(null, "text"), null);
    assert.equal(valueText(undefined, "rich"), null);
  });

  // A body is shown as its words, a line a block; the preview shows it as mail.
  it("is a free announcement's body as its text, never as markup", () => {
    assert.equal(
      valueText('<h2>Başvurular</h2><p>a &amp; b<br>c <a href="https://x.co">d</a></p><ul><li>e</li><li>f</li></ul><script>x</script>', "rich"),
      "Başvurular\na & b\nc d\n• e\n• f\nx",
    );
  });
});

describe("the version a request is pinned to, read for its fields", () => {
  const pinned = { id: FREE_ID, version_id: "9a1b2c00-0000-4000-8000-000000000002" };

  it("is the version's subject and body, with the template's Required variables", async () => {
    const { api, calls } = scriptedClient(
      json(200, {
        ...FREE,
        operator_required_variables: ["Subject"],
        variable_labels: [{ name: "Subject", label: "Duyurunun konusu", description: null, source: "operator" }],
      }),
      json(200, { id: pinned.version_id, subject: "{{.Subject}} (v1)", html_content: "<p>{{.Subject}}</p>" }),
    );
    assert.deepEqual(await fetchPinnedSource(api, pinned), {
      subject: "{{.Subject}} (v1)",
      html_content: "<p>{{.Subject}}</p>",
      contract_required_variables: [],
      operator_required_variables: ["Subject"],
      variable_labels: [{ name: "Subject", label: "Duyurunun konusu", description: null, source: "operator" }],
    });
    assert.deepEqual(
      calls.map((call) => call.url),
      [`${TEST_BASE_URL}/templates/${FREE_ID}`, `${TEST_BASE_URL}/templates/${FREE_ID}/versions/${pinned.version_id}`],
    );
  });

  // An archived template answers 404 to every read but its versions'.
  it("is the version alone when the template cannot be read, and nothing when the version cannot", async () => {
    const archived = scriptedClient(
      json(404, { code: "server.not_found" }),
      json(200, { id: pinned.version_id, subject: "S", html_content: "H" }),
    );
    assert.deepEqual(await fetchPinnedSource(archived.api, pinned), {
      subject: "S",
      html_content: "H",
      contract_required_variables: [],
      operator_required_variables: [],
      variable_labels: [],
    });
    const gone = scriptedClient(json(404, { code: "server.not_found" }), json(404, { code: "server.not_found" }));
    assert.equal(await fetchPinnedSource(gone.api, pinned), null);
  });
});

describe("what a resubmission starts from", () => {
  const edited = (seq: number): ApprovalEvent => ({
    seq,
    kind: "edited",
    actor: { sub: "approver", name: "Zeynep Arslan" },
    note: null,
    changes: [
      { field: "variable", name: "Subject", before: "Benim konum", after: "Onaycının konusu" },
      { field: "variable", name: "Added", before: null, after: "onaycının" },
    ],
    task_id: null,
    at: "2026-09-23T09:00:00Z",
  });
  const request = (state: MailApproval["state"]) =>
    ({
      state,
      body_variables: { Subject: "Onaycının konusu", Heading: "Başlık", Added: "onaycının" },
      history: [
        { ...edited(1), kind: "submitted", changes: [] },
        edited(2),
        { ...edited(3), kind: state === "declined" ? "declined" : "rejected", changes: [], actor: { sub: "s", name: "Ayşe" } },
      ],
    }) as Pick<MailApproval, "state" | "body_variables" | "history">;

  // The submitter refused the approver's edit: they resubmit from their own values.
  it("is the submitter's own values when they declined an approver's edit", () => {
    assert.deepEqual(resubmission(request("declined")).body_variables, { Subject: "Benim konum", Heading: "Başlık" });
  });

  // A rejected request goes back as it stands, an approver's direct edit included.
  it("is the request as it stands when it was rejected", () => {
    assert.deepEqual(resubmission(request("rejected")).body_variables, { Subject: "Onaycının konusu", Heading: "Başlık", Added: "onaycının" });
  });
});

describe("why the mail is not shown both ways", () => {
  // Someone who may read templates is not told to ask for the role when the read failed.
  it("tells a missing role from a version that could not be read", () => {
    assert.equal(
      pinnedSourceNote({ status: "noRole" }),
      "E-postanın iki hâli burada yan yana gösterilemiyor; değişen alanlar yukarıda.",
    );
    assert.equal(
      pinnedSourceNote({ status: "unreadable" }),
      "Şablonun bu isteğin bağlı olduğu sürümü okunamadı; e-postanın iki hâli yan yana gösterilemiyor. Değişen alanlar yukarıda.",
    );
    assert.equal(pinnedSourceNote({ status: "loading" }), "E-postanın iki hâli hazırlanıyor…");
    assert.equal(pinnedSourceNote({ status: "ready", source: FREE_SOURCE }), null);
  });
});

// What the approver's edit sends: only the parts that changed.
describe("an approver's whole edit", () => {
  const request = {
    body_variables: SUBMITTED,
    channels: ["email", "inbox"] as const,
    inbox: { title: "Başvurular açıldı", summary: "", link: null },
  };
  const fields = approvalFields(template(), SUBMITTED, "free.basic");
  const initial = inputFromVariables(fields, SUBMITTED).input;
  const delivery = { email: true, inbox: true, title: "Başvurular açıldı", summary: "", link: "" };

  it("is empty when nothing changed", () => {
    const edit = approverEdit(request, fields, { initial, current: initial, delivery });
    assert.ok(edit.ok);
    assert.deepEqual(edit.body, {});
  });

  it("sends the inbox text alone when only that changed", () => {
    const edit = approverEdit(request, fields, { initial, current: initial, delivery: { ...delivery, title: "Başvurular 7 Nisan'da kapanıyor" } });
    assert.ok(edit.ok);
    assert.deepEqual(edit.body, { inbox: { title: "Başvurular 7 Nisan'da kapanıyor", summary: "", link: null } });
    assert.deepEqual(edit.changed, []);
  });

  it("leaves the mail's fields as they are once it goes to the inbox alone", () => {
    const emptied = { ...initial, values: { ...initial.values, Subject: "" } };
    const edit = approverEdit(request, fields, { initial, current: emptied, delivery: { ...delivery, email: false } });
    assert.ok(edit.ok);
    assert.deepEqual(edit.body, { channels: ["inbox"] });
  });

  it("says what is wrong with the fields and with the inbox text together", () => {
    const values = { EventName: "GECEKODU", TicketUrl: "" };
    const reminder = approvalFields(template(), values, "event.reminder");
    const start = inputFromVariables(reminder, values).input;
    const edit = approverEdit({ ...request, body_variables: values }, reminder, {
      initial: start,
      current: { ...start, values: { ...start.values, EventName: " " } },
      delivery: { ...delivery, title: " " },
    });
    assert.deepEqual(edit, { ok: false, problems: { EventName: "Etkinlik adı boş bırakılamaz." }, delivery: { title: "Kutu başlığını yaz." } });
  });

  it("is the fields' edit alone where the channels are not edited", () => {
    const current = { ...initial, values: { ...initial.values, Subject: "Yeni" } };
    const edit = approverEdit({ body_variables: SUBMITTED }, fields, { initial, current, delivery: null });
    assert.ok(edit.ok);
    assert.deepEqual(Object.keys(edit.body), ["body_variables"]);
    assert.equal(edit.delivery, null);
  });
});
