import * as React from "react";
import { Context, Cta, Paragraph, RowItem, Rows, RowsEnd, Shell, Title } from "./theme";
import { v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "news.dropped",
  name: "Haber · Karar Gelmedi",
  subject: "Gönderdiğin haber ya da duyuru taslağa döndü",
  system: true,
  contentSensitive: false,
  brand: "skylab",
  trigger:
    "core-backend, bir sürüm yedi gün karar bekleyip taslağa dönünce sürümü gönderene. Zorunlu bildirim türü, yalnız e-posta, system şeridi (POST /v1/notifications). core henüz göndermiyor.",
  // core-backend internal/news NoticeItem by its JSON names: this notice is
  // never gathered, so its one item's fields are the variables themselves.
  variables: ["newsId", "versionNumber", "at"],
  requiredVariables: [{ name: "newsId", reason: "Kaydın sayfasının adresi; kaldırılırsa kişi kayda ulaşamaz." }],
  notification: { category: null, required: true, defaultChannels: ["email"], lane: "system" },
  sample: {
    newsId: "6f1c2b9e-4d3a-4b7e-9a51-0c8d2e7f4a19",
    versionNumber: 2,
    at: "2027-01-05T09:10:00Z",
  },
};

/** Seven days without a decision: the version is its author's draft again. */
export default function NewsDropped() {
  return (
    <Shell preview="Yedi gün içinde karar verilmedi." brand="skylab" reason={null}>
      <Context tone="neutral">Haberler ve duyurular</Context>
      <Title>Taslağa Döndü</Title>

      <Paragraph>Gönderdiğin haber ya da duyuru için yedi gün içinde karar verilmedi. Taslağını yeniden gönderebilirsin.</Paragraph>

      <Rows>
        <RowItem label="Sürüm">{v("versionNumber")}</RowItem>
        <RowsEnd />
      </Rows>

      <Cta href={`https://admin.yildizskylab.com/news/${v("newsId")}`}>Taslağı Aç</Cta>
    </Shell>
  );
}
