/**
 * A template variable is shown by a name a person reads: the template's own
 * label, else the repo's list, else words made from its name.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { templates } from "../../emails";
import { VARIABLE_LABELS } from "../../emails/variable-labels";
import { labelFromName, variableLabel, variableNaming, type VariableLabel } from "./variable-labels";

describe("a variable's label", () => {
  const labels: VariableLabel[] = [
    { name: "EventUrl", label: "Etkinliğin sayfası", description: "Sitedeki sayfa.", source: "operator" },
  ];

  it("is the template's own when it has one", () => {
    assert.deepEqual(variableNaming("EventUrl", labels), { label: "Etkinliğin sayfası", description: "Sitedeki sayfa.", from: "template" });
  });

  it("is the repo's when the template has none", () => {
    assert.deepEqual(variableNaming("EventUrl", []), { label: "Etkinlik bağlantısı", description: null, from: "repo" });
    assert.equal(variableLabel("CtaUrl"), "Buton bağlantısı");
    assert.equal(variableLabel("BodyHtml", null), "Gövde");
  });

  it("is made from the name when neither has one", () => {
    assert.deepEqual(variableNaming("SpeakerName"), { label: "Speaker name", description: null, from: "name" });
    assert.equal(variableLabel("constructor"), "Constructor");
    assert.equal(variableLabel("toString"), "To string");
  });
});

describe("a label made from a name", () => {
  for (const [name, label] of [
    ["EventUrl", "Event url"],
    ["VerifyURL", "Verify URL"],
    ["codeExpirationMinutes", "Code expiration minutes"],
    ["ticket_note", "Ticket note"],
    ["URLText", "URL text"],
    ["Step2Title", "Step2 title"],
    ["x", "X"],
  ] as const) {
    it(`reads ${name} as "${label}"`, () => assert.equal(labelFromName(name), label));
  }
});

describe("the repo's list", () => {
  it("names every variable a template in emails/ declares, uses as required or samples", () => {
    const missing = new Set<string>();
    for (const { meta } of templates) {
      for (const name of [...meta.variables, ...(meta.requiredVariables ?? []).map((entry) => entry.name), ...Object.keys(meta.sample)]) {
        if (!Object.prototype.hasOwnProperty.call(VARIABLE_LABELS, name)) missing.add(`${meta.key}: ${name}`);
      }
    }
    assert.deepEqual([...missing], []);
  });

  it("holds labels the API takes: not blank, at most 80 characters, a description at most 300", () => {
    for (const [name, entry] of Object.entries(VARIABLE_LABELS)) {
      assert.ok(entry.label.trim() !== "" && [...entry.label].length <= 80, name);
      assert.ok(entry.description === undefined || [...entry.description].length <= 300, name);
    }
  });
});
