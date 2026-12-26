/**
 * Mail onayı (ADR-0031, ticket 18) as skynotify-backend serves it (ticket 19,
 * `internal/handlers/mail_approval*.go`, routes under `/mail_approvals`) and
 * as the screens show it (ticket 20): a send someone submitted instead of
 * sending, held until an approver (`skynotify:mails:approve`) decides it.
 *
 *  - A request is `pending` until an approver approves it (it is sent),
 *    rejects it with a reason, or edits its variables and either sends the
 *    edit or returns it to the submitter (`returned`), who accepts it (it is
 *    sent) or declines it (`declined`). A rejected or declined request can be
 *    resubmitted.
 *  - Undecided seven days after it was submitted — or returned — it expires
 *    and is never sent. Reads already show an overdue request as `expired`;
 *    the sweep records it within a minute.
 *  - An approver lists everyone's requests; anyone else only their own.
 *  - A request goes to a mailing list or to 1..100 people (ticket 21); once
 *    approved, a list gets one send and each person a send of their own.
 *    The request names them in `recipients`, its sends in `task_ids` and
 *    whom its preview is for in `preview_recipient`: skynotify-backend always
 *    gives all three (#35 dropped the one-person fields).
 *  - An erased person stays in the request as Silinmiş kullanıcı (ticket 27,
 *    people.ts): as its submitter, whoever decided it, and in their place
 *    among its people, next to their send.
 *
 * The approval mails link here: `/mail-approvals/show/:id`, `#preview` for the
 * preview.
 */
import type { ApiClient, ApiPage } from "../api/client";
import { ApiError } from "../api/errors";
import { pageRange, readPage, readSearch, viewHref } from "../list-view";
import { isErasedSubject, personLabel, recipientLabel, samePerson } from "../people";
import { goesByMail, inboxSkippedTotal, type InboxCounts, type InboxMessage, type SendChannels } from "../send-channels";
import type { GroupSkipped } from "../send-form/skips";
import { RECIPIENT_SHOWN_LABEL, RETURNED_UNKNOWN, SEND_LIST_PATH, audienceLabel, formatCount, type AudienceLabel, type SendAudience } from "../sends";
import type { StoredPurpose } from "../send-form/purpose";

export const APPROVAL_PAGE_SIZE = 25;

/** `withdrawn`: its submitter took it back before a decision, and may submit it again. */
export type ApprovalState = "pending" | "returned" | "approved" | "rejected" | "declined" | "expired" | "withdrawn";

export type ApprovalEventKind =
  | "submitted"
  | "resubmitted"
  | "edited"
  | "returned"
  | "accepted"
  | "declined"
  | "approved"
  | "rejected"
  | "expired"
  /** The submitter took it back before a decision. */
  | "withdrawn"
  /** Its approval no longer holds: it was changed while it waited for its time, and waits for an approval again. */
  | "dropped"
  /** Its time came and it did not go out; the note says why, in words. */
  | "schedule_failed"
  /** The approved send was cancelled before its time. */
  | "cancelled"
  /** Its time came and it went out. */
  | "sent";

/** Someone as their token named them when they acted. */
export type ApprovalPerson = Readonly<{ sub: string; name: string | null }>;

/** Who submitted a request, and the address the decision is mailed to. */
export type ApprovalSubmitter = Readonly<{ sub: string; name: string | null; email: string | null }>;

/** The template a request sends, pinned to the version published when it was last submitted. */
export type ApprovalTemplate = Readonly<{
  id: string;
  version_id: string;
  name: string;
  key: string | null;
  /** Another version was published since: approving or accepting is refused until the submitter resubmits. */
  republished: boolean;
}>;

/** One thing an edit or a resubmission changed. */
export type ApprovalChange = Readonly<{
  /** `channels`: a list of them; `inbox`: an InboxMessage; `schedule`: a time, null for at its approval. */
  field: "variable" | "template" | "audience" | "channels" | "inbox" | "schedule";
  /** The variable's name; null for anything else. */
  name: string | null;
  /** Null when there was none. */
  before: unknown;
  /** Null when there is none. */
  after: unknown;
}>;

export type ApprovalEvent = Readonly<{
  seq: number;
  kind: ApprovalEventKind;
  /** Null when SkyNotify expired the request. */
  actor: ApprovalPerson | null;
  /** A rejection's reason, or a note the approver or the submitter left. */
  note: string | null;
  changes: readonly ApprovalChange[] | null;
  /** The send an approval or an acceptance queued; the first, when it queued one per person. */
  task_id: string | null;
  at: string;
}>;

/** Someone a request goes to. */
export type ApprovalRecipient = Readonly<{
  /** Empty when the submitter knew only the address. */
  full_name: string;
  email: string;
}>;

/** The most people one request goes to (ticket 21): more go to a mailing list. */
export const APPROVAL_PEOPLE_LIMIT = 100;

/**
 * When a request goes out (skynotify-backend docs/zamanlanmis-gonderim.md):
 * `proposed`, asked for and not approved yet; `scheduled`, approved and
 * waiting for its time, while `state` is already `approved`. An undecided one
 * whose time passed reads `fire_failed`, `approval_missing`: it is still
 * approved with another time, or to go at once.
 */
export type ApprovalSchedule = Readonly<{
  scheduled_at: string;
  state: "proposed" | "scheduled" | "fired" | "fire_failed" | "cancelled";
  fired_at?: string | null;
  attempts?: number;
  /** Why the last attempt failed, or why it was given up (send-schedule.ts scheduleReason). */
  error?: string | null;
  /** When it is tried again, after an attempt that failed. */
  next_attempt_at?: string | null;
}>;

/** A request as the list shows it (`handlers.MailApprovalItem`). */
export type ApprovalItem = Readonly<{
  id: string;
  /**
   * Goes up with everything that happens to it. A decision names the one its
   * approver read, and is refused when it changed since. Absent from a
   * backend that does not compare it, which cannot withdraw a request either.
   */
  revision?: number;
  state: ApprovalState;
  submitter: ApprovalSubmitter;
  template: ApprovalTemplate;
  /** A send's: `single` for one person, `people` for several, `mailing_list`. */
  audience: SendAudience;
  /** The people, in the order submitted; empty for a list. */
  recipients: readonly ApprovalRecipient[];
  /** A legacy Forms transfer brought the people: no duyuru to them. Absent from a backend before it. */
  from_form?: boolean;
  /** As submitted, or as an approver edited them. */
  body_variables: Readonly<Record<string, unknown>> | null;
  created_at: string;
  /** When it was last submitted. */
  submitted_at: string;
  /** Pending or returned past this, it expires. */
  deadline_at: string;
  updated_at: string;
  /** Once approved: a list's one send, or each person's, `task_ids[i]` to `recipients[i]`; empty until then. */
  task_ids: readonly string[];
  last_event: ApprovalEvent | null;
  /** It asked for open and click tracking and may get it. Absent from a backend before tracking. */
  tracking?: boolean;
  /**
   * Ekip postası (skynotify-backend #128): the Teams it goes to, in path order;
   * empty for any other request, absent from a backend before Team mail. Its
   * `audience` is then the first Team's group.
   */
  team_ids?: readonly string[];
  /** Where it goes: by e-mail, to the in-app inbox, or both; absent from a backend before the channels, which sends mail. */
  channels?: SendChannels;
  /** What its inbox items say. Null with inbox among the channels: the text was erased with an account it named, and has to be written again. */
  inbox?: InboxMessage | null;
  /** Null for one that goes out as it is approved; absent from a backend that cannot schedule one. */
  schedule?: ApprovalSchedule | null;
}> &
  /** Its purpose, category and statements (send-form/purpose.ts); null or absent before the backend took them. */
  StoredPurpose;

/** The mail an action sent about itself. */
export type ApprovalNotification = Readonly<{
  template_key: string;
  notified: number;
  /** Why it reached no one or fewer than it was for; null when it reached everyone. */
  problem: string | null;
}>;

export type ApprovalPreview = Readonly<{
  subject: string;
  /** The subject came out empty; absent from a backend that does not say. */
  subject_empty?: boolean;
  /** Operators' template markup with the values: shown only in a sandboxed frame. */
  html: string;
  plain_text: string;
  /** The first person, or for a list the submitter, as if they were on it. */
  rendered_for: ApprovalRecipient;
}>;

/**
 * How an approved request's sends went, in totals only (skynotify-backend
 * `handlers.MailApprovalResult`): its submitter reads it without the send
 * screens' role. No person is in it; a request to people has one total.
 * `tracking` sums the opens and clicks of its tracked sends, null when none
 * was tracked, when the backend could not read them in time or when it
 * withholds them (`tracking_withheld`).
 */
export type ApprovalResult = Readonly<{
  sent: number;
  /** Never sent, by rule: a suppressed address, a category turned off, an inactive account, a cancelled send. */
  skipped: number;
  failed: number;
  /** Still queued or being sent. */
  pending: number;
  /** Mail refused for good, in sent or in failed too; null while the bounces are not known. Absent from an older backend. */
  undelivered?: number | null;
  /** Mail that went out and came back later, in sent and in undelivered too; null while the bounces are not known. Absent from an older backend. */
  returned?: number | null;
  /** clicked: null when a send's links could not be told from the theme's. */
  tracking: Readonly<{ tracked_recipients: number; opened: number; clicked: number | null }> | null;
  /** The inbox items written; null without the inbox, or when they could not be read. Absent from a backend before the channels. */
  inbox?: InboxCounts | null;
  /** tracking is null because fewer than 10 people were tracked: only for a Team's leader without SkyNotify's role. */
  tracking_withheld?: boolean;
}>;

/** A request whole (`handlers.MailApproval`). */
export type MailApproval = ApprovalItem &
  Readonly<{
    /** How many it would reach now; null when Keycloak did not say in time. */
    recipient_count: number | null;
    /** At most how many each channel reaches now, before preferences and suppressed addresses; null where it does not go or could not be counted. */
    channel_counts?: Readonly<{ email: number | null; inbox: number | null }>;
    /** The group's members it would leave out now, not in the count. */
    group_skipped?: GroupSkipped;
    preview: ApprovalPreview | null;
    preview_error: string | null;
    /** Who the preview is rendered for — the first person, or for a list the submitter — given even when it does not render. */
    preview_recipient: ApprovalRecipient;
    history: readonly ApprovalEvent[] | null;
    /** On the answer to an action. */
    notification?: ApprovalNotification;
    /** Only on an approved request's read, and absent from a backend before it. */
    result?: ApprovalResult;
  }>;

// ---------------------------------------------------------------------------
// Addresses

export const APPROVAL_LIST_PATH = "/mail-approvals";

/** A request: where the approval mails link. */
export const approvalHref = (id: string) => `${APPROVAL_LIST_PATH}/show/${encodeURIComponent(id)}`;

/** Where a request's page lists its people, each with their send once approved. */
export const RECIPIENTS_ANCHOR = "recipients";

/** The send form, filled from a rejected or declined request, resubmitting it. */
export const resubmitHref = (id: string) => `${APPROVAL_LIST_PATH}/edit/${encodeURIComponent(id)}`;

/** The send form, filled from a request, starting a new one: after an expiry. */
export const copyApprovalHref = (id: string) => `${SEND_LIST_PATH}/create?${new URLSearchParams({ from_approval: id })}`;

// ---------------------------------------------------------------------------
// The list: /mail-approvals?state=returned&mine=true&page=2

export type ApprovalFilter = ApprovalState | "all";
/** `mine`: only the viewer's own requests — an approver's choice; anyone else sees only theirs anyway. */
/** `q` is the search (the template, the list, the form or who asked; the API's `q`), left out while there is none. */
export type ApprovalListView = Readonly<{ state: ApprovalFilter; mine: boolean; page: number; q?: string }>;
/**
 * Who looks at the list. `reader`: one who reads the sends (`mails:read`)
 * and decides nothing (DK, ADMIN, /ROLLER/SKYNOTIFY-MAILS-READ). They read
 * everyone's requests too (skynotify-backend #196): who reads a send reads
 * what it was made from. What waits for them is still only their own
 * returned requests (mine=true).
 */
export type Viewer = Readonly<{ approver: boolean; reader?: boolean }>;

/** Whether the viewer reads everyone's requests: an approver, or one who reads the sends. */
export const readsEveryone = (viewer: Viewer) => viewer.approver || viewer.reader === true;

/**
 * The list's tabs. An approver: what waits for their decision (everyone's
 * pending requests), the ones they asked for, and everyone's. One who reads
 * the sends: their own and everyone's, to read. Anyone else sees only their
 * own: the ones that wait for them (an approver's edit returned to them)
 * and all of them.
 */
export type ApprovalTab = "waiting" | "mine" | "all";

export function approvalTabs(viewer: Viewer): ReadonlyArray<Readonly<{ value: ApprovalTab; label: string }>> {
  if (viewer.approver) {
    return [
      { value: "waiting", label: "Kararını bekleyen" },
      { value: "mine", label: "İsteklerim" },
      { value: "all", label: "Tümü" },
    ];
  }
  if (viewer.reader) {
    return [
      { value: "mine", label: "İsteklerim" },
      { value: "all", label: "Tümü" },
    ];
  }
  return [
    { value: "waiting", label: "Kararını bekleyen" },
    { value: "all", label: "Tümü" },
  ];
}

/** The state a tab's "waiting" means: an approver decides pending requests, a submitter answers returned ones. */
const waitingState = ({ approver }: Viewer): ApprovalState => (approver ? "pending" : "returned");

/** The view a tab shows, from its first page. */
export function approvalTabView(tab: ApprovalTab, viewer: Viewer): ApprovalListView {
  if (tab === "waiting") return { state: waitingState(viewer), mine: !viewer.approver, page: 1 };
  return { state: "all", mine: tab === "mine" || !readsEveryone(viewer), page: 1 };
}

/**
 * The tab a view is, or null for one the tabs do not offer: an older link
 * to one state (`?state=rejected`), which the list shows as a filter to take off.
 */
export function approvalTabOf(view: ApprovalListView, viewer: Viewer): ApprovalTab | null {
  // One who reads the sends has no waiting tab: their own returned requests are a state filter of İsteklerim.
  if (!viewer.reader && view.state === waitingState(viewer) && view.mine === !viewer.approver) return "waiting";
  if (view.state !== "all") return null;
  return readsEveryone(viewer) && view.mine ? "mine" : "all";
}

/** A state filter as the list names it, when a link narrows the list to one state. */
export const APPROVAL_FILTER_LABEL: Readonly<Record<ApprovalState, string>> = {
  pending: "Onay bekleyen",
  returned: "İsteyene dönen",
  approved: "Onaylanan",
  rejected: "Reddedilen",
  declined: "Düzenlemesi kabul edilmeyen",
  expired: "Süresi dolan",
  withdrawn: "Geri çekilen",
};

/** How many wait for the viewer: an approver's pending requests, anyone else's own returned ones; null when the answer does not say. */
export async function waitingCount(api: ApiClient, viewer: Viewer, signal?: AbortSignal): Promise<number | null> {
  const page = await api.getPage<ApprovalItem>("/mail_approvals", {
    query: { state: waitingState(viewer), mine: viewer.approver ? undefined : true, ...pageRange(1, 1) },
    signal,
  });
  return page.total;
}

/**
 * What a request is about, as the list and its page name it: the subject the
 * submitter wrote (a free send's `Subject`), else its template's name; the
 * inbox item's title for one that sends no mail.
 */
export function approvalSubject(item: Pick<ApprovalItem, "body_variables" | "template" | "channels" | "inbox">): string {
  const title = goesByMail(item) ? "" : item.inbox?.title.trim();
  if (title) return title;
  const subject = item.body_variables?.Subject;
  return typeof subject === "string" && subject.trim() !== "" ? subject.trim() : item.template.name;
}

const STATES: readonly ApprovalState[] = ["pending", "returned", "approved", "rejected", "declined", "expired", "withdrawn"];

/** What an approver sees first is what waits for them; anyone else, all of their own. */
const defaultFilter = ({ approver }: Viewer): ApprovalFilter => (approver ? "pending" : "all");

export function readApprovalListView(params: URLSearchParams, viewer: Viewer): ApprovalListView {
  const raw = params.get("state");
  const state = raw === "all" || STATES.includes(raw as ApprovalState) ? (raw as ApprovalFilter) : defaultFilter(viewer);
  const view = { state, mine: !readsEveryone(viewer) || params.get("mine") === "true", page: readPage(params) };
  const q = readSearch(params);
  return q ? { ...view, q } : view;
}

export function approvalListHref(view: ApprovalListView, viewer: Viewer): string {
  return viewHref(APPROVAL_LIST_PATH, {
    state: [view.state, defaultFilter(viewer)],
    mine: [String(readsEveryone(viewer) && view.mine), "false"],
    q: [view.q?.trim() ?? "", ""],
    page: [view.page, 1],
  });
}

/** One page of the list: everyone's or the viewer's own for an approver or one who reads the sends, the viewer's own for anyone else. */
export function fetchApprovalPage(
  api: ApiClient,
  view: ApprovalListView,
  viewer: Viewer,
  signal?: AbortSignal,
): Promise<ApiPage<ApprovalItem>> {
  return api.getPage<ApprovalItem>("/mail_approvals", {
    query: {
      state: view.state === "all" ? undefined : view.state,
      mine: !readsEveryone(viewer) || view.mine ? true : undefined,
      q: view.q?.trim() || undefined,
      ...pageRange(view.page, APPROVAL_PAGE_SIZE),
    },
    signal,
  });
}

/** How many requests wait for an approver: the pending list's total, null when the answer does not say. */
export async function pendingCount(api: ApiClient, signal?: AbortSignal): Promise<number | null> {
  const page = await api.getPage<ApprovalItem>("/mail_approvals", { query: { state: "pending", ...pageRange(1, 1) }, signal });
  return page.total;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A request by id. The API answers 404 for an id that is not a UUID; the panel says the link is broken, without a request. */
export async function fetchApproval(api: ApiClient, id: string, signal?: AbortSignal): Promise<MailApproval> {
  if (!UUID.test(id)) throw new ApiError(400, "request.id_invalid");
  return api.get<MailApproval>(`/mail_approvals/${id}`, { signal });
}

// ---------------------------------------------------------------------------
// Who it goes to

/** Someone by name, or by address when the submitter knew only that; an erased person as Silinmiş kullanıcı. */
export const recipientName = (person: ApprovalRecipient) => recipientLabel(person.full_name, person.email).name;

/**
 * Who a request goes to, as the list and the request's page say it: a list
 * or a group as a send's; one person by name and address; several by the
 * first `shown` of them, and how many more; Teams by the first and how many
 * more.
 */
export function approvalAudience(item: Pick<ApprovalItem, "audience" | "recipients" | "team_ids">, shown = 2): AudienceLabel {
  if (item.audience.kind === "form") return audienceLabel(item.audience);
  const teams = item.team_ids ?? [];
  // A Team request: its first Team by the group's name (the audience is that group), and how many more.
  if (teams.length > 0) return { kind: "team", name: item.audience.name?.trim() || "Ekip", detail: "Ekip postası", listId: null, more: teams.length - 1 };
  const people = item.recipients;
  if (people.length === 0) return audienceLabel(item.audience);
  if (people.length === 1) {
    const [person] = people;
    return audienceLabel({ ...item.audience, kind: "single", recipient_full_name: person.full_name, recipient_email: person.email });
  }
  const named = people.slice(0, shown);
  return { kind: "people", name: named.map(recipientName).join(", "), detail: null, listId: null, more: people.length - named.length };
}

type Previewed = Pick<MailApproval, "recipients" | "preview_recipient"> & Readonly<{ audience?: Pick<MailApproval["audience"], "kind"> }>;

/** Whom the preview is for: "Ali Can <ali@…>", the address alone, or a name with no address. */
function previewedFor(approval: Previewed): string {
  const person = approval.preview_recipient;
  const { name, address } = recipientLabel(person.full_name, person.email);
  return address ? `${name} <${address}>` : name;
}

/** What the preview says of whose name it reads with: everyone on a list, of a form's respondents or among several people gets their own. */
export function previewNote(approval: Previewed): string {
  const who = previewedFor(approval);
  const people = approval.recipients.length;
  if (people === 1) return `Önizleme ${who} için.`;
  if (people > 1) return `Önizleme ilk kişi, ${who} için; herkes kendi adıyla alır.`;
  return `Önizleme ${who} için; ${approval.audience?.kind === "form" ? "yanıtlayan" : "listedeki"} herkes kendi adıyla alır.`;
}

/** What is said when the server could not render the preview: for whom, and why. */
export function previewFailureNote(approval: Previewed & Pick<MailApproval, "preview_error">): string {
  const why = approval.preview_error ? `: ${approval.preview_error}.` : ".";
  return `Önizleme ${previewedFor(approval)} için oluşturulamadı${why} Şablon bu değerlerle oluşturulamıyor olabilir.`;
}

// ---------------------------------------------------------------------------
// Time

const HOUR = 3600_000;
const DAY = 24 * HOUR;

export type DeadlineHint = Readonly<{ text: string; urgent: boolean; passed: boolean }>;

/** How long is left until `deadline`: whole days, then hours on the last day; null for a time that is not one. */
export function deadlineHint(deadline: string, now: Date = new Date()): DeadlineHint | null {
  const at = new Date(deadline).getTime();
  if (!deadline || Number.isNaN(at)) return null;
  const left = at - now.getTime();
  if (left <= 0) return { text: "Süresi doldu", urgent: false, passed: true };
  if (left >= DAY) return { text: `${Math.floor(left / DAY)} gün kaldı`, urgent: false, passed: false };
  if (left >= HOUR) return { text: `${Math.floor(left / HOUR)} saat kaldı`, urgent: true, passed: false };
  return { text: "1 saatten az kaldı", urgent: true, passed: false };
}

/** Where the deadline still runs: a request waiting for someone. */
export const isWaiting = (state: ApprovalState) => state === "pending" || state === "returned";

/**
 * Until when it is answered: its deadline, but for a returned request with a
 * time of its own that comes first, since an acceptance cannot change that
 * time. Once the time passed it is only declined, until the deadline.
 */
export function answerBy({ state, deadline_at, schedule }: Pick<ApprovalItem, "state" | "deadline_at" | "schedule">, now: Date = new Date()): string {
  if (state !== "returned" || !schedule) return deadline_at;
  const at = Date.parse(schedule.scheduled_at);
  return at > now.getTime() && at < Date.parse(deadline_at) ? schedule.scheduled_at : deadline_at;
}

/**
 * The state as it stands now. The API reads a request past its deadline as
 * expired; a page left open past it does the same, rather than offer an
 * action the API would refuse.
 */
export function effectiveState(request: Pick<ApprovalItem, "state" | "deadline_at">, now: Date = new Date()): ApprovalState {
  return isWaiting(request.state) && deadlineHint(request.deadline_at, now)?.passed ? "expired" : request.state;
}

// ---------------------------------------------------------------------------
// Words

export const APPROVAL_STATE_LABEL: Readonly<Record<ApprovalState, string>> = {
  pending: "Onay bekliyor",
  returned: "İsteyene döndü",
  approved: "Onaylandı",
  rejected: "Reddedildi",
  declined: "Düzenleme kabul edilmedi",
  expired: "Süresi doldu",
  withdrawn: "Geri çekildi",
};

const UNKNOWN_PERSON = "Adı bilinmeyen üye";

/**
 * How an approved request with a time of its own stands: it waits, was given
 * up or cancelled. Null for one that went out, one undecided, and any without
 * a time.
 */
export type ApprovedSchedule = "scheduled" | "fire_failed" | "cancelled";

export function approvedSchedule({ state, schedule }: Pick<ApprovalItem, "state" | "schedule">): ApprovedSchedule | null {
  if (state !== "approved" || !schedule) return null;
  return schedule.state === "scheduled" || schedule.state === "fire_failed" || schedule.state === "cancelled" ? schedule.state : null;
}

/** An approved request's state in the words of its schedule: approved is not gone out yet. */
export const APPROVED_SCHEDULE_LABEL: Readonly<Record<ApprovedSchedule, string>> = {
  scheduled: "Zamanlandı",
  fire_failed: "Başlatılamadı",
  cancelled: "İptal edildi",
};

export function submitterName(submitter: ApprovalSubmitter): string {
  return personLabel(submitter, UNKNOWN_PERSON);
}

/** The address the decision is mailed to, as the page shows it: none for Silinmiş kullanıcı. */
export function submitterAddress(submitter: ApprovalSubmitter): string | null {
  return isErasedSubject(submitter.sub) ? null : submitter.email?.trim() || null;
}

const EVENT_LABEL: Readonly<Record<ApprovalEventKind, string>> = {
  submitted: "Onaya sundu",
  resubmitted: "Yeniden onaya sundu",
  edited: "Alanları düzenledi",
  returned: "Düzenleyip isteyene geri gönderdi",
  accepted: "Düzenlemeyi kabul etti; gönderildi",
  declined: "Düzenlemeyi kabul etmedi",
  approved: "Onayladı; gönderildi",
  rejected: "Reddetti",
  expired: "7 gün içinde karar verilmedi; süresi doldu, gönderilmedi",
  withdrawn: "İsteği geri çekti",
  dropped: "Onay düştü",
  schedule_failed: "Zamanında gönderilemedi",
  cancelled: "Gönderimi iptal etti",
  sent: "Zamanı geldi; gönderildi",
};

/** An approval that only set the send's time: it goes out later. */
const WAITS_LABEL: Partial<Record<ApprovalEventKind, string>> = { approved: "Onayladı", accepted: "Düzenlemeyi kabul etti" };

/** What an edit changed besides the fields: its time alone, or where it goes. */
function editLabel(changes: readonly ApprovalChange[]): string | null {
  if (changes.length > 0 && changes.every(({ field }) => field === "schedule")) return "Gidiş zamanını değiştirdi";
  return changes.some(({ field }) => field === "channels" || field === "inbox") ? "Gönderimi düzenledi" : null;
}

/** `waits`: the send was approved for a time of its own, so an approval did not send it. */
export function eventLabel(event: Pick<ApprovalEvent, "kind"> & Partial<Pick<ApprovalEvent, "changes">>, { waits = false }: { waits?: boolean } = {}): string {
  const label = (event.kind === "edited" && event.changes ? editLabel(event.changes) : null) ?? (waits ? WAITS_LABEL[event.kind] : null);
  return label ?? EVENT_LABEL[event.kind] ?? event.kind;
}

/** Who did it: Notify expires a request. */
export function eventActorName(event: Pick<ApprovalEvent, "actor">): string {
  return event.actor ? personLabel(event.actor, UNKNOWN_PERSON) : "Notify";
}

/** An approver's events: the ones a submitter deciding their own request is marked on. */
const APPROVER_EVENTS: readonly ApprovalEventKind[] = ["edited", "returned", "approved", "rejected"];

/**
 * Whether the submitter decided their own request, as the history marks it.
 * Never for Silinmiş kullanıcı: everyone erased has the one subject.
 */
export function decidedOwnRequest(event: Pick<ApprovalEvent, "kind" | "actor">, submitter: Pick<ApprovalSubmitter, "sub">): boolean {
  return APPROVER_EVENTS.includes(event.kind) && samePerson(event.actor?.sub, submitter.sub);
}

// A Map, not an object literal: a problem comes from the API, and a newer one
// must not find what every object inherits.
const NOTIFICATION_PROBLEM: ReadonlyMap<string, (notification: ApprovalNotification) => string> = new Map<string, (notification: ApprovalNotification) => string>([
  [
    "no_approvers",
    () =>
      "Onaycılara bildirim gitmedi: e-posta adresi bilinen onaycı yok. İstek yine de bekliyor; bir onaycıya haber ver.",
  ],
  [
    "approver_lookup_failed",
    () => "Onaycılar zamanında bulunamadı; bildirim gitmedi. İstek yine de bekliyor; bir onaycıya haber ver.",
  ],
  ["no_address", () => "İsteyenin e-posta adresi bilinmiyor; karar ona e-postayla gitmedi, bu sayfada görür."],
  ["unverified_address", () => "İsteyenin e-posta adresi doğrulanmamış; karar ona e-postayla gitmedi, bu sayfada görür."],
  ["template_unavailable", (notification) => `Bildirim e-postası gönderilemedi: ${notification.template_key} şablonu yok.`],
  ["enqueue_failed", () => "Bildirim e-postası gönderime alınamadı; kimseye haber gitmedi."],
]);

/**
 * What the request's page says of its tracking: Açık for one that got it;
 * Kapalı for one to a list or to people that did not, whatever its template.
 * Null for a Forms source, which has no box (tracked only while SkyNotify
 * tracks every send), and for a backend that does not say (before tracking).
 * While SkyNotify tracks every send (`always`, tracking_always), a request
 * still waiting is tracked once it is approved, whatever it asked: Açık
 * (onaylanınca). One that goes to the inbox alone has no mail to track: it is
 * said only when it asked, for when e-mail is added.
 */
export function approvalTracking(
  approval: Pick<ApprovalItem, "tracking" | "channels"> &
    Partial<Pick<ApprovalItem, "state" | "deadline_at">> &
    Readonly<{ audience: Pick<SendAudience, "kind"> }>,
  { always = false, now = new Date() }: { always?: boolean; now?: Date } = {},
): "Açık" | "Açık (onaylanınca)" | "E-posta eklenirse açık" | "Kapalı" | null {
  if (!goesByMail(approval)) return approval.tracking === true ? "E-posta eklenirse açık" : null;
  if (always && approval.state && approval.deadline_at && isWaiting(effectiveState({ state: approval.state, deadline_at: approval.deadline_at }, now))) {
    return "Açık (onaylanınca)";
  }
  if (approval.tracking === true) return "Açık";
  return approval.tracking === false && approval.audience.kind !== "form" ? "Kapalı" : null;
}

/** Who an action's notification did not reach, and why; null when it reached everyone it was for. */
export function notificationNote(notification: ApprovalNotification | undefined | null): string | null {
  if (!notification?.problem) return null;
  const say = NOTIFICATION_PROBLEM.get(notification.problem);
  return say ? say(notification) : `Bildirim e-postası herkese gitmedi (${notification.problem}).`;
}

const countOrUnknown = (count: number | null) => (count === null ? "Bilinmiyor" : formatCount(count));

/**
 * The result's numbers as the request's page lists them, with a send's page's
 * words and sums: who it reached, who it was tried for and did not reach, and
 * who it was not sent to on purpose, always, and pending while there are any.
 * A mail that came back is in sent: while how many did is not known, a note
 * says so, as the send's page does, and the numbers are the API's. Then the
 * summed opens and clicks when they are given (not when the backend could not
 * read them: tracking null), or why they are withheld. `mail` false, for one
 * that went to the inbox alone, leaves the mail's numbers out. Then the inbox:
 * how many items were written, and how many got none. Null without a result
 * (any request not approved, or an older backend): the page shows no block.
 * `wide`: words where the others have a number, so the page gives them more room.
 */
export function approvalResultFacts(
  result: ApprovalResult | undefined | null,
  { mail = true }: { mail?: boolean } = {},
): ReadonlyArray<Readonly<{ term: string; value: string; note?: string; wide?: boolean }>> | null {
  if (!result) return null;
  const facts: { term: string; value: string; note?: string; wide?: boolean }[] = [];
  if (mail) {
    // None refused for good is none come back, whatever the backend.
    const returned = result.undelivered === 0 ? 0 : (result.returned ?? null);
    const notes = [
      ...(result.undelivered ? [`${formatCount(result.undelivered)} kalıcı ret`] : []),
      ...(returned === null && result.sent > 0 ? [RETURNED_UNKNOWN] : []),
    ];
    facts.push(
      { term: RECIPIENT_SHOWN_LABEL.sent, value: formatCount(result.sent - (returned ?? 0)) },
      { term: RECIPIENT_SHOWN_LABEL.failed, value: formatCount(result.failed + (returned ?? 0)), ...(notes.length > 0 ? { note: notes.join(" · ") } : {}) },
      { term: RECIPIENT_SHOWN_LABEL.skipped, value: formatCount(result.skipped) },
    );
    if (result.pending > 0) facts.push({ term: RECIPIENT_SHOWN_LABEL.pending, value: formatCount(result.pending) });
  }
  if (result.tracking) {
    facts.push(
      { term: "Takip edilen", value: formatCount(result.tracking.tracked_recipients) },
      { term: "Açılma görülen", value: formatCount(result.tracking.opened) },
      { term: "Tıklayan", value: countOrUnknown(result.tracking.clicked) },
    );
  } else if (result.tracking_withheld) {
    facts.push({ term: "Açılma ve tıklama", value: "10 kişiden az, gösterilmiyor", wide: true });
  }
  if (result.inbox) {
    facts.push(
      { term: "Kutuya yazıldı", value: formatCount(result.inbox.written) },
      { term: "Kutuya yazılmadı", value: formatCount(inboxSkippedTotal(result.inbox)) },
    );
  }
  return facts.length > 0 ? facts : null;
}
