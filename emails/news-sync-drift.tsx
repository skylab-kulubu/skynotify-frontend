import * as React from "react";
import { Context, Cta, Paragraph, RowItem, Rows, RowsEnd, Shell, TextLink, Title } from "./theme";
import { end, rangeOver, v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "news.sync-drift",
  name: "Haber · Sitedeki Kayıt Değişmişti",
  subject: "Sitedeki haber ya da duyuru panel dışından değiştirilmiş",
  system: true,
  contentSensitive: false,
  brand: "skylab",
  trigger:
    "core-backend, sitelerin okuduğu kaydı core'dan başkasının değiştirdiğini görüp kendi hâlini geri yazınca haber onaylayanlara; aynı anda görülenler tek posta olur. Bulunan hâl core'da saklanır. Zorunlu bildirim türü, yalnız e-posta, system şeridi (POST /v1/notifications). core henüz göndermiyor.",
  // core-backend internal/news NoticeBatch.Items, each item by its JSON names.
  variables: ["Items"],
  requiredVariables: [{ name: "Items", reason: "Değiştirilmiş bulunan kayıtlar; kaldırılırsa posta hangileri olduğunu söylemez." }],
  notification: { category: null, required: true, defaultChannels: ["email"], lane: "system" },
  sample: {
    Items: [
      { newsId: "6f1c2b9e-4d3a-4b7e-9a51-0c8d2e7f4a19", versionNumber: 3, decision: "drift", at: "2027-01-05T09:10:00Z" },
      { newsId: "0b7e5a34-91cd-4f02-8a6b-3d5e7f1029c4", versionNumber: 2, decision: "drift", at: "2027-01-05T09:11:00Z" },
    ],
  },
};

/** A record on the sites that someone else had written, put back by core; to those who approve News. */
export default function NewsSyncDrift() {
  return (
    <Shell preview="Paneldeki hâli geri yazıldı." brand="skylab" reason={null}>
      <Context tone="wait">Haberler ve duyurular</Context>
      <Title>Panel Dışından Değiştirilmiş</Title>

      <Paragraph>Sitedeki şu kayıtlar panel dışından değiştirilmişti; paneldeki hâlleri geri yazıldı.</Paragraph>

      <Rows>
        {rangeOver("Items")}
        <RowItem label="Geri yazıldı">
          <TextLink href={`https://admin.yildizskylab.com/news/${v("newsId")}/history`}>Sürüm {v("versionNumber")}</TextLink>
        </RowItem>
        {end}
        <RowsEnd />
      </Rows>

      <Cta href="https://admin.yildizskylab.com/news/health">Yayın Durumunu Aç</Cta>
    </Shell>
  );
}
