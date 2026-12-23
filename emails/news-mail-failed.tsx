import * as React from "react";
import { Context, Cta, Paragraph, RowItem, Rows, RowsEnd, Shell, TextLink, Title } from "./theme";
import { elseBranch, elseIfEq, end, ifEq, ifOne, ifSet, rangeOver, titled, v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "news.mail-failed",
  name: "Haber · E-posta Gitmedi",
  subject:
    ifOne("Items") + titled("E-postası gitmedi", "Haber ya da duyuru e-postası gitmedi") + elseBranch + "Haber ya da duyuru e-postası gitmedi" + end,
  system: true,
  contentSensitive: false,
  brand: "skylab",
  trigger:
    "core-backend, onaylanan bir haberin ya da duyurunun e-postası bir gün içinde gönderilemezse ya da SkyNotify onu kesin olarak reddederse haber onaylayanlara; aynı anda düşenler tek posta olur. Öğenin Change'i nedenin kodudur (core-backend internal/news mailer.go: expired, team_gone ve SkyNotify'ın news_send.* kodları); sık nedenler gövdede söylenir, ötekiler için yalnız gönderilmediği. Zorunlu bildirim türü, yalnız e-posta, system şeridi (POST /v1/notifications).",
  // core-backend internal/newsnotice Sender: every news.* notice has these.
  // The fields of the News above Items are the first item's.
  variables: ["Title", "NewsKind", "TeamName", "Decision", "Late", "Live", "Audience", "Count", "Items", "Url"],
  requiredVariables: [{ name: "Items", reason: "Postanın saydığı haber ve duyurular; kaldırılırsa posta hangileri olduğunu söylemez." }],
  notification: { category: null, required: true, defaultChannels: ["email"], lane: "system" },
  sample: {
    Title: "Bahar dönemi ekip kayıtları açıldı",
    NewsKind: "duyuru",
    TeamName: "",
    Decision: "expired",
    Late: "",
    Live: "",
    Audience: "approvers",
    Count: 2,
    Items: [
      { Title: "Bahar dönemi ekip kayıtları açıldı", NewsKind: "duyuru", TeamName: "", Change: "expired", Url: "https://admin.yildizskylab.com/news/6f1c2b9e-4d3a-4b7e-9a51-0c8d2e7f4a19" },
      { Title: "AIRLAB, TEKNOFEST finalinde", NewsKind: "haber", TeamName: "AIRLAB", Change: "news_send.no_recipients", Url: "https://admin.yildizskylab.com/news/0b7e5a34-91cd-4f02-8a6b-3d5e7f1029c4" },
    ],
    Url: "https://admin.yildizskylab.com/news",
  },
};

/** An approved News e-mail that did not go, to those who approve News. */
export default function NewsMailFailed() {
  return (
    <Shell preview="Yeniden göndermek için yeni bir sürümü onaya sun." brand="skylab" reason={null}>
      <Context tone="bad">Haberler ve duyurular</Context>
      <Title>E-posta Gitmedi</Title>

      <Paragraph>Onaylanan {v("Count")} haber ya da duyurunun e-postası gönderilemedi.</Paragraph>

      <Rows>
        {rangeOver("Items")}
        <RowItem
          label={
            <>
              {ifEq("Change", "expired")}
              Bir gün boyunca gönderilemedi
              {elseIfEq("Change", "news_send.no_recipients")}
              Gönderilecek kimse yok
              {elseIfEq("Change", "team_gone", "news_send.team_unknown")}
              Seçilen ekip artık yok
              {elseIfEq("Change", "news_send.not_published")}
              Artık yayında değil
              {elseBranch}
              Gönderilemedi
              {end}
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
