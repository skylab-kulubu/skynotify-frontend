import * as React from "react";
import { Context, Cta, Paragraph, RowItem, Rows, RowsEnd, Shell, Strong, Title } from "./theme";
import { elseBranch, elseIfEq, end, ifSet, v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "club.access-request",
  name: "Kulüp · Ekibe Katılma Talebi",
  subject:
    "{{if .WaitingCount}}Yanıt bekleyen {{.WaitingCount}} katılma talebi{{else}}{{if eq .Notice `denied`}}Katılma talebin reddedildi{{else if eq .Notice `expired`}}Katılma talebinin süresi doldu{{else if eq .Notice `reminder`}}Yanıt bekleyen katılma talebi{{else}}Ekibe katılma talebi{{end}}: {{.TeamName}}{{end}}",
  system: true,
  // Names, a team and a date; the links need a sign-in.
  contentSensitive: false,
  brand: "account",
  trigger:
    "core-backend, bir kişi bir ekibe katılmak istediğinde (Notice): `new` talep açılınca ve `reminder` 7. günde hâlâ yanıtsızsa, talebe karar verecek kişilere; `denied` reddedilince ve `expired` süresi dolunca, talep edene. Onayda bu posta gitmez, olağan club.team-membership postası gider. Zorunlu bildirim türü, yalnız e-posta, system şeridi. Karar verene 24 saatte en çok bir posta gider; WaitingCount yalnız posta birden çok talebi anlatıyorsa gelir (JSON sayısı) ve posta o zaman sayıyı ve en yakın son günü yazar, kişi ve ekip adını yazmaz. Öteki değişkenler her zaman gelir, uymayan boştur: RequesterName yalnız `new` ve `reminder`'da okunur; adı gösterilemeyen kişide boştur. RequestsUrl alıcının gideceği sayfadır (karar verene panelin talepler sayfası, talep edene kendi talepleri), boşsa düğme görünmez. ExpiresAt \"dd.MM.yyyy\" (İstanbul). Talebin gerekçesi gönderilmez; panelde okunur.",
  // Notice: `new`, `reminder`, `denied` or `expired`; it says which mail this
  // is and who reads it. The person's written reason has no variable here.
  // WaitingCount is absent, or above 1 on a mail about several requests.
  variables: ["Notice", "WaitingCount", "RequesterName", "TeamName", "RequestsUrl", "ExpiresAt"],
  requiredVariables: [
    { name: "Notice", reason: "Postanın türü (yeni talep, hatırlatma, ret, süre dolumu); kaldırılırsa posta hangisi olduğunu söyleyemez." },
    { name: "TeamName", reason: "Hangi ekibe katılmak istendiği; kaldırılırsa posta talebi adlandırmaz." },
  ],
  // By e-mail only for now: an inbox text needs the pages its item opens.
  notification: { category: null, required: true, defaultChannels: ["email"], lane: "system" },
  sample: {
    Notice: "new",
    WaitingCount: 0,
    RequesterName: "Ada Lovelace",
    TeamName: "WEBLAB · Web Geliştirme",
    RequestsUrl: "https://admin.example.com/my-teams/requests",
    ExpiresAt: "05.01.2027",
  },
};

/** Requests to join a team: one or several to those who decide, or one's outcome to the person who asked. */
export default function ClubAccessRequest() {
  const several = ifSet("WaitingCount");
  const denied = elseIfEq("Notice", "denied");
  const expired = elseIfEq("Notice", "expired");
  const reminder = elseIfEq("Notice", "reminder");
  const team = <Strong>{v("TeamName")}</Strong>;
  const requester = (
    <>
      {ifSet("RequesterName")}
      <Strong>{v("RequesterName")}</Strong>
      {elseBranch}Bir kişi{end}
    </>
  );
  // The two notices to those who decide: who asks, and until when.
  const deciderRows = (
    <Rows>
      <RowItem label="Ekip">{v("TeamName")}</RowItem>
      {ifSet("RequesterName")}
      <RowItem label="Talep eden">{v("RequesterName")}</RowItem>
      {end}
      <RowItem label="Son gün">{v("ExpiresAt")}</RowItem>
      <RowsEnd />
    </Rows>
  );
  const button = (label: string) => (
    <>
      {ifSet("RequestsUrl")}
      <Cta href={v("RequestsUrl")}>{label}</Cta>
      {end}
    </>
  );
  return (
    <Shell
      preview={`${several}İlk son gün ${v("ExpiresAt")}. Onayla ya da reddet.${denied}Talebin kabul edilmedi.${expired}Talebin yanıtlanmadan kapandı.${elseBranch}${v("ExpiresAt")} tarihine kadar onayla ya da reddet.${end}`}
      brand="account"
      reason={null}
    >
      {several}
      <Context tone="wait">Ekibe katılma talepleri</Context>
      <Title>{v("WaitingCount")} Katılma Talebi Yanıt Bekliyor</Title>
      <Paragraph>
        Sen karar verebilirsin. İlk son gün <Strong>{v("ExpiresAt")}</Strong>; yanıtlanmayan talebin süresi dolar.
      </Paragraph>
      {button("Talepleri Panelde Aç")}

      {denied}
      <Context tone="bad">{v("TeamName")}</Context>
      <Title>Katılma Talebin Reddedildi</Title>
      <Paragraph>
        {team} ekibine katılma talebin reddedildi. Aynı ekibe 30 gün sonra yeniden talep gönderebilirsin.
      </Paragraph>
      {button("Taleplerimi Gör")}

      {expired}
      <Context tone="neutral">{v("TeamName")}</Context>
      <Title>Katılma Talebinin Süresi Doldu</Title>
      <Paragraph>
        {team} ekibine katılma talebin yanıtlanmadı ve süresi doldu. Katılmak istiyorsan yeniden talep gönder.
      </Paragraph>
      {button("Taleplerimi Gör")}

      {reminder}
      <Context tone="wait">{v("TeamName")}</Context>
      <Title>Katılma Talebi Yanıt Bekliyor</Title>
      <Paragraph>
        {requester}, {team} ekibine katılmak istiyor ve hâlâ yanıt bekliyor. Talebi <Strong>{v("ExpiresAt")}</Strong> tarihine kadar onayla ya
        da reddet; yanıtlanmazsa süresi dolar.
      </Paragraph>
      {deciderRows}
      {button("Talepleri Panelde Aç")}

      {elseBranch}
      <Context tone="wait">{v("TeamName")}</Context>
      <Title>Ekibe Katılma Talebi</Title>
      <Paragraph>
        {requester}, {team} ekibine katılmak istiyor. Talebi <Strong>{v("ExpiresAt")}</Strong> tarihine kadar onayla ya da reddet;
        yanıtlanmazsa süresi dolar.
      </Paragraph>
      {deciderRows}
      {button("Talepleri Panelde Aç")}
      {end}
    </Shell>
  );
}
