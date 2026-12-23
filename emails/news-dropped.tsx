import * as React from "react";
import { Context, Cta, Paragraph, RowItem, Rows, RowsEnd, Shell, Title } from "./theme";
import { elseBranch, end, ifEq, ifSet, titled, v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "news.dropped",
  name: "Haber · Karar Gelmedi",
  subject: titled("Taslağa döndü", "Gönderdiğin haber ya da duyuru taslağa döndü"),
  system: true,
  contentSensitive: false,
  brand: "skylab",
  trigger:
    "core-backend, bir sürüm yedi gün karar bekleyip taslağa dönünce sürümü gönderene. Zorunlu bildirim türü, yalnız e-posta, system şeridi (POST /v1/notifications).",
  // core-backend internal/newsnotice Sender: every news.* notice has these.
  // The fields of the News above Items are the first item's.
  variables: ["Title", "NewsKind", "TeamName", "Decision", "Late", "Live", "Audience", "Count", "Items", "Url"],
  requiredVariables: [],
  notification: { category: null, required: true, defaultChannels: ["email"], lane: "system" },
  sample: {
    Title: "Bahar dönemi ekip kayıtları açıldı",
    NewsKind: "duyuru",
    TeamName: "",
    Decision: "",
    Late: "",
    Live: "",
    Audience: "person",
    Count: 1,
    Items: [
      { Title: "Bahar dönemi ekip kayıtları açıldı", NewsKind: "duyuru", TeamName: "", Change: "", Url: "https://admin.yildizskylab.com/news/6f1c2b9e-4d3a-4b7e-9a51-0c8d2e7f4a19" },
    ],
    Url: "https://admin.yildizskylab.com/news/6f1c2b9e-4d3a-4b7e-9a51-0c8d2e7f4a19",
  },
};

/** Seven days without a decision: the version is its author's draft again. */
export default function NewsDropped() {
  const kind = ifEq("NewsKind", "duyuru") + "duyuru" + elseBranch + "haber" + end;

  return (
    <Shell preview="Yedi gün içinde karar verilmedi." brand="skylab" reason={null}>
      <Context tone="neutral">Haberler ve duyurular</Context>
      <Title>Taslağa Döndü</Title>

      <Paragraph>Gönderdiğin {kind} için yedi gün içinde karar verilmedi. Taslağını yeniden gönderebilirsin.</Paragraph>

      {ifSet("Title")}
      <Rows>
        <RowItem
          label={
            <>
              {ifEq("NewsKind", "duyuru")}Duyuru{elseBranch}Haber{end}
              {ifSet("TeamName")} · {v("TeamName")}{end}
            </>
          }
        >
          {v("Title")}
        </RowItem>
        <RowsEnd />
      </Rows>
      {end}

      {ifSet("Url")}
      <Cta href={v("Url")}>Taslağı Aç</Cta>
      {end}
    </Shell>
  );
}
