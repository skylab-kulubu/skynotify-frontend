import * as React from "react";
import { Context, Cta, Paragraph, RowItem, Rows, RowsEnd, Shell, Strong, Title, teamTaskPreferences } from "./theme";
import { end, ifSet, v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "team.task.returned",
  name: "Ekip · Teslim Geri Döndü",
  subject: `${v("TeamName")}: teslimin geri döndü`,
  system: true,
  contentSensitive: false,
  brand: "skylab",
  trigger:
    "core-backend, ekip görevinin teslimi için düzeltme istenince teslimin sahibine; kendi teslimini değerlendirene gitmez. Yorum, puan ve değerlendirenin adı gelmez, görevin sayfasındadır. Bildirim türü kayıtlı (isteğe bağlı, kutu + e-posta, system şeridi): POST /v1/notifications ile gider, e-posta kişinin o ekipteki tercihine bakar, kutu her zaman yazılır. Her değişken her zaman gelir; DueAt boş olabilir.",
  // team.task.assigned'ın değişkenleri.
  variables: ["TeamName", "TeamId", "TaskTitle", "TeamTaskId", "DueAt"],
  requiredVariables: [
    { name: "TaskTitle", reason: "Hangi görevin teslimi olduğunu söyleyen tek alan; kaldırılırsa posta görevi adlandırmaz." },
    { name: "TeamId", reason: "Görev sayfasının adresinin parçası; kaldırılırsa kişi yorumlara ulaşamaz." },
    { name: "TeamTaskId", reason: "Görev sayfasının adresinin parçası; kaldırılırsa kişi yorumlara ulaşamaz." },
  ],
  notification: {
    category: "team.calisma",
    required: false,
    defaultChannels: ["email", "inbox", "push"],
    lane: "system",
    inbox: {
      title: `${v("TeamName")}: teslimin geri döndü`,
      summary: v("TaskTitle"),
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

export default function TeamTaskReturned() {
  return (
    <Shell preview={`${v("TaskTitle")} teslimin için düzeltme istendi.`} brand="skylab" reason={null} preferencesQuery={teamTaskPreferences}>
      <Context tone="wait">{v("TeamName")}</Context>
      <Title>Teslimin Geri Döndü</Title>

      <Paragraph>
        <Strong>{v("TaskTitle")}</Strong> teslimin için düzeltme istendi.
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
