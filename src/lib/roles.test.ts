/** What a token's roles come to, as SkyNotify answers it itself (`GET /v1/me/access`). */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PERMISSIONS } from "./access";
import { ROLE, accessOf, rolesFor } from "./roles";

const held = (roles: readonly string[], seat?: { teamSeat: boolean }) => {
  const { entry, can } = accessOf(roles, seat);
  return [entry, ...PERMISSIONS.filter((permission) => can[permission])];
};

describe("what the roles let someone do", () => {
  it("is nothing without skynotify:access, whatever else the token carries", () => {
    assert.deepEqual(held(Object.values(ROLE).filter((role) => role !== ROLE.access)), ["none"]);
  });

  it("is only their own requests with access alone, and for the team seat whatever role the token carries", () => {
    assert.deepEqual(held([ROLE.access]), ["roles", "approval.read_own"]);
    assert.deepEqual(held([], { teamSeat: true }), ["team_seat", "approval.read_own"]);
    assert.deepEqual(held([ROLE.mailsApprove, ROLE.templatesRead], { teamSeat: true }), ["team_seat", "approval.read_own"]);
    assert.deepEqual(held([ROLE.access], { teamSeat: true }), ["roles", "approval.read_own"]);
  });

  it("is to read everything and change nothing for DK", () => {
    assert.deepEqual(held([ROLE.access, ROLE.mailsRead, ROLE.auditRead]), [
      "roles",
      "template.read",
      "list.read",
      "send.read",
      "send.read_content_views",
      "approval.read_own",
      "approval.read_any",
      "suppression.read",
      "suppression.read_bounces",
      "suppression.read_reactivations",
      "csv_download.read",
      "test_mail.read",
    ]);
  });

  it("is to compose and submit people for approval for a team leader, and a list too with lists:read", () => {
    assert.deepEqual(held([ROLE.access, ROLE.templatesRead]), ["roles", "template.read", "send.draft", "approval.read_own", "approval.submit"]);
    assert.ok(accessOf([ROLE.access, ROLE.templatesRead, ROLE.listsRead]).can["approval.submit_to_list"]);
  });

  it("is to send at once to everyone and to control every send only with mails:write and mails:send together", () => {
    const both = accessOf([ROLE.access, ROLE.mailsWrite, ROLE.mailsSend]).can;
    const write = accessOf([ROLE.access, ROLE.mailsWrite]).can;
    const send = accessOf([ROLE.access, ROLE.mailsSend]).can;
    for (const permission of ["send.control_any", "send.retry_any", "news.send"] as const) {
      assert.deepEqual([both[permission], write[permission], send[permission]], [true, false, false], permission);
    }
  });
});

describe("the roles a page names to one who may not open it", () => {
  it("are any one of those that give its permission", () => {
    assert.deepEqual(rolesFor("list.read"), ["skynotify:lists:read", "skynotify:mails:read"]);
    assert.deepEqual(rolesFor("approval.submit"), ["skynotify:templates:read"]);
    assert.deepEqual(rolesFor("news.send"), ["skynotify:mails:write ve skynotify:mails:send"]);
    assert.deepEqual(rolesFor(null), []);
  });
});
