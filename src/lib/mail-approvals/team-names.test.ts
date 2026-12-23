import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { json, scriptedClient } from "../api/testing";
import { accessOf, ROLE } from "../roles";
import { fetchTeamNames, teamNamesOf } from "./team-names";

const WEB = "6d3c9f8e-2a4b-4c1d-8e7f-1a2b3c4d5e6f";
const ALGO = "7e4d0a9f-3b5c-4d2e-9f80-2b3c4d5e6f70";

const APPROVER = accessOf([ROLE.access, ROLE.mailsApprove]).can;
const LIST_READING_APPROVER = accessOf([ROLE.access, ROLE.mailsApprove, ROLE.listsRead]).can;
const DK = accessOf([ROLE.access, ROLE.mailsRead, ROLE.auditRead]).can;

describe("a Team request's Teams by name", () => {
  it("takes the names it was given, then the viewer's own Teams", async () => {
    const { api, calls } = scriptedClient(
      json(200, { teams: [{ id: ALGO, path: "/UYELER/ARGE/ALGOLAB", code: "ALGOLAB", display_name: { tr: "Algolab" }, parent_id: null, depth: 0, category: "", recipient_count: 1 }] }),
    );
    const names = teamNamesOf(await fetchTeamNames(api, [WEB, ALGO], { known: { [WEB]: "WEBLAB" }, can: APPROVER }));
    assert.equal(names(WEB.toUpperCase()), "WEBLAB");
    assert.equal(names(ALGO), "Algolab");
    assert.equal(calls.length, 1);
  });

  it("reads each group still unnamed for one who reads the lists, though they may submit to none", async () => {
    for (const can of [LIST_READING_APPROVER, DK]) {
      assert.equal(can["approval.submit_to_list"], false);
      const { api, calls } = scriptedClient(json(404, { code: "team_mail.off" }), json(200, { id: ALGO, name: "ALGOLAB" }));
      const names = teamNamesOf(await fetchTeamNames(api, [WEB, ALGO], { known: { [WEB]: "WEBLAB" }, can }));
      assert.equal(names(ALGO), "ALGOLAB");
      assert.match(calls[1].url, new RegExp(`/mailing_lists/${ALGO}$`));
    }
  });

  it("asks for no list for an approver who reads none, and leaves the Team unnamed", async () => {
    const { api, calls } = scriptedClient(json(403, { code: "server.forbidden" }));
    assert.equal(teamNamesOf(await fetchTeamNames(api, [ALGO], { can: APPROVER }))(ALGO), null);
    assert.equal(calls.length, 1);
  });

  it("asks nothing when every Team is named", async () => {
    const { api, calls } = scriptedClient();
    await fetchTeamNames(api, [WEB], { known: { [WEB]: "WEBLAB" }, can: DK });
    assert.equal(calls.length, 0);
  });
});
