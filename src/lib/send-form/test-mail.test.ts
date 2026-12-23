import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ApiError } from "../api/errors";
import { TEST_BASE_URL, json, scriptedClient } from "../api/testing";
import type { VariableLabel } from "../variable-labels";
import type { SendPlan } from "./send";
import { blankFields, sendTestMail, testAddresses, testFailure, testMail, testOutcomes, type TestMailAnswer } from "./test-mail";

const PURPOSE = { purpose: "duyuru", category: "club:duyuru", commercial_content_absent: true } as const;
const VALUES = { Subject: "Bahar şenliği", BodyHtml: "" };

describe("the mail a test sends", () => {
  it("is the send's, with its purpose, and nothing of whom the send goes to but its first person", () => {
    const list: SendPlan = { kind: "list", request: { template_id: "t", mail_list_id: "l", body_variables: VALUES, tracking: true, ...PURPOSE } };
    assert.deepEqual(testMail(list), { template_id: "t", body_variables: VALUES, ...PURPOSE });
    const person = (name: string, email: string) => ({ template_id: "t", recipient_full_name: name, recipient_email: email, body_variables: VALUES, tracking: true });
    const people: SendPlan = { kind: "people", requests: [person("Elif Kaya", "elif@example.com"), person("Ali Can", "ali@example.com")] };
    assert.deepEqual(testMail(people), { template_id: "t", body_variables: VALUES, sample_recipient: { full_name: "Elif Kaya", email: "elif@example.com" } });
  });

  it("goes to one to five addresses, one a line or split by commas", () => {
    assert.deepEqual(testAddresses("a@example.com\n Elif Kaya <b@example.com>\nc@example.com, d@example.com"), {
      ok: true,
      addresses: ["a@example.com", "b@example.com", "c@example.com", "d@example.com"],
    });
    assert.deepEqual(testAddresses(" \n"), { ok: false, problem: "En az bir adres yaz." });
    assert.deepEqual(testAddresses(Array.from({ length: 6 }, (_, n) => `${n}@example.com`).join("\n")), { ok: false, problem: "En çok 5 adres yazılır." });
    assert.deepEqual(testAddresses("a@example.com\nelif"), { ok: false, problem: "Geçerli bir adres değil: elif" });
  });

  it("goes to the test's own endpoint", async () => {
    const { api, calls } = scriptedClient(json(201, { queued: 1, remaining: 19, recipients: [{ queued: true, skip_reason: null }], missing: [] }));
    const answer = await sendTestMail(api, { template_id: "t", body_variables: VALUES }, ["a@example.com"]);
    assert.equal(answer.remaining, 19);
    assert.deepEqual(calls.map(({ url, method }) => `${method} ${url}`), [`POST ${TEST_BASE_URL}/mail_tasks/test`]);
  });
});

describe("what the window says", () => {
  it("names the fields left empty, and those the server says are missing besides, once each", () => {
    const labels: VariableLabel[] = [
      { name: "BodyHtml", label: "Duyuru metni", description: null, source: "operator" },
      { name: "Yer", label: "Buluşma yeri", description: null, source: "operator" },
      { name: "Not", label: "Ek not", description: null, source: "operator" },
    ];
    assert.deepEqual(blankFields({ body_variables: { ...VALUES, Not: " " } }, [], labels), ["Duyuru metni", "Ek not"]);
    assert.deepEqual(blankFields({ body_variables: VALUES }, ["BodyHtml", "Yer"], labels), ["Duyuru metni", "Buluşma yeri"]);
    assert.deepEqual(blankFields({ body_variables: { Subject: "Bahar şenliği" } }), []);
  });

  it("names what became of each address by its place", () => {
    const answer: TestMailAnswer = {
      queued: 1,
      remaining: 3,
      recipients: [
        { queued: true, skip_reason: null },
        { queued: false, skip_reason: "suppressed" },
        { queued: false, skip_reason: "yeni_neden" },
      ],
    };
    assert.deepEqual(
      testOutcomes(["a@example.com", "b@example.com", "c@example.com"], answer).map(({ address, text }) => `${address}: ${text}`),
      ["a@example.com: sıraya alındı", "b@example.com: gönderilmedi, engellenen adres", "c@example.com: gönderilmedi"],
    );
  });

  it("tells a server without tests from an archived template", async () => {
    const failure = (error: ApiError, answer: Response) => testFailure(scriptedClient(answer).api, error, "t");
    const closed = "Test postası şu an kullanılamıyor.";
    assert.equal(await failure(new ApiError(404, "server.not_found"), json(200, { id: "t" })), closed);
    assert.equal(await failure(new ApiError(405, "server.method_not_allowed"), json(200, { id: "t" })), closed);
    assert.notEqual(await failure(new ApiError(404, "server.not_found"), json(404, { code: "server.not_found" })), closed);
  });

  it("says a test may have gone only when it may have", async () => {
    const failure = (error: ApiError) => testFailure(scriptedClient().api, error, "t");
    assert.match(await failure(new ApiError(500, "server.internal_server_error")), /Test gitmiş olabilir\.$/);
    assert.doesNotMatch(await failure(new ApiError(503, "mail_task.preference_unavailable")), /gitmiş olabilir/);
    assert.equal(await failure(new ApiError(429, "mail_test.rate_limited")), "Saatte en çok 20 test postası gönderilir. Daha sonra yeniden dene.");
    assert.equal(await failure(new ApiError(400, "validation.error")), "Adreslerden biri geçerli değil.");
  });
});
