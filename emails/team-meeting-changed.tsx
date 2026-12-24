import * as React from "react";
import { Context, Cta, RowItem, Rows, RowsEnd, Shell, Title, teamTaskPreferences } from "./theme";
import { cond, elseBranch, elseIfEq, end, ifEq, ifSet, v } from "./go";
import type { TemplateMeta } from "./types";

/** What the change is, in one phrase per case. */
const byChange = (cancelled: string, restored: string, both: string, hour: string, place: string) =>
  `${ifEq("Change", "cancelled")}${cancelled}${elseIfEq("Change", "restored")}${restored}${elseBranch}${cond("OldStartsAt", cond("OldVenue", both, hour), place)}${end}`;

const headline = byChange(
  "toplantı iptal edildi",
  "iptal edilen toplantı yapılacak",
  "toplantının saati ve yeri değişti",
  "toplantının saati değişti",
  "toplantının yeri değişti",
);

export const meta: TemplateMeta = {
  key: "team.meeting.changed",
  name: "Ekip · Toplantı Değişti",
  subject: `${v("TeamName")}: ${headline}`,
  system: true,
  contentSensitive: false,
  brand: "skylab",
  trigger:
    "core-backend, hatırlatması gitmiş, değişikliği daha önce duyurulmuş ya da başlangıcına 24 saatten az kalmış ekip toplantısı iptal edilince, iptali geri alınınca, saati ya da yeri değişince; değiştiren hariç toplantının kapsamındaki kişilere. İki dakika içinde geri alınan değişiklik gitmez, art arda gelenler tek haberdir. Çevrim içi bağlantı gelmez, toplantının sayfasındadır. expires_at toplantının bitişidir. Bildirim türü kayıtlı (isteğe bağlı, kutu + e-posta, system şeridi): POST /v1/notifications ile gider, e-posta kişinin o ekipteki tercihine bakar, kutu her zaman yazılır. Her değişken her zaman gelir; değişmeyenin eskisi (OldStartsAt, OldVenue) ve olmayan yer boştur.",
  // Change: `cancelled` iptal, `restored` duyurulan iptal geri alındı, `moved`
  // saat ya da yer değişti. StartsAt, OldStartsAt: "dd.MM.yyyy HH:mm"
  // (İstanbul); iptalde StartsAt ve Venue kişilerin bildiği saat ve yerdir.
  // Online: çevrim içi bağlantısı var mı (JSON boolean).
  variables: ["TeamName", "TeamId", "Change", "MeetingTitle", "MeetingId", "OldStartsAt", "StartsAt", "OldVenue", "Venue", "Online"],
  requiredVariables: [
    { name: "Change", reason: "Toplantının iptal mi edildiğini, yapılacağını mı, değiştiğini mi söyleyen tek alan." },
    { name: "MeetingTitle", reason: "Hangi toplantı olduğunu söyleyen tek alan; kaldırılırsa posta toplantıyı adlandırmaz." },
    { name: "StartsAt", reason: "Toplantının saati; kaldırılırsa posta ne zaman olduğunu söylemez." },
    { name: "TeamId", reason: "Toplantı sayfasının adresinin parçası; kaldırılırsa kişi toplantıya ulaşamaz." },
    { name: "MeetingId", reason: "Toplantı sayfasının adresinin parçası; kaldırılırsa kişi toplantıya ulaşamaz." },
  ],
  notification: {
    category: "team.calisma",
    required: false,
    defaultChannels: ["email", "inbox"],
    lane: "system",
    inbox: {
      title: `${v("TeamName")}: ${headline}`,
      summary: `${v("MeetingTitle")} · ${cond("OldStartsAt", `${v("OldStartsAt")} → `)}${v("StartsAt")}${cond("Venue", ` · ${cond("OldVenue", `${v("OldVenue")} → `)}${v("Venue")}`)}${ifEq("Change", "moved", "restored")}${cond("Online", " · Çevrim içi")}${end}`,
      link: `https://admin.yildizskylab.com/my-teams/${v("TeamId")}/meetings/${v("MeetingId")}`,
    },
  },
  sample: {
    TeamName: "Web Geliştirme",
    TeamId: "3f0a6c1e-52b7-4d19-8c2d-7a91e4b60f35",
    Change: "moved",
    MeetingTitle: "Haftalık toplantı",
    MeetingId: "5d2c8e90-7b14-4f63-a1d8-93e07c5b2f46",
    OldStartsAt: "05.01.2027 18:00",
    StartsAt: "05.01.2027 19:30",
    OldVenue: "B-201",
    Venue: "B-301",
    Online: true,
  },
};

export default function TeamMeetingChanged() {
  return (
    <Shell preview={`${v("MeetingTitle")} · ${v("StartsAt")}${cond("Venue", ` · ${v("Venue")}`)}`} brand="skylab" reason={null} preferencesQuery={teamTaskPreferences}>
      <Context tone="wait">{v("TeamName")}</Context>
      <Title>
        {byChange(
          "Toplantı İptal Edildi",
          "Toplantı Yapılacak",
          "Toplantının Saati ve Yeri Değişti",
          "Toplantının Saati Değişti",
          "Toplantının Yeri Değişti",
        )}
      </Title>

      <Rows>
        <RowItem label="Toplantı">{v("MeetingTitle")}</RowItem>
        {ifSet("OldStartsAt")}
        <RowItem label="Önceki başlangıç">{v("OldStartsAt")}</RowItem>
        {end}
        <RowItem label="Başlangıç">{v("StartsAt")}</RowItem>
        {ifSet("OldVenue")}
        <RowItem label="Önceki yer">{v("OldVenue")}</RowItem>
        {end}
        {ifSet("Venue")}
        <RowItem label="Yer">{v("Venue")}</RowItem>
        {end}
        {ifEq("Change", "moved", "restored")}
        {ifSet("Online")}
        <RowItem label="Çevrim içi">Bağlantı toplantı sayfasında</RowItem>
        {end}
        {end}
        <RowsEnd />
      </Rows>

      <Cta href={`https://admin.yildizskylab.com/my-teams/${v("TeamId")}/meetings/${v("MeetingId")}`}>Toplantıyı Aç</Cta>
    </Shell>
  );
}
