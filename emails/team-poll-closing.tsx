import * as React from "react";
import { Context, Cta, Paragraph, RowItem, Rows, RowsEnd, Shell, Title, teamTaskPreferences } from "./theme";
import { v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "team.poll.closing",
  name: "Ekip · Oylama Kapanıyor",
  subject: `${v("TeamName")}: oylama kapanıyor`,
  system: true,
  contentSensitive: false,
  brand: "skylab",
  trigger:
    "core-backend, oylama kapanmadan 24 saat önce, oy verebilen kişilere; elle kapatılan ya da 24 saatten kısa oylamada gitmez. Oylar gizlidir ve alıcı listesi gönderim kaydında kalır: posta oy verenle vermeyeni ayırmaz, metin de kişinin oy verip vermediğini söylemez. expires_at ClosesAt'tir. Bildirim türü kayıtlı (isteğe bağlı, kutu + e-posta, system şeridi): POST /v1/notifications ile gider, e-posta kişinin o ekipteki tercihine bakar, kutu her zaman yazılır. Her değişken her zaman gelir.",
  // ClosesAt: oylamanın kapanışı, "dd.MM.yyyy HH:mm" (İstanbul).
  variables: ["TeamName", "TeamId", "PollTitle", "PollId", "ClosesAt"],
  requiredVariables: [
    { name: "PollTitle", reason: "Hangi oylama olduğunu söyleyen tek alan; kaldırılırsa posta oylamayı adlandırmaz." },
    { name: "ClosesAt", reason: "Oylamanın kapanışı; kaldırılırsa kişi ne zamana kadar oy vereceğini bilemez." },
    { name: "TeamId", reason: "Oylama sayfasının adresinin parçası; kaldırılırsa kişi oylamaya ulaşamaz." },
    { name: "PollId", reason: "Oylama sayfasının adresinin parçası; kaldırılırsa kişi oylamaya ulaşamaz." },
  ],
  notification: {
    category: "team.calisma",
    required: false,
    defaultChannels: ["email", "inbox"],
    lane: "system",
    inbox: {
      title: `${v("TeamName")}: oylama kapanıyor`,
      summary: `${v("PollTitle")} · Kapanış ${v("ClosesAt")}`,
      link: `https://admin.yildizskylab.com/my-teams/${v("TeamId")}/polls/${v("PollId")}`,
    },
  },
  sample: {
    TeamName: "Web Geliştirme",
    TeamId: "3f0a6c1e-52b7-4d19-8c2d-7a91e4b60f35",
    PollTitle: "Sıradaki proje",
    PollId: "c47e19b2-6a5d-4c08-b3f7-20d9e8a1564c",
    ClosesAt: "15.01.2027 21:00",
  },
};

export default function TeamPollClosing() {
  return (
    <Shell preview={`${v("PollTitle")} · Kapanış ${v("ClosesAt")}`} brand="skylab" reason={null} preferencesQuery={teamTaskPreferences}>
      <Context tone="wait">{v("TeamName")}</Context>
      <Title>Oylama Kapanıyor</Title>

      <Paragraph>Kapanana kadar oy verebilir, verdiğin oyu değiştirebilirsin.</Paragraph>

      <Rows>
        <RowItem label="Oylama">{v("PollTitle")}</RowItem>
        <RowItem label="Kapanış">{v("ClosesAt")}</RowItem>
        <RowsEnd />
      </Rows>

      <Cta href={`https://admin.yildizskylab.com/my-teams/${v("TeamId")}/polls/${v("PollId")}`}>Oylamayı Aç</Cta>
    </Shell>
  );
}
