import * as React from "react";
import { Context, Cta, Paragraph, RowItem, Rows, RowsEnd, Shell, Strong, Title } from "./theme";
import { v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "mail.schedule-failed",
  name: "Mail · Zamanlanan Gönderim Gitmedi",
  subject: `Zamanladığın gönderim gitmedi: ${v("TemplateName")}`,
  system: true,
  contentSensitive: false,
  brand: "mail",
  trigger:
    "SkyNotify, zamanlanan bir gönderimden vazgeçtiğinde onu zamanlayana (skynotify-backend docs/zamanlanmis-gonderim.md). Kimseye posta gitmemiştir ve kendiliğinden gitmez. Hesap silme ve yedekten geri yükleme durdurduğunda posta gitmez. Paneldeki Zamanla düğmesi bu şablon tohumlanınca açılır.",
  // skynotify-backend internal/handlers/schedule_runner.go tell, always all of
  // them: ScheduledAt is a text in Istanbul's time, Reason the API's code and
  // ReasonText its sentence.
  variables: ["TemplateName", "AudienceName", "ScheduledAt", "Reason", "ReasonText", "SendUrl"],
  requiredVariables: [
    { name: "TemplateName", reason: "Hangi gönderimin gitmediğini söyler." },
    { name: "ReasonText", reason: "Neden gitmediğini söyleyen tek alan." },
    { name: "SendUrl", reason: "Gönderimin sayfası; kaldırılırsa zamanlayan gönderimi postadan bulamaz." },
  ],
  sample: {
    TemplateName: "GECEKODU Duyurusu",
    AudienceName: "GECEKODU katılımcıları",
    ScheduledAt: "24 Ara 2026 10:00",
    Reason: "audience_empty",
    ReasonText: "Listede ya da grupta kimse yok.",
    SendUrl: "https://notify.yildizskylab.com/mail-tasks/show/6f3d2c61-8a1e-4f5b-9f21-2b7c4de90a13",
  },
};

export default function MailScheduleFailed() {
  return (
    <Shell preview={v("ReasonText")} brand="mail" reason={null}>
      <Context tone="bad">Gitmedi</Context>
      <Title>Zamanladığın Gönderim Gitmedi</Title>

      <Paragraph>
        <Strong>{v("ReasonText")}</Strong> Kimseye posta gitmedi ve kendiliğinden gitmez; gerekiyorsa yeniden gönder.
      </Paragraph>

      <Rows>
        <RowItem label="Şablon">{v("TemplateName")}</RowItem>
        <RowItem label="Kime">{v("AudienceName")}</RowItem>
        <RowItem label="Gidiş zamanı">{v("ScheduledAt")} (İstanbul saati)</RowItem>
        <RowsEnd />
      </Rows>

      <Cta href={v("SendUrl")}>Gönderimi Aç</Cta>
    </Shell>
  );
}
