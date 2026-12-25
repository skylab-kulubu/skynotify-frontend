/**
 * The draft of a send as it is written: one write at a time, nothing another
 * tab wrote overwritten unasked, and one send whatever becomes of the answer.
 */
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { createApiClient } from "../api/client";
import { json, scriptedFetch } from "../api/testing";
import { DraftSaver } from "./draft-saver";
import type { DraftContent, StoredDraft } from "./drafts";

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
  channels: null,
  inbox: null,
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
type Answers = Parameters<typeof scriptedFetch>;
function saver(...given: Answers | [{ opened: StoredDraft }, ...Answers]) {
  const [first] = given;
  const stored = first && "opened" in first ? first.opened : null;
  const answers = (stored ? given.slice(1) : given) as Answers;
  const { fetch, calls } = scriptedFetch(...answers);
  const api = createApiClient({ baseUrl: "https://api.example.test/v1", fetch, getSession: async () => ({ accessToken: "token" }) });
  const waits: number[] = [];
  const draft = new DraftSaver(api, {
    opened: stored,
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

  it("does not go without a draft whose send may have gone: what it held is written again first", async () => {
    // The send went, its answer lost; what is on the form now, no draft takes.
    const went = saver(saved(1), lost, refused(413, "mail_task_draft.too_large"), refused(409, "mail_task_draft.sent", { task_ids: ["s1"] }));
    assert.equal((await went.draft.send(content("a"))).kind, "failed");
    assert.deepEqual(await went.draft.send(content("b")), { kind: "stopped" });
    assert.deepEqual(went.subjects(), [[0, "a"], [1, "b"], [1, "a"]]);
    assert.deepEqual(went.draft.snapshot().status, { kind: "sent", taskIds: ["s1"] });

    // It did not: written again, the draft takes no send of the revision before.
    const not = saver(saved(1), lost, refused(413, "mail_task_draft.too_large"), saved(2));
    await not.draft.send(content("a"));
    assert.deepEqual(await not.draft.send(content("b")), { kind: "without" });
    const { status, kept } = not.draft.snapshot();
    assert.deepEqual([status.kind, kept], ["failed", false]);

    // Nor is it known: nothing goes.
    const unknown = saver(saved(1), lost, refused(413, "mail_task_draft.too_large"), lost);
    await unknown.draft.send(content("a"));
    assert.equal((await unknown.draft.send(content("b"))).kind, "unsaved");
  });

  it("says one sent elsewhere meanwhile, and sends nothing", async () => {
    const { draft } = saver(saved(1), refused(409, "mail_task_draft.sent", { task_ids: ["s9"] }));
    assert.deepEqual(await draft.send(content("a")), { kind: "stopped" });
    assert.deepEqual(draft.snapshot().status, { kind: "sent", taskIds: ["s9"] });
  });
});

describe("a draft whose content is to go another way", () => {
  const stored = { ...content("a"), id: "d", template_name: null, mail_list_name: null, recipient_count: 0, revision: 3, updated_at: AT };

  it("is written over the revision read first, though nothing changed, and holds what changes after", async () => {
    const { draft, subjects } = saver({ opened: stored }, saved(4));
    assert.deepEqual(await draft.check(content("a")), { kind: "without" });
    draft.change(content("b"));
    await draft.flush();
    assert.deepEqual(subjects(), [[3, "a"]]);
  });

  for (const [name, answer, status] of [
    ["changed", refused(409, "mail_task_draft.changed", { revision: 4 }), { kind: "changed", revision: 4 }],
    ["sent", refused(409, "mail_task_draft.sent", { task_ids: ["s1"] }), { kind: "sent", taskIds: ["s1"] }],
    ["submitted or deleted", refused(404, "server.not_found"), { kind: "deleted" }],
  ] as const) {
    it(`does not go once it was ${name} elsewhere`, async () => {
      const { draft } = saver({ opened: stored }, answer);
      assert.deepEqual(await draft.check(content("a")), { kind: "stopped" });
      assert.deepEqual(draft.snapshot().status, status);
      assert.deepEqual(await draft.check(content("a")), { kind: "stopped" });
    });
  }

  it("does not go while the server is not reached, and goes where no draft is kept", async () => {
    const unreached = saver({ opened: stored }, lost);
    assert.equal((await unreached.draft.check(content("a"))).kind, "unsaved");
    const none = saver();
    assert.deepEqual(await none.draft.check(content("a")), { kind: "without" });
    assert.deepEqual(none.asked(), []);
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
