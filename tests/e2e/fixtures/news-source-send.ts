/**
 * One News send to every member, answered over the mock (`page.route`
 * registered after it wins) as skynotify-backend answers it
 * (docs/gonderim-kaynaklari.md): `GET /mail_tasks/{id}` with its `source` and,
 * as for any send with no list, its first recipient as a single mail's
 * audience; `GET /mail_tasks?source=news:<slug>`, the record's sends; and
 * `POST /news_sends/{id}/resend-missing`, which makes an extra send of the
 * same version, or refuses with `refusal`. Every person here is made up.
 */
import type { Page, Route } from "@playwright/test";
import { E2E_API_URL } from "./env";
import { personOf } from "./session";

export const NEWS_SEND_ID = "b7e10000-0000-4000-8000-000000000021";
export const EXTRA_SEND_ID = "b7e10000-0000-4000-8000-000000000022";
const REF = "news:bahar-kayitlari";
const TITLE = "Bahar kayıtları açıldı";

type Counts = { pending: number; processing: number; sent: number; failed: number };
type SendState = { counts: Counts; cancelled: boolean; paused: boolean; resendOf: string | null; createdAt: string };

export class NewsSourceSend {
  /** What the CMS says of the record now. */
  current: { version: number | null; state: "published" | "not_published" | "unavailable" } = { version: 4, state: "published" };
  audience: { type: "members" | "teams"; teams: string[] } = { type: "members", teams: [] };
  contentAccess = "available";
  /** Failed recipients a retry would put back. */
  retryable = 0;
  /** What resend-missing answers instead of a new send. */
  refusal: { status: number; code: string; params?: Record<string, unknown> } | null = null;
  /** The sends resend-missing was asked for, with the request's body. */
  resends: { id: string; body: string | null }[] = [];
  /** GET /mail_tasks?source= fails. */
  listFails = false;
  readonly sends = new Map<string, SendState>([
    [NEWS_SEND_ID, { counts: { pending: 0, processing: 0, sent: 40, failed: 2 }, cancelled: false, paused: false, resendOf: null, createdAt: "2026-12-02T09:00:00Z" }],
  ]);

  get first(): SendState {
    return this.sends.get(NEWS_SEND_ID)!;
  }

  /** An extra send that already completed the first one. */
  addExtra(counts: Counts = { pending: 3, processing: 0, sent: 0, failed: 0 }) {
    this.sends.set(EXTRA_SEND_ID, { counts, cancelled: false, paused: false, resendOf: NEWS_SEND_ID, createdAt: "2026-12-04T12:00:00Z" });
  }

  async attach(page: Page) {
    const { pathname: root } = new URL(E2E_API_URL);
    const ours = [...[NEWS_SEND_ID, EXTRA_SEND_ID].map((id) => `${root}/mail_tasks/${id}`), `${root}/news_sends/${NEWS_SEND_ID}`];
    await page.route(
      (url) =>
        url.href.startsWith(E2E_API_URL) &&
        (ours.some((path) => url.pathname === path || url.pathname.startsWith(`${path}/`)) || (url.pathname === `${root}/mail_tasks` && url.searchParams.get("source") === REF)),
      (route) => this.handle(route, root),
    );
  }

  private send(id: string, detail: boolean) {
    const { counts, cancelled, paused, resendOf, createdAt } = this.sends.get(id)!;
    const available = this.contentAccess === "available";
    return {
      id,
      created_at: createdAt,
      sent_by: personOf("yk").sub,
      template_id: "7a000000-0000-4000-8000-000000000002",
      template_name: "Kulüp haberi",
      template_key: "club.news",
      mail_list_id: null,
      mail_list_name: null,
      audience: { kind: "single", mail_list_id: null, name: null, source: null, recipient_full_name: "Deneme Bir", recipient_email: "kisi1@example.test" },
      status: counts.pending + counts.processing > 0 ? "sending" : counts.failed > 0 ? "failed" : "sent",
      recipient_counts: { ...counts, undelivered: 0 },
      kind: "bulk",
      tracking: false,
      content_access: this.contentAccess,
      content_expires_at: "2027-03-02T09:00:00Z",
      body_variables: available ? { Title: TITLE } : null,
      paused_at: paused ? "2026-12-02T09:10:00Z" : null,
      paused_reason: paused ? "operator" : null,
      cancelled_at: cancelled ? "2026-12-02T09:30:00Z" : null,
      source: {
        kind: "news",
        ref: REF,
        slug: "bahar-kayitlari",
        version: 3,
        current_version: detail && this.current.state === "published" ? this.current.version : null,
        current_state: detail ? this.current.state : null,
        audience_type: this.audience.type,
        teams: this.audience.teams,
        resend_of: resendOf,
      },
      ...(detail
        ? {
            failures: { transient: this.retryable, permanent: cancelled ? 0 : counts.failed - this.retryable, suppressed: 0, preference: 0, reserved: 0, render: 0, cancelled: cancelled ? counts.failed : 0, uncertain: 0 },
            uncertain: 0,
            retryable: this.retryable,
            retryable_uncertain: 0,
            retry_rounds: 0,
          }
        : {}),
    };
  }

  private async handle(route: Route, root: string) {
    const request = route.request();
    const { pathname } = new URL(request.url());
    const method = request.method();
    const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
      route.fulfill({ status, contentType: "application/json", headers, body: JSON.stringify(body) });
    if (method === "GET" && pathname === `${root}/mail_tasks`) {
      if (this.listFails) return json(500, { code: "internal", message: "x" });
      const ids = [...this.sends.keys()].reverse();
      return json(200, ids.map((id) => this.send(id, false)), { "X-Total-Count": String(ids.length) });
    }
    if (method === "POST" && pathname === `${root}/news_sends/${NEWS_SEND_ID}/resend-missing`) {
      this.resends.push({ id: NEWS_SEND_ID, body: request.postData() });
      if (this.refusal) return json(this.refusal.status, { code: this.refusal.code, message: "x", params: this.refusal.params });
      this.addExtra();
      return json(201, { id: EXTRA_SEND_ID, source: { ref: REF, slug: "bahar-kayitlari", version: 3, kind: "news" }, queued: 3, failed: 0, counts: { members: 45, followers: 0, total: 3, already_received: 40, skipped: {}, resend_of: NEWS_SEND_ID } });
    }
    const [id = "", rest = ""] = pathname.slice(`${root}/mail_tasks/`.length).split("/");
    if (method === "GET" && this.sends.has(id)) {
      if (rest === "") return json(200, this.send(id, true));
      if (rest === "queue") return json(200, [], { "X-Total-Count": "0" });
      if (rest === "events") return json(200, []);
    }
    return route.fallback();
  }
}
