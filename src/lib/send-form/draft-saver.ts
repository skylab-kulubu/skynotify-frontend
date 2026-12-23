/**
 * Keeps the send being written as a draft on the server (drafts.ts): a moment
 * after the last change, one write at a time, each over the revision the one
 * before it left. Nothing another tab wrote is overwritten without being
 * asked: once the draft was changed, sent or deleted elsewhere the saver
 * stops, until its author says which stays.
 *
 * It also sends the draft. A draft is sent once: whatever becomes of the
 * answer, asking again gives the first answer and mails nobody twice. What
 * goes without it (for approval, or as a send of its own) goes only once the
 * draft is written again: the server takes no write of one that was sent, and
 * after one it takes no send of the revision before, still on its way or not.
 */
import type { ApiClient } from "../api/client";
import { asApiError, type ApiError } from "../api/errors";
import { unanswered } from "../send-schedule";
import { deleteDraft, keepsNoDrafts, saveDraft, sendDraft, storedContent, type DraftContent, type StoredDraft } from "./drafts";
import type { CreatedSend } from "./send";

export type DraftStatus =
  /** Nothing is kept yet. */
  | Readonly<{ kind: "idle" }>
  | Readonly<{ kind: "saving" }>
  | Readonly<{ kind: "saved"; at: string }>
  /** Not kept, and why; `full`: the person has as many drafts as they may. */
  | Readonly<{ kind: "failed"; reason: string; full: boolean }>
  /** Written, sent or deleted elsewhere: nothing is written until its author chooses. */
  | Readonly<{ kind: "changed"; revision: number | null }>
  | Readonly<{ kind: "sent"; taskIds: readonly string[] }>
  | Readonly<{ kind: "deleted" }>
  /** The server keeps no drafts, or none of this person's. */
  | Readonly<{ kind: "off" }>;

/** `kept`: the server has all that was given to keep. */
export type DraftState = Readonly<{ status: DraftStatus; kept: boolean }>;

/** Whether what is on the form may go without the draft. */
export type DraftStanding =
  /** Nothing was sent, and the draft is this one's still, or there is none. */
  | Readonly<{ kind: "without" }>
  /** Changed, sent or deleted elsewhere: nothing was sent now; `status` says which. */
  | Readonly<{ kind: "stopped" }>
  /** Nothing was sent: the draft did not reach the server. */
  | Readonly<{ kind: "unsaved"; error: ApiError }>;

/** What came of sending through the draft; `without`: the draft could not be written, for a reason of its own. */
export type DraftSending =
  | Readonly<{ kind: "sent"; tasks: readonly CreatedSend[] }>
  | DraftStanding
  /** The server refused the send, or its answer was lost (unanswered): asked again, it goes once. */
  | Readonly<{ kind: "failed"; error: ApiError }>;

type Written = "ok" | "refused" | "lost" | "stopped";

/** How long after the last change a draft is written, and how long after a failed write it is tried again. */
const SETTLE_MS = 1500;
const AGAIN_MS = 20_000;
const DELETE_WAITS_MS = [0, 1000, 3000];

const stops = ({ kind }: DraftStatus) => kind === "changed" || kind === "sent" || kind === "deleted";

export class DraftSaver {
  private readonly api: ApiClient;
  private readonly settleMs: number;
  private readonly wait: (ms: number) => Promise<void>;
  private readonly listeners = new Set<() => void>();
  private state: DraftState;
  private id: string;
  private revision: number;
  /** What the server is known to hold, as text. */
  private saved: string | null = null;
  /** The next write goes even if it says what was saved: another tab has written over it. */
  private forced = false;
  /** The form as it is now; null until something is to be kept. */
  private latest: DraftContent | null = null;
  /** A write whose answer was lost: it is written again as it was before anything else, so that one that did arrive is not taken for another tab's. */
  private doubtful: DraftContent | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running: Promise<unknown> | null = null;
  /** A send or a request for approval is on its way: changes wait. */
  private held = false;
  /** Sent, or no longer wanted: nothing more is written. */
  private done = false;
  private key: { revision: number; value: string } | null = null;

  constructor(
    api: ApiClient,
    {
      opened = null,
      settleMs = SETTLE_MS,
      wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    }: { opened?: StoredDraft | null; settleMs?: number; wait?: (ms: number) => Promise<void> } = {},
  ) {
    this.api = api;
    this.settleMs = settleMs;
    this.wait = wait;
    this.id = opened?.id ?? crypto.randomUUID();
    this.revision = opened?.revision ?? 0;
    this.saved = opened ? JSON.stringify(storedContent(opened)) : null;
    this.state = { status: opened ? { kind: "saved", at: opened.updated_at } : { kind: "idle" }, kept: opened !== null };
  }

  get draftId(): string {
    return this.id;
  }

  /** Whether the server has the draft, or may: a first write whose answer was lost. */
  get exists(): boolean {
    return this.revision > 0 || this.doubtful !== null;
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  readonly snapshot = (): DraftState => this.state;

  private show(status: DraftStatus = this.state.status) {
    this.state = { status, kept: status.kind === "saved" && !this.dirty && this.doubtful === null };
    for (const listener of [...this.listeners]) listener();
  }

  private get dirty(): boolean {
    return this.latest !== null && (this.forced || JSON.stringify(this.latest) !== this.saved);
  }

  private get stopped(): boolean {
    return this.done || this.state.status.kind === "off" || stops(this.state.status);
  }

  /** The form changed: it is written once it has been still for a moment. Null: it holds nothing to keep. */
  change(content: DraftContent | null): void {
    this.latest = content;
    if (this.stopped) return;
    if (this.dirty) this.later(this.settleMs);
    else this.cancel();
    this.show();
  }

  private later(ms: number) {
    this.cancel();
    if (this.held) return;
    this.timer = setTimeout(() => void this.flush(), ms);
  }

  private cancel() {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  /** Writes what is not yet written, now. */
  async flush(): Promise<void> {
    this.cancel();
    await this.alone(async () => {
      while (!this.held && !this.stopped && (this.doubtful || this.dirty)) {
        if ((await this.write(this.doubtful ?? this.latest!)) !== "ok") break;
      }
    });
  }

  /** One write at a time: the next waits for the one on its way. */
  private async alone<T>(run: () => Promise<T>): Promise<T> {
    while (this.running) await this.running;
    const running = run();
    this.running = running.then(
      () => undefined,
      () => undefined,
    );
    try {
      return await running;
    } finally {
      this.running = null;
    }
  }

  private async write(content: DraftContent): Promise<Written> {
    this.show({ kind: "saving" });
    try {
      const row = await saveDraft(this.api, this.id, content, this.revision);
      this.revision = row.revision;
      this.saved = JSON.stringify(content);
      this.forced = false;
      this.doubtful = null;
      this.show({ kind: "saved", at: row.updated_at });
      return "ok";
    } catch (failure) {
      return this.refused(asApiError(failure), content);
    }
  }

  private refused(error: ApiError, content: DraftContent): Written {
    if (this.stoppedBy(error)) return "stopped";
    if (this.revision === 0 && (keepsNoDrafts(error.status) || error.status === 403)) {
      this.doubtful = null;
      this.show({ kind: "off" });
      return "refused";
    }
    const lost = unanswered(error) !== null;
    if (lost) this.doubtful = content;
    this.lastError = error;
    this.show({ kind: "failed", reason: error.message, full: error.code === "mail_task_draft.too_many" });
    if (!lost && error.status !== 429 && error.status !== 401) {
      this.doubtful = null;
      return "refused";
    }
    // Signed out, every try would be refused; the next change tries again.
    if (error.status !== 401) this.later(AGAIN_MS);
    return "lost";
  }

  private lastError: ApiError | null = null;

  /** Whether the draft was changed, sent or deleted elsewhere; said so. */
  private stoppedBy(error: ApiError): boolean {
    const { code, params, status } = error;
    if (code === "mail_task_draft.changed") this.stop({ kind: "changed", revision: typeof params?.revision === "number" ? params.revision : null });
    else if (code === "mail_task_draft.sent") this.stop({ kind: "sent", taskIds: Array.isArray(params?.task_ids) ? params.task_ids.map(String) : [] });
    else if (status === 404 && this.revision > 0) this.stop({ kind: "deleted" });
    else return false;
    return true;
  }

  private stop(status: DraftStatus) {
    this.cancel();
    this.doubtful = null;
    this.show(status);
  }

  /** The draft changed elsewhere, and its author keeps this one. */
  async overwrite(): Promise<void> {
    const { status } = this.state;
    if (status.kind !== "changed" || status.revision === null) return;
    this.revision = status.revision;
    this.forced = true;
    this.show({ kind: "saving" });
    await this.flush();
  }

  /** Sent or deleted elsewhere: what is on the screen becomes a draft of its own. */
  async renew(): Promise<void> {
    this.begin();
    await this.flush();
  }

  /** The form starts over: what is written next is a new draft. */
  restart(): void {
    this.latest = null;
    this.begin();
  }

  private begin() {
    this.cancel();
    this.id = crypto.randomUUID();
    this.revision = 0;
    this.saved = null;
    this.forced = false;
    this.doubtful = null;
    this.key = null;
    this.done = false;
    this.held = false;
    this.show({ kind: "idle" });
  }

  /** Holds the writes while the form is submitted for approval. */
  hold(): void {
    this.held = true;
    this.cancel();
  }

  release(): void {
    this.held = false;
    if (!this.stopped && this.dirty) this.later(this.settleMs);
  }

  /**
   * Before what is on the form goes without the draft: it is written once
   * more over the revision last read, so that one changed, sent, submitted or
   * deleted elsewhere is found first. Changes wait until `release`.
   */
  async check(content: DraftContent): Promise<DraftStanding> {
    if (this.state.status.kind === "off") return { kind: "without" };
    if (this.stopped) return { kind: "stopped" };
    this.hold();
    return this.alone(async () => {
      if (!this.exists) return { kind: "without" };
      this.latest = content;
      for (const next of [this.doubtful, content]) {
        const left = next && (await this.unwritten(next));
        if (left) return left;
      }
      return { kind: "without" };
    });
  }

  /** Writes `content`; null once it is, else where the draft stands without it. */
  private async unwritten(content: DraftContent): Promise<DraftStanding | null> {
    const written = await this.write(content);
    if (written === "ok") return null;
    if (written === "stopped") return { kind: "stopped" };
    if (written === "lost") return { kind: "unsaved", error: this.lastError! };
    if (this.revision === 0 || this.saved === null) return { kind: "without" };
    // The content was refused before the server looked at the draft: what it holds, written again as it is, tells whether it still does.
    const { status } = this.state;
    const again = await this.write(JSON.parse(this.saved) as DraftContent);
    if (again === "stopped") return { kind: "stopped" };
    if (again !== "ok") return { kind: "unsaved", error: this.lastError! };
    this.show(status);
    return { kind: "without" };
  }

  /** Writes `content`, the send as it was confirmed, and sends it. */
  async send(content: DraftContent): Promise<DraftSending> {
    if (this.state.status.kind === "off") return { kind: "without" };
    if (this.stopped) return { kind: "stopped" };
    this.hold();
    try {
      return await this.alone(() => this.writeAndSend(content));
    } finally {
      this.release();
    }
  }

  private async writeAndSend(content: DraftContent): Promise<DraftSending> {
    this.latest = content;
    for (const next of [this.doubtful, content]) {
      if (!next || (JSON.stringify(next) === this.saved && this.revision > 0 && !this.forced)) continue;
      const left = await this.unwritten(next);
      if (left) return left;
    }
    // A key of its own for each revision: a repeat of the same send has the same one.
    if (this.key?.revision !== this.revision) this.key = { revision: this.revision, value: crypto.randomUUID() };
    try {
      const tasks = await sendDraft(this.api, this.id, this.revision, this.key.value);
      this.done = true;
      this.show({ kind: "idle" });
      return { kind: "sent", tasks };
    } catch (failure) {
      const error = asApiError(failure);
      return this.stoppedBy(error) ? { kind: "stopped" } : { kind: "failed", error };
    }
  }

  /**
   * What it held went without it (for approval, or as a send of its own): the
   * draft is deleted, a failed try made again. False when it may still be
   * there. One written elsewhere since stays: it is not what went.
   */
  async discard(): Promise<boolean> {
    this.done = true;
    this.cancel();
    while (this.running) await this.running;
    if (stops(this.state.status) || !this.exists) return true;
    // The form may start over meanwhile, with a draft of its own.
    const { id } = this;
    for (const ms of DELETE_WAITS_MS) {
      if (ms > 0) await this.wait(ms);
      try {
        await deleteDraft(this.api, id);
        return true;
      } catch (failure) {
        if (unanswered(asApiError(failure)) === null && asApiError(failure).status !== 429) return false;
      }
    }
    return false;
  }
}
