import * as React from "react";
import { Context, Cta, Paragraph, RowItem, Rows, RowsEnd, Shell, Title } from "./theme";
import { elseBranch, elseIfEq, end, ifEq, ifSet, titled, v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "news.reminder",
  name: "Haber · Onay Hatırlatması",
  // Leaders asked about a version that waits for YK are those of a site it
  // asks for; their own Team's version waits in leader_review.
  subject:
    ifEq("Decision", "leader_review") + titled("Onay bekliyor", "Hatırlatma: onay bekleyen haber ya da duyuru var") +
    elseIfEq("Audience", "leaders") + titled("Ekip sitesi için yanıt bekliyor", "Hatırlatma: ekip sitesi için yanıt bekleyen haber ya da duyuru var") +
    elseBranch + titled("Onay bekliyor", "Hatırlatma: onay bekleyen haber ya da duyuru var") + end,
  system: true,
  contentSensitive: false,
  brand: "skylab",
  trigger:
    "core-backend, bir sürüm 48 saattir karar bekliyorsa bir kez: lider ön onayındaysa (Decision `leader_review`) sahip ekibin liderlerine, YK onayındaysa (`in_review`) haber onaylayanlara (Audience `approvers`) ve yayımlanmak istediği ekip sitelerinden yanıt vermeyenlerin liderlerine (Audience `leaders`, adres onay kuyruğu). Zorunlu bildirim türü, yalnız e-posta, system şeridi (POST /v1/notifications).",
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
  const leader = ifEq("Decision", "leader_review");
  const site = elseIfEq("Audience", "leaders");

  return (
    <Shell preview={`48 saattir ${leader}karar${site}yanıtını${elseBranch}karar${end} bekliyor.`} brand="skylab" reason={null}>
      <Context tone="wait">Haberler ve duyurular</Context>
      {leader}
      <Title>Onay Bekliyor</Title>
      <Paragraph>Bir {kind} 48 saattir lider ön onayını bekliyor. Karar verilmezse taslağa döner.</Paragraph>
      {site}
      <Title>Ekip Sitesi İçin Yanıt Bekleniyor</Title>
      <Paragraph>
        Başka bir ekibin {ifEq("NewsKind", "duyuru")}duyurusu{elseBranch}haberi{end} sorumlu olduğun ekip sitesi için 48 saattir yanıt
        bekliyor. Yanıt gelmezse o sitede yayımlanmayabilir.
      </Paragraph>
      {elseBranch}
      <Title>Onay Bekliyor</Title>
      <Paragraph>Bir {kind} 48 saattir YK onayını bekliyor. Karar verilmezse taslağa döner.</Paragraph>
      {end}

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
      <Cta href={v("Url")}>
        {leader}Kaydı Aç{site}Panelde Aç{elseBranch}Kaydı Aç{end}
      </Cta>
      {end}
    </Shell>
  );
}
