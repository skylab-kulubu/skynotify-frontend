/**
 * Posta takibi: one recipient's mail of a send and everything that happened
 * to it, oldest first. skynotify-backend's `GET /v1/mail_tasks/{id}/queue/{itemId}`
 * answers to skynotify:mails:read alone; its `content_viewed` events to
 * skynotify:audit:read alone.
 *
 * A click is named only by the mail's own buttons (see
 * components/common/links.ts): a click on a link the backend cannot name, or
 * on one the frame adds, is not shown at all.
 */
import type { ApiClient } from "./api/client";
import { ApiError } from "./api/errors";
import { viewerName } from "./content-views";
import { formatClubTime } from "./format";
import { failureClassLabel } from "./send-retry";
import { sendHref, shownStatus, type RecipientShown, type RecipientStatus } from "./sends";
import { reportReason, undeliveredClause } from "./undelivered";
import { mailButtons, linkNames, linkTarget, type LinkFacts } from "@/components/common/links";

export type RecipientMailEvent = Readonly<{
  kind: "queued" | "sent" | "bounced" | "suppressed" | "skipped" | "open" | "click" | "content_viewed" | (string & {});
  at: string;
  /** bounced: hard (the address does not exist), soft (any other failed delivery) or delay (not a failure yet). */
  bounce_kind?: "hard" | "soft" | "delay" | null;
  /** bounced: the enhanced status code, "5.1.1". */
  status?: string | null;
  /** bounced: the SMTP reply code, 550. */
  smtp_code?: number | null;
  /** bounced and suppressed: dsn (a delivery report) or smtp (the relay's refusal). */
  source?: string | null;
  /** bounced: false when the report named another address (a forwarding): it never suppresses. */
  recipient_matched?: boolean | null;
  /** suppressed: the failure's codes, "5.1.1". */
  reason_code?: string | null;
  /** skipped: the row's failure class (suppressed, preference, same_person, reserved, cancelled). */
  reason?: string | null;
  /** open and click: the client class the request looked like. */
  source_class?: string | null;
  /** open and click: likely a machine (a privacy proxy's prefetch, a security scan). */
  automated_likely?: boolean | null;
  /** click: the link clicked, with B-2's label, label_source and role. */
  link?: LinkFacts | null;
  /** content_viewed: who opened the content. */
  actor?: Readonly<{ sub?: string | null; name?: string | null }> | null;
  /** content_viewed: none, or variables/patterns (masked by an older release). */
  masked_by?: string | null;
}>;

/** B-1's answer: the queue row's facts and its events, oldest first. */
export type RecipientMail = Readonly<{
  id: string;
  task_id: string;
  /** `<row id@SMTP_FQDN>`; null where the backend has no domain set. */
  message_id: string | null;
  recipient_full_name: string;
  recipient_email: string;
  recipient_sub?: string | null;
  status: RecipientStatus | (string & {});
  failure_class: string | null;
  error: string | null;
  /** The row's error before a retry by hand put it back. */
  last_failure?: string | null;
  attempts: number;
  next_attempt_at: string | null;
  manual_retries: number;
  skipped?: boolean;
  queued_at: string | null;
  sent_at: string | null;
  undelivered: boolean;
  /** Why it did not reach (undelivered.ts); absent from an older backend. */
  undelivered_reason?: string | null;
  suppressed_but_sent?: boolean;
  tracked: boolean;
  tracking_skip_reason: string | null;
  tracking_expired: boolean;
  /** available, masked, expired, not_kept or unavailable. */
  content: string;
  content_expires_at: string | null;
  events: readonly RecipientMailEvent[];
}>;

export function fetchRecipientMail(api: ApiClient, sendId: string, rowId: string, signal?: AbortSignal): Promise<RecipientMail> {
  return api.get<RecipientMail>(`/mail_tasks/${encodeURIComponent(sendId)}/queue/${encodeURIComponent(rowId)}`, { signal });
}

const RECIPIENT_STATUSES: readonly RecipientStatus[] = ["pending", "processing", "sent", "failed"];

/** The mail's status as the send's list shows it (shownStatus). */
export function mailShownStatus(mail: Pick<RecipientMail, "status" | "undelivered" | "skipped">): RecipientShown {
  return shownStatus({ ...mail, status: RECIPIENT_STATUSES.find((status) => status === mail.status) ?? "pending" });
}

/** Sent, then came back. A mail refused while it was being sent is `undelivered` too, but it never went. */
export function mailReturned(mail: Pick<RecipientMail, "status" | "undelivered">): boolean {
  return mail.undelivered && mail.status === "sent";
}

// ---------------------------------------------------------------------------
// Why the page did not load

export type MailFailure = "not_found" | "forbidden" | "no_route" | "failed";

/**
 * What a failed read means for the page. A backend without B-1 (or with it
 * taken back) answers Fiber's own 404 "Cannot GET …" (params.original_message)
 * for the route: the mail's events cannot be read, which is not "no such
 * mail". A row not in the send is the handler's 404; an id that is not one,
 * its 400.
 */
export function mailFailure(error: unknown): MailFailure {
  if (!(error instanceof ApiError)) return "failed";
  if ((error.status === 404 || error.status === 405) && missingRoute(error)) return "no_route";
  if (error.status === 404 || error.status === 400) return "not_found";
  if (error.status === 403) return "forbidden";
  return "failed";
}

function missingRoute(error: ApiError): boolean {
  const original = error.params?.original_message;
  return error.status === 405 || (typeof original === "string" && /^Cannot [A-Z]+ /.test(original));
}

// ---------------------------------------------------------------------------
// The mail's buttons

/**
 * Each of the mail's buttons a click event names, by its name: looked up in
 * the send's own button list when the page has it (so two alike are told
 * apart, "· üstte"), else among the recipient's own clicks. A click before
 * B-2, on the frame's link, or on a link with nothing left to name it by, has
 * no name.
 */
export function clickNamer(mail: Pick<RecipientMail, "events">, sendLinks: readonly LinkFacts[] | null = null): (link: LinkFacts | null | undefined) => string | null {
  const own = dedupe(mailButtons(mail.events.flatMap((event) => (event.kind === "click" && event.link ? [event.link] : []))));
  const known = sendLinks ? mailButtons(sendLinks) : [];
  const list = known.length > 0 ? known : own;
  const names = new Map<number, string>();
  for (const [link, name] of linkNames(list)) {
    const id = idOf(link);
    if (id !== undefined && name) names.set(id, name);
  }
  return (link) => {
    if (!link || link.role !== "content") return null;
    const id = idOf(link);
    return (id !== undefined ? names.get(id) : undefined) ?? null;
  };
}

function idOf(link: LinkFacts): number | undefined {
  return link.id ?? link.link_id;
}

function dedupe(links: readonly LinkFacts[]): LinkFacts[] {
  const seen = new Set<number>();
  return links.filter((link) => {
    const id = idOf(link);
    if (id === undefined || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

/** Whether any click names one of the mail's own buttons: only then is the page worth the send's button list. */
export function hasButtonClicks(mail: Pick<RecipientMail, "events">): boolean {
  return mail.events.some((event) => event.kind === "click" && event.link?.role === "content");
}

/** The buttons the recipient clicked, each once, in the order first clicked. */
export function clickedButtons(mail: Pick<RecipientMail, "events">, nameOf: (link: LinkFacts | null | undefined) => string | null): string[] {
  const names: string[] = [];
  for (const event of mail.events) {
    if (event.kind !== "click" || event.automated_likely) continue;
    const name = nameOf(event.link);
    if (name && !names.includes(name)) names.push(name);
  }
  return names;
}

// ---------------------------------------------------------------------------
// The timeline

export type StepKind = "queued" | "sent" | "bounced" | "suppressed" | "skipped" | "open" | "automated_open" | "click" | "content_viewed";

export type StepTone = "neutral" | "brand" | "success" | "warning" | "danger" | "info";

export type MailStep = Readonly<{
  id: string;
  kind: StepKind;
  title: string;
  description: string | null;
  /** The whole address of a clicked button's target, for its title. */
  url: string | null;
  tone: StepTone;
  at: string;
}>;

const SOURCE: Readonly<Record<string, string>> = {
  apple_proxy_likely: "Apple Mail gizlilik koruması",
  google_proxy: "Gmail üzerinden: tekrar açılmalar görünmez",
  yahoo_proxy: "Yahoo üzerinden",
  scanner_likely: "Güvenlik taraması",
  microsoft: "Outlook",
  mail_client: "Posta uygulaması",
  browser: "Tarayıcı",
  unknown: "Bilinmeyen istemci",
};

/** An open's or a click's client, in plain words; a class the panel does not know reads as it came. */
export function sourceLabel(source: string | null | undefined): string {
  if (!source) return SOURCE.unknown;
  return SOURCE[source] ?? source;
}

function failureLabel(value: string | null | undefined, error: string | null | undefined): string | null {
  if (!value) return null;
  return failureClassLabel(value, error) ?? value;
}

function join(parts: ReadonlyArray<string | null | undefined | false>): string | null {
  const kept = parts.filter((part): part is string => typeof part === "string" && part !== "");
  return kept.length > 0 ? kept.join(" · ") : null;
}

/**
 * What happened to the mail, oldest first, as the page's timeline lists it.
 * A click is listed only on one of the mail's own buttons with a name; a kind
 * the panel does not know is left out (no made-up step).
 */
export function mailSteps(mail: Pick<RecipientMail, "events"> & Partial<Pick<RecipientMail, "error">>, nameOf: (link: LinkFacts | null | undefined) => string | null): MailStep[] {
  return mail.events.flatMap((event, index): MailStep[] => {
    const step = (kind: StepKind, title: string, tone: StepTone, description: string | null = null, url: string | null = null): MailStep[] => [
      { id: `${index}:${event.kind}`, kind, title, description, url, tone, at: event.at },
    ];
    switch (event.kind) {
      case "queued":
        return step("queued", "Sıraya alındı", "neutral");
      case "sent":
        return step("sent", "Gönderildi", "success", "Posta sunucumuzdan çıktı.");
      case "bounced": {
        const kind = event.bounce_kind ?? "hard";
        const late = kind === "delay";
        return step(
          "bounced",
          event.source === "smtp" ? "Gönderilirken reddedildi" : late ? "Gecikme bildirimi" : `Geri döndü: ${undeliveredClause(reportReason(kind, event.status))}`,
          late ? "warning" : "danger",
          join([event.status, event.smtp_code ? `SMTP ${event.smtp_code}` : null, event.recipient_matched === false ? "rapor başka bir adres için" : null]),
        );
      }
      case "suppressed":
        return step("suppressed", "Adres engellendi", "danger", join(["Bu adrese bundan sonra posta gitmez", event.reason_code]));
      case "skipped":
        return step("skipped", "Gönderilmedi", "warning", failureLabel(event.reason, mail.error));
      case "open":
        return event.automated_likely
          ? step("automated_open", "Otomatik açılma", "neutral", sourceLabel(event.source_class))
          : step("open", "Açıldı", "brand", sourceLabel(event.source_class));
      case "click": {
        const name = nameOf(event.link);
        if (!name) return [];
        const target = linkTarget(event.link?.url) || null;
        return event.automated_likely
          ? step("click", `Otomatik tıklama: ${name}`, "neutral", join([target, sourceLabel(event.source_class)]), event.link?.url ?? null)
          : step("click", `Tıkladı: ${name}`, "brand", target, event.link?.url ?? null);
      }
      case "content_viewed":
        return step(
          "content_viewed",
          `İçeriği açtı: ${viewerName({ sub: event.actor?.sub ?? null, name: event.actor?.name ?? null })}`,
          "info",
          event.masked_by && event.masked_by !== "none" ? "Maskeli hâliyle" : null,
        );
      default:
        return [];
    }
  });
}

// ---------------------------------------------------------------------------
// The right column

export type MailFact = Readonly<{ label: string; value: string }>;

/** Teslim: when it was queued and sent, the attempts and those by hand, why it failed, the relay's reply. */
export function deliveryFacts(mail: RecipientMail, now: Date = new Date()): MailFact[] {
  const facts: MailFact[] = [
    { label: "Sıraya alındı", value: formatClubTime(mail.queued_at) },
    { label: "Gönderildi", value: mail.sent_at ? formatClubTime(mail.sent_at) : "—" },
  ];
  const tries = `${COUNT.format(mail.attempts)}${mail.manual_retries > 0 ? ` · ${COUNT.format(mail.manual_retries)} kez elle` : ""}`;
  facts.push({ label: "Deneme", value: tries });
  if (mail.next_attempt_at && mailShownStatus(mail) === "pending" && new Date(mail.next_attempt_at).getUTCFullYear() < 2999 && new Date(mail.next_attempt_at) > now) {
    facts.push({ label: "Sonraki deneme", value: formatClubTime(mail.next_attempt_at) });
  }
  if (mailReturned(mail)) facts.push({ label: "Not", value: `Gönderildi, ama geri döndü: ${undeliveredClause(mail.undelivered_reason)}.` });
  if (mail.suppressed_but_sent) facts.push({ label: "Engel", value: "Adres engelli, hesap postası olarak yine gitti." });
  const reason = mail.status === "failed" || mail.skipped ? failureLabel(mail.failure_class, mail.error) : null;
  if (reason) facts.push({ label: "Neden", value: reason });
  // The relay's reply, or what the backend's own reason adds to Neden: a suppressed address's evidence ("dsn 5.1.1"), a template's error. A bare code adds nothing.
  if (mail.error?.trim() && !(reason && CODE_CLASSES.has(mail.failure_class ?? ""))) {
    const relay = RELAY_CLASSES.has(mail.failure_class ?? "") || !mail.failure_class;
    facts.push({ label: relay ? "Sunucu yanıtı" : "Ayrıntı", value: mail.error.trim().replace(/^suppressed: /, "") });
  }
  if (mail.last_failure?.trim() && !mail.error?.trim()) facts.push({ label: "Önceki hata", value: mail.last_failure.trim() });
  return facts;
}

/** The failure classes whose error is the relay's own reply; the others carry the backend's reason (an uncertain mail's: no answer came). */
const RELAY_CLASSES: ReadonlySet<string> = new Set(["transient", "permanent"]);

/** The classes whose error is a code Neden already says in words ("suppressed: same_person", "preference: opted_out", "cancelled"). */
const CODE_CLASSES: ReadonlySet<string> = new Set(["preference", "same_person", "reserved", "cancelled"]);

const COUNT = new Intl.NumberFormat("tr-TR");

/** Takip's open line: "2 insan olası · 1 otomatik", an open a click implies, or none seen. */
export function opensText(mail: Pick<RecipientMail, "events">): string {
  const opens = mail.events.filter((event) => event.kind === "open");
  const human = opens.filter((event) => !event.automated_likely).length;
  const automated = opens.length - human;
  // A click is an open the pixel did not see (images off): the tracking counts it as one.
  const inferred = human === 0 && mail.events.some((event) => event.kind === "click" && !event.automated_likely);
  if (inferred) return automated > 0 ? `Tıklamadan çıkarım · ${COUNT.format(automated)} otomatik` : "Tıklamadan çıkarım";
  if (opens.length > 0) return `${COUNT.format(human)} insan olası · ${COUNT.format(automated)} otomatik`;
  return "Görülmedi";
}

/** İçerik: kept until when, masked, deleted, or not kept. */
export function contentText(mail: Pick<RecipientMail, "content" | "content_expires_at">): string {
  const until = mail.content_expires_at ? `, ${formatClubTime(mail.content_expires_at)} tarihinde silinir` : "";
  switch (mail.content) {
    case "available":
      return `Gönderildiği gibi saklanıyor${until}.`;
    case "masked":
      return `Kodlar ve bağlantılar eski sürümde gizlenmişti${until}.`;
    case "expired":
      return "İçerik silindi: saklama süresi doldu.";
    case "not_kept":
      return "İçerik saklanmadı: kod ya da tek kullanımlık bağlantı taşıyan postalar o dönemde saklanmıyordu.";
    default:
      return "İçerik açılamıyor.";
  }
}

/** Whether "Postayı gör" opens anything. */
export function contentOpens(mail: Pick<RecipientMail, "content">): boolean {
  return mail.content === "available" || mail.content === "masked";
}

// ---------------------------------------------------------------------------
// Back to the send

/** The send's address as the reader left it (its filter and page), kept in the tab by the send's page. */
const SEND_VIEW_KEY = "skynotify:send-view";

type ViewStore = Pick<Storage, "getItem" | "setItem">;

function tabStore(): ViewStore | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

/** The send's page keeps where its reader is ("/mail-tasks/show/{id}?status=failed&page=2"), so Posta takibi goes back there. */
export function rememberSendView(href: string, store: ViewStore | null = tabStore()): void {
  try {
    store?.setItem(SEND_VIEW_KEY, href);
  } catch {
    // Storage blocked: the way back is the send's plain address.
  }
}

/** The way back to the send: the view its page kept for this send, else its plain address. */
export function sendViewHref(sendId: string, store: ViewStore | null = tabStore()): string {
  const plain = sendHref(sendId);
  try {
    const kept = store?.getItem(SEND_VIEW_KEY) ?? null;
    if (kept && (kept === plain || kept.startsWith(`${plain}?`))) return kept;
  } catch {
    // Storage blocked.
  }
  return plain;
}

