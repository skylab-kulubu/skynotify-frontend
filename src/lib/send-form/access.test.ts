/**
 * Who may send what (ticket 16), as skynotify-backend decides it: a send to a
 * mailing list or to a Forms source needs `mails:write`, a send to one person
 * `mails:send` or `mails:write` (main.go). Anyone who can use SkyNotify may submit a send for
 * approval instead (ticket 20, `POST /mail_approvals`). The form reads Mail
 * templates to offer one and lists to pick one, so it needs their read roles
 * whichever way the send goes. The page itself is gated by RoleGate
 * (access.ts requiredRolesFor); this says what it offers.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { accessOf, ROLE } from "../roles";
import { approvalNote, defaultAudience, directSend, formAudience, pinAudience, sendAccess } from "./access";

const roles = (...granted: string[]) => accessOf([ROLE.access, ...granted]).can;

describe("what the send form offers", () => {
  it("offers a list and people, sent at once, to a writer who reads templates and lists, and the send's page to a reader of sends", () => {
    assert.deepEqual(sendAccess(roles(ROLE.templatesRead, ROLE.listsRead, ROLE.mailsWrite, ROLE.mailsRead)), {
      list: true,
      people: true,
      send: { list: true, people: true, form: true },
      detail: true,
      listNote: null,
    });
  });

  it("sends only to people with mails:send, and offers a list for approval", () => {
    const access = sendAccess(roles(ROLE.templatesRead, ROLE.listsRead, ROLE.mailsSend));
    assert.deepEqual(access, { list: true, people: true, send: { list: false, people: true, form: false }, detail: false, listNote: null });
  });

  it("offers a list and people for approval to someone who reads templates and lists and sends nothing", () => {
    const access = sendAccess(roles(ROLE.templatesRead, ROLE.listsRead));
    assert.deepEqual(access, { list: true, people: true, send: { list: false, people: false, form: false }, detail: false, listNote: null });
  });

  it("does not offer a list it cannot show, and says why", () => {
    const writer = sendAccess(roles(ROLE.templatesRead, ROLE.mailsWrite));
    assert.equal(writer.list, false);
    assert.equal(writer.people, true);
    assert.deepEqual(writer.send, { list: false, people: true, form: true });
    assert.equal(writer.listNote, "Listeleri göremezsin; kişilere gönderebilirsin.");
    const member = sendAccess(roles(ROLE.templatesRead));
    assert.equal(member.listNote, "Listeleri göremezsin; kişilere gönderimi onaya sunabilirsin.");
  });

  it("offers nothing without a template to send", () => {
    assert.deepEqual(sendAccess(roles(ROLE.listsRead, ROLE.mailsWrite)), {
      list: false,
      people: false,
      send: { list: false, people: false, form: false },
      detail: false,
      listNote: null,
    });
    assert.equal(sendAccess(accessOf([ROLE.templatesRead, ROLE.mailsWrite, ROLE.listsRead]).can).people, false);
  });
});

describe("whether the audience chosen is sent at once or submitted for approval", () => {
  it("is sent at once where the viewer may send to it", () => {
    const sender = sendAccess(roles(ROLE.templatesRead, ROLE.listsRead, ROLE.mailsSend));
    assert.equal(directSend(sender, "people"), true);
    assert.equal(directSend(sender, "list"), false);
    const member = sendAccess(roles(ROLE.templatesRead, ROLE.listsRead));
    assert.equal(directSend(member, "people"), false);
    assert.equal(directSend(member, "list"), false);
  });

  // Forms respondents are a bulk audience like a list: mails:send, which opens
  // single mails, submits them for approval.
  it("sends to Forms respondents at once only with mails:write", () => {
    assert.equal(directSend(sendAccess(roles(ROLE.templatesRead, ROLE.mailsWrite)), "form"), true);
    const sender = sendAccess(roles(ROLE.templatesRead, ROLE.listsRead, ROLE.mailsSend));
    assert.equal(directSend(sender, "form"), false);
    assert.equal(
      approvalNote(sender, "form"),
      "Forms yanıtlayanlarına doğrudan gönderme yetkin yok; bir onaycı onaylayınca gider.",
    );
  });

  // Forms' fallback when SkyNotify cannot prepare a source puts the respondents
  // among people (Eski aktarım); they are still Forms respondents.
  it("sends people a legacy Forms transfer added at once only with mails:write", () => {
    const sender = sendAccess(roles(ROLE.templatesRead, ROLE.listsRead, ROLE.mailsSend));
    assert.equal(directSend(sender, "people"), true);
    assert.equal(directSend(sender, "people", { legacyForms: true }), false);
    assert.equal(
      approvalNote(sender, "people", { legacyForms: true }),
      "Forms yanıtlayanlarına doğrudan gönderme yetkin yok; bir onaycı onaylayınca her kişiye ayrı gider. Onaya en çok 100 kişi sunulur.",
    );
    const writer = sendAccess(roles(ROLE.templatesRead, ROLE.mailsWrite));
    assert.equal(directSend(writer, "people", { legacyForms: true }), true);
    assert.equal(approvalNote(writer, "people", { legacyForms: true }), null);
    assert.equal(directSend(sender, "list", { legacyForms: true }), false);
  });
});

describe("what the form says when a send goes for approval", () => {
  it("names the role a direct send would take, and says how many people one request takes", () => {
    const member = sendAccess(roles(ROLE.templatesRead, ROLE.listsRead));
    assert.equal(
      approvalNote(member, "list"),
      "Bu listeye doğrudan gönderme yetkin yok; bir onaycı onaylayınca gider.",
    );
    assert.equal(
      approvalNote(member, "people"),
      "Doğrudan gönderme yetkin yok; bir onaycı onaylayınca her kişiye ayrı gider. Onaya en çok 100 kişi sunulur.",
    );
  });

  // A resubmission goes for approval whoever resubmits it.
  it("says only how many people a resubmission takes", () => {
    const sender = sendAccess(roles(ROLE.templatesRead, ROLE.listsRead, ROLE.mailsWrite));
    assert.equal(approvalNote(sender, "people", { resubmit: true }), "Onaya en çok 100 kişi sunulur.");
    assert.equal(approvalNote(sender, "list", { resubmit: true }), null);
  });

  it("says nothing where the viewer sends at once", () => {
    const sender = sendAccess(roles(ROLE.templatesRead, ROLE.listsRead, ROLE.mailsWrite));
    assert.equal(approvalNote(sender, "list"), null);
    assert.equal(approvalNote(sender, "people"), null);
  });
});

describe("the audience the form starts on", () => {
  // Starting on a list the viewer cannot send to would turn the form's main
  // action, and Enter, into a submission for approval.
  it("is one the viewer sends to at once: a list with mails:write, else people with mails:send", () => {
    assert.equal(defaultAudience(sendAccess(roles(ROLE.templatesRead, ROLE.listsRead, ROLE.mailsWrite)), { presetList: false }), "list");
    assert.equal(defaultAudience(sendAccess(roles(ROLE.templatesRead, ROLE.listsRead, ROLE.mailsSend)), { presetList: false }), "people");
    assert.equal(defaultAudience(sendAccess(roles(ROLE.templatesRead, ROLE.mailsWrite)), { presetList: false }), "people");
  });

  it("is a list for someone who sends nothing and can pick one, and people for someone who cannot", () => {
    assert.equal(defaultAudience(sendAccess(roles(ROLE.templatesRead, ROLE.listsRead)), { presetList: false }), "list");
    assert.equal(defaultAudience(sendAccess(roles(ROLE.templatesRead)), { presetList: false }), "people");
  });

  // superadmin links an Event's list: the list it names is what the sender came for.
  it("is the list a link names, wherever the viewer can pick it", () => {
    assert.equal(defaultAudience(sendAccess(roles(ROLE.templatesRead, ROLE.listsRead, ROLE.mailsSend)), { presetList: true }), "list");
    assert.equal(defaultAudience(sendAccess(roles(ROLE.templatesRead, ROLE.mailsSend)), { presetList: true }), "people");
  });
});

// Ekip postası (ekip-postasi 05): a Leader's Teams are the form's first audience, and always go for approval.
describe("the Team audience", () => {
  it("is where the form starts for a Leader, unless a link names a list they can pick", () => {
    assert.equal(defaultAudience(sendAccess(roles(ROLE.templatesRead)), { presetList: false, teams: true }), "team");
    assert.equal(defaultAudience(sendAccess(roles(ROLE.templatesRead, ROLE.listsRead, ROLE.mailsWrite)), { presetList: false, teams: true }), "team");
    assert.equal(defaultAudience(sendAccess(roles(ROLE.templatesRead, ROLE.listsRead)), { presetList: true, teams: true }), "list");
    assert.equal(defaultAudience(sendAccess(roles(ROLE.templatesRead)), { presetList: true, teams: true }), "team");
  });

  it("is never sent at once, and says so", () => {
    const writer = sendAccess(roles(ROLE.templatesRead, ROLE.listsRead, ROLE.mailsWrite, ROLE.mailsSend));
    assert.equal(directSend(writer, "team"), false);
    assert.match(approvalNote(writer, "team") ?? "", /onaya sunulur/);
    assert.match(approvalNote(writer, "team", { resubmit: true }) ?? "", /onaya sunulur/);
  });
});

// Inceleme takibi (#162): a Team audience with no Team to pick never holds the form.
describe("the audience the form shows", () => {
  const member = sendAccess(roles(ROLE.templatesRead, ROLE.listsRead));
  const person = sendAccess(roles(ROLE.templatesRead));

  it("is the one chosen, else the start, which is Ekibim once Teams come", () => {
    assert.equal(formAudience(null, { access: member, presetList: false, teams: 0 }), "list");
    assert.equal(formAudience(null, { access: member, presetList: false, teams: 2 }), "team");
    assert.equal(formAudience("people", { access: member, presetList: false, teams: 2 }), "people");
    assert.equal(formAudience("team", { access: member, presetList: false, teams: 2 }), "team");
  });

  it("falls back from Teams to the start when there is no Team (switch off, core not answering, leadership over)", () => {
    assert.equal(formAudience("team", { access: member, presetList: false, teams: 0 }), "list");
    assert.equal(formAudience("team", { access: person, presetList: false, teams: 0 }), "people");
  });

  it("keeps the team seat on its Teams", () => {
    assert.equal(formAudience(null, { access: sendAccess(accessOf([], { teamSeat: true }).can), presetList: false, teams: 0, teamSeat: true }), "team");
    assert.equal(formAudience("people", { access: sendAccess(accessOf([], { teamSeat: true }).can), presetList: false, teams: 1, teamSeat: true }), "team");
  });
});

// Son bakış (#162): the Teams load beside the form; what the sender already chose stays.
describe("the audience once the sender acts", () => {
  const member = sendAccess(roles(ROLE.templatesRead, ROLE.listsRead));

  it("stays on the list or people the sender worked on when the Teams come later", () => {
    const shownBefore = formAudience(null, { access: member, presetList: false, teams: 0 });
    assert.equal(shownBefore, "list");
    const pinned = pinAudience(null, shownBefore);
    assert.equal(formAudience(pinned, { access: member, presetList: false, teams: 2 }), "list");
    assert.equal(formAudience(pinAudience(null, "people"), { access: member, presetList: false, teams: 2 }), "people");
  });

  it("moves to Ekibim when the Teams come only while the sender has done nothing", () => {
    assert.equal(formAudience(null, { access: member, presetList: false, teams: 2 }), "team");
  });

  it("keeps an audience already chosen", () => {
    assert.equal(pinAudience("team", "list"), "team");
  });
});

