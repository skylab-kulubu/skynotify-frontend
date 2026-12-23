/**
 * The mails about who gets into a team and who stays: club.team-invitation,
 * club.access-request and club.access-review. core-backend sends every
 * variable below on every mail, empty (or 0, or an empty list) when it does
 * not apply, but WaitingCount only on a mail about several requests; Notice says which mail it is. Counts are JSON numbers, YtuLogin the
 * text yes or no, Items a list; dates are "dd.MM.yyyy" in Istanbul.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { findTemplate } from "../../../emails";
import { findActions } from "./go-template";
import { fillSampleValues, referencedVariables, renderComponent, type SampleValues } from ".";

const CORE_SENDS: Record<string, string[]> = {
  "club.team-invitation": ["InviterName", "TeamName", "ExpiresAt", "InvitationsUrl", "DeclineUrl", "YtuLogin", "NoticeUrl"],
  "club.access-request": ["Notice", "WaitingCount", "RequesterName", "TeamName", "RequestsUrl", "ExpiresAt"],
  "club.access-review": ["Notice", "PendingCount", "TeamCount", "ClosesAt", "ReviewUrl", "KeptCount", "RemovedCount", "NotAppliedCount", "Items"],
};

const LONG_TEAM = "MOBILELAB-ARGE · Mobil Uygulama Geliştirme, Tasarım ve Kullanıcı Deneyimi Araştırmaları Ekibi";

async function rendered(key: string) {
  const template = findTemplate(key);
  assert.ok(template, `${key} is not in emails/index.ts`);
  const result = await renderComponent(template.Component);
  assert.ok(result.ok, `${key} does not render`);
  return { meta: template.meta, html: result.html, plainText: result.plainText };
}

/** The body with each `{{range .List}}…{{end}}` written out per element, as Go would; fillSampleValues leaves a range as written. */
function expandRanges(body: string, vars: SampleValues, as: "html" | "text"): string {
  const actions = findActions(body).map(({ start, end }) => ({ start, end, code: body.slice(start, end).replace(/^\{\{-?\s*|\s*-?\}\}$/g, "") }));
  const open = actions.findIndex(({ code }) => /^range\s/.test(code));
  if (open < 0) return body;
  let depth = 0;
  const close = actions.findIndex(({ code }, at) => {
    if (at < open) return false;
    if (/^(if|range|with)\s/.test(code)) depth += 1;
    if (code === "end") depth -= 1;
    return depth === 0;
  });
  const inside = body.slice(actions[open].end, actions[close].start);
  const list = vars[/^range\s+\.(\w+)$/.exec(actions[open].code)![1]] as SampleValues[];
  const written = list.map((element) => fillSampleValues(inside, element, { as })).join("");
  return body.slice(0, actions[open].start) + written + expandRanges(body.slice(actions[close].end), vars, as);
}

const words = (html: string) =>
  html
    .replace(/<style[\s\S]*?<\/style>/g, " ")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;|&apos;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .replace(/ ([,.;:)])/g, "$1");

/** The mail as a person reads it with exactly these values. */
async function received(key: string, vars: SampleValues) {
  const { meta, html, plainText } = await rendered(key);
  const rawHtml = fillSampleValues(expandRanges(html, vars, "html"), vars);
  const text = fillSampleValues(expandRanges(plainText, vars, "text"), vars, { as: "text" });
  const mail = { subject: fillSampleValues(meta.subject, vars, { as: "text" }), rawHtml, html: words(rawHtml), plainText: text.replace(/\s+/g, " ") };
  for (const part of [mail.subject, mail.rawHtml, mail.plainText]) {
    assert.doesNotMatch(part, /\{\{|«|undefined|null|<no value>/, `${key}: a value is missing`);
  }
  return mail;
}

/** Both bodies say each phrase, and neither says the others. */
function says(mail: { html: string; plainText: string }, phrases: string[], not: string[] = []) {
  for (const body of [mail.html, mail.plainText]) {
    for (const phrase of phrases) assert.ok(body.includes(phrase), `missing "${phrase}" in ${body}`);
    for (const phrase of not) assert.ok(!body.includes(phrase), `unexpected "${phrase}" in ${body}`);
  }
}

describe("the team access mails", () => {
  for (const [key, sends] of Object.entries(CORE_SENDS)) {
    it(`${key} is a System template that declares and reads exactly what core sends`, async () => {
      const { meta, html, plainText } = await rendered(key);
      assert.equal(meta.system, true);
      assert.deepEqual([...meta.variables].sort(), [...sends].sort());
      assert.deepEqual(Object.keys(meta.sample).sort(), [...sends].sort());
      assert.deepEqual([...referencedVariables(html)].sort(), [...sends].sort());
      for (const name of referencedVariables(plainText)) assert.ok(sends.includes(name), `${key}: the plain text reads ${name}`);
      for (const name of referencedVariables(meta.subject)) assert.ok(sends.includes(name), `${key}: the subject reads ${name}`);
    });
  }

  it("goes to members as required, e-mail only types; the invitation, to an address, is no type", async () => {
    const type = { category: null, required: true, defaultChannels: ["email"], lane: "system" };
    assert.deepEqual((await rendered("club.access-request")).meta.notification, type);
    assert.deepEqual((await rendered("club.access-review")).meta.notification, type);
    assert.equal((await rendered("club.team-invitation")).meta.notification, undefined);
  });
});

const invitation = {
  InviterName: "Ada Lovelace",
  TeamName: "WEBLAB · Web Geliştirme",
  ExpiresAt: "05.01.2027",
  InvitationsUrl: "https://my.example.com/davetler",
  DeclineUrl: "https://my.example.com/davet/reddet#t=q8Zr2LkV0xNw4TfH6yPa1cHn3Ks7Qw9L",
  YtuLogin: "no",
  NoticeUrl: "https://example.com/aydinlatma-metni.pdf",
};

describe("the team invitation", () => {
  const send = (vars: Partial<typeof invitation> = {}) => received("club.team-invitation", { ...invitation, ...vars });

  it("says who invited to which team, then what to do and until when", async () => {
    const mail = await send();
    assert.equal(mail.subject, "SKY LAB ekip daveti: WEBLAB · Web Geliştirme");
    says(
      mail,
      [
        "Ada Lovelace seni SKY LAB'de WEBLAB · Web Geliştirme ekibine davet etti.",
        "Katılmak için bu adresle devam et ve daveti 05.01.2027 tarihine kadar kabul et.",
      ],
      ["YTÜ"],
    );
    for (const url of [invitation.InvitationsUrl, invitation.DeclineUrl, invitation.NoticeUrl]) {
      assert.ok(mail.rawHtml.includes(`href="${url}"`), url);
      // Followed by a space or the end: a full stop would become part of the address.
      assert.match(mail.plainText, new RegExp(`${url.replace(/[.#?]/g, "\\$&")}( |$)`));
    }
  });

  it("sends a YTÜ address to the YTÜ sign-in", async () => {
    says(await send({ YtuLogin: "yes" }), ["Katılmak için YTÜ hesabınla giriş yap ve daveti 05.01.2027 tarihine kadar kabul et."], ["bu adresle devam et"]);
  });

  for (const YtuLogin of ["no", "false", "", undefined]) {
    it(`sends any other address on with itself: YtuLogin ${YtuLogin === undefined ? "missing" : `"${YtuLogin}"`}`, async () => {
      const vars: SampleValues = { ...invitation, YtuLogin };
      if (YtuLogin === undefined) delete vars.YtuLogin;
      const mail = await received("club.team-invitation", vars);
      says(mail, ["Katılmak için bu adresle devam et ve daveti 05.01.2027 tarihine kadar kabul et."], ["YTÜ"]);
    });
  }

  it("does without the inviter's name", async () => {
    says(
      await send({ InviterName: "" }),
      [
        "SKY LAB'de WEBLAB · Web Geliştirme ekibine davet edildin.",
        "Bu postayı, bu adres SKY LAB'de WEBLAB · Web Geliştirme ekibine davet edildiği için aldın. Katılmazsan davet 05.01.2027 tarihinde sona erer ve adresin davet kaydından silinir. Aydınlatma metni",
      ],
      ["Davet eden", "davet etti"],
    );
  });

  it("gives the information sentence once, with the privacy notice, and nothing beside it", async () => {
    const mail = await send();
    const sentence =
      "Bu postayı, Ada Lovelace bu adresi SKY LAB'de WEBLAB · Web Geliştirme ekibine davet ettiği için aldın. Katılmazsan davet 05.01.2027 tarihinde sona erer ve adresin davet kaydından silinir. Aydınlatma metni";
    for (const body of [mail.html, mail.plainText]) {
      assert.equal(body.split(sentence).length - 1, 1, body);
      assert.equal(body.split("Aydınlatma metni").length - 1, 1);
    }
  });

  it("has no place for the invited person's name", async () => {
    const { meta, html, plainText } = await rendered("club.team-invitation");
    // The mailer fills Email and FullName on every send; the mail reads neither.
    const person = ["FullName", "Email", "FirstName", "LastName", "InviteeName", "RecipientName", "recipientName", "firstName"];
    for (const part of [html, plainText, meta.subject]) {
      assert.deepEqual(referencedVariables(part).filter((name) => person.includes(name)), []);
    }
    const mail = await received("club.team-invitation", { ...invitation, ...Object.fromEntries(person.map((name) => [name, "Grace Hopper"])) });
    assert.doesNotMatch(mail.subject + mail.rawHtml + mail.plainText, /Grace Hopper|Merhaba/);
  });

  it("is sensitive: its decline link needs no sign-in, so no link of it is counted", async () => {
    const { meta } = await rendered("club.team-invitation");
    assert.equal(meta.contentSensitive, true);
    assert.deepEqual(meta.sensitiveVariables, ["DeclineUrl"]);
  });

  it("carries a long team name whole", async () => {
    const mail = await send({ TeamName: LONG_TEAM });
    says(mail, [`Ada Lovelace seni SKY LAB'de ${LONG_TEAM} ekibine davet etti.`]);
    assert.equal(mail.subject, `SKY LAB ekip daveti: ${LONG_TEAM}`);
  });
});

const request = {
  Notice: "new",
  RequesterName: "Ada Lovelace",
  TeamName: "WEBLAB · Web Geliştirme",
  RequestsUrl: "https://admin.example.com/my-teams/requests",
  ExpiresAt: "05.01.2027",
};

describe("the access request mail", () => {
  const send = (vars: Partial<typeof request> = {}) => received("club.access-request", { ...request, ...vars });
  const cases: { Notice: string; subject: string; says: string[]; not: string[] }[] = [
    {
      Notice: "new",
      subject: "Ekibe katılma talebi: WEBLAB · Web Geliştirme",
      says: [
        "Ada Lovelace, WEBLAB · Web Geliştirme ekibine katılmak istiyor. Talebi 05.01.2027 tarihine kadar onayla ya da reddet; yanıtlanmazsa süresi dolar.",
        "Talepleri Panelde Aç",
      ],
      not: ["hâlâ", "reddedildi", "süresi doldu", "Taleplerimi"],
    },
    {
      Notice: "reminder",
      subject: "Yanıt bekleyen katılma talebi: WEBLAB · Web Geliştirme",
      says: [
        "Ada Lovelace, WEBLAB · Web Geliştirme ekibine katılmak istiyor ve hâlâ yanıt bekliyor. Talebi 05.01.2027 tarihine kadar onayla ya da reddet; yanıtlanmazsa süresi dolar.",
        "Talepleri Panelde Aç",
      ],
      not: ["reddedildi", "süresi doldu", "Taleplerimi"],
    },
    {
      Notice: "denied",
      subject: "Katılma talebin reddedildi: WEBLAB · Web Geliştirme",
      says: [
        "WEBLAB · Web Geliştirme ekibine katılma talebin reddedildi. Aynı ekibe 30 gün sonra yeniden talep gönderebilirsin.",
        "Taleplerimi Gör",
      ],
      not: ["Ada Lovelace", "onayla", "süresi", "05.01.2027"],
    },
    {
      Notice: "expired",
      subject: "Katılma talebinin süresi doldu: WEBLAB · Web Geliştirme",
      says: [
        "WEBLAB · Web Geliştirme ekibine katılma talebin yanıtlanmadı ve süresi doldu. Katılmak istiyorsan yeniden talep gönder.",
        "Taleplerimi Gör",
      ],
      not: ["Ada Lovelace", "onayla", "reddedildi", "30 gün"],
    },
  ];

  for (const { Notice, subject, says: said, not } of cases) {
    it(`${Notice}: what happened, then what to do`, async () => {
      const mail = await send({ Notice });
      assert.equal(mail.subject, subject);
      says(mail, said, not);
      assert.ok(mail.rawHtml.includes(`href="${request.RequestsUrl}"`));
    });

    it(`${Notice}: no button without its address, and a long team name whole`, async () => {
      const mail = await send({ Notice, RequestsUrl: "", TeamName: LONG_TEAM });
      says(mail, [LONG_TEAM], ["Taleplerimi Gör", "Talepleri Panelde Aç"]);
      assert.doesNotMatch(mail.rawHtml, /href=""/);
    });

    it(`${Notice}: never carries the reason the person wrote`, async () => {
      const { meta, html, plainText } = await rendered("club.access-request");
      const names = ["Justification", "Reason", "RequestReason", "Note", "Message", "justification", "reason"];
      for (const part of [html, plainText, meta.subject]) {
        assert.deepEqual(referencedVariables(part).filter((name) => names.includes(name)), []);
      }
      const mail = await received("club.access-request", { ...request, Notice, ...Object.fromEntries(names.map((name) => [name, "React öğrenmek istiyorum"])) });
      assert.doesNotMatch(mail.subject + mail.rawHtml + mail.plainText, /React öğrenmek|[Gg]erekçe/);
    });
  }

  for (const Notice of ["new", "reminder"]) {
    it(`${Notice}: several requests are a count and the first last day, without a name`, async () => {
      const mail = await received("club.access-request", { ...request, Notice, WaitingCount: 3 });
      assert.equal(mail.subject, "Yanıt bekleyen 3 katılma talebi");
      says(
        mail,
        ["3 Katılma Talebi Yanıt Bekliyor", "İlk son gün 05.01.2027; yanıtlanmayan talebin süresi dolar.", "Talepleri Panelde Aç"],
        ["Ada Lovelace", request.TeamName, "Taleplerimi"],
      );
      assert.ok(mail.rawHtml.includes(`href="${request.RequestsUrl}"`));
    });

    it(`${Notice}: someone core cannot name is "Bir kişi"`, async () => {
      says(await send({ Notice, RequesterName: "" }), ["Bir kişi, WEBLAB · Web Geliştirme ekibine katılmak istiyor"], ["Talep eden"]);
    });
  }
});

const review = {
  Notice: "opened",
  PendingCount: 12,
  TeamCount: 2,
  ClosesAt: "30.06.2027",
  ReviewUrl: "https://admin.example.com/access-reviews",
  KeptCount: 0,
  RemovedCount: 0,
  NotAppliedCount: 0,
  Items: [] as SampleValues[],
};

const REVIEW_NOTICES = ["opened", "reminder", "escalated", "closing", "summary"];

const result = (Name: string, Kept: number, Removed: number, Pending: number, NotApplied = 0, PendingTwice = false) => ({ Name, Kept, Removed, Pending, NotApplied, PendingTwice });

describe("the access review mail", () => {
  const send = (vars: Partial<typeof review> = {}) => received("club.access-review", { ...review, ...vars });
  const ASK =
    'Her biri için 30.06.2027 tarihine kadar "Kalsın" ya da "Çıksın" seç. Dönem kapanınca "Çıksın" dediklerin uygulanır, karar vermediklerin değişmez.';

  const waiting: Record<string, { subject: string; says: string }> = {
    opened: {
      subject: "Erişim gözden geçirme açıldı: son gün 30.06.2027",
      says: "Erişim gözden geçirmesi açıldı. 2 ekipte 12 erişim kaydı kararını bekliyor.",
    },
    reminder: {
      subject: "Hatırlatma: erişim gözden geçirme, son gün 30.06.2027",
      says: "Erişim gözden geçirmesinde 2 ekipte 12 erişim kaydı hâlâ kararını bekliyor.",
    },
    closing: {
      subject: "Son hatırlatma: erişim gözden geçirme 30.06.2027 tarihinde kapanıyor",
      says: "Erişim gözden geçirmesi 30.06.2027 tarihinde kapanıyor. 2 ekipte 12 erişim kaydı hâlâ kararını bekliyor.",
    },
  };
  for (const [Notice, expected] of Object.entries(waiting)) {
    it(`${Notice}: how many wait, until when, and what the close does`, async () => {
      const mail = await send({ Notice });
      assert.equal(mail.subject, expected.subject);
      says(mail, [expected.says, ASK, "Gözden Geçirmeyi Aç"], ["yanıtsız", "kapandı"]);
      assert.ok(mail.rawHtml.includes(`href="${review.ReviewUrl}"`));
    });
  }

  it("escalated: what is still unanswered, team by team", async () => {
    const mail = await send({
      Notice: "escalated",
      Items: [{ Name: "WEBLAB · Web Geliştirme", Pending: 11 }, { Name: LONG_TEAM, Pending: 1 }],
    });
    assert.equal(mail.subject, "Yanıtsız erişim kayıtları: son gün 30.06.2027");
    says(
      mail,
      [
        "Erişim gözden geçirmesinde 2 ekipte 12 erişim kaydı hâlâ yanıtsız. Bu kayıtlara sen de 30.06.2027 tarihine kadar karar verebilirsin.",
        "WEBLAB · Web Geliştirme 11 yanıtsız",
        `${LONG_TEAM} 1 yanıtsız`,
      ],
      ["kaldı", "çıkarıldı"],
    );
  });

  for (const Notice of ["opened", "reminder", "escalated", "closing"]) {
    it(`${Notice}: records of teams and of something else together are only counted`, async () => {
      const mail = await send({
        Notice,
        PendingCount: 14,
        TeamCount: 0,
        Items: [{ Name: "WEBLAB · Web Geliştirme", Pending: 11 }, { Name: "Uygulama atamaları", Pending: 3 }],
      });
      says(mail, ["14 erişim kaydı"], ["ekipte"]);
    });
  }

  it("summary: the period's counts, then each team's", async () => {
    const mail = await send({
      Notice: "summary",
      PendingCount: 4,
      TeamCount: 3,
      KeptCount: 96,
      RemovedCount: 7,
      NotAppliedCount: 1,
      Items: [result("WEBLAB · Web Geliştirme", 40, 5, 0, 1), result("AGC", 0, 0, 4, 0, true), result(LONG_TEAM, 56, 2, 0)],
    });
    assert.equal(mail.subject, "Erişim gözden geçirme kapandı: dönem özeti");
    says(
      mail,
      [
        "Erişim gözden geçirmesi 30.06.2027 tarihinde kapandı. 4 erişim kaydı yanıtsız kaldı ve değişmedi.",
        "1 çıkarma uygulanamadı. Panelde bak ve gerekiyorsa elle çıkar.",
        "Kaldı 96 Çıkarıldı 7 Yanıtsız 4 Uygulanamadı 1",
        "WEBLAB · Web Geliştirme 40 kaldı · 5 çıkarıldı · 0 yanıtsız · 1 uygulanamadı",
        "AGC 0 kaldı · 0 çıkarıldı · 4 yanıtsız · iki dönemdir yanıtsız",
        `${LONG_TEAM} 56 kaldı · 2 çıkarıldı · 0 yanıtsız`,
        "Özeti Panelde Aç",
      ],
      ["Kalsın", "kararını bekliyor"],
    );
  });

  it("summary: a line per team, in order, however many", async () => {
    const Items = Array.from({ length: 40 }, (_, at) => result(`EKIP${at + 1} · Ekip`, at, 0, 0));
    const mail = await send({ Notice: "summary", PendingCount: 0, TeamCount: 40, KeptCount: 780, Items });
    for (const body of [mail.html, mail.plainText]) {
      const at = Items.map(({ Name, Kept }) => body.indexOf(`${Name} ${Kept} kaldı`));
      assert.ok(at.every((position, index) => position > (at[index - 1] ?? 0)), at.join(" "));
    }
    says(mail, ["Yanıtsız kayıt kalmadı."], ["çıkarma uygulanamadı", "iki dönemdir"]);
  });

  for (const Notice of REVIEW_NOTICES) {
    it(`${Notice}: counts of 0 and 1 read right`, async () => {
      const none = await send({ Notice, PendingCount: 0, TeamCount: 0 });
      says(none, [Notice === "summary" ? "Yanıtsız kayıt kalmadı." : "Karar bekleyen erişim kaydın yok."], ["0 ekipte", "0 erişim kaydı kararını", "0 erişim kaydı hâlâ", "Her biri için"]);
      const one = await send({ Notice, PendingCount: 1, TeamCount: 1 });
      says(one, [Notice === "summary" ? "1 erişim kaydı yanıtsız kaldı ve değişmedi." : "1 ekipte 1 erişim kaydı"]);
      // Records outside the teams: no team count.
      const outside = await send({ Notice, PendingCount: 1, TeamCount: 0 });
      says(outside, ["1 erişim kaydı"], ["ekipte"]);
    });

    it(`${Notice}: no list without Items and no button without its address`, async () => {
      const mail = await send({ Notice, ReviewUrl: "" });
      says(mail, [], ["Ekiplere göre", "Yanıtsız kayıtlar", "Gözden Geçirmeyi Aç", "Özeti Panelde Aç"]);
      assert.doesNotMatch(mail.rawHtml, /href=""/);
    });

    it(`${Notice}: names no person`, async () => {
      const { html, plainText } = await rendered("club.access-review");
      // Everything a list element is read by: a team's name and its counts.
      const fields = ["Name", "Kept", "Removed", "Pending", "NotApplied", "PendingTwice"];
      for (const body of [html, plainText]) {
        const read = new Set([...body.matchAll(/\{\{-?\s*(?:if\s+|range\s+|else if eq\s+|if eq\s+)?\.(\w+)/g)].map((match) => match[1]));
        assert.deepEqual([...read].filter((name) => ![...CORE_SENDS["club.access-review"], ...fields].includes(name)), []);
      }
      const names = Object.fromEntries(["FullName", "Email", "SubjectName", "ReviewerName", "ActorName", "People"].map((name) => [name, "Grace Hopper"]));
      const mail = await received("club.access-review", { ...review, Notice, ...names, Items: [{ ...result("AGC", 1, 1, 1), ...names }] });
      assert.doesNotMatch(mail.subject + mail.rawHtml + mail.plainText, /Grace Hopper|Merhaba/);
    });
  }
});
