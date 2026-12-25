/**
 * Open and click tracking on the send form (people too): the box is offered
 * only while SkyNotify's tracking is on (`GET /mail_tasks/summary`
 * tracking_available), for a send to a list or to people of any template; a
 * System or sensitive one's counts opens only, and the form says so. Forms
 * sends never get it. The box starts unticked; a send that asked for it but
 * came back untracked says so.
 * While SkyNotify tracks every send a person makes (summary tracking_always)
 * there is no box and every list and people send asks.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ApiError } from "../api/errors";
import { TEST_BASE_URL, json, scriptedClient } from "../api/testing";
import type { MailTemplate } from "../templates";
import {
  OPENS_LABEL,
  OPENS_ONLY,
  TRACKING_LABEL,
  TRACKING_NOT_APPLIED,
  TRACKING_UNKNOWN,
  TRACKING_WAITS,
  bulkLaneNote,
  fetchTrackingMode,
  opensOnly,
  peopleTrackingDropped,
  trackingAlways,
  trackingAsked,
  trackingAvailable,
  trackingDropped,
  trackingLabel,
  trackingOffered,
} from "./tracking";

function template(overrides: Partial<MailTemplate> = {}): MailTemplate {
  return {
    id: "7e3a1c00-0000-4000-8000-000000000001",
    name: "Etkinlik duyurusu",
    key: null,
    subject: "{{.EventName}}",
    system: false,
    html_content: "<p>{{.EventName}}</p>",
    plain_text_content: "",
    react_email_content: "",
    created_at: "2026-09-01T10:00:00Z",
    updated_at: "2026-09-01T10:00:00Z",
    archived_at: null,
    archived_by: null,
    published_version_id: "9a1b2c00-0000-4000-8000-000000000001",
    content_sensitive: null,
    ...overrides,
  };
}

const offered = (overrides: Partial<Parameters<typeof trackingOffered>[0]> = {}) =>
  trackingOffered({ available: true, audience: "list", template: template(), ...overrides });

describe("the tracking box", () => {
  it("is offered for a list send of an ordinary template while tracking is on", () => {
    assert.equal(offered(), true);
    assert.equal(offered({ template: template({ content_sensitive: false }) }), true);
  });

  it("is never offered while SkyNotify's tracking is off", () => {
    assert.equal(offered({ available: false }), false);
  });

  it("is offered whatever the template, to a list and to people, once one is picked", () => {
    for (const audience of ["list", "people"] as const) {
      for (const overrides of [{}, { content_sensitive: false }, { content_sensitive: true }, { content_sensitive_locked: true }, { system: true, key: "account.login_code" }]) {
        assert.equal(offered({ audience, template: template(overrides) }), true, `${audience} ${JSON.stringify(overrides)}`);
      }
      assert.equal(offered({ audience, template: null }), false);
      assert.equal(offered({ audience, available: false, template: template({ content_sensitive: true }) }), false);
    }
  });

  it("is never offered for a Forms source", () => {
    assert.equal(offered({ audience: "form" }), false);
    assert.equal(offered({ audience: "form", template: template({ content_sensitive: false }) }), false);
  });

  it("is labelled shortly, without the word for reading", () => {
    assert.equal(TRACKING_LABEL, "Açılma ve tıklama takibi");
    assert.equal(trackingLabel(false), TRACKING_LABEL);
    assert.equal(trackingLabel(true), OPENS_LABEL);
    for (const text of [TRACKING_LABEL, OPENS_LABEL, OPENS_ONLY, TRACKING_WAITS, TRACKING_NOT_APPLIED]) assert.doesNotMatch(text.toLocaleLowerCase("tr-TR"), /oku/);
  });
});

describe("what a tracked send counts", () => {
  it("is opens only for a sensitive template, to anyone and whatever SkyNotify tracks", () => {
    for (const audience of ["list", "people", "form", "team"] as const) {
      for (const always of [false, true]) {
        assert.equal(opensOnly(template({ content_sensitive: true }), audience, { always }), true);
        assert.equal(opensOnly(template({ content_sensitive: false, content_sensitive_locked: true }), audience, { always }), true);
        assert.equal(opensOnly(template({ content_sensitive: false }), audience, { always }), false);
      }
    }
  });

  it("is opens only to people for a template that says nothing of its content", () => {
    for (const always of [false, true]) {
      assert.equal(opensOnly(template(), "people", { always }), true);
      for (const audience of ["list", "form", "team"] as const) assert.equal(opensOnly(template(), audience, { always }), false);
    }
  });

  it("is opens only for a System template that was asked for; while every send is tracked its content decides", () => {
    const system = template({ system: true, content_sensitive: false });
    assert.equal(opensOnly(system, "list"), true);
    assert.equal(opensOnly(system, "people"), true);
    assert.equal(opensOnly(system, "list", { always: true }), false);
    assert.equal(opensOnly(template({ system: true, content_sensitive: true }), "list", { always: true }), true);
  });
});

describe("a send that may wait for its tracking", () => {
  const asked = { available: true, always: false } as const;
  const note = (overrides: Partial<Parameters<typeof bulkLaneNote>[0]> = {}) =>
    bulkLaneNote({ mode: asked, audience: "people", purpose: null, direct: true, ...overrides });

  it("is one to people, sent at once, that is no duyuru", () => {
    assert.equal(note(), TRACKING_WAITS);
    assert.equal(note({ purpose: "islem" }), TRACKING_WAITS);
  });

  it("is none that goes in the bulk lane anyway", () => {
    assert.equal(note({ mode: { available: true, always: true } }), null);
    assert.equal(note({ purpose: "duyuru" }), null);
    assert.equal(note({ direct: false }), null);
    for (const audience of ["list", "form", "team"] as const) assert.equal(note({ audience }), null);
  });

  it("is none while tracking is off or unknown", () => {
    assert.equal(note({ mode: { available: false, always: false } }), null);
    assert.equal(note({ mode: TRACKING_UNKNOWN }), null);
  });
});

describe("whether tracking is on", () => {
  it("reads only a true tracking_available as on", () => {
    assert.equal(trackingAvailable({ tracking_available: true }), true);
    assert.equal(trackingAvailable({ tracking_available: false }), false);
    assert.equal(trackingAvailable({}), false);
  });

  it("reads tracking_always only beside tracking on", () => {
    assert.equal(trackingAlways({ tracking_available: true, tracking_always: true }), true);
    assert.equal(trackingAlways({ tracking_available: true, tracking_always: false }), false);
    assert.equal(trackingAlways({ tracking_available: true }), false);
    assert.equal(trackingAlways({ tracking_available: false, tracking_always: true }), false);
  });

  it("asks the tracking mode, which needs no mails:read", async () => {
    const { api, calls } = scriptedClient(json(200, { tracking_available: true, tracking_always: true }));
    assert.deepEqual(await fetchTrackingMode(api, { canReadSummary: false }), { available: true, always: true, purpose: false, listConsent: false, schedules: null, inbox: false, approvalSchedule: false });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, `${TEST_BASE_URL}/mail_tasks/tracking-mode`);
  });

  it("reads the smallest summary for one who may read it, and from the tracking mode only what it alone says", async () => {
    const { api, calls } = scriptedClient(json(200, { tracking_available: true, tracking_always: true }), json(200, { inbox_available: true, approval_schedule_available: true }));
    assert.deepEqual(await fetchTrackingMode(api, { canReadSummary: true }), { available: true, always: true, purpose: false, listConsent: false, schedules: false, inbox: true, approvalSchedule: true });
    assert.deepEqual(calls.map(({ url }) => url), [`${TEST_BASE_URL}/mail_tasks/summary?days=1&recent=1`, `${TEST_BASE_URL}/mail_tasks/tracking-mode`]);
  });

  it("does not know the inbox or a request's time when the tracking mode failed, and still knows the rest", async () => {
    const { api } = scriptedClient(json(200, { tracking_available: true }), json(503, { code: "server.unavailable", message: "x" }));
    assert.deepEqual(await fetchTrackingMode(api, { canReadSummary: true }), { available: true, always: false, purpose: false, listConsent: false, schedules: false, inbox: null, approvalSchedule: null });
  });

  it("offers the inbox and a request's time only on a true", async () => {
    const read = async (body: object) => fetchTrackingMode(scriptedClient(json(200, body)).api, { canReadSummary: false });
    const on = await read({ inbox_available: true, approval_schedule_available: true });
    assert.deepEqual([on.inbox, on.approvalSchedule], [true, true]);
    const before = await read({ inbox_available: "yes" });
    assert.deepEqual([before.inbox, before.approvalSchedule], [false, false]);
  });

  // A backend before GET /mail_tasks/tracking-mode routes it as GET /mail_tasks/:id:
  // 403 without mails:read, 500 (the id is no UUID) with it; never 404.
  describe("on a backend before the tracking mode, with a frontend after it", () => {
    const oldBackend = (canReadSummary: boolean) =>
      canReadSummary
        ? json(500, { code: "server.internal_server_error", message: "invalid UUID length: 13" })
        : json(403, { code: "server.forbidden", message: "Forbidden" });

    it("still offers the box to one with mails:read: the summary says tracking is on", async () => {
      const { api, calls } = scriptedClient(json(200, { tracking_available: true }), oldBackend(true));
      assert.deepEqual(await fetchTrackingMode(api, { canReadSummary: true }), { available: true, always: false, purpose: false, listConsent: false, schedules: false, inbox: false, approvalSchedule: false });
      assert.equal(calls.length, 2);
      assert.equal(calls[0].url, `${TEST_BASE_URL}/mail_tasks/summary?days=1&recent=1`);
    });

    for (const [status, body] of [
      [403, { code: "server.forbidden", message: "Forbidden" }],
      [500, { code: "server.internal_server_error", message: "invalid UUID length: 13" }],
      [404, { code: "server.not_found", message: "Not Found" }],
    ] as const) {
      it(`knows nothing, and fails nothing, for one without mails:read on ${status}`, async () => {
        const { api, calls } = scriptedClient(json(status, body));
        assert.deepEqual(await fetchTrackingMode(api, { canReadSummary: false }), TRACKING_UNKNOWN);
        assert.equal(calls.length, 1);
        assert.equal(calls[0].url, `${TEST_BASE_URL}/mail_tasks/tracking-mode`);
      });
    }

    it("is what the old backend answers one without mails:read", async () => {
      assert.deepEqual(await fetchTrackingMode(scriptedClient(oldBackend(false)).api, { canReadSummary: false }), TRACKING_UNKNOWN);
    });
  });

  it("is off for a backend that does not say, and not always for one before tracking_always", async () => {
    assert.deepEqual(await fetchTrackingMode(scriptedClient(json(200, {}), json(200, {})).api, { canReadSummary: true }), TRACKING_UNKNOWN);
    assert.deepEqual(await fetchTrackingMode(scriptedClient(json(200, {})).api, { canReadSummary: false }), { ...TRACKING_UNKNOWN, schedules: null });
    assert.deepEqual(await fetchTrackingMode(scriptedClient(json(200, { tracking_available: true }), json(200, {})).api, { canReadSummary: true }), { available: true, always: false, purpose: false, listConsent: false, schedules: false, inbox: false, approvalSchedule: false });
  });

  it("reads whether SkyNotify can schedule from the summary; the tracking mode does not say", async () => {
    const schedules = { engine: { schedules: { waiting: 0, next_7_days: 0, next_at: null } } };
    assert.equal((await fetchTrackingMode(scriptedClient(json(200, schedules)).api, { canReadSummary: true })).schedules, true);
    assert.equal((await fetchTrackingMode(scriptedClient(json(200, { engine: {} })).api, { canReadSummary: true })).schedules, false);
    assert.equal((await fetchTrackingMode(scriptedClient(json(200, {})).api, { canReadSummary: false })).schedules, null);
  });

  it("reads whether list consents are on from the same answer, only a true", async () => {
    for (const canReadSummary of [true, false]) {
      const on = await fetchTrackingMode(scriptedClient(json(200, { list_consent_available: true })).api, { canReadSummary });
      assert.equal(on.listConsent, true);
      const off = await fetchTrackingMode(scriptedClient(json(200, { list_consent_available: "yes" })).api, { canReadSummary });
      assert.equal(off.listConsent, false);
    }
  });

  it("reads whether a send carries its purpose from the same answer, only a true", async () => {
    const mode = { tracking_available: true, tracking_always: true, purpose_available: true };
    assert.equal((await fetchTrackingMode(scriptedClient(json(200, mode)).api, { canReadSummary: false })).purpose, true);
    assert.equal((await fetchTrackingMode(scriptedClient(json(200, mode)).api, { canReadSummary: true })).purpose, true);
    assert.equal((await fetchTrackingMode(scriptedClient(json(200, { purpose_available: "true" })).api, { canReadSummary: true })).purpose, false);
  });

  it("passes any other refusal on as the API's error", async () => {
    const { api } = scriptedClient(json(401, { code: "server.unauthorized", message: "Unauthorized" }));
    const error = await fetchTrackingMode(api, { canReadSummary: false }).catch((reason: unknown) => reason);
    assert.ok(error instanceof ApiError);
    assert.equal(error.status, 401);
    const summary = scriptedClient(json(500, { code: "server.internal_server_error", message: "boom" }));
    const failed = await fetchTrackingMode(summary.api, { canReadSummary: true }).catch((reason: unknown) => reason);
    assert.ok(failed instanceof ApiError);
    assert.equal(failed.status, 500);
  });
});

describe("while every send is tracked", () => {
  const always = { available: true, always: true } as const;
  const asked = (overrides: Partial<Parameters<typeof trackingAsked>[0]> = {}) =>
    trackingAsked({ mode: always, audience: "list", template: template(), ticked: false, ...overrides });

  it("offers no box", () => {
    assert.equal(offered({ always: true }), false);
    assert.equal(offered({ always: true, audience: "people", template: template({ content_sensitive: false }) }), false);
  });

  it("asks for tracking on every list and people send, whatever the template, with no box ticked", () => {
    assert.equal(asked(), true);
    assert.equal(asked({ audience: "people" }), true);
    assert.equal(asked({ template: template({ system: true }) }), true);
    assert.equal(asked({ template: template({ content_sensitive: true }) }), true);
    assert.equal(asked({ template: template({ content_sensitive_locked: true }), audience: "people" }), true);
  });

  it("never asks for a Forms send", () => {
    assert.equal(asked({ audience: "form" }), false);
    assert.equal(asked({ audience: "form", ticked: true }), false);
  });

  it("asks as the box says otherwise, and never while tracking is off or unknown", () => {
    const on = { available: true, always: false } as const;
    assert.equal(asked({ mode: on, ticked: true }), true);
    assert.equal(asked({ mode: on, ticked: false }), false);
    assert.equal(asked({ mode: on, ticked: true, template: template({ system: true }) }), true);
    assert.equal(asked({ mode: on, ticked: true, audience: "people" }), true);
    assert.equal(asked({ mode: on, ticked: true, template: null }), false);
    assert.equal(asked({ mode: TRACKING_UNKNOWN, ticked: true }), false);
    assert.equal(asked({ mode: { available: false, always: true }, ticked: true }), false);
  });
});

describe("a send that asked for tracking", () => {
  it("says so when the answer is untracked", () => {
    assert.equal(trackingDropped(true, false), TRACKING_NOT_APPLIED);
  });

  it("says nothing when it got tracking, did not ask, or the backend did not answer the field", () => {
    assert.equal(trackingDropped(true, true), null);
    assert.equal(trackingDropped(false, false), null);
    assert.equal(trackingDropped(undefined, false), null);
    assert.equal(trackingDropped(true, undefined), null);
  });
});

describe("a send to people that asked for tracking", () => {
  const sent = { name: "Ayşe", email: "ayse@ornek.com", status: "sent", sendId: "b1c2d3e4-0000-4000-8000-000000000001" } as const;
  it("says so when a sent one came back untracked", () => {
    assert.equal(peopleTrackingDropped([{ tracking: true }], [{ ...sent, tracking: false }]), TRACKING_NOT_APPLIED);
  });
  it("says nothing when they got it, did not ask, failed, or the backend did not answer the field", () => {
    assert.equal(peopleTrackingDropped([{ tracking: true }], [{ ...sent, tracking: true }]), null);
    assert.equal(peopleTrackingDropped([{}], [{ ...sent, tracking: false }]), null);
    assert.equal(peopleTrackingDropped([{ tracking: true }], [sent]), null);
    assert.equal(peopleTrackingDropped([{ tracking: true }], [{ name: "Ali", email: "ali@ornek.com", status: "final", reason: "x" }]), null);
  });
});
