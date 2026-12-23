import * as React from "react";
import { Context, Cta, Paragraph, RowItem, Rows, RowsEnd, Shell, Title } from "./theme";
import { v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "news.published",
  name: "Haber · Yayında",
  subject: "Gönderdiğin haber ya da duyuru yayında",
  system: true,
  contentSensitive: false,
  brand: "skylab",
  trigger:
    "core-backend, onaylanan sürüm yayına girince (onayla birlikte ya da yayın zamanı gelince) sürümü gönderene. late gelir ama kullanılmaz; onu news.decided söyler. Zorunlu bildirim türü, yalnız e-posta, system şeridi (POST /v1/notifications). core henüz göndermiyor.",
  // core-backend internal/news NoticeItem by its JSON names: this notice is
  // never gathered, so its one item's fields are the variables themselves.
  variables: ["newsId", "versionNumber", "late", "at"],
  requiredVariables: [{ name: "newsId", reason: "Kaydın sayfasının adresi; kaldırılırsa kişi kayda ulaşamaz." }],
  notification: { category: null, required: true, defaultChannels: ["email"], lane: "system" },
  sample: {
    newsId: "6f1c2b9e-4d3a-4b7e-9a51-0c8d2e7f4a19",
    versionNumber: 2,
    at: "2027-01-05T09:10:00Z",
  },
};

/** The submitter's version went live. */
export default function NewsPublished() {
  return (
    <Shell preview="Gönderdiğin haber ya da duyuru yayımlandı." brand="skylab" reason={null}>
      <Context tone="ok">Haberler ve duyurular</Context>
      <Title>Yayında</Title>

      <Paragraph>Gönderdiğin haber ya da duyuru yayımlandı.</Paragraph>

      <Rows>
        <RowItem label="Sürüm">{v("versionNumber")}</RowItem>
        <RowsEnd />
      </Rows>

      <Cta href={`https://admin.yildizskylab.com/news/${v("newsId")}`}>Kaydı Aç</Cta>
    </Shell>
  );
}
