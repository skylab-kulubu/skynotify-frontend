import * as React from "react";
import { Context, Cta, Paragraph, RowItem, Rows, RowsEnd, Shell, TextLink, Title } from "./theme";
import { elseBranch, end, ifEq, ifOne, ifSet, rangeOver, titled, v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "news.review-requested",
  name: "Haber · Lider Ön Onayı Bekliyor",
  subject:
    ifOne("Items") + titled("Ön onay bekliyor", "Ön onay bekleyen haber ya da duyuru var") + elseBranch + "Ön onay bekleyen haber ya da duyuru var" + end,
  system: true,
  contentSensitive: false,
  brand: "skylab",
  trigger:
    "core-backend, bir üyenin haberi ya da duyurusu lider ön onayına gönderilince, sahip ekibin liderlerine (ekipte lider yoksa üst ekibin liderlerine, o da yoksa haber onaylayanlara); 15 dakikada gelenler tek posta olur. Zorunlu bildirim türü, yalnız e-posta, system şeridi (POST /v1/notifications).",
  // core-backend internal/newsnotice Sender: every news.* notice has these.
  // The fields of the News above Items are the first item's.
  variables: ["Title", "NewsKind", "TeamName", "Decision", "Late", "Live", "Audience", "Count", "Items", "Url"],
  requiredVariables: [{ name: "Items", reason: "Postanın saydığı haber ve duyurular; kaldırılırsa posta hangileri olduğunu söylemez." }],
  notification: { category: null, required: true, defaultChannels: ["email"], lane: "system" },
  sample: {
    Title: "Bahar dönemi ekip kayıtları açıldı",
    NewsKind: "duyuru",
    TeamName: "",
    Decision: "",
    Late: "",
    Live: "",
    Audience: "leaders",
    Count: 2,
    Items: [
      { Title: "Bahar dönemi ekip kayıtları açıldı", NewsKind: "duyuru", TeamName: "", Change: "", Url: "https://admin.yildizskylab.com/news/6f1c2b9e-4d3a-4b7e-9a51-0c8d2e7f4a19" },
      { Title: "AIRLAB, TEKNOFEST finalinde", NewsKind: "haber", TeamName: "AIRLAB", Change: "", Url: "https://admin.yildizskylab.com/news/0b7e5a34-91cd-4f02-8a6b-3d5e7f1029c4" },
    ],
    Url: "https://admin.yildizskylab.com/news/queue",
  },
};

/** To those who decide before YK: what members sent waits for them. */
export default function NewsReviewRequested() {
  return (
    <Shell preview="Uygunsa YK'ya ilet, değilse geri gönder." brand="skylab" reason={null}>
      <Context tone="wait">Haberler ve duyurular</Context>
      <Title>Ön Onay Bekleyen Var</Title>

      <Paragraph>{v("Count")} haber ya da duyuru lider ön onayını bekliyor. Uygunsa YK&apos;ya ilet, değilse geri gönder.</Paragraph>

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
