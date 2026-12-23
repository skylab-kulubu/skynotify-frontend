import * as React from "react";
import { Context, Cta, RowItem, Rows, RowsEnd, Shell, Title, teamTaskPreferences } from "./theme";
import { v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "team.meeting.minutes_published",
  name: "Ekip · Tutanak Yayımlandı",
  subject: `${v("TeamName")}: toplantı tutanağı yayımlandı`,
  system: true,
  contentSensitive: false,
  brand: "skylab",
  trigger:
    "core-backend, toplantı tutanağı ilk kez yayımlanınca, toplantının kapsamındaki kişilere; yayımlayana gitmez, sonraki düzeltmeler haber vermez. Notlar ve kararlar gelmez, tutanağın sayfasındadır. Bildirim türü kayıtlı (isteğe bağlı, kutu + e-posta, system şeridi): POST /v1/notifications ile gider, e-posta kişinin o ekipteki tercihine bakar, kutu her zaman yazılır. Her değişken her zaman gelir.",
  // StartsAt: toplantının başlangıcı, "dd.MM.yyyy HH:mm" (İstanbul).
  variables: ["TeamName", "TeamId", "MeetingTitle", "MeetingId", "StartsAt"],
  requiredVariables: [
    { name: "MeetingTitle", reason: "Hangi toplantının tutanağı olduğunu söyleyen tek alan; kaldırılırsa posta toplantıyı adlandırmaz." },
    { name: "TeamId", reason: "Tutanak sayfasının adresinin parçası; kaldırılırsa kişi tutanağa ulaşamaz." },
    { name: "MeetingId", reason: "Tutanak sayfasının adresinin parçası; kaldırılırsa kişi tutanağa ulaşamaz." },
  ],
  notification: {
    category: "team.calisma",
    required: false,
    defaultChannels: ["email", "inbox"],
    lane: "system",
    inbox: {
      title: `${v("TeamName")}: toplantı tutanağı yayımlandı`,
      summary: `${v("MeetingTitle")} · ${v("StartsAt")}`,
      link: `https://admin.yildizskylab.com/my-teams/${v("TeamId")}/meetings/${v("MeetingId")}/minutes`,
    },
  },
  sample: {
    TeamName: "Web Geliştirme",
    TeamId: "3f0a6c1e-52b7-4d19-8c2d-7a91e4b60f35",
    MeetingTitle: "Haftalık toplantı",
    MeetingId: "5d2c8e90-7b14-4f63-a1d8-93e07c5b2f46",
    StartsAt: "05.01.2027 18:00",
  },
};

export default function TeamMeetingMinutesPublished() {
  return (
    <Shell preview={`${v("MeetingTitle")} · ${v("StartsAt")}`} brand="skylab" reason={null} preferencesQuery={teamTaskPreferences}>
      <Context>{v("TeamName")}</Context>
      <Title>Tutanak Yayımlandı</Title>

      <Rows>
        <RowItem label="Toplantı">{v("MeetingTitle")}</RowItem>
        <RowItem label="Tarih">{v("StartsAt")}</RowItem>
        <RowsEnd />
      </Rows>

      <Cta href={`https://admin.yildizskylab.com/my-teams/${v("TeamId")}/meetings/${v("MeetingId")}/minutes`}>Tutanağı Aç</Cta>
    </Shell>
  );
}
