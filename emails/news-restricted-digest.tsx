import * as React from "react";
import { Context, Cta, Paragraph, RowItem, Rows, RowsEnd, Shell, TextLink, Title } from "./theme";
import { elseBranch, elseIfEq, end, ifEq, rangeOver, v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "news.restricted-digest",
  name: "Haber · Günlük Kısıtlama Özeti",
  subject: "Kısıtlanan ya da yayından kaldırılan haber ve duyurular",
  system: true,
  contentSensitive: false,
  brand: "skylab",
  trigger:
    "core-backend, her gün 09:00'da (İstanbul), son özetten beri onaysız kısıtlanan ya da yayından kaldırılan haber ve duyurular için haber onaylayanlara; değişiklik yoksa gitmez. Öğenin decision'ı `restricted` ya da `unpublished`. Zorunlu bildirim türü, yalnız e-posta, system şeridi (POST /v1/notifications). core henüz göndermiyor.",
  // core-backend internal/news NoticeBatch.Items, each item by its JSON names.
  variables: ["Items"],
  requiredVariables: [{ name: "Items", reason: "Kısıtlanan ve kaldırılan kayıtlar; kaldırılırsa özet neyin değiştiğini söylemez." }],
  notification: { category: null, required: true, defaultChannels: ["email"], lane: "system" },
  sample: {
    Items: [
      { newsId: "6f1c2b9e-4d3a-4b7e-9a51-0c8d2e7f4a19", versionNumber: 3, decision: "unpublished", at: "2027-01-05T09:10:00Z" },
      { newsId: "0b7e5a34-91cd-4f02-8a6b-3d5e7f1029c4", versionNumber: 2, decision: "restricted", at: "2027-01-05T09:11:00Z" },
    ],
  },
};

/** The day's restrictive changes, which need no approval, to those who approve News. */
export default function NewsRestrictedDigest() {
  return (
    <Shell preview="Onay gerektirmeyen değişikliklerin günlük özeti." brand="skylab" reason={null}>
      <Context tone="neutral">Haberler ve duyurular</Context>
      <Title>Kısıtlanan ve Kaldırılanlar</Title>

      <Paragraph>Son özetten beri onay gerektirmeyen şu değişiklikler yapıldı:</Paragraph>

      <Rows>
        {rangeOver("Items")}
        <RowItem
          label={
            <>
              {ifEq("decision", "unpublished")}Yayından kaldırıldı{elseIfEq("decision", "restricted")}Kısıtlandı{elseBranch}Değiştirildi{end}
            </>
          }
        >
          <TextLink href={`https://admin.yildizskylab.com/news/${v("newsId")}/history`}>Sürüm {v("versionNumber")}</TextLink>
        </RowItem>
        {end}
        <RowsEnd />
      </Rows>

      <Cta href="https://admin.yildizskylab.com/news">Haberleri Aç</Cta>
    </Shell>
  );
}
