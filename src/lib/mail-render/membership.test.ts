/**
 * The membership mails core-backend sends by key when a person is added to a
 * Group or removed from one (core-backend docs/team-membership-mail.md): a
 * team's, a Privileged Group's and any other Group's. The seed writes them
 * from emails/; core passes exactly the variables listed here, so a template
 * that reads another one would print `<no value>`, and one that drops one
 * would lose what core sends.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { findTemplate } from "../../../emails";
import { fillSampleValues, referencedVariables, renderComponent } from ".";

/** What core-backend's teammail.Service passes for each key, beside Email and FullName. */
const CORE_SENDS: Record<string, string[]> = {
  "club.team-membership": ["TeamName", "Action", "Role", "EffectiveAt", "LeaderName"],
  "club.role-membership": ["GroupName", "Role", "Action", "EffectiveAt", "ActorName"],
  "club.group-membership": ["GroupName", "Action", "EffectiveAt", "ActorName"],
};

/** The account center's page of the person's Groups and roles. */
const PERMISSIONS = "https://my.yildizskylab.com/permissions";

async function rendered(key: string) {
  const template = findTemplate(key);
  assert.ok(template, `${key} is not in emails/index.ts`);
  const result = await renderComponent(template.Component);
  assert.ok(result.ok, `${key} does not render`);
  return { meta: template.meta, html: result.html };
}

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;|&apos;|&#39;/g, "'").replace(/\s+/g, " ");

describe("the membership mails", () => {
  for (const [key, variables] of Object.entries(CORE_SENDS)) {
    it(`${key} is seeded, visible to operators and reads what core sends`, async () => {
      const { meta, html } = await rendered(key);
      // No code or link that acts as the recipient: an operator may read a send.
      assert.equal(meta.contentSensitive, false);
      assert.equal(meta.system, false);
      assert.deepEqual([...meta.variables].sort(), [...variables].sort());
      assert.deepEqual(Object.keys(meta.sample).sort(), [...variables].sort());
      const referenced = [...referencedVariables(html)].filter((name) => name !== "Email" && name !== "FullName");
      assert.deepEqual(referenced.sort(), [...variables].sort());
    });

    it(`${key} is a required, system lane Notification type by e-mail and the inbox, and opens the permissions page`, async () => {
      const { meta, html } = await rendered(key);
      const n = meta.notification;
      assert.deepEqual(
        n && { required: n.required, lane: n.lane, channels: n.defaultChannels, category: n.category, link: n.inbox?.link },
        { required: true, lane: "system", channels: ["email", "inbox"], category: null, link: PERMISSIONS },
      );
      assert.ok(html.includes(`href="${PERMISSIONS}"`), "the button");
    });
  }

  // Roles reach the apps with the next token refresh, at most five minutes
  // (ticket ekip-yetkileri 05): an addition says so, a removal does not.
  const WAIT = "Yeni yetkilerin en geç 5 dakika içinde gelir; açık sayfaları yenile.";
  const additions: Record<string, Record<string, string>> = {
    "club.team-membership": { TeamName: "WEBLAB · Web Geliştirme", Action: "added", Role: "member", EffectiveAt: "22.10.2026", LeaderName: "" },
    "club.role-membership": { GroupName: "YK · Yönetim Kurulu", Role: "board", Action: "added", EffectiveAt: "22.10.2026", ActorName: "" },
    "club.group-membership": { GroupName: "ARGE · Ar-Ge", Action: "added", EffectiveAt: "22.10.2026", ActorName: "" },
  };
  for (const [key, sample] of Object.entries(additions)) {
    it(`${key} says when new permissions arrive, only on an addition`, async () => {
      const { html } = await rendered(key);
      const added = text(fillSampleValues(html, sample));
      const removed = text(fillSampleValues(html, { ...sample, Action: "removed" }));
      assert.ok(added.includes(WAIT), added);
      assert.ok(!removed.includes(WAIT), removed);
    });
  }

  // The heading never names the board or says a membership ended: the Group
  // may be a subgroup (/UYELER/YK/BASKAN), and the person may sit in another
  // management Group still. The root travels in the text only.
  const roleCases: { sample: Record<string, string>; says: string[]; not: string[] }[] = [
    {
      sample: { GroupName: "YK · Yönetim Kurulu", Role: "board", Action: "added", EffectiveAt: "12.10.2026", ActorName: "Ayşe Yılmaz" },
      says: ["Bir Yönetim Grubuna Eklendin", "YK · Yönetim Kurulu grubuna eklendin", "Yönetim Kurulu'na bağlı", "Bu grubun yönetim yetkileri", "İşlemi yapan", "Ayşe Yılmaz", "beklemiyorsan"],
      not: ["çıkarıldın", "Denetim", "Kurulu'na Eklendin"],
    },
    {
      sample: { GroupName: "BASKAN", Role: "board", Action: "removed", EffectiveAt: "12.10.2026", ActorName: "Ayşe Yılmaz" },
      says: [
        "Bir Yönetim Grubundan Çıkarıldın",
        "BASKAN grubundan çıkarıldın",
        "Yönetim Kurulu'na bağlı",
        "Bu grup üzerinden gelen yetkiler hesabından kaldırıldı.",
        "İşlemi yapan",
        "beklemiyorsan",
      ],
      not: ["Sona Erdi", "üyeliğin devam ediyor", "yönetim yetkilerin hesabından kaldırıldı", "eklendin"],
    },
    {
      sample: { GroupName: "DK · Denetim Kurulu", Role: "audit", Action: "removed", EffectiveAt: "12.10.2026", ActorName: "" },
      says: ["Bir Yönetim Grubundan Çıkarıldın", "Denetim Kurulu'na bağlı", "Bu grup üzerinden gelen yetkiler"],
      not: ["İşlemi yapan", "eklendin", "Sona Erdi"],
    },
    {
      sample: { GroupName: "ADMIN", Role: "admin", Action: "added", EffectiveAt: "12.10.2026", ActorName: "" },
      says: ["Bir Yönetim Grubuna Eklendin", "yönetici grubuna bağlı"],
      not: ["Kurulu"],
    },
    {
      sample: { GroupName: "OPS", Role: "privileged", Action: "removed", EffectiveAt: "12.10.2026", ActorName: "" },
      says: ["Bir Yönetim Grubundan Çıkarıldın", "yönetim gruplarından biri"],
      not: ["Kurulu"],
    },
  ];
  for (const { sample, says, not } of roleCases) {
    it(`club.role-membership words a ${sample.Role} ${sample.Action} of ${sample.GroupName}`, async () => {
      const { html } = await rendered("club.role-membership");
      const shown = text(fillSampleValues(html, sample));
      for (const phrase of says) assert.ok(shown.includes(phrase), `missing "${phrase}" in ${shown}`);
      for (const phrase of not) assert.ok(!shown.includes(phrase), `unexpected "${phrase}" in ${shown}`);
    });
  }

  it("club.group-membership names the Group, added or removed", async () => {
    const { html } = await rendered("club.group-membership");
    const added = text(fillSampleValues(html, { GroupName: "ARGE · Ar-Ge", Action: "added", EffectiveAt: "12.10.2026", ActorName: "Ayşe Yılmaz" }));
    assert.ok(added.includes("Bir Gruba Eklendin") && added.includes("ARGE · Ar-Ge grubuna eklendin") && added.includes("Ayşe Yılmaz"), added);
    const removed = text(fillSampleValues(html, { GroupName: "ESKI-EDITORLER", Action: "removed", EffectiveAt: "12.10.2026", ActorName: "" }));
    assert.ok(removed.includes("Bir Gruptan Çıkarıldın") && removed.includes("ESKI-EDITORLER grubundan çıkarıldın"), removed);
    assert.ok(!removed.includes("İşlemi yapan") && !removed.includes("eklendin"), removed);
  });
});
