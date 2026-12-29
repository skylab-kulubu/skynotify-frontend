import * as React from "react";
import { Context, Cta, Paragraph, RowItem, Rows, RowsEnd, Shell, Strong, Title, teamTaskPreferences } from "./theme";
import { cond, end, ifSet, v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "team.task.assigned",
  name: "Ekip · Görev Verildi",
  subject: `${v("TeamName")}: sana görev verildi`,
  system: true,
  contentSensitive: false,
  brand: "skylab",
  trigger:
    "core-backend, ekip görevi yayımlanınca ya da yayımlanmış göreve sonradan eklenince, görevin verildiği kişiye; taslak görevde ve görevi kendine verene gitmez. Bildirim türü kayıtlı (isteğe bağlı, kutu + e-posta, system şeridi): POST /v1/notifications ile gider, e-posta kişinin o ekipteki tercihine bakar, kutu her zaman yazılır. Her değişken her zaman gelir; DueAt boş olabilir.",
  // TeamName: ekibin okunur adı (Web Geliştirme), yoksa kodu. TeamId ve
  // TeamTaskId: görevin paneldeki sayfası. DueAt: kişinin geçerli son tarihi,
  // "dd.MM.yyyy HH:mm" (İstanbul).
  variables: ["TeamName", "TeamId", "TaskTitle", "TeamTaskId", "DueAt"],
  requiredVariables: [
    { name: "TaskTitle", reason: "Hangi görevin verildiğini söyleyen tek alan; kaldırılırsa posta görevi adlandırmaz." },
    { name: "TeamId", reason: "Görev sayfasının adresinin parçası; kaldırılırsa kişi görevine ulaşamaz." },
    { name: "TeamTaskId", reason: "Görev sayfasının adresinin parçası; kaldırılırsa kişi görevine ulaşamaz." },
  ],
  notification: {
    category: "team.calisma",
    required: false,
    defaultChannels: ["email", "inbox", "push"],
    lane: "system",
    inbox: {
      title: `${v("TeamName")}: sana görev verildi`,
      summary: `${v("TaskTitle")}${cond("DueAt", ` · Son tarih ${v("DueAt")}`)}`,
      link: `https://admin.yildizskylab.com/my-teams/${v("TeamId")}/tasks/${v("TeamTaskId")}`,
    },
    sample: {
      TeamName: "Web Geliştirme",
      TeamId: "3f0a6c1e-52b7-4d19-8c2d-7a91e4b60f35",
      TaskTitle: "Etkinlik sayfası taslağı",
      TeamTaskId: "b81d4f7a-0c36-4e52-9d18-65f2a3c7e940",
      DueAt: "10.01.2027 23:59",
    },
  },
  sample: {
    TeamName: "Web Geliştirme",
    TeamId: "3f0a6c1e-52b7-4d19-8c2d-7a91e4b60f35",
    TaskTitle: "Etkinlik sayfası taslağı",
    TeamTaskId: "b81d4f7a-0c36-4e52-9d18-65f2a3c7e940",
    DueAt: "10.01.2027 23:59",
  },
};

export default function TeamTaskAssigned() {
  return (
    <Shell preview={`${v("TaskTitle")} görevi sana verildi.`} brand="skylab" reason={null} preferencesQuery={teamTaskPreferences}>
      <Context tone="wait">{v("TeamName")}</Context>
      <Title>Sana Görev Verildi</Title>

      <Paragraph>
        <Strong>{v("TaskTitle")}</Strong> görevi sana verildi.
      </Paragraph>

      <Rows>
        <RowItem label="Ekip">{v("TeamName")}</RowItem>
        {ifSet("DueAt")}
        <RowItem label="Son tarih">{v("DueAt")}</RowItem>
        {end}
        <RowsEnd />
      </Rows>

      <Cta href={`https://admin.yildizskylab.com/my-teams/${v("TeamId")}/tasks/${v("TeamTaskId")}`}>Görevi Aç</Cta>
    </Shell>
  );
}
