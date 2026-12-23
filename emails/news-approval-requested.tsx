import * as React from "react";
import { Context, Cta, Paragraph, RowItem, Rows, RowsEnd, Shell, Title } from "./theme";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "news.approval-requested",
  name: "Haber · YK Onayı Bekliyor",
  subject: "YK onayı bekleyen haber ya da duyuru var",
  system: true,
  contentSensitive: false,
  brand: "skylab",
  trigger:
    "core-backend, bir haber ya da duyuru YK onayına gelince (gönderilince ya da lider iletince), haber onaylayanlara; 15 dakikada gelenler tek posta olur. Zorunlu bildirim türü, yalnız e-posta, system şeridi (POST /v1/notifications). core henüz göndermiyor.",
  // core-backend internal/news NoticeBatch.Items, each item by its JSON names.
  variables: ["Items"],
  requiredVariables: [{ name: "Items", reason: "Postanın haber verdiği gönderimler; kaldırılırsa posta kaç gönderim beklediğini söylemez." }],
  notification: { category: null, required: true, defaultChannels: ["email"], lane: "system" },
  sample: {
    Items: [
      { newsId: "6f1c2b9e-4d3a-4b7e-9a51-0c8d2e7f4a19", versionNumber: 1, at: "2027-01-05T09:10:00Z" },
      { newsId: "0b7e5a34-91cd-4f02-8a6b-3d5e7f1029c4", versionNumber: 3, at: "2027-01-05T09:11:00Z" },
    ],
  },
};

/** To those who approve News: what waits for YK. */
export default function NewsApprovalRequested() {
  return (
    <Shell preview="YK onayı bekleyen haber ya da duyuru var." brand="skylab" reason={null}>
      <Context tone="wait">Haberler ve duyurular</Context>
      <Title>YK Onayı Bekleyen Var</Title>

      <Paragraph>Haber ya da duyuru YK onayını bekliyor. Onaylanmadan yayımlanmaz.</Paragraph>

      <Rows>
        <RowItem label="Yeni gönderim">{"{{len .Items}}"}</RowItem>
        <RowsEnd />
      </Rows>

      <Cta href="https://admin.yildizskylab.com/news/queue?view=approval">Onay Bekleyenleri Aç</Cta>
    </Shell>
  );
}
