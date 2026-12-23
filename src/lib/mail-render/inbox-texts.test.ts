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

describe("the inbox texts", () => {
  for (const { type, when, variables, item } of cases) {
    it(`${type}: ${when}`, () => {
      const meta = findTemplate(type)?.meta ?? inboxTypes.find(({ key }) => key === type);
      const inbox = meta?.notification?.inbox;
      assert.ok(meta && inbox, `${type}: no inbox text`);
      assert.deepEqual(Object.keys(variables).sort(), [...(APPROVAL_ITEM[type] ?? meta.variables)].sort(), "the case passes what the sender does");
      const fill = (part: string) => fillSampleValues(part, variables, { as: "text" });
      assert.deepEqual({ title: fill(inbox.title), summary: fill(inbox.summary), link: fill(inbox.link) }, item);
      assert.ok(item.title.length <= 200 && !item.title.endsWith("."), item.title);
    });
  }
});
