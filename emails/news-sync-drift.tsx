import * as React from "react";
import { Context, Cta, Paragraph, RowItem, Rows, RowsEnd, Shell, TextLink, Title } from "./theme";
import { elseBranch, end, ifEq, ifOne, ifSet, rangeOver, titled, v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "news.sync-drift",
  name: "Haber · Sitedeki Kayıt Değişmişti",
  subject:
    ifOne("Items") + titled("Panel dışından değiştirilmiş", "Sitedeki haber ya da duyuru panel dışından değiştirilmiş") + elseBranch + "Sitedeki haber ya da duyuru panel dışından değiştirilmiş" + end,
  system: true,
  contentSensitive: false,
  brand: "skylab",
  trigger:
    "core-backend, sitelerin okuduğu kaydı core'dan başkasının değiştirdiğini görüp kendi hâlini geri yazınca haber onaylayanlara; aynı anda görülenler tek posta olur. Bulunan hâl core'da saklanır. Zorunlu bildirim türü, yalnız e-posta, system şeridi (POST /v1/notifications).",
  // core-backend internal/newsnotice Sender: every news.* notice has these.
  // The fields of the News above Items are the first item's.
  variables: ["Title", "NewsKind", "TeamName", "Decision", "Late", "Live", "Audience", "Count", "Items", "Url"],
  requiredVariables: [{ name: "Items", reason: "Postanın saydığı haber ve duyurular; kaldırılırsa posta hangileri olduğunu söylemez." }],
  notification: { category: null, required: true, defaultChannels: ["email"], lane: "system" },
  sample: {
    Title: "Bahar dönemi ekip kayıtları açıldı",
    NewsKind: "duyuru",
    TeamName: "",
    Decision: "drift",
    Late: "",
    Live: "",
    Audience: "approvers",
    Count: 2,
    Items: [
      { Title: "Bahar dönemi ekip kayıtları açıldı", NewsKind: "duyuru", TeamName: "", Change: "drift", Url: "https://admin.yildizskylab.com/news/6f1c2b9e-4d3a-4b7e-9a51-0c8d2e7f4a19" },
      { Title: "AIRLAB, TEKNOFEST finalinde", NewsKind: "haber", TeamName: "AIRLAB", Change: "drift", Url: "https://admin.yildizskylab.com/news/0b7e5a34-91cd-4f02-8a6b-3d5e7f1029c4" },
    ],
    Url: "https://admin.yildizskylab.com/news/health",
  },
};

/** A record on the sites that someone else had written, put back by core; to those who approve News. */
export default function NewsSyncDrift() {
  return (
    <Shell preview="Paneldeki hâli geri yazıldı." brand="skylab" reason={null}>
      <Context tone="wait">Haberler ve duyurular</Context>
      <Title>Panel Dışından Değiştirilmiş</Title>

      <Paragraph>Sitedeki {v("Count")} kayıt panel dışından değiştirilmişti; paneldeki hâli geri yazıldı.</Paragraph>

      <Rows>
        {rangeOver("Items")}
        <RowItem
          label={
            <>
              {ifEq("NewsKind", "duyuru")}Duyuru{elseBranch}Haber{end}
              {ifSet("TeamName")} · {v("TeamName")}{end}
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
