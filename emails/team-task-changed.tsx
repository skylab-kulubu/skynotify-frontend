import * as React from "react";
import { Context, Cta, Paragraph, RowItem, Rows, RowsEnd, Shell, Strong, Title, teamTaskPreferences } from "./theme";
import { v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "team.task.changed",
  name: "Ekip · Görevin Son Tarihi Değişti",
  subject: `${v("TeamName")}: görevinin son tarihi değişti`,
  system: true,
  contentSensitive: false,
  brand: "skylab",
  trigger:
    "core-backend, yayımlanmış görevde kişinin geçerli son tarihi değişince (görevin tarihi, kişiye ya da herkese verilen ek süre), henüz teslim etmemiş ya da düzeltmesi istenmiş kişiye; tarihi değişmeyene ve kendi değişikliği için değiştirene gitmez. Düzeltme istenirken verilen yeni tarih team.task.returned ile gider. Bildirim türü kayıtlı (isteğe bağlı, kutu + e-posta, system şeridi): POST /v1/notifications ile gider, e-posta kişinin o ekipteki tercihine bakar, kutu her zaman yazılır. Her değişken her zaman gelir.",
  // team.task.assigned'ın değişkenleri; DueAt burada hiç boş olmaz.
  variables: ["TeamName", "TeamId", "TaskTitle", "TeamTaskId", "DueAt"],
  requiredVariables: [
    { name: "TaskTitle", reason: "Hangi görev olduğunu söyleyen tek alan; kaldırılırsa posta görevi adlandırmaz." },
    { name: "DueAt", reason: "Postanın haber verdiği son tarih; kaldırılırsa posta ne zamana kadar teslim edileceğini söylemez." },
    { name: "TeamId", reason: "Görev sayfasının adresinin parçası; kaldırılırsa kişi görevine ulaşamaz." },
    { name: "TeamTaskId", reason: "Görev sayfasının adresinin parçası; kaldırılırsa kişi görevine ulaşamaz." },
  ],
  notification: {
    category: "team.calisma",
    required: false,
    defaultChannels: ["email", "inbox", "push"],
    lane: "system",
    inbox: {
      title: `${v("TeamName")}: görevinin son tarihi değişti`,
      summary: `${v("TaskTitle")} · Yeni son tarih ${v("DueAt")}`,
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

export default function TeamTaskChanged() {
  return (
    <Shell preview={`${v("TaskTitle")} · Yeni son tarih ${v("DueAt")}`} brand="skylab" reason={null} preferencesQuery={teamTaskPreferences}>
      <Context tone="wait">{v("TeamName")}</Context>
      <Title>Son Tarih Değişti</Title>

      <Paragraph>
        <Strong>{v("TaskTitle")}</Strong> görevinin son tarihi değişti.
      </Paragraph>

      <Rows>
        <RowItem label="Ekip">{v("TeamName")}</RowItem>
        <RowItem label="Yeni son tarih">{v("DueAt")}</RowItem>
        <RowsEnd />
      </Rows>

      <Cta href={`https://admin.yildizskylab.com/my-teams/${v("TeamId")}/tasks/${v("TeamTaskId")}`}>Görevi Aç</Cta>
    </Shell>
  );
}
