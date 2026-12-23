/**
 * Scheduling a send. What was asked for later is never sent now: whatever the
 * server answers, no request goes to a route that sends at once.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ApiError } from "../api/errors";
import { TEST_BASE_URL, json, scriptedClient } from "../api/testing";
import { accessOf } from "../roles";
import { SCHEDULE_FAILED_KEY, scheduleFailure, scheduleOffered, scheduleToList, scheduleToPeople } from "./schedule";
import { missingPart, type SingleSendRequest } from "./send";

const AT = "2026-12-24T10:00:00+03:00";
const CAN_SEE = { canSeeSends: true };
const LIST = `${TEST_BASE_URL}/mail_tasks/scheduled/list`;
const SINGLE = `${TEST_BASE_URL}/mail_tasks/scheduled/single`;

const refusal = (status: number, code: string, params?: Record<string, unknown>) => json(status, { code, message: "x", ...(params ? { params } : {}) });
const person = (email: string): SingleSendRequest => ({ template_id: "t", recipient_email: email, recipient_full_name: "", body_variables: {} });
const body = (call: { body: string | null }) => JSON.parse(call.body ?? "null");

describe("Zamanla", () => {
  const WRITER = accessOf(["skynotify:access", "skynotify:mails:read", "skynotify:mails:write"]).can;
  const DIRECT_ONLY = accessOf(["skynotify:access", "skynotify:mails:read", "skynotify:mails:send"]).can;
  const offered = (rest: Partial<Parameters<typeof scheduleOffered>[0]> = {}) =>
    scheduleOffered({ can: WRITER, direct: true, audience: "list", serverSchedules: true, templates: [{ key: "club.news" }, { key: SCHEDULE_FAILED_KEY }], ...rest });

  it("is offered for a list or people one may send to at once, to who may write sends", () => {
    assert.equal(offered(), true);
    assert.equal(offered({ audience: "people" }), true);
    assert.equal(offered({ can: DIRECT_ONLY, audience: "people" }), false);
  });

  it("is not offered for what goes for approval, a Forms source or Teams", () => {
    assert.equal(offered({ direct: false }), false);
    assert.equal(offered({ audience: "form" }), false);
    assert.equal(offered({ audience: "team" }), false);
    assert.equal(offered({ audience: "people", legacyForms: true }), false);
  });

  it("waits for a server that can schedule and for the template that says a send did not go out", () => {
    assert.equal(offered({ serverSchedules: false }), false);
    assert.equal(offered({ templates: [{ key: "club.news" }] }), false);
    // Not known to one who may not read the summary: an older server answers 404, and nothing goes.
    assert.equal(offered({ serverSchedules: null }), true);
  });
});

describe("scheduling to a list", () => {
  it("asks for the list's schedule with the time", async () => {
    const { api, calls } = scriptedClient(json(201, { id: "s", status: "scheduled", scheduled_at: AT, tracking: true }));
    assert.deepEqual(await scheduleToList(api, { template_id: "t", mail_list_id: "l", body_variables: { A: "1" }, tracking: true }, AT), { id: "s", tracking: true });
    assert.equal(calls[0].url, LIST);
    assert.deepEqual(body(calls[0]), { template_id: "t", mail_list_id: "l", body_variables: { A: "1" }, tracking: true, scheduled_at: AT });
  });

  for (const [name, answer] of [
    ["an older server's 404", refusal(404, "server.not_found")],
    ["schedule.wrong_endpoint", refusal(422, "schedule.wrong_endpoint", { endpoint: "/v1/mail_tasks" })],
    ["a server error", refusal(500, "server.internal_server_error")],
    ["schedule.not_supported", refusal(409, "schedule.not_supported")],
  ] as const) {
    it(`asks nothing more after ${name}`, async () => {
      const { api, calls } = scriptedClient(answer);
      await assert.rejects(scheduleToList(api, { template_id: "t", mail_list_id: "l", body_variables: {} }, AT));
      assert.deepEqual(calls.map((call) => call.url), [LIST]);
    });
  }
});

describe("scheduling to people", () => {
  it("asks for one schedule a person, going on past a refused address, and keeps when each goes", async () => {
    const { api, calls } = scriptedClient(
      refusal(400, "validation.error", { errors: [{ field: "recipient_email" }] }),
      json(201, { id: "2" }),
      refusal(503, "server.unavailable"),
    );
    const { outcomes, refused } = await scheduleToPeople(api, [person("a@x"), person("b@x"), person("c@x")], AT, CAN_SEE);
    assert.equal(refused, null);
    assert.deepEqual(outcomes.map((outcome) => outcome.status), ["final", "sent", "uncertain"]);
    assert.equal(outcomes[1].status === "sent" && outcomes[1].at, AT);
    assert.deepEqual(calls.map((call) => call.url), [SINGLE, SINGLE, SINGLE]);
    for (const call of calls) assert.equal(body(call).scheduled_at, AT);
  });

  for (const [status, code] of [
    [404, "server.not_found"],
    [400, "schedule.too_soon"],
    [422, "schedule.wrong_endpoint"],
    [429, "server.too_many"],
  ] as const) {
    it(`stops at the first person on what is everyone's (${code})`, async () => {
      const { api, calls } = scriptedClient(refusal(status, code));
      const { outcomes, refused } = await scheduleToPeople(api, [person("a@x"), person("b@x")], AT, CAN_SEE);
      assert.deepEqual(outcomes, []);
      assert.equal(refused?.code, code);
      assert.deepEqual(calls.map((call) => call.url), [SINGLE]);
    });
  }

  it("goes on when it is not known whether the first was scheduled", async () => {
    const { api } = scriptedClient(refusal(500, "server.internal_server_error"), json(201, { id: "2" }));
    const { outcomes } = await scheduleToPeople(api, [person("a@x"), person("b@x")], AT, CAN_SEE);
    assert.deepEqual(outcomes.map((outcome) => outcome.status), ["uncertain", "sent"]);
  });
});

describe("a schedule that failed", () => {
  const failure = (status: number, code = `http.${status}`, params?: Record<string, unknown>) => scheduleFailure(new ApiError(status, code, undefined, params), "list", CAN_SEE);

  it("may be there after no answer or a server error, and says where to look", () => {
    for (const status of [0, 408, 500, 503]) {
      assert.equal(failure(status).kind, "uncertain");
      assert.match(failure(status).reason, /zamanlanmış olabilir.*Gönderimler listesine bak/);
    }
  });

  it("left nothing behind otherwise, and says so", () => {
    for (const [status, code] of [[401, undefined], [429, undefined], [404, undefined], [403, undefined], [422, "schedule.wrong_endpoint"]] as const) {
      assert.match(failure(status, code).reason, /hiçbir şey gönderilmedi ve zamanlanmadı/);
    }
    assert.equal(failure(401).kind, "notSent");
    assert.equal(failure(429).kind, "notSent");
    assert.equal(failure(404).kind, "final");
  });

  it("can be asked again with another time", () => {
    assert.equal(failure(400, "schedule.too_soon", { earliest: "2026-12-23T09:10:00Z" }).kind, "notSent");
  });

  it("speaks of the one person when the others may have been scheduled", () => {
    assert.match(scheduleFailure(new ApiError(429, "http.429"), "person", CAN_SEE).reason, /bu kişiye bir şey gönderilmedi/);
  });
});

describe("a 404", () => {
  const list = { id: "e69521e9-b026-47a1-a96e-cce12f5b7bfd", name: "Tüm üyeler", external: false };
  it("is asked of the template and the list, which it reads and never sends to", async () => {
    const gone = scriptedClient(refusal(404, "server.not_found"));
    assert.match((await missingPart(gone.api, { templateId: "t", list })) ?? "", /şablon arşivlenmiş/);
    const there = scriptedClient(json(200, { id: "t" }), json(200, { id: "l" }));
    assert.equal(await missingPart(there.api, { templateId: "t", list }), null);
    for (const call of [...gone.calls, ...there.calls]) assert.equal(call.method, "GET");
    assert.equal(await missingPart(scriptedClient(refusal(503, "server.unavailable")).api, { templateId: "t", list }), undefined);
  });
});
