/**
 * "Düzenle" on a scheduled send: what its form holds, by what the API says of
 * the send's values, and the same form once someone else changed the send.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { draftVariables, hasChanges, openEdit, rebaseEdit, timeMoved, timeOnlyNote } from "./schedule-edit";
import type { FieldSource } from "./send-form/fields";

const SOURCE: FieldSource = {
  subject: "{{.EventName}} yarın",
  html_content: "<p>{{.EventName}} · {{.EventLocation}} · {{.EventNote}}</p>",
  contract_required_variables: [{ name: "EventName", reason: "x" }],
  operator_required_variables: [],
  variable_labels: [],
};
const VALUES = { EventName: "GECEKODU", EventLocation: "Davutpaşa" };
const send = (body_variables: unknown, rest: { content_sensitive?: boolean; at?: string } = {}) => ({
  body_variables,
  content_sensitive: rest.content_sensitive ?? false,
  template_key: "event.reminder",
  schedule: { scheduled_at: rest.at ?? "2026-12-24T07:30:00Z", state: "scheduled" as const },
});
const write = (opened: ReturnType<typeof openEdit>, values: Record<string, string>) => ({ when: opened.when, input: { ...opened.input, values: { ...opened.input.values, ...values } } });

describe("a scheduled send's form", () => {
  it("has the template's fields with the send's values; one changed value goes with all the others", () => {
    const opened = openEdit(send(VALUES), SOURCE);
    assert.deepEqual(opened.when, { day: "2026-12-24", time: "10:30" });
    assert.deepEqual(opened.input.values, { ...VALUES, EventNote: "" });
    assert.equal(timeOnlyNote(send(VALUES)), null);
    const edit = draftVariables(opened, write(opened, { EventName: "YTÜ Yazılım Yarışması" }));
    // The one the send never had goes too, empty: the API wants every one the template uses.
    assert.deepEqual(edit, { ok: true, changed: ["EventName"], variables: { EventName: "YTÜ Yazılım Yarışması", EventLocation: "Davutpaşa", EventNote: "" } });
  });

  it("has no field where the values are not an object: only the time changes, and why is said", () => {
    const text = Buffer.from(JSON.stringify(VALUES)).toString("base64");
    for (const values of [null, undefined, text, [VALUES], 3]) {
      const opened = openEdit(send(values), SOURCE);
      assert.deepEqual(opened.fields, []);
      assert.equal(opened.variables, null);
      assert.deepEqual(draftVariables(opened, { when: opened.when, input: opened.input }), { ok: true, changed: [], variables: {} });
      assert.match(timeOnlyNote(send(values)) ?? "", /okunamıyor; yalnız gidiş zamanı değişir\.$/);
    }
    assert.match(timeOnlyNote(send(null, { content_sensitive: true })) ?? "", /gizli tutuluyor; yalnız gidiş zamanı değişir\.$/);
  });
});

describe("a send someone else changed meanwhile", () => {
  const opened = openEdit(send(VALUES), SOURCE);

  it("keeps what was written and takes theirs for the rest, the time too", () => {
    const now = openEdit(send({ EventName: "GECEKODU", EventLocation: "Beşiktaş" }, { at: "2026-12-24T11:00:00Z" }), SOURCE);
    const { draft, clashes } = rebaseEdit(opened, write(opened, { EventName: "Yarışma" }), now);
    assert.deepEqual(draft, { when: { day: "2026-12-24", time: "14:00" }, input: { values: { EventName: "Yarışma", EventLocation: "Beşiktaş", EventNote: "" }, rich: {} } });
    assert.deepEqual(clashes, []);
    // Saved again, only what was written is a change, on their values.
    assert.equal(timeMoved(now, draft), false);
    assert.deepEqual(draftVariables(now, draft), { ok: true, changed: ["EventName"], variables: { EventName: "Yarışma", EventLocation: "Beşiktaş", EventNote: "" } });
  });

  it("names what both changed", () => {
    const now = openEdit(send({ ...VALUES, EventName: "Onların adı" }, { at: "2026-12-24T11:00:00Z" }), SOURCE);
    const mine = { ...write(opened, { EventName: "Benim adım" }), when: { day: "2026-12-25", time: "09:00" } };
    const { draft, clashes } = rebaseEdit(opened, mine, now);
    assert.deepEqual(clashes, ["Gidiş zamanı", "Etkinlik adı"]);
    assert.equal(draft.input.values.EventName, "Benim adım");
    assert.deepEqual(draft.when, { day: "2026-12-25", time: "09:00" });
    assert.equal(hasChanges(now, draft), true);
  });

  it("has nothing left to save when what was written is there already: the answer to the first save was lost", () => {
    const now = openEdit(send({ ...VALUES, EventName: "Yarışma", EventNote: "" }), SOURCE);
    const { draft, clashes } = rebaseEdit(opened, write(opened, { EventName: "Yarışma" }), now);
    assert.deepEqual(clashes, []);
    assert.equal(hasChanges(now, draft), false);
  });
});

describe("a scheduled News send", () => {
  it("changes its time only: its text is the News record's", () => {
    const news = { ...send(VALUES), source: { kind: "news", ref: "n", slug: "gecekodu", version: 2, current_version: 3, current_state: "published", changed: true } as never };
    assert.deepEqual(openEdit(news, SOURCE).fields, []);
    assert.match(timeOnlyNote(news)!, /haberden gelir/);
  });
});
