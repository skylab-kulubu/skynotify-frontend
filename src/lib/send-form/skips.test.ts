/**
 * Who a send would not reach (skynotify-backend POST /mail_tasks/skip-count):
 * what is counted, what is asked, and the line Gözden geçir says.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { json, scriptedClient } from "../api/testing";
import { fetchSkipCount, skipCountRequest, skipLine, type SkipCount } from "./skips";

const VARIABLES = { Subject: "Atölye salonu değişti", Heading: "", BodyHtml: "<p>B-210</p>" };

function count(over: Partial<SkipCount> = {}): SkipCount {
  return { recipients: 10, not_sent: 0, classes: { suppressed: 0, preference: 0, reserved: 0, render: 0 }, no_consent: 0, unknown: [], ...over };
}

describe("skipCountRequest", () => {
  it("counts a list as it would go, without tracking", () => {
    const request = skipCountRequest(
      { kind: "list", request: { template_id: "t", mail_list_id: "l", body_variables: VARIABLES, tracking: true, purpose: "duyuru", category: "club:duyuru", commercial_content_absent: true } },
      { people: false },
    );
    assert.deepEqual(request, { template_id: "t", mail_list_id: "l", body_variables: VARIABLES, purpose: "duyuru", category: "club:duyuru", commercial_content_absent: true });
  });

  it("counts the inbox of a send that goes there", () => {
    const channels = ["email", "inbox"] as const;
    const inbox = { title: "Atölye", summary: "", link: "" };
    const request = skipCountRequest({ kind: "list", request: { template_id: "t", mail_list_id: "l", body_variables: {}, channels, inbox } }, { people: false });
    assert.deepEqual(request, { template_id: "t", mail_list_id: "l", body_variables: {}, channels, inbox });
  });

  it("counts people only for who sends to them at once", () => {
    const plan = {
      kind: "people" as const,
      requests: [
        { template_id: "t", recipient_email: "ayse@ornek.com", recipient_full_name: "Ayşe Yılmaz", body_variables: VARIABLES },
        { template_id: "t", recipient_email: "ali@ornek.com", recipient_full_name: "", body_variables: VARIABLES },
      ],
    };
    assert.equal(skipCountRequest(plan, { people: false }), null);
    assert.deepEqual(skipCountRequest(plan, { people: true }), {
      template_id: "t",
      recipients: [
        { email: "ayse@ornek.com", full_name: "Ayşe Yılmaz" },
        { email: "ali@ornek.com", full_name: "" },
      ],
      body_variables: VARIABLES,
    });
  });

  it("counts neither Teams nor a Forms source", () => {
    const team = { kind: "team" as const, request: { template_id: "t", team_ids: ["x"], body_variables: VARIABLES, commercial_content_absent: true as const }, teams: [] };
    assert.equal(skipCountRequest(team, { people: true }), null);
  });
});

describe("fetchSkipCount", () => {
  it("posts the send to skip-count", async () => {
    const answer = count({ not_sent: 1, classes: { suppressed: 1, preference: 0, reserved: 0, render: 0 } });
    const { api, calls } = scriptedClient(json(200, answer));
    assert.deepEqual(await fetchSkipCount(api, { template_id: "t", mail_list_id: "l", body_variables: {} }), answer);
    assert.equal(calls[0].method, "POST");
    assert.match(calls[0].url, /\/mail_tasks\/skip-count$/);
  });
});

describe("skipLine", () => {
  it("says none when everyone is reached", () => {
    assert.deepEqual(skipLine(count()), { count: "Yok", reasons: null });
  });

  it("names each reason, consent apart from the rest of the preference", () => {
    const line = skipLine(count({ not_sent: 5, classes: { suppressed: 1, preference: 3, reserved: 1, render: 0 }, no_consent: 1 }));
    assert.deepEqual(line, { count: "5 kişi", reasons: "1 engellenen adres, 2 almak istemiyor, 1 rıza yok, 1 örnek adres" });
  });

  it("says how many of a group's members are left out, and nothing when none are or the backend does not say", () => {
    const members = (disabled: number, no_email: number, unverified: number) => skipLine(count({ group_skipped: { disabled, no_email, unverified } }));
    assert.deepEqual(members(1, 0, 2), { count: "Yok", reasons: null, members: "3 üye atlanacak: 1 hesabı kapalı, 2 e-postası doğrulanmamış" });
    assert.equal(members(0, 1, 0).members, "1 üye atlanacak: 1 e-postası yok");
    assert.equal(members(0, 0, 0).members, undefined);
    assert.equal(skipLine(count()).members, undefined);
  });

  it("says what core did not answer about", () => {
    assert.deepEqual(skipLine(count({ unknown: ["preference"] })), { count: "0 kişi", reasons: "tercih okunamadı" });
    assert.deepEqual(skipLine(count({ unknown: ["consent", "preference"] })).reasons, "tercih ve rıza okunamadı");
  });
});
