import * as React from "react";
import { Context, Cta, Paragraph, RowItem, Rows, RowsEnd, Shell, TextLink, Title } from "./theme";
import { elseBranch, elseIfEq, end, ifEq, ifOne, ifSet, rangeOver, titled, v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "news.restricted-digest",
  name: "Haber · Günlük Kısıtlama Özeti",
  subject:
    ifOne("Items") +
    ifEq("Decision", "unpublished") + titled("Yayından kaldırıldı", "Kısıtlanan ya da yayından kaldırılan haber ve duyurular") +
    elseIfEq("Decision", "surface_removed") + titled("Ekip sitesinden kaldırıldı", "Kısıtlanan ya da yayından kaldırılan haber ve duyurular") +
    elseBranch + titled("Kısıtlandı", "Kısıtlanan ya da yayından kaldırılan haber ve duyurular") + end +
    elseBranch + "Kısıtlanan ya da yayından kaldırılan haber ve duyurular" + end,
  system: true,
  contentSensitive: false,
  brand: "skylab",
  trigger:
    "core-backend, her gün 09:00'da (İstanbul), son özetten beri onaysız kısıtlanan, yayından ya da bir ekibin sitesinden kaldırılan haber ve duyurular için haber onaylayanlara; değişiklik yoksa gitmez. Öğenin Change'i `restricted`, `unpublished` ya da `surface_removed` (bir ekip kendi sitesinden kaldırdı). Zorunlu bildirim türü, yalnız e-posta, system şeridi (POST /v1/notifications).",
  // core-backend internal/newsnotice Sender: every news.* notice has these.
  // The fields of the News above Items are the first item's.
  variables: ["Title", "NewsKind", "TeamName", "Decision", "Late", "Live", "Audience", "Count", "Items", "Url"],
  requiredVariables: [{ name: "Items", reason: "Postanın saydığı haber ve duyurular; kaldırılırsa posta hangileri olduğunu söylemez." }],
  notification: { category: null, required: true, defaultChannels: ["email"], lane: "system" },
  sample: {
    Title: "Bahar dönemi ekip kayıtları açıldı",
    NewsKind: "duyuru",
    TeamName: "",
    Decision: "unpublished",
    Late: "",
    Live: "",
    Audience: "approvers",
    Count: 3,
    Items: [
      { Title: "Bahar dönemi ekip kayıtları açıldı", NewsKind: "duyuru", TeamName: "", Change: "unpublished", Url: "https://admin.yildizskylab.com/news/6f1c2b9e-4d3a-4b7e-9a51-0c8d2e7f4a19" },
      { Title: "AIRLAB, TEKNOFEST finalinde", NewsKind: "haber", TeamName: "AIRLAB", Change: "restricted", Url: "https://admin.yildizskylab.com/news/0b7e5a34-91cd-4f02-8a6b-3d5e7f1029c4" },
      { Title: "YıldızJam başvuruları", NewsKind: "duyuru", TeamName: "GAMELAB", Change: "surface_removed", Url: "https://admin.yildizskylab.com/news/a4d0c7e2-58b3-4c19-b6f4-91e27d3c5a08" },
    ],
    Url: "https://admin.yildizskylab.com/news",
  },
};

/** The day's restrictive changes, which need no approval, to those who approve News. */
export default function NewsRestrictedDigest() {
  return (
    <Shell preview="Onay gerektirmeyen değişikliklerin günlük özeti." brand="skylab" reason={null}>
      <Context tone="neutral">Haberler ve duyurular</Context>
      <Title>Kısıtlanan ve Kaldırılanlar</Title>

      <Paragraph>Son özetten beri onay gerektirmeyen {v("Count")} değişiklik yapıldı:</Paragraph>

      <Rows>
        {rangeOver("Items")}
        <RowItem
          label={
            <>
              {ifEq("Change", "unpublished")}Yayından kaldırıldı{elseIfEq("Change", "restricted")}Kısıtlandı
              {elseIfEq("Change", "surface_removed")}Ekip sitesinden kaldırıldı{elseBranch}Değiştirildi{end}
            </>
          }
        >
          {ifSet("Url")}
          <TextLink href={v("Url")}>{v("Title")}</TextLink>
          {elseBranch}
          {v("Title")}
          {end}
        </RowItem>
        {end}
        <RowsEnd />
      </Rows>

      {ifSet("Url")}
      <Cta href={v("Url")}>Panelde Aç</Cta>
      {end}
    </Shell>
  );
}
