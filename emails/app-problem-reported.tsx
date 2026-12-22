import * as React from "react";
import { Context, Cta, Paragraph, Shell, Strong, Title } from "./theme";
import { v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "app.problem-reported",
  name: "Uygulama · Yeni Sorun Bildirimi",
  subject: `${v("AppName")}: ${v("Count")} yeni sorun bildirimi`,
  system: true,
  contentSensitive: false,
  brand: "skylab",
  trigger:
    "core-backend, uygulamaya yeni sorun bildirimi gelince uygulamanın sahibi ekibin liderlerine; uygulama başına saatte en çok bir, arada gelenler bir sonrakinde toplanır (PROBLEM_REPORT_TEAM_NOTICES=on; docs/problem-reports.md#team-notices). Yalnız sayı gelir: bildirimin metni ve bildirenin adı gelmez. Bildirim türü kayıtlı (zorunlu, kutu + e-posta, system şeridi): POST /v1/notifications ile gider. PanelUrl paneldeki sorun bildirimleri sayfasıdır; kutu bağlantısı alan adını metinde açık istediği için o sayfa yayına girene kadar panelin ana sayfasını açar.",
  // core-backend internal/mail/problem_report.go. Count: sayı, en az 1.
  variables: ["AppName", "Count", "PanelUrl"],
  requiredVariables: [
    { name: "AppName", reason: "Bildirimin hangi uygulama için olduğunu söyleyen tek alan." },
    { name: "PanelUrl", reason: "Sorun bildirimlerinin paneldeki sayfası; kaldırılırsa lider bildirimleri açamaz." },
  ],
  notification: {
    category: null,
    required: true,
    defaultChannels: ["email", "inbox"],
    lane: "system",
    // The panel has no problem report page yet and core does not send before
    // it has one (TeamNoticePanelPath): that path goes here with it.
    inbox: {
      title: `${v("AppName")}: ${v("Count")} yeni sorun bildirimi`,
      summary: "",
      link: "https://admin.yildizskylab.com/",
    },
  },
  sample: {
    AppName: "SkyApp",
    Count: 3,
    PanelUrl: "https://admin.yildizskylab.com/",
  },
};

export default function AppProblemReported() {
  return (
    <Shell preview={`${v("AppName")} için ${v("Count")} yeni sorun bildirimi var.`} brand="skylab" reason={null}>
      <Context tone="wait">{v("AppName")}</Context>
      <Title>Yeni Sorun Bildirimi</Title>

      <Paragraph>
        <Strong>{v("AppName")}</Strong> için {v("Count")} yeni sorun bildirimi var.
      </Paragraph>

      <Cta href={v("PanelUrl")}>Sorun Bildirimlerini Aç</Cta>
    </Shell>
  );
}
