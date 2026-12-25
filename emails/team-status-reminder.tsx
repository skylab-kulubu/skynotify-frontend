import * as React from "react";
import { Context, Cta, Paragraph, RowItem, Rows, RowsEnd, Shell, Title, teamTaskPreferences } from "./theme";
import { cond, elseBranch, end, ifSet, v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "team.status.reminder",
  name: "Ekip · Durum Hatırlatma",
  subject: `${v("TeamName")}: ekip durumunu güncelle`,
  system: true,
  contentSensitive: false,
  brand: "skylab",
  trigger:
    "core-backend, ekip durumu 14 gündür yazılmadıysa üst ekibin liderlerine, 14 günde en çok bir kez; durum yazılınca sayaç baştan başlar. Bildirim türü kayıtlı (isteğe bağlı, kutu + e-posta, system şeridi): POST /v1/notifications ile gider, e-posta kişinin o ekipteki tercihine bakar, kutu her zaman yazılır. Her değişken her zaman gelir; LastStatusAt boş olabilir.",
  // LastStatusAt: son ekip durumunun günü, "dd.MM.yyyy" (İstanbul); hiç yazılmadıysa "".
  variables: ["TeamName", "TeamId", "LastStatusAt"],
  requiredVariables: [
    { name: "TeamId", reason: "Ekip sayfasının adresinin parçası; kaldırılırsa lider durumu yazacağı yere ulaşamaz." },
  ],
  notification: {
    category: "team.calisma",
    required: false,
    defaultChannels: ["email", "inbox"],
    lane: "system",
    inbox: {
      title: `${v("TeamName")}: ekip durumunu güncelle`,
      summary: cond("LastStatusAt", `Son güncelleme ${v("LastStatusAt")}`, "Henüz yazılmadı"),
      link: `https://admin.yildizskylab.com/my-teams/${v("TeamId")}`,
    },
  },
  sample: {
    TeamName: "Web Geliştirme",
    TeamId: "3f0a6c1e-52b7-4d19-8c2d-7a91e4b60f35",
    LastStatusAt: "22.12.2026",
  },
};

export default function TeamStatusReminder() {
  return (
    <Shell preview={"Ekibinin durumunu yaz."} brand="skylab" reason={null} preferencesQuery={teamTaskPreferences}>
      <Context tone="wait">{v("TeamName")}</Context>
      <Title>Ekip Durumunu Güncelle</Title>

      <Paragraph>Ekibinin durumunu yaz: Yolunda, Riskli ya da Yolunda değil.</Paragraph>

      <Rows>
        <RowItem label="Son güncelleme">
          {ifSet("LastStatusAt")}
          {v("LastStatusAt")}
          {elseBranch}Henüz yazılmadı{end}
        </RowItem>
        <RowsEnd />
      </Rows>

      <Cta href={`https://admin.yildizskylab.com/my-teams/${v("TeamId")}`}>Durumu Güncelle</Cta>
    </Shell>
  );
}
