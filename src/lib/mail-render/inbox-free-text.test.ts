/**
 * An inbox item's title and summary are also the phone notification's text
 * (skynotify-backend docs/push.md), so anyone who sees the lock screen can
 * read them. What someone wrote freely (a cancel reason, a note, a message)
 * stays in the mail and on the page the item opens. A variable new to an
 * inbox text fails here until it is added below: only a name, a title, a
 * place, a date, a count or a fixed code or sentence of the sending service.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { templates } from "../../../emails";
import { inboxTypes } from "../../../emails/inbox-types";
import { referencedVariables } from ".";

const ALLOWED = new Set([
  // Names, titles and places.
  "AppName", "AwardName", "CompetitionName", "EventName", "GroupName", "Items", "MeetingTitle", "OwnerTeam", "PollTitle",
  "RoleName", "Sessions", "TaskTitle", "TeamName", "TemplateName", "NewVenue", "OldVenue", "Venue",
  // Dates, counts and amounts.
  "Amount", "AttendanceRate", "AttentionCount", "ClosesAt", "Count", "DayAttended", "DayLabel", "DayTotal", "DueAt", "EndedOn",
  "EndsAt", "EventDate", "EventStart", "LastStatusAt", "MeetingCount", "MissingCount", "NewStartsAt", "OldStartsAt",
  "ReceivedOn", "StartsAt", "YearLabel",
  // Codes and sentences the sending service writes itself.
  "Action", "Alerts", "CancelledBy", "Change", "ChangeSummary", "Decision", "EventTitle", "Notice", "Online", "Role", "Self",
]);

/** The types whose title and summary are the message itself, written to be read there. */
const WRITTEN_FOR_THE_INBOX: Record<string, string[]> = {
  "operator.send": ["Title", "Summary"],
  "news.sent": ["Title", "Summary"],
};

describe("inbox texts carry no free text", () => {
  for (const { key, notification } of [...templates.map(({ meta }) => meta), ...inboxTypes]) {
    const inbox = notification?.inbox;
    if (!inbox) continue;
    it(key, () => {
      const unknown = [inbox.title, inbox.summary]
        .flatMap((part) => referencedVariables(part))
        .filter((name) => !ALLOWED.has(name) && !WRITTEN_FOR_THE_INBOX[key]?.includes(name));
      assert.deepEqual(unknown, [], `${key}: kutu metni denetlenmemiş alan okuyor`);
    });
  }
});
