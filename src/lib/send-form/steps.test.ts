import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { peopleProblems } from "./audience";
import type { SendProblems } from "./send";
import { AUDIENCE_STEP, CONTENT_STEP, SEND_STEPS, audienceHeld, audienceLine, contentHeld, openingStep, stepToFix } from "./steps";

const NOTHING: SendProblems = { template: null, list: null, people: null, fields: {} };

describe("the send form's steps", () => {
  it("are Kime, İçerik and Gözden geçir, in that order", () => {
    assert.deepEqual(
      SEND_STEPS.map((step) => step.label),
      ["Kime", "İçerik", "Gözden geçir"],
    );
  });

  it("hold Kime back for the audience alone", () => {
    assert.equal(audienceHeld(null), false);
    assert.equal(audienceHeld({ ...NOTHING, list: "Gönderilecek listeyi seç." }), true);
    assert.equal(audienceHeld({ ...NOTHING, teams: "Bir ekip seç." }), true);
    assert.equal(audienceHeld({ ...NOTHING, people: peopleProblems([{ name: "", email: "" }]) }), true);
    assert.equal(audienceHeld({ ...NOTHING, people: peopleProblems([{ name: "Ali", email: "ali@" }]) }), true);
    assert.equal(audienceHeld({ ...NOTHING, people: peopleProblems([{ name: "Ali", email: "ali@ornek.com" }]) }), false);
    // A template not yet picked is İçerik's.
    assert.equal(audienceHeld({ ...NOTHING, template: "Şablon seç." }), false);
  });

  it("hold İçerik back for the template and its fields", () => {
    assert.equal(contentHeld({ ...NOTHING, template: "Şablon seç." }), true);
    assert.equal(contentHeld({ ...NOTHING, fields: { EventName: "boş" } }), true);
    assert.equal(contentHeld({ ...NOTHING, list: "Gönderilecek listeyi seç." }), false);
  });

  it("take the sender to the first step with something to fix", () => {
    assert.equal(stepToFix(null), null);
    assert.equal(stepToFix({ ...NOTHING, list: "x", fields: { EventName: "boş" } }), AUDIENCE_STEP);
    assert.equal(stepToFix({ ...NOTHING, fields: { EventName: "boş" } }), CONTENT_STEP);
    assert.equal(stepToFix(NOTHING), null);
    // More people than a request for approval takes are Kime's, whatever else is wrong.
    assert.equal(stepToFix(NOTHING, { crowded: true }), AUDIENCE_STEP);
    assert.equal(stepToFix({ ...NOTHING, fields: { EventName: "boş" } }, { crowded: true }), AUDIENCE_STEP);
  });

  it("open on İçerik only when the audience came with the form and may be sent to", () => {
    assert.equal(openingStep({ audienceGiven: false, problems: null }), AUDIENCE_STEP);
    assert.equal(openingStep({ audienceGiven: true, problems: { ...NOTHING, template: "Şablon seç." } }), CONTENT_STEP);
    // A request whose only person was left out opens on Kime.
    assert.equal(openingStep({ audienceGiven: true, problems: { ...NOTHING, people: peopleProblems([{ name: "", email: "" }]) } }), AUDIENCE_STEP);
    // A Forms transfer of more people than a request for approval takes opens on Kime.
    assert.equal(openingStep({ audienceGiven: true, problems: null, crowded: true }), AUDIENCE_STEP);
  });
});

describe("who the send goes to, in a line", () => {
  const base = { list: null, size: undefined, rows: [], formSource: null, teams: [] };

  it("names a list and counts it once it is counted", () => {
    assert.deepEqual(audienceLine({ ...base, audience: "list", list: { name: "GECEKODU" }, size: 1250 }), { name: "GECEKODU", count: "1.250 kişi" });
    assert.deepEqual(audienceLine({ ...base, audience: "list", list: { name: "GECEKODU" } }), { name: "GECEKODU", count: "sayılıyor…" });
    assert.deepEqual(audienceLine({ ...base, audience: "list", list: { name: "GECEKODU" }, size: null }), { name: "GECEKODU", count: null });
    assert.equal(audienceLine({ ...base, audience: "list" }), null);
  });

  it("names one person, and counts several", () => {
    assert.deepEqual(audienceLine({ ...base, audience: "people", rows: [{ name: " Ali Can ", email: "ali@ornek.com" }, { name: "", email: "" }] }), {
      name: "Ali Can",
      count: "ali@ornek.com",
    });
    assert.deepEqual(audienceLine({ ...base, audience: "people", rows: [{ name: "", email: "ali@ornek.com" }] }), { name: "ali@ornek.com", count: null });
    assert.deepEqual(
      audienceLine({ ...base, audience: "people", rows: [{ name: "Ali", email: "ali@ornek.com" }, { name: "", email: "zeynep@ornek.com" }] }),
      { name: "Kişiler", count: "2 kişi" },
    );
    assert.equal(audienceLine({ ...base, audience: "people", rows: [{ name: "", email: "" }] }), null);
  });

  it("names a Forms source's respondents and the Teams picked", () => {
    assert.deepEqual(audienceLine({ ...base, audience: "form", formSource: { form_title: "Başvuru", recipient_count: 12 } }), {
      name: "“Başvuru” formunu yanıtlayanlar",
      count: "12 kişi",
    });
    const team = (code: string, recipient_count: number | null) => ({ display_name: null, code, path: `/EKIPLER/${code}`, recipient_count });
    assert.deepEqual(audienceLine({ ...base, audience: "team", teams: [team("WEBLAB", 20), team("ALGOLAB", 5)] }), { name: "WEBLAB, ALGOLAB", count: "25 kişi" });
    assert.deepEqual(audienceLine({ ...base, audience: "team", teams: [team("WEBLAB", null)] }), { name: "WEBLAB", count: null });
  });
});
