import * as React from "react";
import { Context, Cta, Paragraph, Shell, Strong, Title, teamTaskPreferences } from "./theme";
import { v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "team.notice.posted",
  name: "Ekip · Yeni Not",
  subject: `${v("TeamName")}: yeni ekip notu`,
  system: true,
  contentSensitive: false,
  brand: "skylab",
  trigger:
    "core-backend, ekibin çalışma alanına not yazılınca, notun kapsamındaki kişilere; yazana gitmez, sonraki düzeltmeler haber vermez. Notun metni gelmez, ekibin sayfasındadır: not onaysız yazılır, metni e-postayla göndermek onaylı ekip postasının işidir. Bildirim türü kayıtlı (isteğe bağlı, kutu + e-posta, system şeridi): POST /v1/notifications ile gider, e-posta kişinin o ekipteki tercihine bakar, kutu her zaman yazılır. Her değişken her zaman gelir.",
  // Notun başlığı yoktur; TeamId ekibin sayfasını açar.
  variables: ["TeamName", "TeamId"],
  requiredVariables: [
    { name: "TeamId", reason: "Ekip sayfasının adresinin parçası; kaldırılırsa kişi nota ulaşamaz." },
  ],
  notification: {
    category: "team.calisma",
    required: false,
    defaultChannels: ["email", "inbox"],
    lane: "system",
    inbox: {
      title: `${v("TeamName")}: yeni ekip notu`,
      summary: "",
      link: `https://admin.yildizskylab.com/my-teams/${v("TeamId")}`,
    },
  },
  sample: {
    TeamName: "Web Geliştirme",
    TeamId: "3f0a6c1e-52b7-4d19-8c2d-7a91e4b60f35",
  },
};

export default function TeamNoticePosted() {
  return (
    <Shell preview={"Çalışma alanına yeni bir not yazıldı."} brand="skylab" reason={null} preferencesQuery={teamTaskPreferences}>
      <Context>{v("TeamName")}</Context>
      <Title>Yeni Ekip Notu</Title>

      <Paragraph>
        <Strong>{v("TeamName")}</Strong> çalışma alanına yeni bir not yazıldı.
      </Paragraph>

      <Cta href={`https://admin.yildizskylab.com/my-teams/${v("TeamId")}`}>Notu Aç</Cta>
    </Shell>
  );
}
