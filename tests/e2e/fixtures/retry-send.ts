/**
 * One list send with failed recipients, answered over the mock (`page.route`
 * registered after it wins), as skynotify-backend motor 04/05 answer them
 * (docs/delivery-failures.md): `GET /mail_tasks/{id}` with `failures`,
 * `uncertain`, `retryable` and `retry_rounds`; its queue with each row's
 * `failure_class`, `last_failure` and `manual_retries`; its events; and
 * `POST /mail_tasks/{id}/retry-failed`, which puts the transient rows (and
 * with `include_uncertain` the uncertain one) back to pending, as the
 * backend does: one round, `manual_retries + 1`, the error kept in
 * `last_failure`; past its window (`windowPassed`) nothing goes back and the
 * retry is refused. `retryable_uncertain` (#166) unless a test turns it off.
 * With `waiting()` some rows still wait to go out, and `POST …/pause`,
 * `…/resume` and `…/cancel` answer as the task controls do (each records
 * its name in `controls`). With `comesBack()` a sent row's mail is refused
 * later. Every person here is made up.
 */
import type { Page, Route } from "@playwright/test";
import { E2E_API_URL } from "./env";
import { accessToken, personOf } from "./session";

export const RETRY_SEND_ID = "b7e10000-0000-4000-8000-000000000011";

type Row = {
  id: string;
  recipient_full_name: string;
  recipient_email: string;
  status: "pending" | "sent" | "failed";
  error: string | null;
  failure_class: string | null;
  last_failure: string | null;
  manual_retries: number;
  attempts: number;
  /** Sent, then refused by the recipient's server: why (`undelivered_reason`). */
  returned?: string;
};

/** Never tried, on purpose: the queue's `status=skipped`; its `failed` holds them too, its `not_reached` does not. */
const SKIPPED = ["suppressed", "preference", "reserved", "cancelled"];

const CLASSES = ["transient", "permanent", "suppressed", "preference", "reserved", "render", "cancelled", "uncertain"] as const;

function row(index: number, name: string, status: Row["status"], failure: string | null = null, error: string | null = null, manualRetries = 0): Row {
  return {
    id: `${RETRY_SEND_ID}-${index}`,
    recipient_full_name: name,
    recipient_email: `kisi${index + 1}@example.test`,
    status,
    error,
    failure_class: failure,
    last_failure: null,
    manual_retries: manualRetries,
    attempts: status === "failed" ? 5 : 1,
  };
}

export class RetrySend {
  rows: Row[] = [
    row(0, "Deneme Bir", "sent"),
    row(1, "Deneme İki", "sent"),
    row(2, "Deneme Üç", "sent"),
    row(3, "Deneme Dört", "sent"),
    row(4, "Deneme Beş", "failed", "transient", "smtp_deferred: 451 4.3.0 try again later"),
    row(5, "Deneme Altı", "failed", "transient", "dial failed: i/o timeout", 1),
    row(6, "Deneme Yedi", "failed", "transient", "send failed: connection reset", 3),
    row(7, "Deneme Sekiz", "failed", "permanent", "smtp_rejected: 550 5.1.1 user unknown"),
    row(8, "Deneme Dokuz", "failed", "suppressed", "suppressed: bounce"),
    row(9, "Deneme On", "failed", "uncertain", "uncertain: lease_expired"),
  ];
  rounds = 0;
  paused = false;
  events: unknown[] = [
    { kind: "created", at: "2026-12-02T09:00:00Z", actor: { kind: "person", sub: personOf("sender").sub, name: "DENEME OPERATÖR", deleted: false } },
    { kind: "queued", at: "2026-12-02T09:00:01Z", actor: null, counts: { recipients: 10 } },
    { kind: "finished", at: "2026-12-02T09:20:00Z", actor: null, counts: { sent: 4, failed: 6 } },
  ];
  /** Queued more than 7 days ago: nothing goes back and a retry is refused (`retry_window_passed`). */
  windowPassed = false;
  /** Says `retryable_uncertain` (skynotify-backend #166); false is a backend before it. */
  saysRetryableUncertain = true;
  /** Each retry's body. */
  retries: unknown[] = [];
  /** Who the send is recorded as sent by. */
  sentBy = personOf("sender").sub;
  cancelled = false;
  /** Whether the viewer may open its content (`content_access`); absent unless a test says. */
  contentAccess: string | undefined = undefined;
  /** Each pause, resume and cancel, in order. */
  controls: string[] = [];

  /** Three of the sent rows still wait to go out: the send is sending, and may be paused or cancelled. */
  waiting() {
    for (const item of this.rows.slice(1, 4)) {
      item.status = "pending";
      item.attempts = 0;
    }
  }

  /** The mail of the row at `index` went out and was refused later, for `reason`. */
  comesBack(index: number, reason: string) {
    this.rows[index].returned = reason;
  }

  async attach(page: Page) {
    await page.route(`${E2E_API_URL}/mail_tasks/${RETRY_SEND_ID}**`, (route) => this.handle(route));
  }

  private retryable(row: Row) {
    return !this.windowPassed && row.status === "failed" && row.failure_class === "transient" && row.manual_retries < 3;
  }

  private uncertainBack(row: Row) {
    return !this.windowPassed && row.status === "failed" && row.failure_class === "uncertain" && row.manual_retries < 3;
  }

  /** Only the uncertain row is left to retry: the temporary failures have used their retries. */
  onlyUncertain() {
    for (const item of this.rows) if (item.failure_class === "transient") item.manual_retries = 3;
  }

  private failures() {
    const counts = Object.fromEntries(CLASSES.map((name) => [name, 0])) as Record<(typeof CLASSES)[number], number>;
    for (const item of this.rows) if (item.status === "failed" && item.failure_class) counts[item.failure_class as (typeof CLASSES)[number]] += 1;
    return counts;
  }

  send() {
    const count = (status: Row["status"]) => this.rows.filter((item) => item.status === status).length;
    const failures = this.failures();
    const returned = this.rows.filter((item) => item.returned).length;
    return {
      id: RETRY_SEND_ID,
      created_at: "2026-12-02T09:00:00Z",
      sent_by: this.sentBy,
      template_id: "7a000000-0000-4000-8000-000000000001",
      template_name: "Aralık bülteni",
      template_key: null,
      mail_list_id: "1f000000-0000-4000-8000-000000000001",
      mail_list_name: "GECEKODU üyeleri",
      audience: { kind: "mailing_list", mail_list_id: "1f000000-0000-4000-8000-000000000001", name: "GECEKODU üyeleri", source: "internal", recipient_full_name: null, recipient_email: null },
      status: count("failed") > 0 ? "failed" : count("pending") > 0 ? "sending" : "sent",
      recipient_counts: { pending: count("pending"), processing: 0, sent: count("sent"), failed: count("failed"), skipped: this.withStatus("skipped").length, suppressed: failures.suppressed, ...(returned > 0 ? { undelivered: returned, refused: 0 } : {}), ...(this.cancelled ? { cancelled: failures.cancelled } : {}) },
      kind: "bulk",
      tracking: false,
      ...(this.contentAccess ? { content_access: this.contentAccess } : {}),
      paused_at: this.paused ? "2026-12-02T09:10:00Z" : null,
      paused_reason: this.paused ? "operator" : null,
      cancelled_at: this.cancelled ? "2026-12-02T09:30:00Z" : null,
      failures,
      uncertain: failures.uncertain,
      retryable: this.rows.filter((item) => this.retryable(item)).length,
      ...(this.saysRetryableUncertain ? { retryable_uncertain: this.rows.filter((item) => this.uncertainBack(item)).length } : {}),
      retry_rounds: this.rounds,
    };
  }

  private withStatus(status: string | null) {
    if (status === "skipped" || status === "not_reached") {
      return this.rows.filter(
        (item) => (status === "not_reached" && item.returned) || (item.status === "failed" && SKIPPED.includes(item.failure_class ?? "") === (status === "skipped")),
      );
    }
    return status ? this.rows.filter((item) => item.status === status) : this.rows;
  }

  private queue(search: URLSearchParams) {
    const status = search.get("status");
    const rows = this.withStatus(status);
    const start = Number(search.get("_start") ?? 0);
    const end = Number(search.get("_end") ?? 25);
    return rows.slice(start, end).map((item) => ({
      id: item.id,
      recipient_full_name: item.recipient_full_name,
      recipient_email: item.recipient_email,
      status: { mail_queue_status: item.status, valid: true },
      error: item.error,
      attempts: item.status === "pending" ? 0 : item.attempts,
      next_attempt_at: item.status === "pending" ? (this.paused ? "2999-01-01T00:00:00Z" : "2026-12-02T10:00:00Z") : null,
      created_at: "2026-12-02T09:00:00Z",
      failure_class: item.status === "failed" ? item.failure_class : null,
      last_failure: item.last_failure,
      manual_retries: item.manual_retries,
      undelivered: Boolean(item.returned),
      undelivered_reason: item.returned ?? null,
    }));
  }

  private retry(body: { include_uncertain?: boolean } | null, authorization: string | undefined) {
    const withUncertain = body?.include_uncertain === true;
    if (withUncertain && authorization !== `Bearer ${accessToken("approver")}`) {
      return { status: 403, body: { code: "mail_task.retry_uncertain_forbidden", message: "x" } };
    }
    if (this.windowPassed) return { status: 409, body: { code: "mail_task.retry_window_passed", message: "x" } };
    const back = this.rows.filter((item) => this.retryable(item) || (withUncertain && this.uncertainBack(item)));
    const left: Record<string, number> = { permanent: 0, suppressed: 0, preference: 0, reserved: 0, render: 0, cancelled: 0, uncertain: 0, content_gone: 0, attachment_gone: 0, exhausted: 0 };
    for (const item of this.rows) {
      if (item.status !== "failed" || back.includes(item)) continue;
      if (item.failure_class === "transient") left.exhausted += 1;
      else if (item.failure_class) left[item.failure_class] += 1;
    }
    if (back.length === 0) return { status: 409, body: { code: "mail_task.nothing_to_retry", message: "x", params: { left } } };
    for (const item of back) {
      item.status = "pending";
      item.last_failure = item.error;
      item.error = null;
      item.failure_class = null;
      item.manual_retries += 1;
    }
    this.rounds += 1;
    this.events.push({
      kind: "retry_requested",
      at: "2026-12-02T10:00:00Z",
      actor: { kind: "person", sub: personOf("approver").sub, name: "Zeynep Arslan", deleted: false },
      reason: withUncertain ? "with_uncertain" : null,
      counts: { requeued: back.length },
    });
    return { status: 200, body: { requeued: back.length, left, round: this.rounds, paused: this.paused } };
  }

  private async handle(route: Route) {
    const request = route.request();
    const url = new URL(request.url());
    const rest = url.pathname.slice(new URL(E2E_API_URL).pathname.length + `/mail_tasks/${RETRY_SEND_ID}`.length);
    const method = request.method();
    const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
      route.fulfill({ status, contentType: "application/json", headers, body: JSON.stringify(body) });
    if (method === "GET" && rest === "") return json(200, this.send());
    if (method === "GET" && rest === "/queue") {
      const status = url.searchParams.get("status");
      const total = this.withStatus(status).length;
      return json(200, this.queue(url.searchParams), { "X-Total-Count": String(total) });
    }
    if (method === "GET" && rest === "/events") return json(200, this.events);
    if (method === "POST" && (rest === "/pause" || rest === "/resume" || rest === "/cancel")) {
      const control = rest.slice(1);
      this.controls.push(control);
      if (control === "pause") this.paused = true;
      if (control === "resume") this.paused = false;
      if (control === "cancel") {
        this.cancelled = true;
        for (const item of this.rows) {
          if (item.status !== "pending") continue;
          item.status = "failed";
          item.failure_class = "cancelled";
        }
      }
      return json(200, this.send());
    }
    if (method === "POST" && rest === "/retry-failed") {
      let body: { include_uncertain?: boolean } | null = null;
      try {
        body = request.postDataJSON();
      } catch {
        body = null;
      }
      this.retries.push(body);
      const answer = this.retry(body, request.headers().authorization);
      return json(answer.status, answer.body);
    }
    return route.fallback();
  }
}
