import * as React from "react";
import { Context, Cta, Paragraph, RowItem, Rows, RowsEnd, Shell, Title } from "./theme";
import { elseBranch, end, ifEq, ifSet, titled, v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "news.reminder",
  name: "Haber · Onay Hatırlatması",
  subject: titled("Onay bekliyor", "Hatırlatma: onay bekleyen haber ya da duyuru var"),
  system: true,
  contentSensitive: false,
  brand: "skylab",
  trigger:
    "core-backend, bir sürüm 48 saattir karar bekliyorsa bir kez: lider ön onayındaysa (Decision `leader_review`) sahip ekibin liderlerine, YK onayındaysa (`in_review`) haber onaylayanlara. Zorunlu bildirim türü, yalnız e-posta, system şeridi (POST /v1/notifications).",
  // core-backend internal/newsnotice Sender: every news.* notice has these.
  // The fields of the News above Items are the first item's.
  variables: ["Title", "NewsKind", "TeamName", "Decision", "Late", "Live", "Audience", "Count", "Items", "Url"],
  requiredVariables: [],
  notification: { category: null, required: true, defaultChannels: ["email"], lane: "system" },
  sample: {
    Title: "Bahar dönemi ekip kayıtları açıldı",
    NewsKind: "duyuru",
    TeamName: "",
    Decision: "in_review",
    Late: "",
    Live: "",
    Audience: "approvers",
    Count: 1,
    Items: [
      { Title: "Bahar dönemi ekip kayıtları açıldı", NewsKind: "duyuru", TeamName: "", Change: "in_review", Url: "https://admin.yildizskylab.com/news/6f1c2b9e-4d3a-4b7e-9a51-0c8d2e7f4a19" },
    ],
    Url: "https://admin.yildizskylab.com/news/6f1c2b9e-4d3a-4b7e-9a51-0c8d2e7f4a19",
  },
};

/** A version that waited 48 hours, to those who decide where it waits. */
export default function NewsReminder() {
  const kind = ifEq("NewsKind", "duyuru") + "duyuru" + elseBranch + "haber" + end;

  return (
    <Shell preview="48 saattir karar bekliyor." brand="skylab" reason={null}>
      <Context tone="wait">Haberler ve duyurular</Context>
      <Title>Onay Bekliyor</Title>

      <Paragraph>
        Bir {kind} 48 saattir {ifEq("Decision", "leader_review")}lider ön onayını{elseBranch}YK onayını{end} bekliyor. Karar verilmezse taslağa
        döner.
      </Paragraph>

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
      <Cta href={v("Url")}>Kaydı Aç</Cta>
      {end}
    </Shell>
  );
}
