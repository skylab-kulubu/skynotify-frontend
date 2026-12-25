/**
 * The inbox item each case of a Notification type becomes, word for word:
 * testdata/inbox-texts.json, one row per case, with every variable the sender
 * passes. SkyNotify renders the text with missingkey=error and writes no item
 * when a variable is missing, the title is empty or the link leaves the club's
 * domain (skynotify-backend docs/inbox.md); the mail still goes, so nothing
 * else would show it. A type with branches in its inbox text adds its rows.
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, it } from "node:test";
import { findTemplate } from "../../../emails";
import { inboxTypes } from "../../../emails/inbox-types";
import { fillSampleValues } from ".";

interface InboxCase {
  type: string;
  when: string;
  variables: Record<string, unknown>;
  item: { title: string; summary: string; link: string };
}

const cases = JSON.parse(await readFile(join(import.meta.dirname, "testdata", "inbox-texts.json"), "utf8")) as InboxCase[];

/**
 * SkyNotify writes Mail onayı's own items, with these variables rather than
 * the mail's (skynotify-backend docs/inbox.md, "Mail onayı").
 */
const APPROVAL_ITEM: Record<string, string[]> = {
  "mail.approval-requested": ["RequestId", "TemplateName"],
  "mail.approval-resolved": ["RequestId", "TemplateName", "Decision"],
};

/** What a sender may leave out: core from before Award certificates' notices sends no AwardName. */
const MAY_BE_MISSING: Record<string, string[]> = {
  "core.certificate-revoked": ["AwardName"],
};

describe("the inbox texts", () => {
  for (const { type, when, variables, item } of cases) {
    it(`${type}: ${when}`, () => {
      const meta = findTemplate(type)?.meta ?? inboxTypes.find(({ key }) => key === type);
      const inbox = meta?.notification?.inbox;
      assert.ok(meta && inbox, `${type}: no inbox text`);
      const left = (MAY_BE_MISSING[type] ?? []).filter((name) => !(name in variables));
      const sent = (APPROVAL_ITEM[type] ?? meta.variables).filter((name) => !left.includes(name));
      assert.deepEqual(Object.keys(variables).sort(), [...sent].sort(), "the case passes what the sender does");
      const fill = (part: string) => fillSampleValues(part, variables, { as: "text" });
      assert.deepEqual({ title: fill(inbox.title), summary: fill(inbox.summary), link: fill(inbox.link) }, item);
      assert.ok(item.title.length <= 200 && !item.title.endsWith("."), item.title);
    });
  }

  it("ask with index for what may be missing before they read it, and call only what SkyNotify lets them", () => {
    for (const [type, names] of Object.entries(MAY_BE_MISSING)) {
      const meta = findTemplate(type)?.meta;
      assert.ok(meta?.notification?.inbox, type);
      for (const name of names) {
        assert.ok(meta.variables.includes(name) && !meta.requiredVariables?.some((required) => required.name === name), `${type}: ${name} may not be required`);
        for (const part of Object.values(meta.notification.inbox)) {
          const [first] = part.match(new RegExp(`\\{\\{[^}]*\\b${name}\\b[^}]*\\}\\}`)) ?? [];
          assert.ok(first === undefined || first === `{{if index . \`${name}\`}}`, `${type}: ${first}`);
          assert.doesNotMatch(part, /printf|safeHTML/);
        }
      }
    }
  });
});
