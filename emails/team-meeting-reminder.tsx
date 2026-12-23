import * as React from "react";
import { Context, Cta, RowItem, Rows, RowsEnd, Shell, Title, teamTaskPreferences } from "./theme";
import { cond, end, ifSet, v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "team.meeting.reminder",
  name: "Ekip · Toplantı Hatırlatma",
  subject: `${v("TeamName")}: toplantı hatırlatması`,
  system: true,
  contentSensitive: false,
  brand: "skylab",
  trigger:
    "core-backend, ekip toplantısının başlangıcından 1 saat önce, toplantının kapsamındaki kişilere; mazeret bildirene, iptal edilen ya da başlamış toplantıda gitmez. Çevrim içi bağlantı gelmez, toplantının sayfasındadır. expires_at toplantının bitişidir. Bildirim türü kayıtlı (isteğe bağlı, kutu + e-posta, system şeridi): POST /v1/notifications ile gider, e-posta kişinin o ekipteki tercihine bakar, kutu her zaman yazılır. Her değişken her zaman gelir; Venue boş olabilir, Online doğru/yanlıştır.",
  // StartsAt: "dd.MM.yyyy HH:mm" (İstanbul). Venue: toplantının yeri, yoksa "".
  // Online: çevrim içi bağlantısı var mı (JSON boolean); bağlantı parola
  // taşıyabildiği için kendisi gelmez.
  variables: ["TeamName", "TeamId", "MeetingTitle", "MeetingId", "StartsAt", "Venue", "Online"],
  requiredVariables: [
    { name: "MeetingTitle", reason: "Hangi toplantı olduğunu söyleyen tek alan; kaldırılırsa posta toplantıyı adlandırmaz." },
    { name: "StartsAt", reason: "Toplantının saati; kaldırılırsa hatırlatma ne zaman olduğunu söylemez." },
    { name: "TeamId", reason: "Toplantı sayfasının adresinin parçası; kaldırılırsa kişi toplantıya ulaşamaz." },
    { name: "MeetingId", reason: "Toplantı sayfasının adresinin parçası; kaldırılırsa kişi toplantıya ulaşamaz." },
  ],
  notification: {
    category: "team.calisma",
    required: false,
    defaultChannels: ["email", "inbox"],
    lane: "system",
    inbox: {
      title: `${v("TeamName")}: toplantı hatırlatması`,
      summary: `${v("MeetingTitle")} · ${v("StartsAt")}${cond("Venue", ` · ${v("Venue")}`)}${cond("Online", " · Çevrim içi")}`,
      link: `https://admin.yildizskylab.com/my-teams/${v("TeamId")}/meetings/${v("MeetingId")}`,
    },
  },
  sample: {
    TeamName: "Web Geliştirme",
    TeamId: "3f0a6c1e-52b7-4d19-8c2d-7a91e4b60f35",
    MeetingTitle: "Haftalık toplantı",
    MeetingId: "5d2c8e90-7b14-4f63-a1d8-93e07c5b2f46",
    StartsAt: "05.01.2027 18:00",
    Venue: "B-201",
    Online: true,
  },
};

export default function TeamMeetingReminder() {
  return (
    <Shell preview={`${v("MeetingTitle")} · ${v("StartsAt")}`} brand="skylab" reason={null} preferencesQuery={teamTaskPreferences}>
      <Context tone="wait">{v("TeamName")}</Context>
      <Title>Toplantı Hatırlatması</Title>

      <Rows>
        <RowItem label="Toplantı">{v("MeetingTitle")}</RowItem>
        <RowItem label="Başlangıç">{v("StartsAt")}</RowItem>
        {ifSet("Venue")}
        <RowItem label="Yer">{v("Venue")}</RowItem>
        {end}
        {ifSet("Online")}
        <RowItem label="Çevrim içi">Bağlantı toplantı sayfasında</RowItem>
        {end}
        <RowsEnd />
      </Rows>

      <Cta href={`https://admin.yildizskylab.com/my-teams/${v("TeamId")}/meetings/${v("MeetingId")}`}>Toplantıyı Aç</Cta>
    </Shell>
  );
}
