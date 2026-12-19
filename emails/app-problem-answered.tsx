import * as React from "react";
import { Context, Paragraph, Shell, Title } from "./theme";
import { v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "app.problem-answered",
  name: "Uygulama · Sorun bildirimine yanıt",
  subject: `${v("AppName")}: Sorun bildirimin yanıtlandı`,
  system: true,
  // A reply may quote private details. Record each opening of the sent mail.
  contentSensitive: true,
  brand: "skylab",
  trigger: "Uygulama ekibi bir sorun bildirimini yanıtladığında bildirimi yapan kişiye gider. Yanıt yalnız posta gövdesinde yer alır.",
  variables: ["AppName", "ReportDate", "Answer", "ReportId"],
  requiredVariables: [],
  notification: {
    category: null,
    required: true,
    defaultChannels: ["email", "inbox"],
    lane: "system",
    inbox: {
      title: `${v("AppName")}: Sorun bildirimin yanıtlandı`,
      summary: `${v("ReportDate")} tarihli bildirimin yanıtlandı.`,
      link: `/settings/problem-reports/${v("ReportId")}`,
    },
  },
  sample: {
    AppName: "SkyApp",
    ReportDate: "18 Aralık 2026",
    Answer: "Etkinliklerin takvimde görünmesini engelleyen hatayı düzelttik.\nTakvimi yenilediğinde etkinlikleri görebilirsin.",
    ReportId: "64174dc1-5e4a-4dae-bf7d-5b56af405070",
  },
};

export default function AppProblemAnswered() {
  return (
    <Shell preview={`${v("ReportDate")} tarihli bildirimin yanıtlandı.`} brand="skylab" reason={null}>
      <Context>{v("AppName")} · {v("ReportDate")}</Context>
      <Title>Sorun bildirimin yanıtlandı</Title>
      <Paragraph style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{v("Answer")}</Paragraph>
    </Shell>
  );
}
