/**
 * The draft of a send as it is written: one write at a time, nothing another
 * tab wrote overwritten unasked, and one send whatever becomes of the answer.
 */
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { createApiClient } from "../api/client";
import { json, scriptedFetch } from "../api/testing";
import { DraftSaver } from "./draft-saver";
import type { DraftContent } from "./drafts";

const AT = "2026-12-23T11:32:00Z";
const content = (subject: string): DraftContent => ({
  template_id: "t",
  mail_list_id: null,
  recipients: [],
  body_variables: { Subject: subject },
  tracking: false,
  purpose: null,
  category: null,
  transactional_statement: null,
  commercial_content_absent: null,
  own_event_statement: null,
  scheduled_at: null,
});
const saved = (revision: number) => json(revision === 1 ? 201 : 200, { revision, updated_at: AT });
const refused = (status: number, code: string, params?: Record<string, unknown>) => json(status, { code, message: "x", params });
const lost = () => {
  throw new TypeError("network");
};
const SENT = json(201, { tasks: [{ id: "s1" }] });

const opened: DraftSaver[] = [];
// None leaves its timer running.
afterEach(() => {
  for (const draft of opened.splice(0)) draft.restart();
});

/** A saver whose changes are written when the test flushes. */
function saver(...answers: Parameters<typeof scriptedFetch>) {
  const { fetch, calls } = scriptedFetch(...answers);
  const api = createApiClient({ baseUrl: "https://api.example.test/v1", fetch, getSession: async () => ({ accessToken: "token" }) });
  const waits: number[] = [];
  const draft = new DraftSaver(api, {
    settleMs: 3_600_000,
    wait: async (ms) => {
      waits.push(ms);
    },
  });
  opened.push(draft);
  const asked = () => calls.map(({ method, url, body, headers }) => ({ method, path: url.split("/v1")[1], body: body ? JSON.parse(body) : null, key: headers.get("Idempotency-Key") }));
  const subjects = () => asked().filter(({ method }) => method === "PUT").map(({ body }) => [body.revision, body.body_variables.Subject]);
  return { draft, asked, subjects, waits };
}

describe("writing the draft", () => {
  it("writes the last change over the revision before it, and nothing that did not change", async () => {
    const { draft, subjects } = saver(saved(1), saved(2));
    draft.change(content("a"));
    draft.change(content("ab"));
    assert.deepEqual(draft.snapshot(), { status: { kind: "idle" }, kept: false });
    await draft.flush();
    assert.deepEqual(draft.snapshot(), { status: { kind: "saved", at: AT }, kept: true });
    draft.change(content("ab"));
    await draft.flush();
    draft.change(content("abc"));
    assert.equal(draft.snapshot().kept, false);
    await draft.flush();
    assert.deepEqual(subjects(), [[0, "ab"], [1, "abc"]]);
  });

  it("writes one at a time: what changed meanwhile goes after the answer", async () => {
    let answer: (response: Response) => void = () => {};
    const first = new Promise<Response>((resolve) => (answer = resolve));
    const { draft, subjects } = saver(() => first, saved(2));
    draft.change(content("a"));
    const writing = draft.flush();
    draft.change(content("b"));
    const again = draft.flush();
    answer(saved(1));
    await Promise.all([writing, again]);
    assert.deepEqual(subjects(), [[0, "a"], [1, "b"]]);
    assert.equal(draft.snapshot().kept, true);
  });

  it("writes one whose answer was lost again as it was, so that its own write is not another tab's", async () => {
    const { draft, subjects } = saver(saved(1), lost, saved(2), saved(3));
    draft.change(content("a"));
    await draft.flush();
    draft.change(content("b"));
    await draft.flush();
    const { status, kept } = draft.snapshot();
    assert.equal(status.kind, "failed");
    assert.equal(kept, false);
    draft.change(content("c"));
    await draft.flush();
    assert.deepEqual(subjects(), [[0, "a"], [1, "b"], [1, "b"], [2, "c"]]);
    assert.equal(draft.snapshot().kept, true);
  });

  it("stops for one changed elsewhere until its author says theirs stays", async () => {
    const { draft, subjects } = saver(saved(1), refused(409, "mail_task_draft.changed", { revision: 4 }), saved(5));
    draft.change(content("a"));
    await draft.flush();
    draft.change(content("b"));
    await draft.flush();
    assert.deepEqual(draft.snapshot(), { status: { kind: "changed", revision: 4 }, kept: false });
    draft.change(content("c"));
    await draft.flush();
    assert.deepEqual(await draft.send(content("c")), { kind: "stopped" });
    assert.equal(subjects().length, 2);
    await draft.overwrite();
    assert.deepEqual(subjects()[2], [4, "c"]);
    assert.equal(draft.snapshot().kept, true);
  });

  for (const [name, answer, status] of [
    ["sent", refused(409, "mail_task_draft.sent", { task_ids: ["s1"] }), { kind: "sent", taskIds: ["s1"] }],
    ["deleted", refused(404, "server.not_found"), { kind: "deleted" }],
  ] as const) {
    it(`keeps what is written as a draft of its own once the first was ${name} elsewhere`, async () => {
      const { draft, asked } = saver(saved(1), answer, saved(1));
      draft.change(content("a"));
      await draft.flush();
      draft.change(content("b"));
      await draft.flush();
      assert.deepEqual(draft.snapshot().status, status);
      await draft.renew();
      const [first, , last] = asked();
      assert.notEqual(first.path, last.path);
      assert.equal(last.body.revision, 0);
      assert.equal(draft.snapshot().kept, true);
    });
  }

  it("asks a server that keeps no drafts once", async () => {
    const { draft, subjects } = saver(refused(404, "server.not_found"));
    draft.change(content("a"));
    await draft.flush();
    draft.change(content("b"));
    await draft.flush();
    assert.equal(draft.snapshot().status.kind, "off");
    assert.deepEqual(await draft.send(content("b")), { kind: "without" });
    assert.equal(await draft.discard(), true);
    assert.equal(subjects().length, 1);
  });

  it("says a person has too many, and does not go on by itself", async () => {
    const { draft, subjects } = saver(refused(409, "mail_task_draft.too_many", { limit: 50 }));
    draft.change(content("a"));
    await draft.flush();
    assert.deepEqual(draft.snapshot().status, { kind: "failed", reason: "En çok 50 taslak saklanır. Birini sil.", full: true });
    assert.equal(subjects().length, 1);
  });

  it("keeps nothing of a form emptied before the first write", async () => {
    const { draft, asked } = saver();
    draft.change(content("a"));
    draft.change(null);
    await draft.flush();
    assert.deepEqual(asked(), []);
  });
});

describe("sending the draft", () => {
  it("writes the send as confirmed, then sends that revision; nothing is written after", async () => {
    const { draft, asked } = saver(saved(1), saved(2), SENT.clone());
    draft.change(content("a"));
    await draft.flush();
    assert.deepEqual(await draft.send(content("b")), { kind: "sent", tasks: [{ id: "s1" }] });
    draft.change(content("c"));
    await draft.flush();
    const [, write, send, ...rest] = asked();
    assert.equal(write.body.revision, 1);
    assert.equal(send.path, `${write.path}/send`);
    assert.deepEqual(send.body, { revision: 2 });
    assert.match(send.key ?? "", /^[0-9a-f-]{36}$/);
    assert.deepEqual(rest, []);
  });

  it("sends one whose answer was lost again under the same key, and a changed one under another", async () => {
    const { draft, asked } = saver(saved(1), lost, refused(503, "server.service_unavailable"), saved(2), SENT.clone());
    assert.equal((await draft.send(content("a"))).kind, "failed");
    assert.equal((await draft.send(content("a"))).kind, "failed");
    assert.equal((await draft.send(content("b"))).kind, "sent");
    const [first, second, third] = asked().filter(({ method }) => method === "POST");
    assert.equal(first.key, second.key);
    assert.notEqual(second.key, third.key);
  });

  it("sends nothing when the draft does not reach the server", async () => {
    const { draft, asked } = saver(lost);
    assert.equal((await draft.send(content("a"))).kind, "unsaved");
    assert.deepEqual(asked().map(({ method }) => method), ["PUT"]);
  });

  it("goes without one the server will not take", async () => {
    const { draft } = saver(refused(413, "mail_task_draft.too_large"));
    assert.deepEqual(await draft.send(content("a")), { kind: "without" });
  });

  it("says one sent elsewhere meanwhile, and sends nothing", async () => {
    const { draft } = saver(saved(1), refused(409, "mail_task_draft.sent", { task_ids: ["s9"] }));
    assert.deepEqual(await draft.send(content("a")), { kind: "stopped" });
    assert.deepEqual(draft.snapshot().status, { kind: "sent", taskIds: ["s9"] });
  });
});

describe("a draft whose content went another way", () => {
  it("is deleted, a failed try made again, and not written again", async () => {
    const { draft, asked, waits } = saver(saved(1), refused(500, "server.internal_server_error"), lost, new Response(null, { status: 204 }));
    draft.change(content("a"));
    await draft.flush();
    draft.hold();
    draft.change(content("b"));
    await draft.flush();
    assert.equal(await draft.discard(), true);
    draft.release();
    await draft.flush();
    assert.deepEqual(asked().map(({ method }) => method), ["PUT", "DELETE", "DELETE", "DELETE"]);
    assert.deepEqual(waits, [1000, 3000]);
  });

  it("says when it may still be there", async () => {
    const { draft } = saver(saved(1), lost, lost, lost);
    draft.change(content("a"));
    await draft.flush();
    assert.equal(await draft.discard(), false);
  });

  it("is left alone when another tab wrote it since", async () => {
    const { draft, asked } = saver(saved(1), refused(409, "mail_task_draft.changed", { revision: 2 }));
    draft.change(content("a"));
    await draft.flush();
    draft.change(content("b"));
    await draft.flush();
    assert.equal(await draft.discard(), true);
    assert.equal(asked().some(({ method }) => method === "DELETE"), false);
  });
});
