import * as React from "react";
import { Context, Cta, Paragraph, RowItem, Rows, RowsEnd, Shell, TextLink, Title } from "./theme";
import { elseBranch, elseIfEq, end, ifEq, ifOne, ifSet, rangeOver, titled, v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "news.sync-failing",
  name: "Haber · Sitelere Yazılamıyor",
  subject:
    ifOne("Items") + titled("Sitelere yazılamıyor", "Haber ya da duyuru sitelere yazılamıyor") + elseBranch + "Haber ya da duyuru sitelere yazılamıyor" + end,
  system: true,
  contentSensitive: false,
  brand: "skylab",
  trigger:
    "core-backend, bir haberin ya da duyurunun sitelere yazılması bir saattir başarısızsa ya da durduysa, hata başına bir kez, haber onaylayanlara; aynı anda düşenler tek posta olur. Öğenin Change'i hatanın sınıfıdır: yazmayı durduranlar (core-backend internal/news publisher.go, stops) ve yeniden denenenler gövdede sayılır, tanınmayan sınıf için panele bakılması istenir. Zorunlu bildirim türü, yalnız e-posta, system şeridi (POST /v1/notifications).",
  // core-backend internal/newsnotice Sender: every news.* notice has these.
  // The fields of the News above Items are the first item's.
  variables: ["Title", "NewsKind", "TeamName", "Decision", "Late", "Live", "Audience", "Count", "Items", "Url"],
  requiredVariables: [{ name: "Items", reason: "Postanın saydığı haber ve duyurular; kaldırılırsa posta hangileri olduğunu söylemez." }],
  notification: { category: null, required: true, defaultChannels: ["email"], lane: "system" },
  sample: {
    Title: "Bahar dönemi ekip kayıtları açıldı",
    NewsKind: "duyuru",
    TeamName: "",
    Decision: "timeout",
    Late: "",
    Live: "",
    Audience: "approvers",
    Count: 2,
    Items: [
      { Title: "Bahar dönemi ekip kayıtları açıldı", NewsKind: "duyuru", TeamName: "", Change: "timeout", Url: "https://admin.yildizskylab.com/news/6f1c2b9e-4d3a-4b7e-9a51-0c8d2e7f4a19" },
      { Title: "AIRLAB, TEKNOFEST finalinde", NewsKind: "haber", TeamName: "AIRLAB", Change: "forbidden", Url: "https://admin.yildizskylab.com/news/0b7e5a34-91cd-4f02-8a6b-3d5e7f1029c4" },
    ],
    Url: "https://admin.yildizskylab.com/news/health",
  },
};

/** A News core cannot write to the sites, to those who approve News. */
export default function NewsSyncFailing() {
  return (
    <Shell preview="Paneldeki değişiklik sitelerde görünmüyor." brand="skylab" reason={null}>
      <Context tone="bad">Haberler ve duyurular</Context>
      <Title>Sitelere Yazılamıyor</Title>

      <Paragraph>{v("Count")} haber ya da duyuru sitelere yazılamıyor; siteler eski hâlini gösteriyor.</Paragraph>

      <Rows>
        {rangeOver("Items")}
        <RowItem
          label={
            <>
              {ifEq("Change", "unauthorized", "forbidden", "moved", "alias", "taken", "not_found")}
              Yazma durdu, incelenmeli
              {elseIfEq("Change", "timeout", "unreachable", "server", "token", "invalid", "conflict", "archived", "answer", "core")}
              Yeniden deneniyor
              {elseBranch}
              Durumu panelden kontrol et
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
