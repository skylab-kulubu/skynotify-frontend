/**
 * skynotify-backend's template routes, answered in the browser (`page.route`),
 * with the behaviour the editor depends on as tickets 04, 07 and 08 built it
 * (internal/handlers/template*.go on feat/required-variables), plus the draft
 * `name` field of ticket 09's review:
 *
 *  - a draft save continues the author's draft in progress when it started
 *    from the same base, or else the base; a source left out or null is kept
 *    from that version, and so is the name; a save that changes nothing
 *    writes nothing and answers 200;
 *  - a Visual source is a JSON object (400 otherwise), stored as jsonb
 *    stores it: its keys come back in jsonb's order, not the one sent;
 *  - publishing a draft whose base is no longer the published version is
 *    refused with 409 template.stale_base naming the three versions, until
 *    the request names the published version it replaces
 *    (`{"force": {"over_version_id"}}`); publishing copies the draft onto the
 *    row;
 *  - creating a template publishes its first version; react_email_content
 *    with no code outside comments leaves HTML the Main source;
 *  - a draft save, or a publish, whose HTML body does not reference every
 *    Required variable is refused with 422 template.required_variables_missing,
 *    naming each missing one by name with its source and reason, as
 *    requiredvars.CheckBody does. The body is read with the rule the server is
 *    held to (referencedVariables, pinned to the same cases on both sides), so
 *    a link left only in an HTML comment is missing here as it is there. The
 *    mock does not parse: a body the mailer cannot parse is not refused;
 *  - an operator marks a variable (`POST …/required-variables`) only when the
 *    published body references it, and releases one (`DELETE
 *    …/required-variables/{name}`) unless the contract holds it (409); both
 *    answer with the template, need the write role, write no version, and
 *    answer 404 for an archived template;
 *  - the history (ticket 14, feat/seed-conflict): versions newest first,
 *    filtered by `state` and paged with `_start`/`_end` and X-Total-Count;
 *    restoring a version copies it into a new draft by the caller started
 *    from what is published, or answers 200 with the version the copy would
 *    repeat (the caller's draft in progress on the published version, else
 *    the published one); a template carries `seed_refusal`.
 *
 * The send form's routes (ticket 16), as skynotify-backend `origin/main`
 * answers them (internal/handlers/mail.go, list.go):
 *
 *  - `GET /templates` lists templates by `lifecycle` (default current), paged
 *    with `_start`/`_end` and X-Total-Count;
 *  - `GET /mailing_lists` pages internal lists and appends every Keycloak
 *    group to each page; a list, and its recipients (a group's members all
 *    at once);
 *  - `POST /mail_tasks` needs mails:write, and answers 404 for an archived
 *    template, an archived or unknown list, or a group without members;
 *    `POST /mail_tasks/single` needs mails:send or mails:write, answers 404
 *    for an archived template and 400 for an address that is not one — or
 *    what a test set for that address (`refuseSingle`) or for the next list
 *    send (`refuseListSend`). Both answer 201
 *    `{id}`, and the send can be read back — alone, with its recipients'
 *    queue, or in `GET /mail_tasks`, newest first;
 *  - `GET /mail_tasks/:id/events` (mails:read) answers what a test set with
 *    `setEvents` (skynotify-backend B3), none otherwise;
 *  - `GET /mail_tasks/summary` (mails:read; `days` 1..90, `recent` 1..20)
 *    counts the queue and the sends, zero-fills the days up to the mock's
 *    today and gives the latest sends; `sender_paused` is what a test set
 *    with `pauseSender` (MAIL_SENDER=paused, skynotify-backend ticket 28);
 *  - Zamanla (skynotify-backend docs/zamanlanmis-gonderim.md) once a test
 *    opened it (`openSchedules`): `POST /mail_tasks/scheduled/list` and
 *    `/scheduled/single`, `PATCH /mail_tasks/:id/schedule`, the cancel of a
 *    scheduled send and `status=scheduled|fire_failed|cancelled`. Before that they are
 *    the 404s and 400s of a server that cannot schedule. Nothing here fires a
 *    schedule;
 *  - Test postası (skynotify-backend docs/test-postasi.md) once a test opened
 *    it (`openTestMails`): `POST /mail_tasks/test` takes 1..5 addresses, sends
 *    20 an hour, tells what became of each by its place and names what the
 *    mail lacks (`missing`). Before that it is the 405 of a server without it
 *    (`GET /mail_tasks/:id` matches its path). `GET /mail_test_sends`
 *    (audit:read) answers what `recordTestMails` gave.
 *
 *  - Drafts of a send (skynotify-backend docs/gonderim-taslagi.md) once a test
 *    opened them (`openDrafts`): `/mail_task_drafts`, each its owner's alone,
 *    a write over the revision read (409 .changed), one send whatever is asked
 *    again under the same `Idempotency-Key`. Before that they are the 404s of
 *    a server without them.
 *
 * Mail onayı's routes (ticket 20), as skynotify-backend answers them (ticket
 * 19, and ticket 21 for people: internal/handlers/mail_approval*.go):
 *
 *  - `POST /mail_approvals` takes a template and a list (`mail_list_id`) or
 *    1..100 people (`recipients: [{email, full_name}]`; since #35 there are
 *    no fields for one person). It asks for templates:read, before the body, and
 *    lists:read for a list (403 server.forbidden, `params.missing_roles`);
 *    refuses in a 400 validation.error not exactly one audience
 *    (mail_list_id exactly_one_of), more than 100 people (recipients
 *    max_length), a missing or malformed address (`recipients[i].email`
 *    required, invalid_email) and an address twice in any case
 *    (`recipients[i].email` duplicate, `params.first`); refuses an archived
 *    template (422 template_unavailable), an unknown list (422
 *    audience_unavailable) and an empty Required variable (422
 *    required_variables_missing); pins the request to the version published
 *    now and gives it seven days;
 *  - a request always reads with its `recipients` (empty for a list),
 *    `task_ids` (`[i]` the send to `recipients[i]`, a list's one send; empty
 *    until approved) and, whole, `preview_recipient`; `audience.kind` is
 *    single for one person, with the fields for one filled, people for
 *    several;
 *  - an approver (`mails:approve`) lists and reads everyone's requests,
 *    and so does one who reads the sends (`mails:read`; skynotify-backend
 *    #196), deciding none (403 on approve, return, reject; 403
 *    mail_approval.not_submitter on another's accept, decline, resubmit);
 *    anyone else only their own (404 for another's); a request past its
 *    deadline reads as expired; an action on it records the expiry and
 *    answers 409 mail_approval.expired;
 *  - approve (as it is, or with `body_variables`, recorded as an edit),
 *    return (an edit that must differ, 422 no_edit; seven days again),
 *    reject (a reason), accept and decline (the submitter's), resubmit (a
 *    rejected or declined request, pinned again). Another state is 409
 *    state_conflict; a template published again since the request is 409
 *    template_republished on approve and accept. An approval or acceptance
 *    opens a list's send, or one send per person, all readable like any
 *    other; the event records the first;
 *  - the preview is the pinned version filled with the values
 *    (fillSampleValues), rendered for the first person or the submitter;
 *  - what a test set with `refuseApproval` answers the next such action, and
 *    `failApprovalNotifications` names a notification problem.
 *
 * Open and click tracking's read routes (skynotify-backend 14b,
 * internal/handlers/tracking_read.go), for a send a test gave a report with
 * `trackSend`: the send reads `tracking: true`; `GET …/tracking` needs
 * mails:read and answers the report; `GET …/tracking/recipients` needs
 * mails:read or being the send's sender (403 otherwise; B8), answers 410 mail.tracking_expired once the report is retained, and filters
 * and pages the rows as the server does. `openTracking` turns tracking on (tracking_available,
 * tracking_always, purpose_available in the summary and in `GET /mail_tasks/tracking-mode`): a
 * created send then answers whether it is tracked. Before it both are an older backend's.
 * Every send carries `tracking_skip_reason`, null but for one that keeps no record of its
 * recipient (`keepNoRecord`).
 *
 * Account erasure (skynotify-backend #34, ticket 27): `erase` does to the
 * mock's records what the Erasure command does to what the screens read.
 * Whoever sent, submitted, decided or wrote something becomes Silinmiş
 * kullanıcı's subject and name; a submitter loses their address, and every
 * note they left goes (a rejection's reason reads `[silindi]`). A request's
 * person keeps their place with the placeholder address. A queued mail to them
 * is deleted, and a sent or failed one keeps its row with the address
 * emptied. They leave every list.
 *
 * A test can hold a request (`hold`) to put two in the order it needs.
 *
 * Every request is recorded, with whether it carried the minted session's
 * bearer token and which frame sent it. Anything else answers 501, so a test
 * never passes on a route nobody mocked.
 */
import type { Page, Route } from "@playwright/test";
import { referencedVariables } from "../../../src/lib/mail-render/go-template";
import { fillSampleValues } from "../../../src/lib/mail-render/preview";
import { accessOf } from "../../../src/lib/roles";
import type { SendReport } from "../../../src/lib/send-reports";
import type { Send, SendEngineState } from "../../../src/lib/sends";
import { isVariableName } from "../../../src/lib/template-editor/required-variables";
import type { VariableLabel } from "../../../src/lib/variable-labels";
import { E2E_API_URL } from "./env";
import { APPROVER, MEMBER, ROLES, VIEWER, accessToken, keycloakAccessToken, personOf, type Person, type Profile } from "./session";

type Mode = "jsx" | "visual" | "html";

export type Author = { kind: "operator" | "template_seed"; sub: string | null; name: string | null };

export type Version = {
  id: string;
  template_id: string;
  seq: number;
  name: string;
  subject: string;
  requested_subject: null;
  main_mode: Mode;
  author: Author;
  created_at: string;
  published_at: string | null;
  base_version_id: string | null;
  discarded: boolean;
  jsx_source: string | null;
  visual_source: unknown;
  html_source: string | null;
  html_content: string;
  plain_text_content: string;
};

/** A refused Template seed, as the template carries it (`handlers.SeedRefusal`). */
export type SeedRefusal = { refused_at: string; rules: string[]; payload_sha256: string };

type Row = {
  id: string;
  name: string;
  key: string | null;
  subject: string;
  system: boolean;
  html_content: string;
  plain_text_content: string;
  react_email_content: string;
  created_at: string;
  updated_at: string;
  /** Set by a test that archives the template behind the page's back. */
  archived_at: string | null;
  archived_by: string | null;
  published_version_id: string | null;
  contract_required_variables: { name: string; reason: string | null }[];
  operator_required_variables: string[];
  seed_refusal: SeedRefusal | null;
  /** Whether its sends' content is never shown; null leaves it to the kind of send. */
  content_sensitive: boolean | null;
  /** The variables' labels (`PUT …/variable-labels/{name}`); none when left out. */
  variable_labels?: VariableLabel[];
};

/**
 * A request a test holds, to put two requests in the order it wants: at
 * `request` before the mock answers it (as if the server had not got to it
 * yet), at `answer` after (the server acted; the answer is on its way).
 */
export type Hold = {
  /** Settles when the request reaches the hold. */
  readonly reached: Promise<void>;
  release(): void;
};

type HeldRequest = { method: string; path: string; stage: "request" | "answer"; used: boolean; reach: () => void; gate: Promise<void> };

export type Recorded = {
  method: string;
  path: string;
  body: unknown;
  /** Carried the minted session's bearer token. */
  authorized: boolean;
  /** The URL of the frame that sent it. */
  frameUrl: string;
  /** Its `Idempotency-Key`, when it carried one. */
  key?: string;
};

/** A draft of a send (`/mail_task_drafts`). */
export type DraftFixture = Record<string, unknown> & {
  id: string;
  owner: string;
  revision: number;
  updated_at: string;
  sent: { key: string; tasks: { id: string }[] } | null;
};

/** A mailing list: an internal one, or a Keycloak group whose members are its recipients. */
export type ListFixture = {
  id: string;
  name: string;
  source: "internal" | "keycloak";
  /** A group's path. */
  description: string | null;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
  recipients: { id: string; full_name: string; email: string; created_at: string; updated_at: string }[];
};

/** A queue row's status: what the mailer has done with one recipient's mail. */
type QueueStatus = "pending" | "sent" | "failed";

/** mail_task_kind(): a send to many is bulk, a System template's single mail system, any other single mail a person's. */
function sendKind(send: SendRecord): "bulk" | "single" | "system" {
  if (send.list || send.approved) return "bulk";
  return send.template.system ? "system" : "single";
}

/** A send the mock opened, as the send routes read it back. */
type SendRecord = {
  id: string;
  created_at: string;
  /** The subject it is recorded as sent by. */
  sent_by: string;
  template: Row;
  list: ListFixture | null;
  /** Its queue: one row per recipient. */
  recipients: { full_name: string; email: string; status: QueueStatus }[];
  body_variables: Record<string, unknown>;
  /** Queued by an approved Mail onayı request: a send to many, as a list's is. */
  approved: boolean;
  /** The content sweep emptied it (past retention). */
  cleared: boolean;
  /** An older release masked its content (before B8): it stays masked. */
  masked: boolean;
  /** What a test says its counts are beyond its rows' status (`setCounts`). */
  counts?: Record<string, number | null>;
  /** Its opens and clicks, when a test tracked it (`trackSend`). */
  tracking?: TrackingFixture;
  /** What Raporlar says of it (`setReport`). */
  report?: Partial<SendReport>;
  /** It keeps no record of its recipient (erase_after_send, `keepNoRecord`): never tracked. */
  eraseAfterSend?: boolean;
  /** Who opened its masked content, newest first (`recordContentViews`). */
  contentViews?: ContentViewFixture[];
  /** Its history (`setEvents`): the events, or the answer the route gives instead. */
  events?: unknown[] | Answer;
  /** A Forms form's respondents it went to (`addSend({ form })`): its audience is the form's. */
  form?: FormAudienceFixture;
  /** When it goes, for a scheduled send, and `waiting`, the one person it is for: `recipients` stays empty until it goes. */
  schedule?: ScheduleFixture;
  waiting?: { full_name: string; email: string };
  cancelled_at?: string;
  /** Its recipients wait until it is resumed (`pauseSend`). */
  paused?: { paused_at: string; paused_reason: "operator" | "failure_rate" };
  /** Its channels and its News record (`setDelivery`); not said when absent. */
  delivery?: SendDeliveryFixture;
};

/** What `GET /mail_tasks/:id` says of a send's channels, its inbox items and the News record it takes its text from. */
export type SendDeliveryFixture = {
  /** An approved Team mail request's send to one Team. */
  team_mail?: boolean;
  channels?: ApprovalChannel[];
  inbox?: ApprovalInbox | null;
  inbox_counts?: { written: number; skipped: Record<string, number> } | null;
  source?: { kind: "news"; audience_type?: string; ref: string; slug: string; version: number; current_version: number | null; current_state: string; changed: boolean };
};

/** A scheduled send's `schedule`, as `GET /mail_tasks/:id` gives it. */
export type ScheduleFixture = {
  scheduled_at: string;
  state: "scheduled" | "firing" | "fired" | "fire_failed" | "cancelled";
  fired_at: string | null;
  attempts: number;
  error: string | null;
  next_attempt_at: string | null;
  template_version_id: string | null;
  /** Counts its edits. */
  revision: number;
};

/** A send's Forms audience, as `audience` gives it for `kind: "form"`. */
export type FormAudienceFixture = { form_source_id: string; form_id: string; name: string; recipient_count: number; prepared_at: string };

/** One opening of a sensitive send's mail, as `GET /mail_tasks/:id/content-views` gives it. */
export type ContentViewFixture = {
  id: string;
  queue_item_id: string;
  actor: { sub: string | null; name: string | null };
  masked_by: "none" | "variables" | "patterns";
  masked_variables: string[];
  created_at: string;
};

/** One download of a CSV file, as `GET /csv_downloads` gives it. */
export type CsvDownloadFixture = {
  id: number;
  actor: { sub: string | null; name: string | null };
  kind: "recipients" | "sends" | "suppressions";
  task_id: string | null;
  row_count: number;
  filters: Record<string, unknown>;
  created_at: string;
};

/** One test mail, as `GET /mail_test_sends` gives it. */
export type TestMailFixture = {
  id: number;
  actor: { sub: string | null; name: string | null };
  kind: "send" | "news";
  template_id: string;
  template_name: string | null;
  template_version_seq: number | null;
  recipients: number;
  queued: number;
  created_at: string;
};

/** What a tracked send's read routes answer: the summary, and every recipient row. */
export type TrackingFixture = {
  summary: { retained: boolean; report: Record<string, unknown> | null };
  recipients: Array<Record<string, unknown> & { first_open_at: string | null; first_likely_human_open_at: string | null; last_clicked_at: string | null; automated_only: boolean; open_count: number; recipient_full_name: string }>;
};

/** One blocked address, as `GET /suppressions` gives it. */
export type SuppressionFixture = {
  id: string;
  address: string;
  reason: "bounce" | "unsubscribed";
  stream: "all" | "duyuru";
  source: "dsn" | "smtp" | "link";
  reason_code?: string | null;
  count: number;
  first_seen: string;
  last_seen: string;
  exempt_flagged_at?: string | null;
};

/** Who asks a send route: what decides whether they read its tracked people. */
type Viewer = { sub: string; can: (...roles: string[]) => boolean };

/** How many days a send's content is kept. */
const CONTENT_RETENTION_DAYS = 90;
/** skynotify-backend's mailer.Mask, and the names whose value it masks: the last word is a code or a link. */
const MASK = "••••••";
const MASKED_VARIABLE = /(link|links|url|urls|uri|href|code|codes|otp|pin|token|tokens|passcode|password|secret)$/i;

/** Locked sensitive, as skynotify-backend's list (internal/handlers/content_sensitivity.go). */
function contentSensitiveLocked(key: string | null): boolean {
  if (key === null) return false;
  const words = ["login", "signin", "code", "otp", "passcode", "password", "reset", "verify", "verification",
    "confirm", "confirmation", "token", "magic", "invite", "activation", "activate", "2fa", "mfa"];
  return (
    ["keycloak.", "account.", "auth.", "login.", "otp."].some((prefix) => key.startsWith(prefix)) ||
    ["core.contact-consent-confirm", "event.ticket-created", "event.reminder"].includes(key) ||
    key.split(/[.-]/).some((word) => words.includes(word))
  );
}

/** Silinmiş kullanıcı as skynotify-backend writes it (#34, internal/database/account_erasure.go). */
export const ERASED_SUBJECT = "00000000-0000-4000-8000-000000000000";
export const ERASED_EMAIL = "silinmis-kullanici@invalid";
const ERASED_NAME = "Silinmiş kullanıcı";
const ERASED_NOTE = "[silindi]";

const PLAUSIBLE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type ApprovalState = "pending" | "returned" | "approved" | "rejected" | "declined" | "expired" | "withdrawn";

type ApprovalChange = { field: "variable" | "template" | "audience" | "channels" | "inbox" | "schedule"; name: string | null; before: unknown; after: unknown };

export type ApprovalEventRecord = {
  seq: number;
  kind: "submitted" | "resubmitted" | "edited" | "returned" | "accepted" | "declined" | "approved" | "rejected" | "expired" | "withdrawn" | "dropped" | "schedule_failed" | "cancelled" | "sent";
  actor: { sub: string; name: string } | null;
  note: string | null;
  changes: ApprovalChange[];
  task_id: string | null;
  at: string;
};

/** Someone a request goes to. */
export type ApprovalRecipient = { full_name: string; email: string };

export type ApprovalChannel = "email" | "inbox";
export type ApprovalInbox = { title: string; summary: string; link: string | null };
export type ApprovalScheduleFixture = {
  scheduled_at: string;
  state: "proposed" | "scheduled" | "fired" | "fire_failed" | "cancelled";
  fired_at: string | null;
  attempts: number;
  error: string | null;
  next_attempt_at: string | null;
};

/** What a request says of its channels and its time, once `openApprovalChannels` made the mock say it. */
type ApprovalPlan = {
  channels?: ApprovalChannel[];
  inbox?: ApprovalInbox | null;
  /** At most how many people each channel reaches; the list's or the people's number when absent. */
  counts?: { email: number | null; inbox: number | null };
  schedule?: ApprovalScheduleFixture | null;
};

/** A request for approval as the mock keeps it. */
export type ApprovalRecord = {
  id: string;
  state: ApprovalState;
  /** Silinmiş kullanıcı has no address. */
  submitter: Omit<Person, "email"> & { email: string | null };
  templateId: string;
  /** The version published when it was last submitted. */
  versionId: string;
  listId: string | null;
  /** In the order submitted; none for a list. */
  recipients: ApprovalRecipient[];
  body_variables: Record<string, unknown>;
  created_at: string;
  submitted_at: string;
  deadline_at: string;
  updated_at: string;
  /** Once approved: a list's one send, or each person's, in their order. */
  task_ids: string[];
  history: ApprovalEventRecord[];
  /** A group's members the send would leave out; not said when absent. */
  groupSkipped?: { disabled: number; no_email: number; unverified: number };
  /** How its sends went; not said when absent. */
  result?: Record<string, unknown>;
} & ApprovalPlan;

const PEOPLE_LIMIT = 100;

type Decided = { kind: ApprovalEventRecord["kind"]; actor: Person | null; note?: string; changes?: ApprovalChange[] };

const WEEK = 7 * 24 * 3600_000;
const MAILER_FILLS = ["FullName", "Email"];

export const OTHER_OPERATOR: Author = { kind: "operator", sub: "1b7e2d94-3c5a-4f08-8e61-2d9c4a7b3f10", name: "Mehmet Kaya" };
export const TEMPLATE_SEED: Author = { kind: "template_seed", sub: null, name: "service-account-skynotify-seed" };
const ME: Author = { kind: "operator", sub: VIEWER.sub, name: VIEWER.name };

type Content = Pick<Version, "name" | "subject" | "main_mode" | "jsx_source" | "visual_source" | "html_source" | "html_content" | "plain_text_content">;

const CONTENT_FIELDS = ["name", "subject", "main_mode", "jsx_source", "visual_source", "html_source", "html_content", "plain_text_content"] as const;

/** The server's template_jsx_source rule: code left once comments are removed. */
const hasCode = (text: string) => text.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "").trim() !== "";

/** What an API route answers: a status, a JSON body if any, and headers such as X-Total-Count. */
/** `csv`: the answer is a file with this text, not JSON. */
export type Answer = { status: number; body?: unknown; headers?: Record<string, string>; csv?: string };

/** A CSV file as skynotify-backend writes it (internal/csvfile): a byte order mark, semicolons, Turkish headers; its name has the day and the hour. */
const csvFile = (name: string, rows: string[][]): Answer => ({
  status: 200,
  csv: `\uFEFF${rows.map((cells) => cells.join(";")).join("\r\n")}\r\n`,
  headers: { "Content-Disposition": `attachment; filename="${name}-20261223-1504.csv"`, "Cache-Control": "no-store" },
});

/** Whether any of `texts` holds the API's `q` (any case, as skynotify_search_fold compares them); every row without one. */
const matches = (query: URLSearchParams, ...texts: (string | null | undefined)[]): boolean => {
  const q = query.get("q")?.trim().toLocaleLowerCase("tr-TR") ?? "";
  return !q || texts.some((text) => (text ?? "").toLocaleLowerCase("tr-TR").includes(q));
};

/** An id as the backend makes it; `handlers.pathID` refuses any other. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const refuse = (status: number, code: string, params?: Record<string, unknown>): Answer => ({
  status,
  body: { code, message: code, ...(params ? { params } : {}) },
});

const asFields = (body: unknown): Record<string, unknown> =>
  typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** A JSON value as Postgres jsonb gives it back: object keys shorter first, then in byte order. */
function asJsonb(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(asJsonb);
  if (!isObject(value)) return value;
  const keys = Object.keys(value).sort((a, b) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0));
  return Object.fromEntries(keys.map((key) => [key, asJsonb(value[key])]));
}

const sourceOf = (content: Content, mode: Mode) =>
  mode === "jsx" ? content.jsx_source : mode === "html" ? content.html_source : content.visual_source;

export type InboxFixture = { title: string; summary: string; link: string };

type TypeState = {
  category: string | null;
  required: boolean;
  default_channels: string[];
  lane: "system" | "bulk";
  inbox: InboxFixture | null;
  sample_variables: Record<string, unknown> | null;
};

type TypeRevisionFixture = {
  revision: number;
  author: { kind: "seed" | "operator"; sub: string | null; name: string | null };
  created_at: string;
  snapshot: TypeState;
};

/** A Notification type and its revisions, newest first. */
type TypeFixture = { key: string; state: TypeState; revisions: TypeRevisionFixture[] };

/** An inbox text rendered as far as the tests need it: `{{.Name}}` alone, the title's and the link's rules. */
function renderInbox(text: InboxFixture, variables: Record<string, unknown>) {
  const errors: { field: string; code: string; name?: string }[] = [];
  const rendered = { title: "", summary: "", link: "" };
  for (const field of ["title", "summary", "link"] as const) {
    if (field === "link" && !/^$|^\/(?!\/)|^https:\/\/(?:[a-z0-9-]+\.)*yildizskylab\.com(?:[/?#]|$)/.test(text.link)) {
      errors.push({ field, code: "link_not_allowed" });
      continue;
    }
    const missing = referencedVariables(text[field]).find((name) => !(name in variables));
    if (missing) {
      errors.push({ field, code: "unknown_variable", name: missing });
      continue;
    }
    const shown = text[field].replace(/{{\s*\.([A-Za-z_]\w*)\s*}}/g, (_, name: string) => String(variables[name])).trim();
    if (shown.includes("{{")) errors.push({ field, code: "syntax" });
    else if (field === "title" && shown === "") errors.push({ field, code: "empty" });
    else if (field !== "link" && [...shown].length > (field === "title" ? 200 : 1000)) errors.push({ field, code: "too_long" });
    else rendered[field] = shown;
  }
  return { rendered, errors };
}

/** The summary's `engine`, as internal/handlers/send_summary.go gives it. */
export type SendEngineFixture = Required<SendEngineState> & {
  last_24_hours: { throttles: number; failure_pauses: number; retry_requests: number; uncertain: number; schedules_fired: number; schedule_failures: number };
};

const IDLE_LANE = { pending: 0, processing: 0, oldest_pending_seconds: null };

/** Nothing waits and nothing went out, under the limits the relay is kept to. */
const IDLE_ENGINE: SendEngineFixture = {
  lanes: { bulk: IDLE_LANE, system: IDLE_LANE },
  budget: { minute: { used: 0, limit: 25, bulk_used: 0, bulk_limit: 17 }, day: { used: 0, limit: 9000, bulk_used: 0, bulk_limit: 6300 } },
  paused_sends: { operator: 0, failure_rate: 0 },
  uncertain_recipients: 0,
  retryable_recipients: 0,
  schedules: { waiting: 0, next_7_days: 0, next_at: null },
  last_24_hours: { throttles: 0, failure_pauses: 0, retry_requests: 0, uncertain: 0, schedules_fired: 0, schedule_failures: 0 },
};

export class MockSkyNotify {
  readonly requests: Recorded[] = [];
  private readonly rows = new Map<string, Row>();
  private readonly holds: HeldRequest[] = [];
  private readonly versions = new Map<string, Version>();
  private readonly lists = new Map<string, ListFixture>();
  private readonly sends = new Map<string, SendRecord>();
  /** The database's time while SkyNotify can schedule; null for a version that cannot. */
  private schedulesAt: number | null = null;
  private skipReasons = true;
  private trackingMode: { tracking_available: true; tracking_always: boolean; purpose_available: boolean } | null = null;
  private scheduleRefusal: Answer | null = null;
  private lost: { method: string; path: string; instead: Answer | null }[] = [];
  /** The backend gives a send's variables as base64 text, not as an object. */
  variablesAsText = false;
  private readonly singleRefusals = new Map<string, Answer>();
  private listRefusal: Answer | null = null;
  private readonly approvals = new Map<string, ApprovalRecord>();
  private readonly approvalRefusals = new Map<string, Answer>();
  private approvalChannels: { inbox: boolean; schedule: boolean } | null = null;
  private submissionLost = false;
  private approvalRevisions = false;
  private notificationProblem: string | null = null;
  private senderPaused = false;
  /** What the summary's `engine` says; null for a version that does not tell the engine's state. */
  private engine: SendEngineFixture | null = null;
  private bulkHeldUntil: string | null = null;
  private csv: "open" | "unfiltered" | "busy" | "absent" = "open";
  private readonly recipientDetails = new Map<string, Record<string, unknown>>();
  private csvDownloads: CsvDownloadFixture[] | null = null;
  /** The tests left this hour once `openTestMails` ran; null for a version that sends none. */
  private testsLeft: number | null = null;
  private testSkips: Readonly<Record<string, string>> = {};
  private testRefusal: Answer | null = null;
  private testMails: TestMailFixture[] | null = null;
  /** The drafts of the sends once `openDrafts` ran; null for a version that keeps none. */
  private sendDrafts: Map<string, DraftFixture> | null = null;
  private teamAudiences: unknown[] | null = null;
  private newsAvailability: Record<string, unknown> | null = null;
  private approvedNews = new Set<string>();
  /** Engellenen adresler (skynotify-backend registerSuppressionRoutes): what the suppression routes answer. */
  private suppressionRows: SuppressionFixture[] = [];
  private softBounceRows: Record<string, unknown>[] = [];
  private reactivationRows: Record<string, unknown>[] = [];
  private bounceSummary: Record<string, unknown> = { days: 30, sent: 0, hard: 0, soft: 0, delay: 0, hard_rate: 0, reader: [] };
  private clock = Date.parse("2026-09-23T06:00:00Z");
  private ids = 0;

  private nextId(prefix: string) {
    this.ids += 1;
    return `${prefix}-0000-4000-8000-${String(this.ids).padStart(12, "0")}`;
  }

  private now() {
    this.clock += 60_000;
    return new Date(this.clock).toISOString();
  }

  /** Each template's changes of content_sensitive, newest first. */
  contentSensitiveEvents = new Map<string, { id: string; actor: Author; old_value: boolean | null; new_value: boolean | null; created_at: string }[]>();

  /** The Notification types `GET /notification_types` lists (iletişim-servisi 10, dilim 2); none by default. */
  notificationTypes: unknown[] = [];

  /** The types an operator may change (skynotify-backend #249), by key; those in `notificationTypes` are a server's from before it. */
  private readonly editableTypes = new Map<string, TypeFixture>();

  /** A Notification type as the Template seed wrote it, at its first revision. */
  addNotificationType(input: { key: string } & Partial<TypeState>): void {
    const { key, ...state } = input;
    const type: TypeFixture = {
      key,
      state: { category: null, required: false, default_channels: ["email", "inbox"], lane: "system", inbox: null, sample_variables: null, ...state },
      revisions: [],
    };
    this.editableTypes.set(key, type);
    this.writeType(type, type.state, { kind: "seed", sub: null, name: null });
  }

  /** Another operator changes a type meanwhile: its next revision. */
  changeNotificationType(key: string, change: Partial<TypeState>, author = { sub: "0b7d5a5e-3f0c-4d7e-8a41-6b1f7b1f2c11", name: "Zeynep Arslan" }): void {
    const type = this.editableTypes.get(key);
    if (!type) throw new Error(`no notification type ${key}`);
    this.writeType(type, { ...type.state, ...change }, { kind: "operator", ...author });
  }

  private writeType(type: TypeFixture, state: TypeState, author: TypeRevisionFixture["author"]) {
    type.state = structuredClone(state);
    type.revisions.unshift({ revision: type.revisions.length + 1, author, created_at: this.now(), snapshot: structuredClone(state) });
  }

  private servedType(type: TypeFixture) {
    const [last] = type.revisions;
    const changed = last.author.kind === "operator";
    return {
      key: type.key,
      ...type.state,
      archived_at: null,
      revision: last.revision,
      operator_changed_at: changed ? last.created_at : null,
      operator_changed_by_name: changed ? last.author.name : null,
    };
  }

  /** GET, PATCH, the revisions, a restore and the inbox preview of one type (skynotify-backend notification_type_edit.go). */
  private notificationTypeRoute(method: string, path: string, body: unknown, query: URLSearchParams, person: Person, can: (...roles: string[]) => boolean): Answer {
    const [, rawKey, rest = ""] = /^\/notification_types\/([^/]+)(?:\/(.+))?$/.exec(path) ?? [];
    const key = decodeURIComponent(rawKey ?? "");
    const restoring = /^revisions\/(\d+)\/restore$/.exec(rest);
    const roles = method === "PATCH" || restoring ? ["skynotify:templates:write"] : ["skynotify:templates:read", "skynotify:mails:read"];
    if (!can(...roles)) return refuse(403, "server.forbidden");
    const type = this.editableTypes.get(key);
    if (!type) {
      // A server from before the change has the type and nothing under it.
      const old = this.notificationTypes.find((candidate) => asFields(candidate).key === key);
      return old && method === "GET" && rest === "" ? { status: 200, body: old } : refuse(404, "server.not_found");
    }
    const fields = asFields(body);
    if (method === "GET" && rest === "") return { status: 200, body: this.servedType(type) };
    if (method === "GET" && rest === "revisions") {
      const rows = type.revisions.map((revision, at) => ({ ...revision, current: at === 0 }));
      return {
        status: 200,
        body: rows.slice(Number(query.get("_start") ?? 0), Number(query.get("_end") ?? 20)),
        headers: { "X-Total-Count": String(rows.length), "Access-Control-Expose-Headers": "X-Total-Count" },
      };
    }
    if (method === "POST" && rest === "inbox/preview") {
      const text = (fields.inbox as InboxFixture | undefined) ?? type.state.inbox;
      if (!text) return refuse(400, "notification_type.inbox_variant_required");
      const { rendered, errors } = renderInbox(text, (fields.variables as Record<string, unknown> | undefined) ?? type.state.sample_variables ?? {});
      return errors.length > 0 ? refuse(422, "notification_type.inbox_variant_invalid", { errors }) : { status: 200, body: rendered };
    }
    const change = method === "PATCH" && rest === "";
    if (!change && !(method === "POST" && restoring)) return refuse(404, "server.not_found");

    if (fields.revision !== type.revisions[0].revision) return refuse(409, "notification_type.revision_conflict", { revision: type.revisions[0].revision });
    const from = restoring ? type.revisions.find(({ revision }) => revision === Number(restoring[1]))?.snapshot : undefined;
    if (restoring && !from) return refuse(404, "server.not_found");
    const channels = from?.default_channels ?? (fields.default_channels as string[] | undefined) ?? type.state.default_channels;
    const inbox = from ? (from.inbox ?? type.state.inbox) : ((fields.inbox as InboxFixture | undefined) ?? type.state.inbox);
    const had = type.state.default_channels.includes("email");
    if (type.state.required && had && !channels.includes("email")) return refuse(422, "notification_type.required_email_locked");
    if (channels.includes("push") && !channels.includes("inbox")) return refuse(400, "notification_type.push_requires_inbox");
    if (channels.includes("inbox") && !inbox) return refuse(400, "notification_type.inbox_variant_required");
    const sample = type.state.sample_variables;
    if (inbox && sample) {
      const { errors } = renderInbox(inbox, sample);
      const unknown = errors.find(({ code }) => code === "unknown_variable");
      if (unknown) return refuse(422, "notification_type.unknown_variable", { name: unknown.name, field: unknown.field });
      if (errors.length > 0) return refuse(422, "notification_type.inbox_variant_invalid", { errors });
    }
    if (!had && channels.includes("email") && ![...this.rows.values()].some((row) => row.key === key && !row.archived_at)) {
      return refuse(422, "notification_type.email_template_missing");
    }
    const next = { ...type.state, default_channels: channels, inbox };
    if (JSON.stringify(next) !== JSON.stringify(type.state)) this.writeType(type, next, { kind: "operator", sub: person.sub, name: person.name });
    return { status: 200, body: { ...this.servedType(type), warnings: fields.inbox && !sample ? ["no_sample"] : [] } };
  }

  /** A template with one published version. */
  addTemplate(input: {
    name: string;
    subject: string;
    key?: string | null;
    system?: boolean;
    mainMode: "jsx" | "html";
    jsx?: string;
    html?: string;
    htmlContent: string;
    plainText: string;
    author?: Author;
    /** The contract's Required variables, with why the mail needs them. */
    requiredVariables?: { name: string; reason: string | null }[];
    /** The Required variables operators marked. */
    operatorRequired?: string[];
    /** Whether its sends' content is never shown; left to the kind of send when not given. */
    contentSensitive?: boolean | null;
    /** The variables' labels, the repo's or an operator's. */
    labels?: VariableLabel[];
  }): { id: string; versionId: string } {
    const id = this.nextId("7e3a1c00");
    const at = this.now();
    this.rows.set(id, {
      id,
      name: input.name,
      key: input.key ?? null,
      subject: input.subject,
      system: input.system ?? false,
      html_content: "",
      plain_text_content: "",
      react_email_content: "",
      created_at: at,
      updated_at: at,
      archived_at: null,
      archived_by: null,
      published_version_id: null,
      contract_required_variables: input.requiredVariables ?? [],
      operator_required_variables: input.operatorRequired ?? [],
      seed_refusal: null,
      content_sensitive: input.contentSensitive ?? null,
      variable_labels: input.labels ?? [],
    });
    const version = this.write(id, input.author ?? TEMPLATE_SEED, null, {
      name: input.name,
      subject: input.subject,
      main_mode: input.mainMode,
      jsx_source: input.jsx ?? null,
      visual_source: null,
      html_source: input.html ?? null,
      html_content: input.htmlContent,
      plain_text_content: input.plainText,
    });
    this.publish(version);
    return { id, versionId: version.id };
  }

  /**
   * Someone else publishes straight away — another operator's publish,
   * starting from what is published now, or a Template seed's, which starts
   * from nothing (only a forced seed names what it replaced).
   */
  publishAs(templateId: string, author: Author, changes: Partial<Content>): Version {
    const row = this.row(templateId);
    const current = this.version(row.published_version_id!);
    const base = author.kind === "template_seed" ? null : current.id;
    const version = this.write(templateId, author, base, { ...this.contentOf(current), ...changes });
    this.publish(version);
    return version;
  }

  /** A draft by `author`, started from what is published now. */
  addDraft(templateId: string, author: Author, changes: Partial<Content>): Version {
    const current = this.version(this.row(templateId).published_version_id!);
    return this.write(templateId, author, current.id, { ...this.contentOf(current), ...changes });
  }

  /** A Template seed refused for the template (ticket 09): the record the API keeps until a seed goes through. */
  refuseSeed(templateId: string, rules: string[], refusedAt = "2026-09-22T21:10:00Z") {
    this.row(templateId).seed_refusal = { refused_at: refusedAt, rules, payload_sha256: "e3".repeat(32) };
  }

  /** A mailing list: internal unless it is a Keycloak group, with its recipients. */
  addList(input: {
    name: string;
    source?: "internal" | "keycloak";
    groupPath?: string;
    recipients?: { full_name: string; email: string }[];
  }): string {
    const id = this.nextId("3f0c1a52");
    const at = this.now();
    this.lists.set(id, {
      id,
      name: input.name,
      source: input.source ?? "internal",
      description: input.groupPath ?? null,
      created_at: at,
      updated_at: at,
      archived_at: null,
      recipients: (input.recipients ?? []).map((recipient) => ({ id: this.nextId("5e1d7c00"), created_at: at, updated_at: at, ...recipient })),
    });
    return id;
  }

  /**
   * A send already made: to a list, or to the people given (one each, as
   * `/mail_tasks/single` does), by `sentBy`, its rows in `status`. `cleared`
   * is one the content sweep emptied; `masked` one an older release masked.
   */
  addSend(input: {
    templateId: string;
    listId?: string;
    recipients?: { full_name: string; email: string }[];
    variables?: Record<string, unknown>;
    sentBy?: string;
    status?: QueueStatus;
    cleared?: boolean;
    masked?: boolean;
    /** When it was made, instead of the mock's next minute. */
    createdAt?: string;
    /** To a Forms form's respondents (`recipients` are theirs): the audience is the form's. */
    form?: FormAudienceFixture;
  }): string {
    const list = input.listId ? this.lists.get(input.listId) ?? null : null;
    const recipients = list ? list.recipients : input.recipients ?? [];
    const answer = this.open(this.row(input.templateId), list, recipients, { body_variables: input.variables ?? {} }, {
      sentBy: input.sentBy,
      status: input.status ?? "sent",
    });
    const id = (answer.body as { id: string }).id;
    this.sends.get(id)!.cleared = input.cleared ?? false;
    this.sends.get(id)!.masked = input.masked ?? false;
    if (input.createdAt) this.sends.get(id)!.created_at = input.createdAt;
    if (input.form) this.sends.get(id)!.form = input.form;
    return id;
  }

  /** The next single send to `email` gets this answer instead of opening. */
  refuseSingle(email: string, answer: Answer) {
    this.singleRefusals.set(email, answer);
  }

  /** The next send to a list gets this answer instead of opening. */
  refuseListSend(answer: Answer) {
    this.listRefusal = answer;
  }

  /** SkyNotify runs with MAIL_SENDER=paused, or no longer does: what the summary's `sender_paused` says. */
  pauseSender(paused = true) {
    this.senderPaused = paused;
  }

  /** SkyNotify tells the sender engine's state in the summary; what is not given is zero. `bulkHeldUntil`: the relay throttled the account until then. */
  tellEngine({ bulkHeldUntil = null, ...state }: Partial<SendEngineFixture> & { bulkHeldUntil?: string | null } = {}) {
    this.engine = { ...IDLE_ENGINE, ...state };
    this.bulkHeldUntil = bulkHeldUntil;
  }

  /** What the CSV routes do: answer, answer with everyone whatever the filter (a backend before it), say another download runs (429), or are not there (a backend before them). */
  setCsv(state: "open" | "unfiltered" | "busy" | "absent") {
    this.csv = state;
  }

  /** SkyNotify can schedule a send; `now` is the database's time, which the limits are measured from. */
  openSchedules(now: string) {
    this.schedulesAt = Date.parse(now);
  }

  /** SkyNotify is rolled back to a version that cannot schedule: its scheduling endpoints are gone. */
  closeSchedules() {
    this.schedulesAt = null;
  }

  /** The next request to schedule a send gets this answer instead. */
  refuseSchedule(answer: Answer) {
    this.scheduleRefusal = answer;
  }

  /** A send scheduled already: to a list, or to one person; `schedule` sets more of it (its state, an error). */
  addScheduled(input: {
    templateId: string;
    listId?: string;
    recipient?: { full_name: string; email: string };
    at: string;
    variables?: Record<string, unknown>;
    sentBy?: string;
    schedule?: Partial<ScheduleFixture>;
  }): string {
    const list = input.listId ? this.lists.get(input.listId) ?? null : null;
    const answer = this.openScheduled(this.row(input.templateId), list, input.recipient, { body_variables: input.variables ?? {} }, input.at, input.sentBy);
    const { id } = answer.body as { id: string };
    this.setSchedule(id, input.schedule ?? {});
    return id;
  }

  /** What became of a scheduled send meanwhile. */
  setSchedule(id: string, changes: Partial<ScheduleFixture>) {
    Object.assign(this.sends.get(id)!.schedule!, changes);
  }

  /** Where a send goes besides mail, and the News record it is of. */
  setDelivery(id: string, delivery: SendDeliveryFixture) {
    this.sends.get(id)!.delivery = delivery;
  }

  /** Core approves what a scheduled News send mails: from then on only its time changes. */
  approveNews(id: string) {
    this.approvedNews.add(id);
  }

  /** Someone else edits a scheduled send meanwhile. */
  editElsewhere(id: string, { variables, at }: { variables?: Record<string, unknown>; at?: string }) {
    const send = this.sends.get(id)!;
    Object.assign(send.body_variables, variables);
    this.setSchedule(id, { revision: send.schedule!.revision + 1, ...(at ? { scheduled_at: at } : {}) });
  }

  /** A scheduled send goes: its recipients are queued. */
  fire(id: string) {
    const send = this.sends.get(id)!;
    send.recipients = (send.waiting ? [send.waiting] : send.list?.recipients ?? []).map(({ full_name, email }) => ({ full_name, email, status: "pending" }));
    this.setSchedule(id, { state: "fired", fired_at: this.now(), attempts: 1 });
  }

  /** The send's counts beyond its rows' status: what came back (`undelivered`, null when not known), what was refused. */
  setCounts(id: string, counts: Record<string, number | null>) {
    this.sends.get(id)!.counts = counts;
  }

  /** The send is paused, by hand or by its failures: in the list, on its page and in Raporlar. */
  pauseSend(id: string, reason: "operator" | "failure_rate" = "operator") {
    this.sends.get(id)!.paused = { paused_at: "2026-12-20T09:10:00Z", paused_reason: reason };
  }

  /** Cancels a send on its way, whatever its recipients' status. */
  cancelSend(id: string) {
    this.sends.get(id)!.cancelled_at = "2026-12-20T09:20:00Z";
  }

  /** What Raporlar says of a send in place of what its rows give; a count set to null is one SkyNotify does not know. */
  setReport(id: string, report: Partial<SendReport>) {
    this.sends.get(id)!.report = report;
  }

  /** The send asked for tracking and got it; its read routes answer `fixture`. */
  trackSend(id: string, fixture: TrackingFixture) {
    this.sends.get(id)!.tracking = fixture;
  }

  /** The send keeps no record of its recipient (a service's erase_after_send): once sent its row names no one, and it is never tracked. */
  keepNoRecord(id: string) {
    const send = this.sends.get(id)!;
    send.eraseAfterSend = true;
    send.recipients = send.recipients.map((row) => (row.status === "pending" ? row : { ...row, full_name: ERASED_NAME, email: "" }));
  }

  /** An older backend: its sends do not carry `tracking_skip_reason`. */
  omitSkipReason() {
    this.skipReasons = false;
  }

  private skipReason(send: SendRecord) {
    return this.skipReasons ? { tracking_skip_reason: send.eraseAfterSend ? "erase_after_send" : null } : {};
  }

  /** SKYNOTIFY_TRACKING=on; `always` is SKYNOTIFY_TRACKING_OPERATOR, `purposes` SKYNOTIFY_MAIL_PURPOSE. */
  openTracking({ always = false, purposes = false }: { always?: boolean; purposes?: boolean } = {}) {
    this.trackingMode = { tracking_available: true, tracking_always: always, purpose_available: purposes };
  }

  /** Who opened the send's content, newest first; its row ids are `${sendId}-${index}`. */
  recordContentViews(id: string, views: ContentViewFixture[]) {
    this.sends.get(id)!.contentViews = views;
  }

  /** Who downloaded a CSV file, newest first; until it is called the backend has no such route (404). */
  recordCsvDownloads(downloads: CsvDownloadFixture[]) {
    this.csvDownloads = downloads;
  }

  /** The backend sends test mails, `left` more this hour; `skips` names the addresses it leaves out, with the reason. */
  openTestMails({ left = 20, skips = {} }: { left?: number; skips?: Readonly<Record<string, string>> } = {}) {
    this.testsLeft = left;
    this.testSkips = skips;
  }

  /** The backend keeps drafts of the sends. */
  openDrafts() {
    this.sendDrafts ??= new Map();
  }

  /** A draft that says `text` anywhere is refused as too large. */
  draftTooLarge: string | null = null;

  /** The drafts there are, not yet sent. */
  drafted(): DraftFixture[] {
    return [...(this.sendDrafts?.values() ?? [])].filter((draft) => draft.sent === null);
  }

  /** A draft as its owner's other tab writes it: a new one, or over what is there. */
  writeDraft(content: Record<string, unknown>, id: string = this.nextId("7d2f4a00"), owner: string = VIEWER.sub): string {
    this.openDrafts();
    const before = this.sendDrafts!.get(id);
    const blank = { template_id: null, mail_list_id: null, recipients: [], body_variables: {}, tracking: false, scheduled_at: null, channels: null, inbox: null };
    this.sendDrafts!.set(id, { ...blank, ...before, ...content, id, owner, revision: (before?.revision ?? 0) + 1, updated_at: this.now(), sent: null });
    return id;
  }

  /** Another tab deletes it. */
  dropDraft(id: string) {
    this.sendDrafts!.delete(id);
  }

  /** Another tab sends it. */
  sendDraftElsewhere(id: string): string {
    const draft = this.sendDrafts!.get(id)!;
    const [task] = this.openDraftSends(draft) as { id: string }[];
    draft.sent = { key: "elsewhere", tasks: [task] };
    return task.id;
  }

  private servedDraft(draft: DraftFixture, whole: boolean) {
    const { recipients, body_variables } = draft;
    const row = Object.fromEntries(Object.entries(draft).filter(([name]) => !["owner", "sent", "recipients", "body_variables"].includes(name)));
    const subject = asFields(body_variables).Subject;
    const list = typeof draft.mail_list_id === "string" ? this.lists.get(draft.mail_list_id) : undefined;
    return {
      ...row,
      template_name: typeof draft.template_id === "string" ? (this.rows.get(draft.template_id)?.name ?? null) : null,
      subject: typeof subject === "string" && subject.trim() !== "" ? subject.trim() : null,
      mail_list_name: list?.source === "internal" ? list.name : null,
      recipient_count: (recipients as unknown[]).length,
      ...(whole ? { recipients, body_variables } : {}),
    };
  }

  /** The draft's sends, all or none: one to its list, or one a person. */
  private openDraftSends(draft: DraftFixture): Answer | { id: string }[] {
    const at = typeof draft.scheduled_at === "string" ? draft.scheduled_at : null;
    const wrong = at && this.scheduleTimeRefusal(at);
    if (wrong) return wrong;
    const template = this.sendableTemplate(draft.template_id);
    if (!template) return refuse(422, "mail_task_draft.template_unavailable");
    const people = draft.recipients as { email: string; full_name: string }[];
    const list = typeof draft.mail_list_id === "string" ? this.lists.get(draft.mail_list_id) : null;
    if (list === undefined || (list !== null && (list.archived_at !== null || list.recipients.length === 0))) return refuse(422, "mail_task_draft.audience_unavailable");
    if (list === null && people.length === 0) return refuse(422, "mail_task_draft.incomplete");
    const body = { body_variables: draft.body_variables, tracking: draft.tracking };
    const unfit = this.inboxRefusal(draft as Record<string, unknown>, list);
    if (unfit) return unfit;
    const to = list ? [undefined] : people;
    return to.map((person) =>
      at
        ? (this.openScheduled(template, list, person, body, new Date(at).toISOString()).body as { id: string })
        : (this.open(template, list, person ? [person] : list!.recipients, body).body as { id: string }),
    );
  }

  /** `/mail_task_drafts`, as internal/handlers/send_draft.go answers it. */
  private draftRoute(method: string, path: string, body: Record<string, unknown>, key: string | undefined, viewer: Viewer): Answer {
    const drafts = this.sendDrafts;
    if (!drafts) return refuse(404, "server.not_found");
    if (!viewer.can("skynotify:mails:write", "skynotify:mails:send", "skynotify:templates:read")) return refuse(403, "server.forbidden");
    if (path === "/mail_task_drafts") {
      const mine = this.drafted().filter((draft) => draft.owner === viewer.sub);
      return { status: 200, body: mine.sort((a, b) => b.updated_at.localeCompare(a.updated_at)).map((draft) => this.servedDraft(draft, false)) };
    }
    const [, id, sending] = /^\/mail_task_drafts\/([^/]+)(\/send)?$/.exec(path) ?? [];
    if (!id || !UUID.test(id)) return refuse(400, "request.id_invalid", { field: "id" });
    // Before the draft is looked at, as the server does.
    if (method === "PUT" && this.draftTooLarge && JSON.stringify(body).includes(this.draftTooLarge)) return refuse(413, "mail_task_draft.too_large");
    const found = drafts.get(id);
    const draft = found?.owner === viewer.sub ? found : undefined;
    const sent = draft?.sent ?? null;
    if (method === "POST" && sending) {
      if (!key) return refuse(400, "request.idempotency_key_required");
      if (!draft) return refuse(404, "server.not_found");
      if (sent) return sent.key === key ? { status: 201, body: { tasks: sent.tasks } } : refuse(409, "mail_task_draft.sent", { task_ids: sent.tasks.map((task) => task.id) });
      if (body.revision !== draft.revision) return refuse(409, "mail_task_draft.changed", { revision: draft.revision });
      const tasks = this.openDraftSends(draft);
      if (!Array.isArray(tasks)) return tasks;
      draft.sent = { key, tasks };
      return { status: 201, body: { tasks } };
    }
    if (sent) return refuse(409, "mail_task_draft.sent", { task_ids: sent.tasks.map((task) => task.id) });
    if (method === "PUT") {
      const { revision, ...content } = body;
      if ((this.channelsOf(content).includes("inbox") || content.inbox) && !this.approvalChannels?.inbox) return refuse(400, "send.inbox_not_enabled");
      if (!draft && (found || revision !== 0)) return refuse(404, "server.not_found");
      if (draft && draft.revision !== revision) return refuse(409, "mail_task_draft.changed", { revision: draft.revision });
      this.writeDraft(content, id, viewer.sub);
      return { status: draft ? 200 : 201, body: this.servedDraft(drafts.get(id)!, true) };
    }
    if (!draft) return refuse(404, "server.not_found");
    if (method === "GET") return { status: 200, body: this.servedDraft(draft, true) };
    drafts.delete(id);
    return { status: 204 };
  }

  /** The next test mail gets this answer. */
  refuseTestMail(answer: Answer) {
    this.testRefusal = answer;
  }

  /** Who sent a test mail, newest first; until it is called the backend has no such route (404). */
  recordTestMails(records: TestMailFixture[]) {
    this.testMails = records;
  }

  /** The send's history, as `GET /mail_tasks/:id/events` gives it, or the answer the route gives instead (a 403). */
  setEvents(id: string, events: unknown[] | Answer) {
    this.sends.get(id)!.events = events;
  }

  /** What a test says of one recipient's mail beyond its queue row (row ids are `${sendId}-${index}`): B-1's fields and events. */
  setRecipient(rowId: string, detail: Record<string, unknown>) {
    this.recipientDetails.set(rowId, detail);
  }

  /**
   * Engellenen adresler: the blocked addresses (newest first as given), the
   * addresses with repeated soft bounces, the reversed unsubscribes and the
   * last 30 days' bounce summary, as skynotify-backend's suppression routes
   * give them.
   */
  setSuppressions(input: {
    rows?: SuppressionFixture[];
    softBounces?: Record<string, unknown>[];
    reactivations?: Record<string, unknown>[];
    bounces?: Record<string, unknown>;
  }) {
    if (input.rows) this.suppressionRows = input.rows.map((row) => ({ ...row }));
    if (input.softBounces) this.softBounceRows = input.softBounces;
    if (input.reactivations) this.reactivationRows = input.reactivations;
    if (input.bounces) this.bounceSummary = input.bounces;
  }

  /** The blocked addresses as they now stand (after a removal or a reversal). */
  suppressionList(): readonly SuppressionFixture[] {
    return this.suppressionRows;
  }

  /** Turns Ekip postası on: `GET /me/team_audiences` lists these Teams (TeamAudience rows); null turns it off again (404). */
  setTeamAudiences(teams: unknown[] | null) {
    this.teamAudiences = teams;
  }

  /** What `GET /news_sends/availability` answers; null (the default) leaves it unanswered, as before (404). */
  setNewsAvailability(answer: Record<string, unknown> | null) {
    this.newsAvailability = answer;
  }

  /** The requests for who opened a send's content. */
  contentViewRequests(): Recorded[] {
    return this.requests.filter((request) => /^\/mail_tasks\/[^/]+\/content-views$/.test(request.path));
  }

  /** The requests for who downloaded a CSV file. */
  csvDownloadRequests(): Recorded[] {
    return this.requests.filter((request) => request.path === "/csv_downloads");
  }

  /** The requests for who sent a test mail. */
  testMailRecordRequests(): Recorded[] {
    return this.requests.filter((request) => request.path === "/mail_test_sends");
  }

  /** The requests for a send's recipients one by one. */
  trackingRecipientRequests(): Recorded[] {
    return this.requests.filter((request) => /^\/mail_tasks\/[^/]+\/tracking\/recipients$/.test(request.path));
  }

  /** Archives a list behind the page's back. */
  archiveList(id: string) {
    this.lists.get(id)!.archived_at = this.now();
  }

  /** Takes a person off a list behind the page's back. */
  leaveList(id: string, email: string) {
    const list = this.lists.get(id)!;
    list.recipients = list.recipients.filter((recipient) => recipient.email !== email);
  }

  /** Archives a template behind the page's back. */
  archiveTemplate(id: string) {
    this.row(id).archived_at = this.now();
  }

  /**
   * A request for approval, submitted `submittedAgo` ago (23 hours by default)
   * with the version its template publishes now, then left in `state` by
   * `decided` — the approver's rejection, say. Its times are the real
   * clock's: the page counts its deadline from the browser's. An approval or
   * acceptance among `decided` opens its sends, sent by now.
   */
  addApproval(input: {
    templateId: string;
    listId?: string;
    recipients?: ApprovalRecipient[];
    variables: Record<string, unknown>;
    submitter: Person;
    state?: ApprovalState;
    submittedAgo?: number;
    /** From now; seven days after submission by default. */
    deadlineIn?: number;
    /** What happened after the submission, in order: an approver's edit and its return, say. */
    decided?: Decided | Decided[];
    groupSkipped?: ApprovalRecord["groupSkipped"];
    result?: ApprovalRecord["result"];
    channels?: ApprovalChannel[];
    inbox?: ApprovalInbox | null;
    counts?: ApprovalPlan["counts"];
    /** The time it goes, from now, and more of its schedule. */
    schedule?: { in: number } & Partial<ApprovalScheduleFixture>;
  }): string {
    const id = this.nextId("5d1e7c2a");
    const submitted = Date.now() - (input.submittedAgo ?? 23 * 3600_000);
    const at = new Date(submitted).toISOString();
    const record: ApprovalRecord = {
      id,
      state: input.state ?? "pending",
      submitter: input.submitter,
      templateId: input.templateId,
      versionId: this.row(input.templateId).published_version_id!,
      listId: input.listId ?? null,
      recipients: input.recipients ?? [],
      body_variables: { ...input.variables },
      created_at: at,
      submitted_at: at,
      deadline_at: new Date(input.deadlineIn === undefined ? submitted + WEEK : Date.now() + input.deadlineIn).toISOString(),
      updated_at: at,
      task_ids: [],
      history: [],
      groupSkipped: input.groupSkipped,
      result: input.result,
      channels: input.channels ?? ["email"],
      inbox: input.inbox ?? null,
      counts: input.counts,
      schedule: input.schedule ? this.approvalSchedule(input.schedule, input.state === "approved" ? "scheduled" : "proposed") : null,
    };
    this.record(record, "submitted", input.submitter, { at });
    const decided = input.decided === undefined ? [] : Array.isArray(input.decided) ? input.decided : [input.decided];
    decided.forEach((event, index) => {
      // One with a time of its own opened no send yet.
      const sent = (event.kind === "approved" || event.kind === "accepted") && !record.schedule;
      if (sent) record.task_ids = this.sendsOf(record, "sent");
      this.record(record, event.kind, event.actor, {
        note: event.note ?? null,
        changes: event.changes ?? [],
        task_id: sent ? record.task_ids[0] : null,
        at: new Date(submitted + (index + 1) * 3600_000).toISOString(),
      });
    });
    this.approvals.set(id, record);
    return id;
  }

  private approvalSchedule({ in: from, ...more }: { in: number } & Partial<ApprovalScheduleFixture>, state: ApprovalScheduleFixture["state"]): ApprovalScheduleFixture {
    return { scheduled_at: new Date(Date.now() + from).toISOString(), state, fired_at: null, attempts: 0, error: null, next_attempt_at: null, ...more };
  }

  /**
   * SkyNotify says the channels and the time of a request (skynotify-backend
   * docs/zamanlanmis-gonderim.md, docs/inbox.md); before that it says neither, and
   * takes neither. `inbox`: whether a send or a request may be given the inbox;
   * `schedule`: whether the send form may ask for a request's time.
   */
  openApprovalChannels({ inbox = true, schedule = false }: { inbox?: boolean; schedule?: boolean } = {}) {
    this.approvalChannels = { inbox, schedule };
  }

  /** The next request for approval is opened, and its answer is lost on the way. */
  loseNextSubmission() {
    this.submissionLost = true;
  }

  /**
   * SkyNotify says a request's `revision`, refuses a decision made on an older
   * one and lets its submitter take a pending request back; before that it
   * does none of it.
   */
  openApprovalRevisions() {
    this.approvalRevisions = true;
  }

  /** Someone else rejected the request and its submitter submitted it again, as `more`, while a page had it open. */
  rejectAndResubmit(id: string, by: Person, more: Partial<Pick<ApprovalRecord, "body_variables" | "schedule">>) {
    const record = this.approval(id);
    this.record(record, "rejected", by, { note: "Düzelt." });
    Object.assign(record, more);
    this.record(record, "resubmitted", record.submitter as Person);
  }

  approval(id: string): ApprovalRecord {
    const record = this.approvals.get(id);
    if (!record) throw new Error(`no approval ${id}`);
    return record;
  }

  /** The next `action` (submit, resubmit, approve, return, reject, accept, decline, cancel, schedule, withdraw) gets this answer instead. */
  refuseApproval(action: string, answer: Answer) {
    this.approvalRefusals.set(action, answer);
  }

  /** Every notification an approval action sends reports this problem. */
  failApprovalNotifications(problem: string | null) {
    this.notificationProblem = problem;
  }

  /**
   * An Erasure command for `sub` and `emails` (compared whole, whatever their
   * case), as skynotify-backend carries it out on what the screens read.
   */
  erase({ sub, emails = [] }: { sub: string; emails?: string[] }) {
    const theirs = (email: string) => emails.some((address) => address.toLowerCase() === email.toLowerCase());
    const erased = { sub: ERASED_SUBJECT, name: ERASED_NAME };
    for (const record of this.approvals.values()) {
      if (record.submitter.sub === sub) record.submitter = { ...erased, email: null };
      for (const event of record.history) {
        if (event.actor?.sub !== sub) continue;
        event.actor = erased;
        event.note = event.kind === "rejected" ? ERASED_NOTE : null;
      }
      // Their place stays, so task_ids[i] is still the send to recipients[i].
      record.recipients = record.recipients.map((person) => (theirs(person.email) ? { full_name: ERASED_NAME, email: ERASED_EMAIL } : person));
    }
    for (const version of this.versions.values()) {
      if (version.author.sub === sub) version.author = { kind: "operator", ...erased };
    }
    for (const send of this.sends.values()) {
      if (send.sent_by === sub) send.sent_by = ERASED_SUBJECT;
      send.recipients = send.recipients
        .filter((row) => !(theirs(row.email) && row.status === "pending"))
        .map((row) => (theirs(row.email) ? { ...row, full_name: ERASED_NAME, email: "" } : row));
    }
    for (const list of this.lists.values()) list.recipients = list.recipients.filter((recipient) => !theirs(recipient.email));
  }

  /** What the page asked of Mail onayı that writes, in order. */
  approvalRequests(): Recorded[] {
    return this.requests.filter((request) => (request.method === "POST" || request.method === "PATCH") && request.path.startsWith("/mail_approvals"));
  }

  /** The sends the page asked to open, in order (counting who a send would not reach opens none). */
  sendRequests(): Recorded[] {
    return this.requests.filter((request) => request.method === "POST" && request.path.startsWith("/mail_tasks") && request.path !== "/mail_tasks/skip-count");
  }

  row(id: string): Row {
    const row = this.rows.get(id);
    if (!row) throw new Error(`no template ${id}`);
    return row;
  }

  version(id: string): Version {
    const version = this.versions.get(id);
    if (!version) throw new Error(`no version ${id}`);
    return version;
  }

  versionsOf(templateId: string): Version[] {
    return [...this.versions.values()].filter((version) => version.template_id === templateId).sort((a, b) => b.seq - a.seq);
  }

  /** Requests to the API, without the ones the editor reads with. */
  writes(): Recorded[] {
    return this.requests.filter((request) => request.method !== "GET");
  }

  /** Holds the next `method` request to `path` (after the API base) at `stage`, until released. */
  hold(method: string, path: string, stage: "request" | "answer"): Hold {
    let reach = () => {};
    let release = () => {};
    const reached = new Promise<void>((resolve) => (reach = resolve));
    const gate = new Promise<void>((resolve) => (release = resolve));
    this.holds.push({ method, path, stage, used: false, reach, gate });
    return { reached, release };
  }

  /** The server acts on the next such request, but its answer does not arrive: the connection drops, or a proxy answers `instead`. */
  loseAnswer(method: string, path: string, instead: Answer | null = null) {
    this.lost.push({ method, path, instead });
  }

  async attach(page: Page) {
    await page.route(`${E2E_API_URL}/**`, (route) => this.handle(route));
  }

  private contentOf(version: Version): Content {
    return Object.fromEntries(CONTENT_FIELDS.map((field) => [field, version[field]])) as Content;
  }

  private write(templateId: string, author: Author, base: string | null, content: Content): Version {
    const seq = this.versionsOf(templateId).length + 1;
    const version: Version = {
      id: this.nextId("9a1b2c00"),
      template_id: templateId,
      seq,
      requested_subject: null,
      author,
      created_at: this.now(),
      published_at: null,
      base_version_id: base,
      discarded: false,
      ...content,
    };
    this.versions.set(version.id, version);
    return version;
  }

  private publish(version: Version) {
    const row = this.row(version.template_id);
    version.published_at = this.now();
    Object.assign(row, {
      name: version.name,
      subject: version.subject,
      html_content: version.html_content,
      plain_text_content: version.plain_text_content,
      react_email_content: version.main_mode === "jsx" ? (version.jsx_source ?? "") : "",
      published_version_id: version.id,
      updated_at: version.published_at,
    });
  }

  /** A version without its sources or render, as the history and `drafts` list it. */
  private summary(version: Version) {
    const summary: Partial<Version> = { ...version };
    for (const field of ["jsx_source", "visual_source", "html_source", "html_content", "plain_text_content"] as const) {
      delete summary[field];
    }
    return { ...summary, current: this.rows.get(version.template_id)?.published_version_id === version.id };
  }

  private full(version: Version) {
    return { ...version, current: this.rows.get(version.template_id)?.published_version_id === version.id };
  }

  /** Each operator's newest version, while it is neither published nor discarded. */
  private drafts(templateId: string): Version[] {
    const newest = new Map<string, Version>();
    for (const version of this.versionsOf(templateId)) {
      if (version.author.kind !== "operator" || !version.author.sub || newest.has(version.author.sub)) continue;
      newest.set(version.author.sub, version);
    }
    return [...newest.values()].filter((version) => version.published_at === null && !version.discarded);
  }

  private served(row: Row) {
    const published = row.published_version_id ? this.versions.get(row.published_version_id) : undefined;
    return {
      ...row,
      content_sensitive_locked: contentSensitiveLocked(row.key),
      variable_labels: row.variable_labels ?? [],
      main_mode: published?.main_mode ?? null,
      drafts: this.drafts(row.id).map((draft) => this.summary(draft)),
    };
  }

  private async handle(route: Route) {
    const request = route.request();
    let body: unknown = null;
    try {
      body = request.postDataJSON();
    } catch {
      body = request.postData();
    }
    let frameUrl = "";
    try {
      frameUrl = request.frame().url();
    } catch {
      // A request from no frame (a worker) has none.
    }
    const method = request.method();
    const url = new URL(request.url());
    const path = url.pathname.slice(new URL(E2E_API_URL).pathname.length);
    const held = this.holds.find((hold) => !hold.used && hold.method === method && hold.path === path);
    if (held) {
      held.used = true;
      held.reach();
      if (held.stage === "request") await held.gate;
    }
    const answer = this.respond({ method, path, search: url.search, body, authorization: request.headers().authorization, frameUrl, key: request.headers()["idempotency-key"] });
    if (held?.stage === "answer") await held.gate;
    const lost = this.lost.findIndex((entry) => entry.method === method && entry.path === path);
    if (lost >= 0) {
      const [{ instead }] = this.lost.splice(lost, 1);
      if (instead === null) return route.abort("connectionreset");
      return route.fulfill({ status: instead.status, contentType: "application/json", body: JSON.stringify(instead.body) });
    }
    await route.fulfill({
      status: answer.status,
      contentType: answer.csv === undefined ? "application/json" : "text/csv; charset=utf-8",
      headers: answer.headers,
      body: answer.csv ?? (answer.body === undefined ? "" : JSON.stringify(answer.body)),
    });
  }

  /**
   * One request, answered: `path` is what follows the API base, `search` its
   * query string. The browser tests reach it through `attach`; the dev
   * server's stand-in API can serve it over HTTP.
   */
  respond(request: {
    method: string;
    path: string;
    search?: string;
    body: unknown;
    authorization?: string;
    frameUrl?: string;
    key?: string;
  }): Answer {
    const { method, path, body } = request;
    const profile = (Object.keys(ROLES) as Profile[]).find(
      (candidate) =>
        request.authorization === `Bearer ${accessToken(candidate)}` || request.authorization === `Bearer ${keycloakAccessToken(candidate)}`,
    );
    const authorized = profile !== undefined;
    this.requests.push({ method, path, body, authorized, frameUrl: request.frameUrl ?? "", key: request.key });
    if (!profile) return refuse(401, "server.unauthorized");
    const can = (...roles: string[]) => roles.some((role) => (ROLES[profile] as readonly string[]).includes(role));
    const query = new URLSearchParams(request.search ?? "");

    if (path === "/mail_task_drafts" || path.startsWith("/mail_task_drafts/")) {
      return this.draftRoute(method, path, asFields(body), request.key, { sub: personOf(profile).sub, can });
    }

    if (path === "/mail_approvals" || path.startsWith("/mail_approvals/")) {
      return this.approvalRoute(method, path, body, query, personOf(profile), can);
    }

    if (method === "GET" && path === "/news_sends/availability" && this.newsAvailability) {
      return { status: 200, body: this.newsAvailability };
    }
    const newsId = method === "GET" ? /^\/news_sends\/([^/]+)$/.exec(path)?.[1] : undefined;
    if (newsId && this.sends.get(newsId)?.delivery?.source) {
      return { status: 200, body: { id: newsId, approval: this.approvedNews.has(newsId) ? { approved_in: "core", approved_by: APPROVER.sub, requested_by: null, self_approved: false, expected_version: 2 } : null } };
    }

    // What the panel's module asks in place of the token's roles (skynotify-backend #239); Notify's own site never does.
    if (method === "GET" && path === "/me/access") {
      const teams = this.teamAudiences ?? [];
      const access = accessOf(ROLES[profile], { teamSeat: teams.length > 0 });
      return { status: 200, body: { ...access, team_seat: access.entry === "team_seat" ? { teams } : null } };
    }

    // Ekip postası (skynotify-backend #128): off unless a test turns it on (setTeamAudiences), as SKYNOTIFY_TEAM_SEND is.
    if (method === "GET" && path === "/me/team_audiences") {
      return this.teamAudiences ? { status: 200, body: { teams: this.teamAudiences } } : refuse(404, "team_mail.off");
    }

    const templateMatch = /^\/templates\/([^/]+)$/.exec(path);
    const requiredMatch = /^\/templates\/([^/]+)\/required-variables(?:\/([^/]+))?$/.exec(path);
    const labelMatch = /^\/templates\/([^/]+)\/variable-labels\/([^/]+)$/.exec(path);
    const versionMatch = /^\/templates\/([^/]+)\/versions\/([^/]+)(?:\/(publish|discard|restore))?$/.exec(path);
    const historyMatch = /^\/templates\/([^/]+)\/versions$/.exec(path);
    const draftsMatch = /^\/templates\/([^/]+)\/drafts$/.exec(path);

    if (path.endsWith(".csv") && this.csv === "absent") return refuse(404, "server.not_found");
    if (path.endsWith(".csv") && this.csv === "busy") return { ...refuse(429, "csv.download_limit"), headers: { "Retry-After": "10" } };

    if (method === "GET" && path === "/templates") return this.templateList(query);
    // A template by its key (skynotify-backend main.go): templates:read or mails:read, and free.basic for a Leader
    // without access (the team seat, freeTemplateOrTemplatesRead): what their send form fills in.
    const byKeyMatch = /^\/templates\/by-key\/([^/]+)$/.exec(path);
    if (method === "GET" && byKeyMatch) {
      const key = decodeURIComponent(byKeyMatch[1]);
      const seat = key === "free.basic" && (this.teamAudiences?.length ?? 0) > 0;
      if (!seat && !can("skynotify:templates:read", "skynotify:mails:read")) return refuse(403, "server.forbidden");
      const row = [...this.rows.values()].find((candidate) => candidate.key === key);
      return row ? { status: 200, body: this.served(row) } : refuse(404, "server.not_found");
    }
    if (method === "GET" && path === "/notification_types") {
      const types = [...this.notificationTypes, ...[...this.editableTypes.values()].map((type) => this.servedType(type))];
      return can("skynotify:templates:read", "skynotify:mails:read") ? { status: 200, body: types } : refuse(403, "server.forbidden");
    }
    if (path.startsWith("/notification_types/")) return this.notificationTypeRoute(method, path, body, query, personOf(profile), can);
    if (method === "GET" && path === "/mailing_lists") return this.listPage(query);
    const listRestoreMatch = /^\/mailing_lists\/([^/]+)\/restore$/.exec(path);
    if (method === "POST" && listRestoreMatch) {
      if (!can("skynotify:lists:write")) return refuse(403, "server.forbidden");
      const list = this.lists.get(listRestoreMatch[1]);
      if (!list) return refuse(404, "server.not_found");
      list.archived_at = null;
      return { status: 200, body: { ...list, recipients: undefined } };
    }
    const listMatch = /^\/mailing_lists\/([^/]+)(\/recipients)?$/.exec(path);
    if (method === "GET" && listMatch) return this.listOrRecipients(listMatch[1], Boolean(listMatch[2]), query);
    // Writing lists (skynotify-backend lists handlers): lists:write, internal and current lists only.
    if (method === "POST" && path === "/mailing_lists") {
      if (!can("skynotify:lists:write")) return refuse(403, "server.forbidden");
      const name = String(asFields(body).name ?? "").trim();
      if (name === "") return refuse(400, "validation.error", { name: "required" });
      return { status: 201, body: this.listOut(this.addList({ name })) };
    }
    const listWriteMatch = /^\/mailing_lists\/([^/]+)(?:\/recipients(?:\/([^/]+))?)?$/.exec(path);
    if (listWriteMatch && ["PATCH", "DELETE", "POST"].includes(method)) {
      if (!can("skynotify:lists:write")) return refuse(403, "server.forbidden");
      const list = this.lists.get(listWriteMatch[1]);
      const isRecipients = path.includes("/recipients");
      // Archiving again and removing a recipient answer 204 whatever the list's state, as the API does.
      if (method === "DELETE" && (isRecipients || list?.archived_at)) {
        if (list && isRecipients && list.source === "internal") {
          list.recipients = list.recipients.filter((recipient) => recipient.id !== listWriteMatch[2]);
        }
        return { status: 204, body: null };
      }
      // A club group is not a row the API writes: it is not found.
      if (!list || list.archived_at !== null || list.source !== "internal") return refuse(404, "server.not_found");
      if (method === "PATCH" && !isRecipients) {
        list.name = String(asFields(body).name ?? "").trim();
        list.updated_at = this.now();
        return { status: 200, body: this.listOut(list.id) };
      }
      if (method === "DELETE" && !isRecipients) {
        list.archived_at = this.now();
        return { status: 204, body: null };
      }
      if (method === "POST" && isRecipients && !listWriteMatch[2]) {
        const fields = asFields(body);
        const email = String(fields.email ?? "").trim();
        const existing = list.recipients.find((recipient) => recipient.email === email);
        if (existing) {
          // Already on the list: the API answers 201 and keeps the name it was sent.
          existing.full_name = String(fields.full_name ?? "").trim() || existing.full_name;
          return { status: 201, body: existing };
        }
        const at = this.now();
        const recipient = { id: this.nextId("5e1d7c00"), created_at: at, updated_at: at, full_name: String(fields.full_name ?? "").trim(), email };
        list.recipients.push(recipient);
        return { status: 201, body: recipient };
      }
    }
    const viewer: Viewer = { sub: personOf(profile).sub, can };
    if (method === "POST" && (path === "/mail_tasks" || path === "/mail_tasks/single") && this.schedulesAt !== null && "scheduled_at" in asFields(body)) {
      return refuse(422, "schedule.wrong_endpoint", { endpoint: path === "/mail_tasks" ? "/mail_tasks/scheduled/list" : "/mail_tasks/scheduled/single" });
    }
    if (method === "POST" && (path === "/mail_tasks/scheduled/list" || path === "/mail_tasks/scheduled/single")) {
      return this.scheduleSend(path.endsWith("/list"), asFields(body), viewer);
    }
    const scheduleMatch = /^\/mail_tasks\/([^/]+)\/(schedule|cancel)$/.exec(path);
    if (scheduleMatch && this.sends.get(scheduleMatch[1])?.schedule && this.schedulesAt !== null) {
      if (method === "PATCH" && scheduleMatch[2] === "schedule") return this.editSchedule(scheduleMatch[1], asFields(body), viewer);
      if (method === "POST" && scheduleMatch[2] === "cancel") return this.cancelSchedule(scheduleMatch[1], viewer);
    }
    if (method === "POST" && path === "/mail_tasks/test") {
      return this.testsLeft === null ? refuse(405, "server.method_not_allowed") : this.sendTestMail(asFields(body), can);
    }
    if (method === "POST" && path === "/mail_tasks") {
      return can("skynotify:mails:write") ? this.openListSend(asFields(body)) : refuse(403, "server.forbidden");
    }
    if (method === "POST" && path === "/mail_tasks/single") {
      return can("skynotify:mails:send", "skynotify:mails:write") ? this.openSingleSend(asFields(body)) : refuse(403, "server.forbidden");
    }
    // The same sends as a file: the same filters, no paging and no order. And with what came of each: Raporlar, at most 100 a page.
    if (method === "GET" && (path === "/mail_tasks" || path === "/mail_tasks.csv" || path === "/mail_tasks/report")) {
      if (path !== "/mail_tasks" && !can("skynotify:mails:read")) return refuse(403, "server.forbidden");
      // kind takes one value or several, comma separated (skynotify-backend feat/kind-coklu); q matches the template and the list;
      // from/to are calendar days in Europe/Istanbul; sent_by a subject; _sort created_at or open_rate, _order asc or desc (B1).
      const kinds = (query.get("kind") ?? "").split(",").map((kind) => kind.trim()).filter(Boolean);
      if (kinds.some((kind) => !["bulk", "single", "system"].includes(kind))) {
        return refuse(400, "validation.error", { kind: "must be one of bulk, single, system" });
      }
      const statuses = ["failed", "sending", "sent", ...(this.schedulesAt === null ? [] : ["scheduled", "fire_failed", "cancelled"])];
      if (query.get("status") && !statuses.includes(query.get("status")!)) return refuse(400, "validation.error", { status: `must be one of ${statuses.join(", ")}` });
      const sort = query.get("_sort") ?? "created_at";
      const order = query.get("_order") ?? "desc";
      if (!["created_at", "open_rate"].includes(sort) || !["asc", "desc"].includes(order)) return refuse(400, "validation.error");
      const day = (name: "from" | "to") => {
        const value = query.get(name);
        if (value === null) return null;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
        return Date.parse(`${value}T${name === "from" ? "00:00:00.000" : "23:59:59.999"}+03:00`);
      };
      const from = day("from");
      const to = day("to");
      if (from === undefined || to === undefined) return refuse(400, "validation.error");
      const sentBy = query.get("sent_by");
      const search = query.get("q")?.trim().toLocaleLowerCase("tr-TR") ?? "";
      const rate = (send: SendRecord): number | null => {
        const report = (send.report?.tracking ?? send.tracking?.summary.report) as { unique_likely_human_opens?: number; tracked_recipients?: number } | null | undefined;
        return report?.tracked_recipients ? (report.unique_likely_human_opens ?? 0) / report.tracked_recipients : null;
      };
      const sends = [...this.sends.keys()]
        .reverse()
        .map((id) => this.sends.get(id)!)
        .filter((send) => kinds.length === 0 || kinds.includes(sendKind(send)))
        .filter((send) => from === null || Date.parse(send.created_at) >= from)
        .filter((send) => to === null || Date.parse(send.created_at) <= to)
        .filter((send) => sentBy === null || send.sent_by === sentBy)
        .filter((send) => !query.get("template_id") || send.template.id === query.get("template_id"))
        .filter((send) => !query.get("list_id") || send.list?.id === query.get("list_id"))
        // status: the send's own (sent, sending, failed), as readSend works it out.
        .filter((send) => !query.get("status") || (this.readSend(send.id, false).body as { status?: string }).status === query.get("status"))
        .filter(
          (send) =>
            !search ||
            [send.template.name, send.template.key ?? "", send.template.subject, send.list?.name ?? ""].some((text) =>
              text.toLocaleLowerCase("tr-TR").includes(search),
            ),
        );
      const direction = order === "asc" ? 1 : -1;
      sends.sort((a, b) => {
        if (sort === "open_rate") {
          const [x, y] = [rate(a), rate(b)];
          // Sends with no rate last, either way.
          if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
          if (x !== y) return (x - y) * direction;
        }
        return (Date.parse(a.created_at) - Date.parse(b.created_at)) * (sort === "open_rate" ? -1 : direction);
      });
      if (path.endsWith(".csv")) {
        return csvFile("gonderimler", [["Tarih", "Şablon", "Alıcı"], ...sends.map((send) => [send.created_at, send.template.name, String(send.recipients.length)])]);
      }
      if (path === "/mail_tasks/report") {
        if (Number(query.get("_end") ?? 10) - Number(query.get("_start") ?? 0) > 100) return refuse(400, "validation.error");
        return this.page(sends.map((send) => this.reportOf(send)), query);
      }
      return this.page(sends.map((send) => this.readSend(send.id, false).body), query);
    }
    if (method === "GET" && path === "/mail_tasks/tracking-mode" && (this.trackingMode || this.approvalChannels)) {
      return { status: 200, body: { ...this.trackingMode, ...(this.approvalChannels ? { inbox_available: this.approvalChannels.inbox, approval_schedule_available: this.approvalChannels.schedule } : {}) } };
    }
    if (method === "GET" && path === "/mail_tasks/summary") {
      return can("skynotify:mails:read") ? this.sendSummary(query) : refuse(403, "server.forbidden");
    }
    if (path === "/suppressions" || path === "/suppressions.csv" || path.startsWith("/suppressions/")) {
      const answer = this.suppressionRoute(method, path, body, query, profile, can);
      if (answer) return answer;
    }
    // Kişi geçmişi (skynotify-backend #151): every mail to one address, newest first.
    if (method === "GET" && path === "/recipients/history") {
      return can("skynotify:mails:read") ? this.recipientHistory(query) : refuse(403, "server.forbidden");
    }
    const contentMatch = /^\/mail_tasks\/([^/]+)\/queue\/([^/]+)\/content$/.exec(path);
    if (method === "GET" && contentMatch) {
      return can("skynotify:mails:read") ? this.sentContent(contentMatch[1], contentMatch[2]) : refuse(403, "server.forbidden");
    }
    // Posta takibi (skynotify-backend #194): one recipient's mail and everything that
    // happened to it, oldest first. An event carries only its own kind's fields.
    const recipientMatch = /^\/mail_tasks\/([^/]+)\/queue\/([^/]+)$/.exec(path);
    if (method === "GET" && recipientMatch) {
      return can("skynotify:mails:read") ? this.recipientMail(recipientMatch[1], recipientMatch[2], can("skynotify:audit:read")) : refuse(403, "server.forbidden");
    }
    // Finding a mail by its queue id (skynotify-backend #194; Kişi geçmişi pulls it out of a Message-ID): its send.
    const queueItemMatch = /^\/mail_queue\/([^/]+)$/.exec(path);
    if (method === "GET" && queueItemMatch) {
      if (!can("skynotify:mails:read")) return refuse(403, "server.forbidden");
      const rowId = queueItemMatch[1];
      const send = [...this.sends.values()].find((candidate) => rowId.startsWith(`${candidate.id}-`) && candidate.recipients[Number(rowId.slice(candidate.id.length + 1))]);
      return send ? { status: 200, body: { id: rowId, task_id: send.id } } : refuse(404, "server.not_found");
    }
    // Who opened a sensitive send's content (skynotify-backend #135): skynotify:audit:read alone, newest first, paged.
    const viewsMatch = /^\/mail_tasks\/([^/]+)\/content-views$/.exec(path);
    if (method === "GET" && viewsMatch) {
      if (!can("skynotify:audit:read")) return refuse(403, "server.forbidden");
      const send = this.sends.get(viewsMatch[1]);
      if (!send) return refuse(404, "server.not_found");
      const views = send.contentViews ?? [];
      const start = Number(query.get("_start") ?? 0);
      const end = Number(query.get("_end") ?? 10);
      return { status: 200, body: views.slice(start, end), headers: { "X-Total-Count": String(views.length) } };
    }
    // Who downloaded a CSV file: skynotify:audit:read alone, newest first, paged.
    if (method === "GET" && path === "/csv_downloads") {
      if (!this.csvDownloads) return refuse(404, "server.not_found");
      if (!can("skynotify:audit:read")) return refuse(403, "server.forbidden");
      const start = Number(query.get("_start") ?? 0);
      const end = Number(query.get("_end") ?? 10);
      return { status: 200, body: this.csvDownloads.slice(start, end), headers: { "X-Total-Count": String(this.csvDownloads.length) } };
    }
    // Who sent a test mail: skynotify:audit:read alone, newest first, paged.
    if (method === "GET" && path === "/mail_test_sends") {
      if (!this.testMails) return refuse(404, "server.not_found");
      if (!can("skynotify:audit:read")) return refuse(403, "server.forbidden");
      const start = Number(query.get("_start") ?? 0);
      const end = Number(query.get("_end") ?? 10);
      return { status: 200, body: this.testMails.slice(start, end), headers: { "X-Total-Count": String(this.testMails.length) } };
    }
    // A send's history (skynotify-backend B3): mails:read, oldest first.
    const eventsMatch = /^\/mail_tasks\/([^/]+)\/events$/.exec(path);
    if (method === "GET" && eventsMatch) {
      if (!can("skynotify:mails:read")) return refuse(403, "server.forbidden");
      const send = this.sends.get(eventsMatch[1]);
      if (!send) return refuse(404, "server.not_found");
      const events = send.events ?? [];
      return Array.isArray(events) ? { status: 200, body: events } : events;
    }
    const trackingMatch = /^\/mail_tasks\/([^/]+)\/tracking(\/recipients)?$/.exec(path);
    if (method === "GET" && trackingMatch) return this.trackingRead(trackingMatch[1], Boolean(trackingMatch[2]), query, viewer);
    const recipientsCsvMatch = /^\/mail_tasks\/([^/]+)\/recipients\.csv$/.exec(path);
    if (method === "GET" && recipientsCsvMatch) {
      if (!can("skynotify:mails:read")) return refuse(403, "server.forbidden");
      const send = this.sends.get(recipientsCsvMatch[1]);
      if (!send) return refuse(404, "server.not_found");
      return this.recipientsFile(send, query, viewer);
    }
    const sendMatch = /^\/mail_tasks\/([^/]+)(\/queue)?$/.exec(path);
    if (method === "GET" && sendMatch) return this.readSend(sendMatch[1], Boolean(sendMatch[2]));

    if (method === "GET" && templateMatch) {
      if (!UUID.test(templateMatch[1])) return refuse(400, "request.id_invalid", { field: "id" });
      // An archived template answers 404 unless lifecycle=all asks for it (skynotify-backend GetTemplate).
      const row = this.rows.get(templateMatch[1]);
      const archivedToo = query.get("lifecycle") === "all";
      return row && (row.archived_at === null || archivedToo) ? { status: 200, body: this.served(row) } : refuse(404, "server.not_found");
    }
    if (method === "POST" && path === "/templates") return this.create(asFields(body));
    // Archiving (ADR-0042): templates:write; a System template is refused for good (ADR-0045).
    if (method === "DELETE" && templateMatch) {
      if (!can("skynotify:templates:write")) return refuse(403, "server.forbidden");
      const row = this.rows.get(templateMatch[1]);
      if (!row || row.archived_at !== null) return refuse(404, "server.not_found");
      if (row.system) return refuse(409, "template.system_protected");
      row.archived_at = this.now();
      row.archived_by = personOf(profile).sub;
      return { status: 204 };
    }
    const restoreMatch = /^\/templates\/([^/]+)\/restore$/.exec(path);
    if (method === "POST" && restoreMatch) {
      if (!can("skynotify:templates:write")) return refuse(403, "server.forbidden");
      const row = this.rows.get(restoreMatch[1]);
      if (!row) return refuse(404, "server.not_found");
      row.archived_at = null;
      row.archived_by = null;
      return { status: 200, body: this.served(row) };
    }
    if (method === "GET" && historyMatch) return this.history(historyMatch[1], new URLSearchParams(request.search ?? ""));
    if (versionMatch) {
      const [, templateId, versionId, action] = versionMatch;
      const version = this.versions.get(versionId);
      if (!this.rows.has(templateId) || !version || version.template_id !== templateId) return refuse(404, "server.not_found");
      if (method === "GET" && !action) return { status: 200, body: this.full(version) };
      if (method === "POST" && action === "publish") return this.publishDraft(version, body);
      if (method === "POST" && action === "restore") return this.restore(version);
      if (method === "POST" && action === "discard") {
        if (version.published_at) return refuse(409, "template.not_a_draft");
        version.discarded = true;
        return { status: 200, body: this.full(version) };
      }
    }
    if (method === "POST" && draftsMatch) return this.saveDraft(draftsMatch[1], asFields(body));
    const sensitiveMatch = /^\/templates\/([^/]+)\/content-sensitive$/.exec(path);
    if (method === "PUT" && sensitiveMatch) {
      if (!can("skynotify:templates:write")) return refuse(403, "server.forbidden");
      const row = this.rows.get(sensitiveMatch[1]);
      if (!row || row.archived_at !== null) return refuse(404, "server.not_found");
      const value = asFields(body).content_sensitive;
      if (typeof value !== "boolean") return refuse(400, "validation.error");
      if (!value && contentSensitiveLocked(row.key)) return refuse(409, "template.content_sensitive_locked", { key: row.key });
      if (row.content_sensitive !== value) {
        const person = personOf(profile);
        const events = this.contentSensitiveEvents.get(row.id) ?? [];
        events.unshift({
          id: this.nextId("c5e7a100"),
          actor: { kind: "operator", sub: person.sub, name: person.name },
          old_value: row.content_sensitive ?? null,
          new_value: value,
          created_at: this.now(),
        });
        this.contentSensitiveEvents.set(row.id, events);
      }
      row.content_sensitive = value;
      return { status: 200, body: this.served(row) };
    }
    // The switch's changes (skynotify-backend ListContentSensitiveEvents): templates:read, archived templates included, newest first.
    const sensitiveEventsMatch = /^\/templates\/([^/]+)\/content-sensitive\/events$/.exec(path);
    if (method === "GET" && sensitiveEventsMatch) {
      if (!can("skynotify:templates:read")) return refuse(403, "server.forbidden");
      if (!this.rows.has(sensitiveEventsMatch[1])) return refuse(404, "server.not_found");
      return this.page(this.contentSensitiveEvents.get(sensitiveEventsMatch[1]) ?? [], query);
    }
    // An operator's label over the repo's; removing it leaves none here (the mock keeps no repo set beside it).
    if (labelMatch && (method === "PUT" || method === "DELETE")) {
      if (request.authorization !== `Bearer ${accessToken("writer")}`) return refuse(403, "server.forbidden");
      const row = this.inUse(labelMatch[1]);
      if (!row) return refuse(404, "server.not_found");
      const name = decodeURIComponent(labelMatch[2]);
      const { label, description } = asFields(body);
      const others = (row.variable_labels ?? []).filter((entry) => entry.name !== name);
      row.variable_labels =
        method === "PUT"
          ? [...others, { name, label: String(label).trim(), description: description ? String(description) : null, source: "operator" as const }].sort(
              (a, b) => (a.name < b.name ? -1 : 1),
            )
          : others;
      return { status: 200, body: this.served(row) };
    }
    if (requiredMatch && ((method === "POST" && !requiredMatch[2]) || (method === "DELETE" && requiredMatch[2]))) {
      if (request.authorization !== `Bearer ${accessToken("writer")}`) return refuse(403, "server.forbidden");
      const [, templateId, name] = requiredMatch;
      return method === "POST"
        ? this.markRequired(templateId, asFields(body).name)
        : this.releaseRequired(templateId, decodeURIComponent(name));
    }

    return refuse(501, "e2e.not_mocked", { method, path });
  }

  private page<T>(items: T[], query: URLSearchParams, total = items.length): Answer {
    const start = Number(query.get("_start") ?? 0);
    const end = Number(query.get("_end") ?? start + 10);
    return { status: 200, body: items.slice(start, end), headers: { "X-Total-Count": String(total) } };
  }

  private templateList(query: URLSearchParams): Answer {
    const lifecycle = query.get("lifecycle") ?? "current";
    const rows = [...this.rows.values()]
      .filter((row) => lifecycle === "all" || (lifecycle === "inactive") === (row.archived_at !== null))
      .filter((row) => matches(query, row.name, row.key, row.subject));
    return this.page(rows.map((row) => this.served(row)), query);
  }

  /** Internal lists paged, every group on every page; X-Total-Count counts both. */
  private listPage(query: URLSearchParams): Answer {
    // lifecycle: current (default), inactive or all, as skynotify-backend GetLists; a group is never archived.
    // q narrows by name or description (list search).
    const lifecycle = query.get("lifecycle") ?? "current";
    const current = [...this.lists.values()].filter(
      (list) => (lifecycle === "all" || (lifecycle === "inactive") === (list.archived_at !== null)) && matches(query, list.name, list.description),
    );
    const internal = current.filter((list) => list.source === "internal");
    const groups = current.filter((list) => list.source === "keycloak");
    const start = Number(query.get("_start") ?? 0);
    const end = Number(query.get("_end") ?? start + 10);
    const shown = (list: ListFixture) => ({ ...list, recipients: undefined });
    return {
      status: 200,
      body: [...internal.slice(start, end), ...groups].map(shown),
      headers: { "X-Total-Count": String(internal.length + groups.length) },
    };
  }

  /** A list as the API answers it: without its recipients. */
  private listOut(id: string) {
    return { ...this.lists.get(id)!, recipients: undefined };
  }

  private listOrRecipients(id: string, recipients: boolean, query: URLSearchParams): Answer {
    const list = this.lists.get(id);
    // An archived list answers 404 unless lifecycle=all asks for it (skynotify-backend GetList, GetRecipients).
    if (!list || (list.archived_at !== null && query.get("lifecycle") !== "all")) return refuse(404, "server.not_found");
    if (!recipients) return { status: 200, body: { ...list, recipients: undefined } };
    if (list.source === "keycloak") return { status: 200, body: list.recipients };
    return this.page(list.recipients, query);
  }

  private sendableTemplate(id: unknown): Row | null {
    const row = typeof id === "string" ? this.rows.get(id) : undefined;
    return row && row.archived_at === null ? row : null;
  }

  private open(
    template: Row,
    list: ListFixture | null,
    recipients: readonly { full_name: string; email: string }[],
    body: Record<string, unknown>,
    {
      sentBy = VIEWER.sub,
      status = "pending",
      approved = false,
    }: { sentBy?: string; status?: QueueStatus; approved?: boolean } = {},
  ): Answer {
    const id = this.nextId("b1c2d3e4");
    const variables = asFields(body.body_variables);
    const queue = recipients.map(({ full_name, email }) => ({ full_name, email, status }));
    this.sends.set(id, {
      id,
      created_at: this.now(),
      sent_by: sentBy,
      template,
      list,
      recipients: queue,
      body_variables: variables,
      approved,
      cleared: false,
      masked: false,
    });
    const mode = this.trackingMode;
    return { status: 201, body: { id, ...(mode ? { tracking: mode.tracking_always || body.tracking === true } : {}) } };
  }

  private openListSend(body: Record<string, unknown>): Answer {
    if (this.listRefusal) {
      const refused = this.listRefusal;
      this.listRefusal = null;
      return refused;
    }
    const template = this.sendableTemplate(body.template_id);
    const list = typeof body.mail_list_id === "string" ? this.lists.get(body.mail_list_id) : undefined;
    if (!template || !list || list.archived_at !== null) return refuse(404, "server.not_found");
    if (list.source === "keycloak" && list.recipients.length === 0) return refuse(404, "server.not_found");
    const wrong = this.inboxRefusal(body, list);
    if (wrong) return wrong;
    return this.open(template, list, list.recipients, body);
  }

  private openSingleSend(body: Record<string, unknown>): Answer {
    const email = typeof body.recipient_email === "string" ? body.recipient_email : "";
    const refused = this.singleRefusals.get(email);
    if (refused) {
      this.singleRefusals.delete(email);
      return refused;
    }
    if (!PLAUSIBLE_EMAIL.test(email)) {
      return refuse(400, "validation.error", { errors: [{ field: "recipient_email", code: "invalid_email" }] });
    }
    const template = this.sendableTemplate(body.template_id);
    if (!template) return refuse(404, "server.not_found");
    const name = typeof body.recipient_full_name === "string" ? body.recipient_full_name : "";
    return this.open(template, null, [{ full_name: name, email }], body);
  }

  /** `POST /mail_tasks/test`, as internal/handlers/test_mail.go answers it: it opens no send. */
  private sendTestMail(body: Record<string, unknown>, can: Viewer["can"]): Answer {
    if (!can("skynotify:mails:send", "skynotify:mails:write")) return refuse(403, "server.forbidden");
    if (this.testRefusal) {
      const refused = this.testRefusal;
      this.testRefusal = null;
      return refused;
    }
    const to = Array.isArray(body.recipients) ? body.recipients.map(String) : [];
    if (to.length < 1 || to.length > 5) return refuse(400, "validation.error", { errors: [{ field: "recipients", code: to.length < 1 ? "min_length" : "max_length" }] });
    const wrong = to.findIndex((address) => !PLAUSIBLE_EMAIL.test(address));
    if (wrong >= 0) return refuse(400, "validation.error", { errors: [{ field: `recipients[${wrong}]`, code: "invalid_email" }] });
    const template = this.sendableTemplate(body.template_id);
    if (!template) return refuse(404, "server.not_found");
    if (this.testsLeft === 0) return refuse(429, "mail_test.rate_limited", { retry_after_seconds: 1200 });
    this.testsLeft = this.testsLeft! - 1;
    const recipients = to.map((address) => ({ queued: !(address in this.testSkips), skip_reason: this.testSkips[address] ?? null }));
    const values = asFields(body.body_variables);
    const required = new Set([...template.contract_required_variables.map(({ name }) => name), ...template.operator_required_variables]);
    const missing = referencedVariables(`${template.subject}\n${template.html_content}`).filter(
      (name) => !MAILER_FILLS.includes(name) && ((values[name] ?? null) === null || (required.has(name) && String(values[name]).trim() === "")),
    );
    return { status: 201, body: { queued: recipients.filter(({ queued }) => queued).length, remaining: this.testsLeft, recipients, missing } };
  }

  /** `POST /mail_tasks/scheduled/list` and `/scheduled/single`, as internal/handlers/schedule.go answers them. */
  private scheduleSend(toList: boolean, body: Record<string, unknown>, viewer: Viewer): Answer {
    if (this.schedulesAt === null) return refuse(404, "server.not_found");
    if (this.scheduleRefusal) {
      const refused = this.scheduleRefusal;
      this.scheduleRefusal = null;
      return refused;
    }
    if (!viewer.can("skynotify:mails:write")) return refuse(403, "schedule.not_allowed");
    const email = typeof body.recipient_email === "string" ? body.recipient_email : "";
    if (!toList && !PLAUSIBLE_EMAIL.test(email)) {
      return refuse(400, "validation.error", { errors: [{ field: "recipient_email", code: "invalid_email" }] });
    }
    const wrong = this.scheduleTimeRefusal(body.scheduled_at);
    if (wrong) return wrong;
    const template = this.sendableTemplate(body.template_id);
    const list = toList && typeof body.mail_list_id === "string" ? this.lists.get(body.mail_list_id) : null;
    if (!template || list === undefined || (toList && (list === null || list.archived_at !== null))) return refuse(404, "server.not_found");
    const unfit = this.inboxRefusal(body, list);
    if (unfit) return unfit;
    const name = typeof body.recipient_full_name === "string" ? body.recipient_full_name : "";
    const at = new Date(String(body.scheduled_at)).toISOString();
    return this.openScheduled(template, list, toList ? undefined : { full_name: name, email }, body, at, viewer.sub);
  }

  private scheduleTimeRefusal(at: unknown): Answer | null {
    // RFC 3339 with its offset, as the server reads it.
    if (typeof at !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/.test(at)) return refuse(400, "validation.error");
    const earliest = this.schedulesAt! + 10 * 60_000;
    const latest = this.schedulesAt! + 30 * 86_400_000;
    if (Date.parse(at) < earliest) return refuse(400, "schedule.too_soon", { earliest: new Date(earliest).toISOString() });
    if (Date.parse(at) > latest) return refuse(400, "schedule.too_far", { latest: new Date(latest).toISOString() });
    return null;
  }

  private openScheduled(
    template: Row,
    list: ListFixture | null,
    waiting: { full_name: string; email: string } | undefined,
    body: Record<string, unknown>,
    at: string,
    sentBy: string = VIEWER.sub,
  ): Answer {
    const answer = this.open(template, list, [], body, { sentBy });
    const send = this.sends.get((answer.body as { id: string }).id)!;
    send.waiting = waiting;
    send.schedule = { scheduled_at: at, state: "scheduled", fired_at: null, attempts: 0, error: null, next_attempt_at: null, template_version_id: template.published_version_id, revision: 1 };
    send.events = [this.scheduleEvent("scheduled", sentBy, { scheduled_at: at })];
    return { status: 201, body: { id: send.id, status: "scheduled", scheduled_at: at } };
  }

  private scheduleEvent(kind: string, sub: string, more: Record<string, unknown> = {}) {
    const name = [VIEWER, MEMBER, APPROVER].find((person) => person.sub === sub)?.name ?? null;
    return { kind, at: this.now(), actor: { kind: "person", sub, name, deleted: false }, ...more };
  }

  /** Whether the viewer may change the scheduled send now; the refusal if not. */
  private scheduleRefused(send: SendRecord, viewer: Viewer): Answer | null {
    if (!viewer.can("skynotify:mails:write") || (!viewer.can("skynotify:mails:send") && send.sent_by !== viewer.sub)) return refuse(403, "server.forbidden");
    if (send.schedule!.state === "firing") return refuse(409, "schedule.firing");
    return send.schedule!.state === "scheduled" ? null : refuse(409, "schedule.not_scheduled");
  }

  private editSchedule(id: string, body: Record<string, unknown>, viewer: Viewer): Answer {
    const send = this.sends.get(id)!;
    const refused = this.scheduleRefused(send, viewer);
    if (refused) return refused;
    // From the time it was scheduled for, also while it is tried again after it.
    if (Date.parse(send.schedule!.scheduled_at) - this.schedulesAt! <= 2 * 60_000) return refuse(409, "schedule.firing_soon");
    if (body.revision !== undefined && body.revision !== send.schedule!.revision) return refuse(409, "schedule.changed", { revision: send.schedule!.revision });
    if (body.refresh_source === true && this.approvedNews.has(id) && send.delivery?.source?.changed) return refuse(409, "schedule.approved");
    if (body.scheduled_at !== undefined) {
      const wrong = this.scheduleTimeRefusal(body.scheduled_at);
      if (wrong) return wrong;
      Object.assign(send.schedule!, { scheduled_at: new Date(String(body.scheduled_at)).toISOString(), error: null, next_attempt_at: null });
    }
    // A News send takes its record as the site has it now.
    const source = send.delivery?.source;
    if (body.refresh_source === true && source) Object.assign(source, { version: source.current_version ?? source.version, changed: false });
    if (body.body_variables !== undefined) {
      const missing = Object.keys(send.body_variables).filter((name) => !(name in asFields(body.body_variables)));
      if (missing.length > 0) return refuse(400, "schedule.variables_missing", { missing });
      send.body_variables = asFields(body.body_variables);
    }
    send.schedule!.revision += 1;
    (send.events as unknown[]).push(this.scheduleEvent("rescheduled", viewer.sub, { scheduled_at: send.schedule!.scheduled_at }));
    return this.readSend(id, false);
  }

  /** A send's values as an object, none of a sensitive or an emptied one; a backend before that gave them as base64 text. */
  private shownVariables(send: SendRecord): unknown {
    if (this.sensitive(send) || this.contentAccess(send).access !== "available") return null;
    return this.variablesAsText ? Buffer.from(JSON.stringify(send.body_variables)).toString("base64") : send.body_variables;
  }

  private cancelSchedule(id: string, viewer: Viewer): Answer {
    const send = this.sends.get(id)!;
    // Once it went it is any other send: a single mail has no cancel.
    if (send.schedule!.state === "fired" && send.list === null) return refuse(409, "mail_task.not_bulk");
    const refused = send.schedule!.state === "cancelled" ? null : this.scheduleRefused(send, viewer);
    if (refused) return refused;
    if (send.schedule!.state !== "cancelled") {
      send.schedule!.state = "cancelled";
      send.cancelled_at = this.now();
      (send.events as unknown[]).push(this.scheduleEvent("cancelled", viewer.sub));
    }
    return this.readSend(id, false);
  }

  /** `GET /mail_tasks/summary`, as internal/handlers/send_summary.go answers it. */
  private sendSummary(query: URLSearchParams): Answer {
    const bounded = (name: string, fallback: number, upper: number) => {
      const raw = query.get(name)?.trim() ?? "";
      if (raw === "") return fallback;
      const value = Number(raw);
      return Number.isInteger(value) && value >= 1 && value <= upper ? value : null;
    };
    const days = bounded("days", 30, 90);
    const recent = bounded("recent", 5, 20);
    if (days === null) return refuse(400, "validation.error", { days: "must be a whole number from 1 to 90" });
    if (recent === null) return refuse(400, "validation.error", { recent: "must be a whole number from 1 to 20" });

    // kind narrows send_counts, daily_sent and recent_sends, as the list's kind does; queue_counts stays the whole queue's.
    const kinds = (query.get("kind") ?? "").split(",").map((kind) => kind.trim()).filter(Boolean);
    const all = [...this.sends.values()];
    const sends = all.filter((send) => kinds.length === 0 || kinds.includes(sendKind(send)));
    const rows = all.flatMap((send) => send.recipients);
    const rowsIn = (status: QueueStatus) => rows.filter((row) => row.status === status).length;
    const views = sends.map((send) => this.readSend(send.id, false).body as { status: string });
    const sendsIn = (status: string) => views.filter((view) => view.status === status).length;
    const dayOf = (at: number) => new Date(at).toLocaleDateString("en-CA", { timeZone: "Europe/Istanbul" });
    const today = Date.parse(`${dayOf(this.clock)}T00:00:00Z`);
    const daily = Array.from({ length: days }, (_, index) => {
      const date = new Date(today - (days - 1 - index) * 24 * 3600_000).toISOString().slice(0, 10);
      const sent = sends
        .filter((send) => dayOf(Date.parse(send.created_at)) === date)
        .reduce((sum, send) => sum + send.recipients.filter((row) => row.status === "sent").length, 0);
      return { date, sent };
    });
    return {
      status: 200,
      body: {
        time_zone: "Europe/Istanbul",
        queue_counts: { pending: rowsIn("pending"), processing: 0, sent: rowsIn("sent"), failed: rowsIn("failed") },
        sender_paused: this.senderPaused,
        ...this.trackingMode,
        send_counts: {
          failed: sendsIn("failed"),
          sending: sendsIn("sending"),
          sent: sendsIn("sent"),
          ...(this.schedulesAt === null ? {} : { scheduled: sendsIn("scheduled"), fire_failed: sendsIn("fire_failed"), cancelled: sendsIn("cancelled") }),
        },
        ...(this.engine ? { engine: this.engine, bulk_held_until: this.bulkHeldUntil } : this.schedulesAt === null ? {} : { engine: { schedules: this.schedulesWaiting(all) } }),
        daily_sent: daily,
        recent_sends: sends.map((send) => send.id).reverse().slice(0, recent).map((id) => this.readSend(id, false).body),
      },
    };
  }

  private schedulesWaiting(sends: readonly SendRecord[]) {
    const times = sends
      .filter((send) => send.schedule?.state === "scheduled")
      .map((send) => send.schedule!.next_attempt_at ?? send.schedule!.scheduled_at)
      .sort();
    return { waiting: times.length, next_7_days: times.filter((at) => Date.parse(at) <= this.schedulesAt! + 7 * 86_400_000).length, next_at: times[0] ?? null };
  }

  /** Whether the send is sensitive, as skynotify-backend decides it: its template says, or else a single mail is. */
  private sensitive(send: SendRecord): boolean {
    const bulk = send.list !== null || send.form !== undefined || send.approved;
    return send.template.content_sensitive ?? !bulk;
  }

  /**
   * Whether the send's content is kept, as skynotify-backend answers it since
   * B8 (internal/handlers/sent_content.go): whoever reads sends reads it as
   * sent, nothing masked; one an older release masked stays so; one emptied
   * is expired, or not_kept for a sensitive one.
   */
  private contentAccess(send: SendRecord): { access: string; expires_at: string | null } {
    if (send.cleared) return { access: this.sensitive(send) ? "not_kept" : "expired", expires_at: null };
    const expires_at = new Date(Date.parse(send.created_at) + CONTENT_RETENTION_DAYS * 86_400_000).toISOString();
    return { access: send.masked ? "masked" : "available", expires_at };
  }

  /**
   * Engellenen adresler, as skynotify-backend main.go registerSuppressionRoutes
   * gates it: the list for either write role or a reader of the sends (DK); the
   * bounce rate and the soft bounces for manage or a reader; the reversals for
   * reactivate or a reader; a bounce removed with manage alone, an unsubscribe
   * reversed with reactivate alone and a reason of 10–500 characters.
   */
  private suppressionRoute(method: string, path: string, body: unknown, query: URLSearchParams, profile: Profile, can: (...roles: string[]) => boolean): Answer | null {
    const MANAGE = "skynotify:suppressions:manage";
    const REACTIVATE = "skynotify:unsubscribes:reactivate";
    const READ = "skynotify:mails:read";
    const search = (query.get("q") ?? "").trim().toLowerCase();
    // Counted in bytes, as the API counts it.
    const tooLong = Buffer.byteLength((query.get("q") ?? "").trim()) > 254;
    if (method === "GET" && (path === "/suppressions" || path === "/suppressions.csv")) {
      if (!can(MANAGE, REACTIVATE, READ)) return refuse(403, "server.forbidden");
      if (tooLong) return refuse(400, "suppression.query_too_long");
      const reason = query.get("reason");
      const rows = this.suppressionRows.filter((row) => (!reason || row.reason === reason) && (!search || row.address.includes(search)));
      if (path.endsWith(".csv")) return csvFile("engellenen-adresler", [["E-posta", "Neden"], ...rows.map((row) => [row.address, row.reason])]);
      return this.page(rows, query);
    }
    if (method === "GET" && path === "/suppressions/bounces") {
      return can(MANAGE, READ) ? { status: 200, body: this.bounceSummary } : refuse(403, "server.forbidden");
    }
    if (method === "GET" && path === "/suppressions/soft-bounces") {
      if (!can(MANAGE, READ)) return refuse(403, "server.forbidden");
      if (tooLong) return refuse(400, "suppression.query_too_long");
      return this.page(this.softBounceRows.filter((row) => !search || String(row.address).includes(search)), query);
    }
    if (method === "GET" && path === "/suppressions/reactivations") {
      return can(REACTIVATE, READ) ? this.page(this.reactivationRows, query) : refuse(403, "server.forbidden");
    }
    const removeMatch = /^\/suppressions\/([^/]+)$/.exec(path);
    if (method === "DELETE" && removeMatch) {
      if (!can(MANAGE)) return refuse(403, "server.forbidden");
      const row = this.suppressionRows.find((candidate) => candidate.id === decodeURIComponent(removeMatch[1]));
      if (!row) return refuse(404, "server.not_found");
      if (row.reason !== "bounce") return refuse(409, "suppression.use_reactivate");
      this.suppressionRows = this.suppressionRows.filter((candidate) => candidate !== row);
      return { status: 204 };
    }
    const reactivateMatch = /^\/suppressions\/([^/]+)\/reactivate$/.exec(path);
    if (method === "POST" && reactivateMatch) {
      if (!can(REACTIVATE)) return refuse(403, "server.forbidden");
      // The reason is checked first, by characters: its length, then any address in it.
      const reason = String((body as { reason?: unknown } | null)?.reason ?? "").trim();
      if ([...reason].length < 10 || [...reason].length > 500) return refuse(400, "suppression.reason_required");
      const row = this.suppressionRows.find((candidate) => candidate.id === decodeURIComponent(reactivateMatch[1]));
      if (reason.includes("@") || (row && reason.toLowerCase().includes(row.address.toLowerCase()))) return refuse(400, "suppression.reason_has_address");
      if (!row) return refuse(404, "server.not_found");
      if (row.reason !== "unsubscribed") return refuse(409, "suppression.use_delete");
      this.suppressionRows = this.suppressionRows.filter((candidate) => candidate !== row);
      this.reactivationRows = [
        { id: this.reactivationRows.length + 1, actor: "operator", actor_sub: personOf(profile).sub, reason, stream: "duyuru", source: "link", unsubscribed_at: row.first_seen, reactivated_at: this.now() },
        ...this.reactivationRows,
      ];
      return { status: 204 };
    }
    return null;
  }

  /**
   * `GET /mail_tasks/:id/queue/:rowId` (skynotify-backend #194): one recipient's mail, its facts and its events
   * oldest first, `sent_at` among them; setRecipient overrides any of it. Its `content_viewed` events go to
   * skynotify:audit:read alone, as the backend gives them.
   */
  private recipientMail(sendId: string, rowId: string, auditor = false): Answer {
    const send = this.sends.get(sendId);
    if (!send) return refuse(404, "server.not_found");
    const recipient = rowId.startsWith(`${sendId}-`) ? send.recipients[Number(rowId.slice(sendId.length + 1))] : undefined;
    if (!recipient) return refuse(404, "server.not_found");
    const content = this.contentAccess(send);
    const answer: Answer = {
      status: 200,
      body: {
        id: rowId,
        task_id: send.id,
        message_id: `<${rowId}@notify.example.test>`,
        recipient_full_name: recipient.full_name,
        recipient_email: recipient.email,
        recipient_sub: null,
        status: recipient.status,
        failure_class: null,
        error: null,
        last_failure: null,
        attempts: recipient.status === "pending" ? 0 : 1,
        next_attempt_at: null,
        manual_retries: 0,
        skipped: false,
        queued_at: send.created_at,
        sent_at: recipient.status === "sent" ? send.created_at : null,
        undelivered: false,
        suppressed_but_sent: false,
        tracked: send.tracking !== undefined,
        tracking_skip_reason: null,
        tracking_expired: false,
        content: content.access,
        content_expires_at: content.expires_at,
        attachments: [],
        events: [{ kind: "queued", at: send.created_at }, ...(recipient.status === "sent" ? [{ kind: "sent", at: send.created_at }] : [])],
        ...this.recipientDetails.get(rowId),
      },
    };
    const body = answer.body as { events: { kind: string }[] };
    if (!auditor) body.events = body.events.filter((event) => event.kind !== "content_viewed");
    return answer;
  }

  /** `GET /mail_tasks/:id/queue/:rowId/content`: the template filled in for the recipient, as the mailer renders it. */
  private sentContent(sendId: string, rowId: string): Answer {
    const send = this.sends.get(sendId);
    const index = rowId.startsWith(`${sendId}-`) ? Number(rowId.slice(sendId.length + 1)) : Number.NaN;
    const recipient = send?.recipients[index];
    if (!send || !recipient) return refuse(404, "server.not_found");
    const { access, expires_at } = this.contentAccess(send);
    const answer = { id: rowId, task_id: sendId, access, subject: null, plain_text: null, html: null, expires_at: null };
    if (access !== "available" && access !== "masked") return { status: 200, body: answer };
    const values: Record<string, unknown> = { ...send.body_variables, Email: recipient.email, FullName: recipient.full_name };
    // Masked by an older release as its mailer masked by variables: a code or a
    // link variable (by the last word of its name); the HTML marks it.
    const masked = access === "masked" ? Object.keys(send.body_variables).filter((name) => MASKED_VARIABLE.test(name)).sort() : [];
    const fillWith = (mask: string) => (text: string) =>
      text.replace(/\{\{\s*\.(\w+)\s*\}\}/g, (_, name: string) => (masked.includes(name) ? mask : String(values[name] ?? "")));
    const fill = fillWith(MASK);
    return {
      status: 200,
      body: {
        ...answer,
        subject: fill(send.template.subject),
        plain_text: fill(send.template.plain_text_content),
        html: fillWith(`<mark data-skynotify-masked="">${MASK}</mark>`)(send.template.html_content),
        expires_at,
        masked_variables: access === "masked" ? masked : null,
        masked_by: access === "masked" ? "variables" : null,
      },
    };
  }

  /**
   * `GET /recipients/history?email=`, as internal/handlers/recipient_history.go
   * answers it: the address whole and case-insensitively, newest first, each
   * row with its send and its opens and clicks; 400 validation.error for what
   * is not an address.
   */
  private recipientHistory(query: URLSearchParams): Answer {
    const email = query.get("email")?.trim().toLowerCase() ?? "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return refuse(400, "validation.error", { email: "must be an address" });
    const rows = [...this.sends.values()].reverse().flatMap((send) =>
      send.recipients
        .map((recipient, index) => ({ recipient, index }))
        .filter(({ recipient }) => recipient.email.toLowerCase() === email)
        .map(({ recipient, index }) => {
          const opened = send.tracking?.recipients.find((row) => row.recipient_email === recipient.email);
          return {
            id: `${send.id}-${index}`,
            task_id: send.id,
            recipient_email: recipient.email,
            recipient_full_name: recipient.full_name,
            recipient_sub: null,
            status: recipient.status,
            error: recipient.status === "failed" ? "suppressed: dsn 5.1.1" : null,
            attempts: recipient.status === "pending" ? 0 : 1,
            skipped: recipient.status === "failed",
            undelivered: false,
            suppressed_but_sent: false,
            queued_at: send.created_at,
            sent_at: recipient.status === "sent" ? send.created_at : null,
            subject: send.template.subject,
            content: send.cleared ? "deleted" : "available",
            tracking: {
              tracked: send.tracking !== undefined,
              skip_reason: send.tracking ? null : "not_requested",
              first_open_at: opened?.first_open_at ?? null,
              first_likely_human_open_at: opened?.first_likely_human_open_at ?? null,
              opens: opened?.open_count ?? 0,
              clicks: Array.isArray(opened?.clicked_links) ? (opened.clicked_links as { clicks: number }[]).reduce((sum, link) => sum + link.clicks, 0) : 0,
              last_clicked_at: opened?.last_clicked_at ?? null,
            },
            send: {
              created_at: send.created_at,
              sent_by: send.sent_by,
              kind: sendKind(send),
              purpose: send.list ? "duyuru" : "islem",
              category: null,
              template_id: send.template.id,
              template_name: send.template.name,
              template_key: send.template.key,
              mail_list_id: send.list?.id ?? null,
              mail_list_name: send.list?.name ?? null,
            },
          };
        }),
    );
    return this.page(rows, query);
  }

  /** A send as the list, the detail and the summary give it (`Send`), or its recipients' queue. */
  private readSend(id: string, queue: boolean): Answer {
    const send = this.sends.get(id);
    if (!send) return refuse(404, "server.not_found");
    if (queue) {
      const rows = send.recipients.map((recipient, index) => ({
        id: `${send.id}-${index}`,
        recipient_full_name: recipient.full_name,
        recipient_email: recipient.email,
        status: { mail_queue_status: recipient.status, valid: true },
        error: null,
        attempts: 0,
        next_attempt_at: null,
        created_at: send.created_at,
      }));
      return { status: 200, body: rows, headers: { "X-Total-Count": String(rows.length) } };
    }
    const content = this.contentAccess(send);
    const single = send.list === null ? send.recipients[0] ?? send.waiting : null;
    const count = (status: QueueStatus) => send.recipients.filter((recipient) => recipient.status === status).length;
    const counts = { pending: count("pending"), processing: 0, sent: count("sent"), failed: count("failed"), ...send.counts };
    const schedule = this.schedulesAt === null ? null : send.schedule ?? null;
    return {
      status: 200,
      body: {
        id: send.id,
        created_at: send.created_at,
        sent_by: send.sent_by,
        template_id: send.template.id,
        template_name: send.template.name,
        template_key: send.template.key,
        mail_list_id: send.list?.id ?? null,
        mail_list_name: send.list?.name ?? null,
        audience: send.form
          ? { kind: "form", mail_list_id: null, source: null, recipient_full_name: null, recipient_email: null, ...send.form }
          : {
              kind: send.list ? "mailing_list" : "single",
              mail_list_id: send.list?.id ?? null,
              name: send.list?.name ?? null,
              source: send.list?.source ?? null,
              recipient_full_name: single?.full_name ?? null,
              recipient_email: single?.email ?? null,
            },
        // To a version that cannot schedule, a scheduled send is one without recipients: failed.
        status:
          send.schedule && !schedule ? "failed"
          : schedule?.state === "cancelled" ? "cancelled"
          : schedule?.state === "fire_failed" ? "fire_failed"
          : schedule && schedule.state !== "fired" ? "scheduled"
          : counts.failed > 0 ? "failed"
          : counts.pending > 0 || counts.sent === 0 ? "sending"
          : "sent",
        recipient_counts: counts,
        kind: sendKind(send),
        body_variables: this.shownVariables(send),
        ...(this.schedulesAt === null ? {} : { schedule }),
        ...(send.cancelled_at ? { cancelled_at: send.cancelled_at } : {}),
        ...send.paused,
        ...send.delivery,
        content_access: content.access,
        content_sensitive: this.sensitive(send),
        content_expires_at: content.expires_at,
        tracking: send.tracking !== undefined,
        ...this.skipReason(send),
      },
    };
  }

  /** A send with what came of it (`GET /mail_tasks/report`): counts from its rows, unless `setReport` says otherwise. */
  private reportOf(send: SendRecord): SendReport {
    const { id, created_at, status, template_id, template_name, template_key, audience } = this.readSend(send.id, false).body as Send;
    const count = (wanted: QueueStatus) => send.recipients.filter((recipient) => recipient.status === wanted).length;
    const kind = sendKind(send);
    return {
      id,
      created_at,
      status,
      kind,
      template_id,
      template_name,
      template_key,
      audience,
      purpose: kind === "bulk" ? "duyuru" : "islem",
      recipients: send.recipients.length,
      sent: count("sent"),
      pending: count("pending"),
      ...send.paused,
      cancelled_at: send.cancelled_at ?? null,
      tracking_requested: send.report?.tracking != null,
      delivered: count("sent"),
      undelivered: 0,
      refused: 0,
      tracking: null,
      unsubscribed: kind === "bulk" ? 0 : null,
      ...send.report,
    };
  }

  /** `GET /mail_tasks/:id/recipients.csv`: everyone, or the ones `status` and `filter` keep, which the file's name says. */
  private recipientsFile(send: SendRecord, query: URLSearchParams, viewer: Viewer): Answer {
    const status = this.csv === "unfiltered" ? null : query.get("status");
    const filter = this.csv === "unfiltered" ? null : query.get("filter");
    let rows = send.recipients;
    if (status) rows = rows.filter((recipient) => recipient.status === (status === "not_reached" ? "failed" : status));
    if (filter) {
      const answer = this.trackingRead(send.id, true, new URLSearchParams({ filter, page_size: "100" }), viewer);
      if (answer.status !== 200) return answer;
      const kept = new Set((answer.body as { items: { recipient_email: string }[] }).items.map((item) => item.recipient_email));
      rows = rows.filter((recipient) => kept.has(recipient.email));
    }
    const name = ["gonderim-alicilari", ...[status, filter].filter(Boolean).map((word) => word!.replaceAll("_", "-"))].join("-");
    return csvFile(name, [["Ad", "E-posta", "Teslim"], ...rows.map((recipient) => [recipient.full_name, recipient.email, recipient.status])]);
  }

  /** `GET /mail_tasks/:id/tracking` and `…/tracking/recipients`, as internal/handlers/tracking_read.go answers them. */
  private trackingRead(id: string, recipients: boolean, query: URLSearchParams, viewer: Viewer): Answer {
    const send = this.sends.get(id);
    if (!send) return refuse(404, "server.not_found");
    const tracking = send.tracking;
    if (!recipients) {
      if (!viewer.can("skynotify:mails:read")) return refuse(403, "server.forbidden");
      return {
        status: 200,
        body: {
          tracking_available: true,
          tracking_requested: tracking !== undefined,
          ...this.skipReason(send),
          retained: tracking?.summary.retained ?? false,
          withheld: false,
          recipients_readable: true,
          report: tracking?.summary.report ?? null,
        },
      };
    }
    if (!viewer.can("skynotify:mails:read") && viewer.sub !== send.sent_by) return refuse(403, "server.forbidden");
    if (!tracking || tracking.summary.retained) {
      return { status: 410, body: { code: "mail.tracking_expired", message: "Kişi bazında takip kaydı 1 yıl sonra silindi." } };
    }
    const filter = query.get("filter") ?? "";
    const opened = (row: TrackingFixture["recipients"][number]) => row.first_open_at !== null || row.first_likely_human_open_at !== null;
    const rows = tracking.recipients
      .filter((row) =>
        filter === "" ? true
        : filter === "opened" ? opened(row)
        : filter === "not_opened" ? row.tracked && !opened(row)
        : filter === "clicked" ? row.last_clicked_at !== null
        : filter === "automated_only" ? row.automated_only && row.open_count > 0
        : false,
      )
      .sort((a, b) => a.recipient_full_name.localeCompare(b.recipient_full_name))
      // A tracking row is its queue row (q.id): the one the send queued for that address.
      .map((row) => {
        const index = send.recipients.findIndex((recipient) => recipient.email === row.recipient_email);
        return index >= 0 ? { ...row, id: `${send.id}-${index}` } : row;
      });
    const page = Number(query.get("page") ?? 1);
    const size = Number(query.get("page_size") ?? 25);
    return {
      status: 200,
      body: { tracking_available: true, page, page_size: size, total: rows.length, items: rows.slice((page - 1) * size, page * size) },
    };
  }

  // ---------------------------------------------------------------------------
  // Mail onayı

  private record(
    record: ApprovalRecord,
    kind: ApprovalEventRecord["kind"],
    actor: Person | null,
    extra: { note?: string | null; changes?: ApprovalChange[]; task_id?: string | null; at?: string } = {},
  ) {
    const at = extra.at ?? new Date().toISOString();
    record.history.push({
      seq: record.history.length + 1,
      kind,
      actor: actor && { sub: actor.sub, name: actor.name },
      note: extra.note ?? null,
      changes: extra.changes ?? [],
      task_id: extra.task_id ?? null,
      at,
    });
    record.updated_at = at;
  }

  /** The state as the API reads it: pending or returned past the deadline is expired. */
  private stateOf(record: ApprovalRecord): ApprovalState {
    return (record.state === "pending" || record.state === "returned") && Date.parse(record.deadline_at) <= Date.now() ? "expired" : record.state;
  }

  private approvalView(record: ApprovalRecord, whole: boolean) {
    const row = this.row(record.templateId);
    const list = record.listId ? (this.lists.get(record.listId) ?? null) : null;
    const people = record.recipients;
    const nobody = { mail_list_id: null, name: null, source: null, recipient_full_name: null, recipient_email: null };
    const item = {
      id: record.id,
      ...(this.approvalRevisions ? { revision: record.history.length } : {}),
      state: this.stateOf(record),
      submitter: { sub: record.submitter.sub, name: record.submitter.name, email: record.submitter.email },
      template: {
        id: row.id,
        version_id: record.versionId,
        name: row.name,
        key: row.key,
        republished: row.published_version_id !== record.versionId,
      },
      audience: list
        ? { ...nobody, kind: "mailing_list", mail_list_id: list.id, name: list.name, source: list.source }
        : people.length === 1
          ? { ...nobody, kind: "single", recipient_full_name: people[0].full_name, recipient_email: people[0].email }
          : { ...nobody, kind: "people" },
      recipients: people,
      body_variables: record.body_variables,
      created_at: record.created_at,
      submitted_at: record.submitted_at,
      deadline_at: record.deadline_at,
      updated_at: record.updated_at,
      task_ids: record.task_ids,
      last_event: record.history.at(-1) ?? null,
      ...(this.approvalChannels ? { channels: record.channels ?? ["email"], inbox: record.inbox ?? null, schedule: record.schedule ?? null } : {}),
    };
    return whole ? { ...item, ...this.approvalDetail(record, list) } : item;
  }

  /** What only a whole request carries: how many it reaches, its preview and whom it is for, its history. */
  private approvalDetail(record: ApprovalRecord, list: ListFixture | null) {
    const version = this.version(record.versionId);
    const renderedFor = record.recipients[0] ?? { full_name: record.submitter.name, email: record.submitter.email ?? "" };
    const values = { ...record.body_variables, FullName: renderedFor.full_name, Email: renderedFor.email };
    const subject = fillSampleValues(version.subject, values, { as: "text" });
    const people = list ? list.recipients.length : record.recipients.length;
    const channels = record.channels ?? ["email"];
    const mails = !this.approvalChannels || channels.includes("email");
    return {
      ...(this.approvalChannels
        ? { channel_counts: record.counts ?? { email: channels.includes("email") ? people : null, inbox: channels.includes("inbox") ? people : null } }
        : {}),
      recipient_count: list ? list.recipients.length : record.recipients.length,
      ...(record.groupSkipped ? { group_skipped: record.groupSkipped } : {}),
      ...(record.result ? { result: record.result } : {}),
      preview: mails
        ? {
            subject,
            subject_empty: subject.trim() === "",
            html: fillSampleValues(version.html_content, values),
            plain_text: fillSampleValues(version.plain_text_content, values, { as: "text" }),
            rendered_for: renderedFor,
          }
        : null,
      preview_error: null,
      preview_recipient: renderedFor,
      history: record.history,
    };
  }

  private notified(templateKey: string) {
    return { template_key: templateKey, notified: this.notificationProblem ? 0 : 1, problem: this.notificationProblem };
  }

  /**
   * A submission's body checked as the API checks it: the roles to read what
   * it submits, the template, exactly one audience — a list or 1..100
   * people, each address once — and the Required variables.
   */
  private checkSubmission(
    body: Record<string, unknown>,
    can: (...roles: string[]) => boolean,
  ): { ok: true; row: Row; list: ListFixture | null; recipients: ApprovalRecipient[]; variables: Record<string, unknown>; goes: Pick<ApprovalRecord, "channels" | "inbox" | "schedule"> } | { ok: false; answer: Answer } {
    const invalid = (...errors: Array<{ field: string; code: string; params?: Record<string, unknown> }>) => ({
      ok: false as const,
      answer: refuse(400, "validation.error", { errors }),
    });
    const listId = typeof body.mail_list_id === "string" && body.mail_list_id !== "" ? body.mail_list_id : null;
    const missingRoles = [
      ...(can("skynotify:templates:read") ? [] : ["skynotify:templates:read"]),
      ...(listId && !can("skynotify:lists:read") ? ["skynotify:lists:read"] : []),
    ];
    if (missingRoles.length > 0) return { ok: false, answer: refuse(403, "server.forbidden", { missing_roles: missingRoles }) };
    if (typeof body.template_id !== "string" || body.template_id === "") return invalid({ field: "template_id", code: "required" });

    const given = Array.isArray(body.recipients) ? body.recipients.map(asFields) : [];
    if (given.length > PEOPLE_LIMIT) return invalid({ field: "recipients", code: "max_length", params: { limit: String(PEOPLE_LIMIT) } });
    const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
    const malformed = given.flatMap((person, index) => {
      const email = text(person.email);
      if (email === "") return [{ field: `recipients[${index}].email`, code: "required" }];
      return PLAUSIBLE_EMAIL.test(email) ? [] : [{ field: `recipients[${index}].email`, code: "invalid_email" }];
    });
    if (malformed.length > 0) return invalid(...malformed);
    const recipients = given.map((person) => ({ full_name: text(person.full_name), email: text(person.email) }));
    const first = new Map<string, number>();
    const twice = recipients.flatMap((person, index) => {
      const address = person.email.toLowerCase();
      const seen = first.get(address);
      if (seen === undefined) first.set(address, index);
      return seen === undefined ? [] : [{ field: `recipients[${index}].email`, code: "duplicate", params: { first: `recipients[${seen}].email` } }];
    });
    if (twice.length > 0) return invalid(...twice);
    if ((listId === null) === (recipients.length === 0)) {
      return invalid({ field: "mail_list_id", code: "exactly_one_of", params: { fields: ["mail_list_id", "recipients"] } });
    }

    const row = this.sendableTemplate(body.template_id);
    if (!row || !row.published_version_id) return { ok: false, answer: refuse(422, "mail_approval.template_unavailable") };
    const list = listId ? this.lists.get(listId) : null;
    if (listId && (!list || list.archived_at !== null)) return { ok: false, answer: refuse(422, "mail_approval.audience_unavailable") };
    const variables = asFields(body.body_variables);
    const wrong = this.inboxRefusal(body, list ?? null) ?? this.askedTimeRefusal(body.scheduled_at);
    if (wrong) return { ok: false, answer: wrong };
    const channels = this.channelsOf(body);
    const missing = channels.includes("email") ? this.emptyRequired(row, variables) : [];
    if (missing.length > 0) return { ok: false, answer: refuse(422, "mail_approval.required_variables_missing", { missing }) };
    const { title, summary, link } = asFields(body.inbox);
    const goes: Pick<ApprovalRecord, "channels" | "inbox" | "schedule"> = {
      channels,
      inbox: channels.includes("inbox") ? { title: String(title), summary: String(summary ?? ""), link: String(link ?? "") || null } : null,
      schedule: typeof body.scheduled_at === "string" ? { scheduled_at: new Date(body.scheduled_at).toISOString(), state: "proposed", fired_at: null, attempts: 0, error: null, next_attempt_at: null } : null,
    };
    return { ok: true, row, list: list ?? null, recipients, variables, goes };
  }

  private channelsOf(body: Record<string, unknown>): ("email" | "inbox")[] {
    const named = Array.isArray(body.channels) ? body.channels : ["email"];
    return (["email", "inbox"] as const).filter((channel) => named.includes(channel));
  }

  /** What the API finds wrong with a send to the inbox (skynotify-backend docs/inbox.md); null for mail alone. */
  private inboxRefusal(body: Record<string, unknown>, list: ListFixture | null): Answer | null {
    if (!this.channelsOf(body).includes("inbox")) return body.inbox ? refuse(400, "send.inbox_unused") : null;
    if (!this.approvalChannels?.inbox) return refuse(400, "send.inbox_not_enabled");
    if (list?.source !== "keycloak") return refuse(400, "send.inbox_needs_accounts");
    const { title, summary, link } = asFields(body.inbox);
    const invalid = (part: string, reason: string) => refuse(400, "send.inbox_invalid", { part, reason });
    if (typeof title !== "string" || title.trim() === "") return invalid("title", "empty");
    if (/@/.test(`${title} ${String(summary ?? "")}`)) return invalid(/@/.test(title) ? "title" : "summary", "contact");
    return link && !/^(\/|https:\/\/([a-z-]+\.)?yildizskylab\.com)/.test(String(link)) ? invalid("link", "link_not_allowed") : null;
  }

  /** What the API finds wrong with the time a request asks for. */
  private askedTimeRefusal(at: unknown): Answer | null {
    if (at === undefined) return null;
    if (!this.approvalChannels?.schedule) return refuse(400, "validation.error", { errors: [{ field: "body", code: "unknown_field" }] });
    const earliest = (this.schedulesAt ?? Date.now()) + 10 * 60_000;
    return Date.parse(String(at)) < earliest ? refuse(400, "schedule.too_soon", { earliest: new Date(earliest).toISOString() }) : null;
  }

  private emptyRequired(row: Row, variables: Record<string, unknown>) {
    return [
      ...row.contract_required_variables.map(({ name, reason }) => ({ name, source: "contract", reason })),
      ...row.operator_required_variables.map((name) => ({ name, source: "operator", reason: null })),
    ].filter(({ name }) => !MAILER_FILLS.includes(name) && (typeof variables[name] !== "string" || (variables[name] as string).trim() === ""));
  }

  private variableChanges(before: Record<string, unknown>, after: Record<string, unknown>): ApprovalChange[] {
    return [...new Set([...Object.keys(before), ...Object.keys(after)])]
      .filter((name) => JSON.stringify(before[name] ?? null) !== JSON.stringify(after[name] ?? null))
      .map((name) => ({ field: "variable" as const, name, before: before[name] ?? null, after: after[name] ?? null }));
  }

  /**
   * Opens the sends an approval or an acceptance queues: a list's one, or one
   * per person, in their order, each recorded as sent by the submitter.
   */
  private sendsOf(record: ApprovalRecord, status: QueueStatus = "pending"): string[] {
    const list = record.listId ? this.lists.get(record.listId)! : null;
    const open = (recipients: readonly { full_name: string; email: string }[]) => {
      const answer = this.open(this.row(record.templateId), list, recipients, { body_variables: record.body_variables }, { sentBy: record.submitter.sub, status, approved: true });
      return (answer.body as { id: string }).id;
    };
    return list ? [open(list.recipients)] : record.recipients.map((person) => open([person]));
  }

  private approvalRoute(
    method: string,
    path: string,
    body: unknown,
    query: URLSearchParams,
    caller: Person,
    can: (...roles: string[]) => boolean,
  ): Answer {
    const approver = can("skynotify:mails:approve");
    // skynotify-backend #196: who reads the sends reads everyone's requests; deciding stays the approver's.
    const readsAll = approver || can("skynotify:mails:read");
    const fields = asFields(body);
    const refused = (action: string) => {
      const answer = this.approvalRefusals.get(action);
      if (answer) this.approvalRefusals.delete(action);
      return answer ?? null;
    };

    if (path === "/mail_approvals" && method === "POST") {
      const early = refused("submit");
      if (early) return early;
      const check = this.checkSubmission(fields, can);
      if (!check.ok) return check.answer;
      const now = Date.now();
      const at = new Date(now).toISOString();
      const record: ApprovalRecord = {
        id: this.nextId("5d1e7c2a"),
        state: "pending",
        submitter: caller,
        templateId: check.row.id,
        versionId: check.row.published_version_id!,
        listId: check.list?.id ?? null,
        recipients: check.recipients,
        body_variables: check.variables,
        ...check.goes,
        created_at: at,
        submitted_at: at,
        deadline_at: new Date(now + WEEK).toISOString(),
        updated_at: at,
        task_ids: [],
        history: [],
      };
      this.record(record, "submitted", caller, { at });
      this.approvals.set(record.id, record);
      if (this.submissionLost) {
        this.submissionLost = false;
        return refuse(502, "server.bad_gateway");
      }
      return { status: 201, body: { ...this.approvalView(record, true), notification: this.notified("mail.approval-requested") } };
    }

    if (path === "/mail_approvals" && method === "GET") {
      const state = query.get("state");
      if (state && !["pending", "returned", "approved", "rejected", "declined", "expired", ...(this.approvalRevisions ? ["withdrawn"] : [])].includes(state)) {
        return refuse(400, "validation.error", { errors: [{ field: "state", code: "oneof" }] });
      }
      const own = !readsAll || query.get("mine") === "true";
      const listed = [...this.approvals.values()]
        .filter((record) => !own || record.submitter.sub === caller.sub)
        .filter((record) => !state || this.stateOf(record) === state)
        .filter((record) => {
          const template = this.rows.get(record.templateId);
          const list = record.listId ? this.lists.get(record.listId) : undefined;
          return matches(query, template?.name, template?.key, template?.subject, list?.name, record.submitter.name);
        })
        .sort((a, b) => b.submitted_at.localeCompare(a.submitted_at))
        .map((record) => this.approvalView(record, false));
      return this.page(listed, query);
    }

    const match = /^\/mail_approvals\/([^/]+)(?:\/(approve|return|reject|accept|decline|resubmit|cancel|schedule|withdraw))?$/.exec(path);
    if (!match || (!this.approvalChannels && (match[2] === "cancel" || match[2] === "schedule")) || (!this.approvalRevisions && match[2] === "withdraw")) return refuse(404, "server.not_found");
    const [, id, action] = match;
    const record = this.approvals.get(id);
    if (!record || (!readsAll && record.submitter.sub !== caller.sub)) return refuse(404, "server.not_found");
    if (method === "GET" && !action) return { status: 200, body: this.approvalView(record, true) };
    if (method !== (action === "schedule" ? "PATCH" : "POST") || !action) return refuse(405, "server.method_not_allowed");
    if (action === "cancel" || action === "schedule") {
      if (!approver && (action === "schedule" || record.submitter.sub !== caller.sub)) return refuse(403, "server.forbidden");
      return refused(action) ?? this.approvalScheduleRoute(record, action, fields, caller);
    }

    const approverAction = ["approve", "return", "reject"].includes(action);
    if (approverAction && !approver) return refuse(403, "server.forbidden");
    if (!approverAction && record.submitter.sub !== caller.sub) return refuse(403, "mail_approval.not_submitter");
    const early = refused(action);
    if (early) return early;

    const state = this.stateOf(record);
    const over = state === "approved" && (record.schedule?.state === "cancelled" || record.schedule?.state === "fire_failed");
    const allowed = approverAction || action === "withdraw" ? ["pending"] : action === "resubmit" ? ["rejected", "declined", "withdrawn", ...(over ? ["approved"] : [])] : ["returned"];
    if (state === "expired" && record.state !== "expired" && action !== "resubmit") {
      record.state = "expired";
      this.record(record, "expired", null);
      return refuse(409, "mail_approval.expired", { deadline_at: record.deadline_at });
    }
    const revision = record.history.length;
    const changed = this.approvalRevisions && !["resubmit", "withdraw"].includes(action) && fields.revision !== undefined && fields.revision !== revision;
    if (action === "approve" && state === "approved" && fields.body_variables === undefined) {
      return { status: 200, body: this.approvalView(record, true) };
    }
    if (!allowed.includes(state)) return refuse(409, "mail_approval.state_conflict", { state, allowed });
    if (changed) return refuse(409, "mail_approval.changed", { revision });
    const row = this.row(record.templateId);
    const republished = row.published_version_id !== record.versionId;
    if ((action === "approve" || action === "accept") && republished) {
      return refuse(409, "mail_approval.template_republished", {
        submitted_version_id: record.versionId,
        published_version_id: row.published_version_id,
      });
    }
    const note = typeof fields.note === "string" && fields.note.trim() !== "" ? fields.note : null;
    const resolved = () => ({ status: 200, body: { ...this.approvalView(record, true), notification: this.notified("mail.approval-resolved") } });

    /** An approver's edit, recorded; or what refuses it. */
    const edit = (): Answer | null => {
      const variables = fields.body_variables === undefined ? record.body_variables : asFields(fields.body_variables);
      const missing = this.emptyRequired(row, variables);
      if (missing.length > 0) return refuse(422, "mail_approval.required_variables_missing", { missing });
      const changes = this.variableChanges(record.body_variables, variables);
      if (this.approvalChannels) {
        const channels = (fields.channels as ApprovalChannel[] | undefined) ?? record.channels ?? ["email"];
        const inbox = !channels.includes("inbox") ? null : ((fields.inbox as ApprovalInbox | undefined) ?? record.inbox ?? null);
        if (channels.includes("inbox") && !inbox?.title) return refuse(400, "send.inbox_invalid", { part: "title", reason: "empty" });
        if (channels.join() !== (record.channels ?? ["email"]).join()) changes.push({ field: "channels", name: null, before: record.channels, after: channels });
        if (JSON.stringify(inbox) !== JSON.stringify(record.inbox ?? null)) changes.push({ field: "inbox", name: null, before: record.inbox, after: inbox });
        Object.assign(record, { channels, inbox });
      }
      if (changes.length === 0) return action === "return" ? refuse(422, "mail_approval.no_edit") : null;
      record.body_variables = variables;
      this.record(record, "edited", caller, { changes });
      return null;
    };

    const edited = [fields.body_variables, ...(this.approvalChannels ? [fields.channels, fields.inbox] : [])].some((part) => part !== undefined);
    switch (action) {
      case "approve": {
        const wrong = this.approvalTimeRefusal(record, fields);
        if (wrong) return wrong;
        if (edited) {
          const refusal = edit();
          if (refusal) return refusal;
        }
        this.approvalTime(record, fields, caller);
        if (record.schedule) return this.approvedForLater(record, "approved", caller, note);
        record.task_ids = this.sendsOf(record);
        record.state = "approved";
        this.record(record, "approved", caller, { note, task_id: record.task_ids[0] });
        return resolved();
      }
      case "return": {
        if (!edited) return refuse(400, "validation.error", { errors: [{ field: "body_variables", code: "required" }] });
        const refusal = edit();
        if (refusal) return refusal;
        record.state = "returned";
        record.deadline_at = new Date(Date.now() + WEEK).toISOString();
        this.record(record, "returned", caller, { note });
        return resolved();
      }
      case "reject": {
        if (typeof fields.reason !== "string" || fields.reason.trim() === "") {
          return refuse(400, "validation.error", { errors: [{ field: "reason", code: "required" }] });
        }
        record.state = "rejected";
        this.record(record, "rejected", caller, { note: fields.reason });
        return resolved();
      }
      case "accept": {
        if (record.schedule) {
          if (Date.parse(record.schedule.scheduled_at) <= Date.now()) return refuse(409, "mail_approval.schedule_passed", { scheduled_at: record.schedule.scheduled_at });
          return this.approvedForLater(record, "accepted", caller, null);
        }
        record.task_ids = this.sendsOf(record);
        record.state = "approved";
        this.record(record, "accepted", caller, { task_id: record.task_ids[0] });
        return resolved();
      }
      case "withdraw": {
        record.state = "withdrawn";
        this.record(record, "withdrawn", caller);
        return { status: 200, body: this.approvalView(record, true) };
      }
      case "decline": {
        record.state = "declined";
        this.record(record, "declined", caller, { note });
        return { status: 200, body: this.approvalView(record, true) };
      }
      default: {
        const check = this.checkSubmission(fields, can);
        if (!check.ok) return check.answer;
        const changes: ApprovalChange[] = [];
        if (check.row.id !== record.templateId || check.row.published_version_id !== record.versionId) {
          changes.push({
            field: "template",
            name: null,
            before: { id: record.templateId, version_id: record.versionId },
            after: { id: check.row.id, version_id: check.row.published_version_id },
          });
        }
        const audienceBefore = record.listId ? { mail_list_id: record.listId } : { recipients: record.recipients };
        const audienceAfter = check.list ? { mail_list_id: check.list.id } : { recipients: check.recipients };
        if (JSON.stringify(audienceBefore) !== JSON.stringify(audienceAfter)) {
          changes.push({ field: "audience", name: null, before: audienceBefore, after: audienceAfter });
        }
        changes.push(...this.variableChanges(record.body_variables, check.variables));
        Object.assign(record, {
          state: "pending",
          templateId: check.row.id,
          versionId: check.row.published_version_id!,
          listId: check.list?.id ?? null,
          recipients: check.recipients,
          body_variables: check.variables,
          ...check.goes,
          submitted_at: new Date().toISOString(),
          deadline_at: new Date(Date.now() + WEEK).toISOString(),
        });
        this.record(record, "resubmitted", caller, { changes });
        return { status: 200, body: { ...this.approvalView(record, true), notification: this.notified("mail.approval-requested") } };
      }
    }
  }

  // ---------------------------------------------------------------------------
  // A request with a time of its own: approved it waits, and goes at that time

  /** What the API finds wrong with the time an approval or a change names; one that passed without another is refused. */
  private approvalTimeRefusal(record: ApprovalRecord, fields: Record<string, unknown>): Answer | null {
    if (!this.approvalChannels || fields.send_now === true) return null;
    if (fields.scheduled_at !== undefined) {
      const earliest = Date.now() + 10 * 60_000;
      return Date.parse(String(fields.scheduled_at)) < earliest ? refuse(400, "schedule.too_soon", { earliest: new Date(earliest).toISOString() }) : null;
    }
    const at = record.schedule?.scheduled_at;
    return at && Date.parse(at) <= Date.now() ? refuse(409, "mail_approval.schedule_passed", { scheduled_at: at }) : null;
  }

  /** The time the approver names, recorded; now has none. */
  private approvalTime(record: ApprovalRecord, fields: Record<string, unknown>, caller: Person) {
    const before = record.schedule?.scheduled_at ?? null;
    const after = fields.send_now === true ? null : typeof fields.scheduled_at === "string" ? new Date(fields.scheduled_at).toISOString() : before;
    if (before === after) return;
    record.schedule = after ? { scheduled_at: after, state: "proposed", fired_at: null, attempts: 0, error: null, next_attempt_at: null } : null;
    this.record(record, "edited", caller, { changes: [{ field: "schedule", name: null, before, after }] });
  }

  private approvedForLater(record: ApprovalRecord, kind: "approved" | "accepted", caller: Person, note: string | null): Answer {
    record.state = "approved";
    record.schedule!.state = "scheduled";
    this.record(record, kind, caller, { note });
    return { status: 200, body: { ...this.approvalView(record, true), notification: this.notified("mail.approval-resolved") } };
  }

  /** `POST …/cancel` and `PATCH …/schedule`: while an approved request waits, and no longer. */
  private approvalScheduleRoute(record: ApprovalRecord, action: "cancel" | "schedule", fields: Record<string, unknown>, caller: Person): Answer {
    if (record.state !== "approved" || record.schedule?.state !== "scheduled") return refuse(409, "mail_approval.state_conflict", { state: record.state, allowed: ["approved"] });
    if (action === "cancel") {
      record.schedule.state = "cancelled";
      this.record(record, "cancelled", caller);
      return { status: 200, body: this.approvalView(record, true) };
    }
    const wrong = this.approvalTimeRefusal(record, fields);
    if (wrong) return wrong;
    const before = record.schedule.scheduled_at;
    // One sent now goes within half a minute: until then it waits, its time come.
    const after = fields.send_now === true ? new Date().toISOString() : new Date(String(fields.scheduled_at)).toISOString();
    record.schedule = { scheduled_at: after, state: "scheduled", fired_at: null, attempts: 0, error: null, next_attempt_at: null };
    this.record(record, "edited", caller, { changes: [{ field: "schedule", name: null, before, after }] });
    return { status: 200, body: this.approvalView(record, true) };
  }

  private saveDraft(templateId: string, body: Record<string, unknown>): Answer {
    if (!this.rows.has(templateId)) return refuse(404, "server.not_found");
    const missing = (["subject", "main_mode", "html_content", "plain_text_content"] as const).filter(
      (field) => typeof body[field] !== "string" || (body[field] as string).trim() === "",
    );
    if (missing.length > 0) return refuse(400, "validation.error", { errors: missing.map((field) => ({ field, code: "required" })) });

    if (body.visual_source !== undefined && body.visual_source !== null && !isObject(body.visual_source)) {
      return refuse(400, "validation.error", { errors: [{ field: "visual_source", code: "invalid" }] });
    }

    const base = typeof body.base_version_id === "string" ? this.versions.get(body.base_version_id) : undefined;
    if (!base || base.template_id !== templateId || !base.published_at) return refuse(400, "template.invalid_base");

    const mine = this.drafts(templateId).find((draft) => draft.author.sub === ME.sub);
    const continued = mine && mine.base_version_id === base.id ? mine : base;
    const kept = (field: "jsx_source" | "html_source" | "name") =>
      typeof body[field] === "string" ? (body[field] as string) : continued[field];
    const content: Content = {
      name: kept("name") as string,
      subject: body.subject as string,
      main_mode: body.main_mode as Mode,
      jsx_source: kept("jsx_source"),
      visual_source: isObject(body.visual_source) ? asJsonb(body.visual_source) : continued.visual_source,
      html_source: kept("html_source"),
      html_content: body.html_content as string,
      plain_text_content: body.plain_text_content as string,
    };
    if (sourceOf(content, content.main_mode) === null) return refuse(400, "template.main_source_missing", { main_mode: content.main_mode });
    const missingVariables = this.missingRequired(templateId, content.html_content);
    if (missingVariables.length > 0) return refuse(422, "template.required_variables_missing", { missing: missingVariables });

    const before = this.contentOf(continued);
    if (CONTENT_FIELDS.every((field) => JSON.stringify(before[field]) === JSON.stringify(content[field]))) {
      return { status: 200, body: this.full(continued) };
    }
    return { status: 201, body: this.full(this.write(templateId, ME, base.id, content)) };
  }

  /**
   * The Required variables `html` does not reference, as requiredvars.CheckBody
   * lists them: each with its source and reason, sorted by name byte by byte.
   * `operator` stands in for the operator set, for a check before it is written.
   */
  private missingRequired(templateId: string, html: string, operator = this.row(templateId).operator_required_variables) {
    const referenced = new Set(referencedVariables(html));
    return [
      ...this.row(templateId).contract_required_variables.map(({ name, reason }) => ({ name, source: "contract", reason })),
      ...operator.map((name) => ({ name, source: "operator", reason: null })),
    ]
      .filter((variable) => !referenced.has(variable.name))
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  }

  /** A template the two routes act on: an archived one is as good as unknown. */
  private inUse(templateId: string): Row | null {
    const row = this.rows.get(templateId);
    return row && row.archived_at === null ? row : null;
  }

  private markRequired(templateId: string, name: unknown): Answer {
    const row = this.inUse(templateId);
    if (!row) return refuse(404, "server.not_found");
    if (typeof name !== "string" || !isVariableName(name)) {
      return refuse(400, "validation.error", { errors: [{ field: "name", code: "invalid_variable_name" }] });
    }
    // One the contract holds is required already, and stays the contract's.
    const inContract = row.contract_required_variables.some((variable) => variable.name === name);
    const operator =
      inContract || row.operator_required_variables.includes(name)
        ? row.operator_required_variables
        : [...row.operator_required_variables, name].sort();
    // The published body must reference every Required variable, the new one too.
    const missing = this.missingRequired(templateId, row.html_content, operator);
    if (missing.length > 0) return refuse(422, "template.required_variables_missing", { missing });
    row.operator_required_variables = operator;
    return { status: 200, body: this.served(row) };
  }

  private releaseRequired(templateId: string, name: string): Answer {
    const row = this.inUse(templateId);
    if (!row) return refuse(404, "server.not_found");
    if (!isVariableName(name)) return refuse(400, "template.invalid_variable_name");
    if (row.contract_required_variables.some((variable) => variable.name === name)) {
      return refuse(409, "template.required_variable_in_contract", { name });
    }
    row.operator_required_variables = row.operator_required_variables.filter((marked) => marked !== name);
    return { status: 200, body: this.served(row) };
  }

  /** A page of the history, newest first: `state` published|draft|all, `_start`/`_end`, the total in X-Total-Count. */
  private history(templateId: string, query: URLSearchParams): Answer {
    if (!this.rows.has(templateId)) return refuse(404, "server.not_found");
    const state = query.get("state") ?? "all";
    if (!["all", "published", "draft"].includes(state)) {
      return refuse(400, "validation.error", { errors: [{ field: "state", code: "oneof" }] });
    }
    const listed = this.versionsOf(templateId).filter(
      (version) => state === "all" || (state === "published") === (version.published_at !== null),
    );
    const start = Number(query.get("_start") ?? 0);
    const end = Number(query.get("_end") ?? start + 10);
    return {
      status: 200,
      body: listed.slice(start, end).map((version) => this.summary(version)),
      headers: { "X-Total-Count": String(listed.length) },
    };
  }

  /**
   * Any version, copied into a new draft by the caller, started from what is
   * published now; checked as a saved draft is. A copy that would repeat the
   * version it continues writes nothing and answers that version with 200.
   */
  private restore(version: Version): Answer {
    const row = this.row(version.template_id);
    const published = this.version(row.published_version_id!);
    const mine = this.drafts(row.id).find((draft) => draft.author.sub === ME.sub);
    const continued = mine && mine.base_version_id === published.id ? mine : published;
    const content = this.contentOf(version);
    const missingVariables = this.missingRequired(row.id, content.html_content);
    if (missingVariables.length > 0) return refuse(422, "template.required_variables_missing", { missing: missingVariables });
    const before = this.contentOf(continued);
    if (CONTENT_FIELDS.every((field) => JSON.stringify(before[field]) === JSON.stringify(content[field]))) {
      return { status: 200, body: this.full(continued) };
    }
    return { status: 201, body: this.full(this.write(row.id, ME, published.id, content)) };
  }

  private publishDraft(version: Version, body: unknown): Answer {
    const row = this.row(version.template_id);
    if (version.discarded) return refuse(409, "template.draft_discarded");
    if (version.published_at) {
      return row.published_version_id === version.id ? { status: 200, body: this.served(row) } : refuse(409, "template.not_a_draft");
    }
    const over = (body as { force?: { over_version_id?: unknown } } | null)?.force?.over_version_id;
    if (version.base_version_id !== row.published_version_id && over !== row.published_version_id) {
      return refuse(409, "template.stale_base", {
        version_id: version.id,
        base_version_id: version.base_version_id,
        published_version_id: row.published_version_id,
      });
    }
    // Against the Required variables as they are now, not as they were when the draft was saved.
    const missing = this.missingRequired(row.id, version.html_content);
    if (missing.length > 0) return refuse(422, "template.required_variables_missing", { missing });
    this.publish(version);
    return { status: 200, body: this.served(row) };
  }

  private create(body: Record<string, unknown>): Answer {
    const fields = ["name", "subject", "html_content", "plain_text_content", "react_email_content"] as const;
    const missing = fields.filter((field) => typeof body[field] !== "string" || body[field] === "");
    if (missing.length > 0) return refuse(400, "validation.error", { errors: missing.map((field) => ({ field, code: "required" })) });
    const jsx = hasCode(body.react_email_content as string) ? (body.react_email_content as string) : null;
    const { id } = this.addTemplate({
      name: body.name as string,
      subject: body.subject as string,
      mainMode: jsx ? "jsx" : "html",
      jsx: jsx ?? undefined,
      html: jsx ? undefined : (body.html_content as string),
      htmlContent: body.html_content as string,
      plainText: body.plain_text_content as string,
      author: ME,
    });
    return { status: 201, body: this.served(this.row(id)) };
  }
}
