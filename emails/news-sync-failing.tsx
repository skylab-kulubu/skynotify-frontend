import * as React from "react";
import { Context, Cta, Paragraph, RowItem, Rows, RowsEnd, Shell, TextLink, Title } from "./theme";
import { elseBranch, end, ifEq, rangeOver, v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "news.sync-failing",
  name: "Haber · Sitelere Yazılamıyor",
  subject: "Haber ya da duyuru sitelere yazılamıyor",
  system: true,
  contentSensitive: false,
  brand: "skylab",
  trigger:
    "core-backend, bir haberin ya da duyurunun sitelere yazılması bir saattir başarısızsa ya da durduysa, hata başına bir kez, haber onaylayanlara; aynı anda düşenler tek posta olur. Öğenin decision'ı hatanın sınıfıdır. Zorunlu bildirim türü, yalnız e-posta, system şeridi (POST /v1/notifications). core henüz göndermiyor.",
  // core-backend internal/news NoticeBatch.Items, each item by its JSON names.
  // decision is the failure's class. The classes the body names stop the
  // publisher's job (core-backend internal/news publisher.go, stops); any
  // other is tried again.
  variables: ["Items"],
  requiredVariables: [{ name: "Items", reason: "Yazılamayan kayıtlar; kaldırılırsa posta hangileri olduğunu söylemez." }],
  notification: { category: null, required: true, defaultChannels: ["email"], lane: "system" },
  sample: {
    Items: [
      { newsId: "6f1c2b9e-4d3a-4b7e-9a51-0c8d2e7f4a19", versionNumber: 3, decision: "timeout", at: "2027-01-05T09:10:00Z" },
      { newsId: "0b7e5a34-91cd-4f02-8a6b-3d5e7f1029c4", versionNumber: 2, decision: "forbidden", at: "2027-01-05T09:11:00Z" },
    ],
  },
};

/** A News core cannot write to the sites, to those who approve News. */
export default function NewsSyncFailing() {
  return (
    <Shell preview="Paneldeki değişiklik sitelerde görünmüyor." brand="skylab" reason={null}>
      <Context tone="bad">Haberler ve duyurular</Context>
      <Title>Sitelere Yazılamıyor</Title>

      <Paragraph>Şu sürümler sitelere yazılamıyor; siteler eski hâlini gösteriyor:</Paragraph>

      <Rows>
        {rangeOver("Items")}
        <RowItem
          label={
            <>
              {ifEq("decision", "unauthorized", "forbidden", "moved", "alias", "taken", "not_found")}Yazma durdu, incelenmeli{elseBranch}Yeniden deneniyor{end}
            </>
          }
        >
          <TextLink href={`https://admin.yildizskylab.com/news/${v("newsId")}/history`}>Sürüm {v("versionNumber")}</TextLink>
        </RowItem>
        {end}
        <RowsEnd />
      </Rows>

      <Cta href="https://admin.yildizskylab.com/news/health">Yayın Durumunu Aç</Cta>
    </Shell>
  );
}
