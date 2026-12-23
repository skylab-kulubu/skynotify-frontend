import * as React from "react";
import { Context, Cta, Paragraph, RowItem, Rows, RowsEnd, Shell, TextLink, Title } from "./theme";
import { elseBranch, end, ifEq, ifOne, ifSet, rangeOver, titled, v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "news.review-requested",
  name: "Haber · Lider Ön Onayı Bekliyor",
  subject:
    ifOne("Items") +
    ifEq("Decision", "site") + titled("Ekip sitesinde yayımlanmak istiyor", "Ekip sitesinde yayımlanmak isteyen haber ya da duyuru var") +
    elseBranch + titled("Ön onay bekliyor", "Ön onay bekleyen haber ya da duyuru var") + end +
    elseBranch + "Senden karar bekleyen haber ya da duyuru var" + end,
  system: true,
  contentSensitive: false,
  brand: "skylab",
  trigger:
    "core-backend, bir üyenin haberi ya da duyurusu lider ön onayına gönderilince sahip ekibin liderlerine; başka bir ekibin haberi ya da duyurusu bir ekip sitesinde yayımlanmak isteyince o sitenin ekibinin liderlerine (öğenin Change'i `site`, adresi onay kuyruğu). Ekipte lider yoksa üst ekibin liderlerine, o da yoksa haber onaylayanlara. 15 dakikada gelenler tek posta olur; ikisi aynı postada gelebilir. Hangi site olduğu gelmez. Zorunlu bildirim türü, yalnız e-posta, system şeridi (POST /v1/notifications).",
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
      { Title: "AIRLAB, TEKNOFEST finalinde", NewsKind: "haber", TeamName: "AIRLAB", Change: "site", Url: "https://admin.yildizskylab.com/news/queue" },
    ],
    Url: "https://admin.yildizskylab.com/news/queue",
  },
};

/** To a Team's Leaders: what its members sent, and what other Teams ask to put on its site. One mail may hold both. */
export default function NewsReviewRequested() {
  const preview =
    ifOne("Items") + ifEq("Decision", "site") + "Kabul et ya da geri çevir." + elseBranch + "Uygunsa YK'ya ilet, değilse geri gönder." + end +
    elseBranch + "Ön onay ya da ekip sitesi için." + end;

  return (
    <Shell preview={preview} brand="skylab" reason={null}>
      <Context tone="wait">Haberler ve duyurular</Context>
      {ifOne("Items")}
      {ifEq("Decision", "site")}
      <Title>Ekip Sitesi İçin Yanıt Bekleniyor</Title>
      <Paragraph>
        Başka bir ekibin {ifEq("NewsKind", "duyuru")}duyurusu{elseBranch}haberi{end} sorumlu olduğun ekip sitesinde yayımlanmak istiyor.
        Kabul et ya da geri çevir.
      </Paragraph>
      {elseBranch}
      <Title>Ön Onay Bekleyen Var</Title>
      <Paragraph>
        Bir {ifEq("NewsKind", "duyuru")}duyuru{elseBranch}haber{end} lider ön onayını bekliyor. Uygunsa YK&apos;ya ilet, değilse geri gönder.
      </Paragraph>
      {end}
      {elseBranch}
      <Title>Senden Karar Bekleyenler</Title>
      <Paragraph>
        {v("Count")} haber ya da duyuru senden karar bekliyor. Ön onay bekleyeni YK&apos;ya ilet ya da geri gönder; ekip sitesinde yayımlanmak
        isteyeni kabul et ya da geri çevir.
      </Paragraph>
      {end}

      <Rows>
        {rangeOver("Items")}
        <RowItem
          label={
            <>
              {ifEq("NewsKind", "duyuru")}Duyuru{elseBranch}Haber{end}
              {ifSet("TeamName")} · {v("TeamName")}{end}
              <br />
              {ifEq("Change", "site")}Ekip sitesinde yayımlanmak istiyor{elseBranch}Ön onay bekliyor{end}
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
