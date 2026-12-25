/**
 * A submission whose answer was lost, looked for before another is made
 * (submitted.ts): only the very same one is taken for it.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { json, scriptedClient } from "../api/testing";
import type { ApprovalItem } from "./approvals";
import type { ApprovalRequest } from "./edit";
import { findSubmitted, sameSubmission } from "./submitted";

const AT = "2026-12-25T10:00:00Z";
const inbox = { title: "Bahar şenliği", summary: "", link: "" };
const request: ApprovalRequest = { template_id: "t", mail_list_id: "l", body_variables: { Subject: "Bahar", Heading: "" } };
const item = (over: Partial<ApprovalItem> = {}): ApprovalItem => ({
  id: "a",
  state: "pending",
  submitter: { sub: "s", name: null, email: null },
  template: { id: "t", version_id: "v", name: "Serbest", key: "free.basic", republished: false },
  audience: { kind: "mailing_list", mail_list_id: "l", name: "Üyeler", source: "keycloak" } as ApprovalItem["audience"],
  recipients: [],
  body_variables: { Subject: "Bahar" },
  created_at: AT,
  submitted_at: AT,
  deadline_at: AT,
  updated_at: AT,
  task_ids: [],
  last_event: null,
  channels: ["email"],
  inbox: null,
  schedule: null,
  ...over,
});

describe("sameSubmission", () => {
  it("is the same template, audience and values; an empty value is none", () => {
    assert.equal(sameSubmission(item(), request), true);
    assert.equal(sameSubmission(item({ channels: undefined, inbox: undefined, schedule: undefined }), request), true);
    assert.equal(sameSubmission(item({ body_variables: { Subject: "Güz" } }), request), false);
    assert.equal(sameSubmission(item({ template: { ...item().template, id: "x" } }), request), false);
    assert.equal(sameSubmission(item(), { ...request, mail_list_id: "x" } as ApprovalRequest), false);
    assert.equal(sameSubmission(item({ team_ids: ["l"] }), request), false);
  });

  it("is the same channels, inbox text and time", () => {
    const both: ApprovalRequest = { template_id: "t", mail_list_id: "l", body_variables: { Subject: "Bahar" }, channels: ["email", "inbox"], inbox };
    const stored = { channels: ["email", "inbox"] as const, inbox: { ...inbox, link: null } };
    assert.equal(sameSubmission(item(stored), both), true);
    assert.equal(sameSubmission(item(), both), false);
    assert.equal(sameSubmission(item({ ...stored, channels: ["inbox"] }), both), false);
    assert.equal(sameSubmission(item({ ...stored, inbox: { ...inbox, title: "Güz", link: null } }), both), false);
    const later = { ...request, scheduled_at: "2026-12-26T10:00:00+03:00" };
    assert.equal(sameSubmission(item({ schedule: { scheduled_at: "2026-12-26T07:00:00Z", state: "proposed" } }), later), true);
    assert.equal(sameSubmission(item(), later), false);
    assert.equal(sameSubmission(item({ schedule: { scheduled_at: "2026-12-26T07:00:00Z", state: "proposed" } }), request), false);
  });

  it("is the same people or Teams, in any order", () => {
    const people: ApprovalRequest = { template_id: "t", body_variables: { Subject: "Bahar" }, recipients: [{ full_name: "A", email: "A@ornek.com" }, { full_name: "", email: "b@ornek.com" }] };
    const to = { audience: { kind: "people" } as unknown as ApprovalItem["audience"] };
    assert.equal(sameSubmission(item({ ...to, recipients: [{ full_name: "", email: "b@ornek.com" }, { full_name: "A", email: "a@ornek.com" }] }), people), true);
    assert.equal(sameSubmission(item({ ...to, recipients: [{ full_name: "", email: "b@ornek.com" }] }), people), false);
    const teams: ApprovalRequest = { template_id: "t", team_ids: ["x", "y"], body_variables: { Subject: "Bahar" }, commercial_content_absent: true };
    assert.equal(sameSubmission(item({ team_ids: ["y", "x"] }), teams), true);
    assert.equal(sameSubmission(item(), teams), false);
  });
});

describe("findSubmitted", () => {
  const at = Date.parse(AT);
  const find = (items: ApprovalItem[]) => {
    const { api, calls } = scriptedClient(json(200, items, { "X-Total-Count": String(items.length) }));
    return { calls, found: findSubmitted(api, { request, at }) };
  };

  it("asks for the viewer's own newest requests", async () => {
    const { calls, found } = find([item({ id: "x", body_variables: {} }), item()]);
    assert.equal((await found)?.id, "a");
    assert.match(calls[0].url, /\/mail_approvals\?mine=true&_start=0&_end=25$/);
  });

  it("takes one decided since, and not one decided before", async () => {
    assert.equal((await find([item({ state: "approved" })]).found)?.id, "a");
    assert.equal(await find([item({ state: "approved", created_at: "2026-12-24T10:00:00Z" })]).found, null);
    assert.equal(await find([]).found, null);
  });
});
