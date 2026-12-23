import * as React from "react";
import { Context, Cta, Paragraph, RowItem, Rows, RowsEnd, Shell, Title } from "./theme";
import { elseBranch, elseIfEq, end, ifEq, ifSet, titled, v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "news.decided",
  name: "Haber · Karar Verildi",
  subject:
    ifEq("Decision", "forwarded") + titled("YK onayına iletildi", "Gönderdiğin haber ya da duyuru YK onayına iletildi") +
    elseIfEq("Decision", "approved") +
    ifSet("Live") + titled("Onaylandı ve yayında", "Gönderdiğin haber ya da duyuru onaylandı ve yayında") +
    elseBranch + titled("Onaylandı", "Gönderdiğin haber ya da duyuru onaylandı") + end +
    elseIfEq("Decision", "returned", "leader_returned") + titled("Sana geri döndü", "Gönderdiğin haber ya da duyuru sana geri döndü") +
    elseIfEq("Decision", "rejected", "leader_rejected") + titled("Reddedildi", "Gönderdiğin haber ya da duyuru reddedildi") +
    elseIfEq("Decision", "surface_declined") + titled("Ekip sitesine alınmadı", "Gönderdiğin haber ya da duyuru bir ekibin sitesine alınmadı") +
    elseIfEq("Decision", "surface_removed") + titled("Ekip sitesinden kaldırıldı", "Gönderdiğin haber ya da duyuru bir ekibin sitesinden kaldırıldı") +
    elseBranch + titled("Karar verildi", "Gönderdiğin haber ya da duyuru hakkında karar verildi") + end,
  system: true,
  contentSensitive: false,
  brand: "skylab",
  trigger:
    "core-backend, bir sürüm hakkında karar verilince sürümü gönderene; kararı kendisi verdiyse gitmez. Decision: `forwarded` (lider YK'ya iletti), `leader_returned`, `leader_rejected`, `approved`, `returned`, `rejected`, `surface_declined` (başka bir ekip kendi sitesine almadı) ya da `surface_removed` (bir ekip kendi sitesinden kaldırdı). Hangi site olduğu gelmez. Live yalnız `approved` ile gelir: onay hemen yayımladı, news.published ayrıca gitmez. Late: istenen yayın zamanı onay beklerken geçmişti. Gerekçe gelmez, panelde okunur. Zorunlu bildirim türü, yalnız e-posta, system şeridi (POST /v1/notifications).",
  // core-backend internal/newsnotice Sender: every news.* notice has these.
  // The fields of the News above Items are the first item's.
  variables: ["Title", "NewsKind", "TeamName", "Decision", "Late", "Live", "Audience", "Count", "Items", "Url"],
  requiredVariables: [],
  notification: { category: null, required: true, defaultChannels: ["email"], lane: "system" },
  sample: {
    Title: "Bahar dönemi ekip kayıtları açıldı",
    NewsKind: "duyuru",
    TeamName: "",
    Decision: "returned",
    Late: "",
    Live: "",
    Audience: "person",
    Count: 1,
    Items: [
      { Title: "Bahar dönemi ekip kayıtları açıldı", NewsKind: "duyuru", TeamName: "", Change: "returned", Url: "https://admin.yildizskylab.com/news/6f1c2b9e-4d3a-4b7e-9a51-0c8d2e7f4a19" },
    ],
    Url: "https://admin.yildizskylab.com/news/6f1c2b9e-4d3a-4b7e-9a51-0c8d2e7f4a19",
  },
};

/** One decision on a version, to who sent it. A decision this mail does not know is not told as a refusal. */
export default function NewsDecided() {
  const kind = ifEq("NewsKind", "duyuru") + "duyuru" + elseBranch + "haber" + end;
  const forwarded = ifEq("Decision", "forwarded");
  const approved = elseIfEq("Decision", "approved");
  const returned = elseIfEq("Decision", "returned", "leader_returned");
  const rejected = elseIfEq("Decision", "rejected", "leader_rejected");
  const declined = elseIfEq("Decision", "surface_declined");
  const removed = elseIfEq("Decision", "surface_removed");
  const preview =
    `${forwarded}Lider ön onayından geçti.` +
    `${approved}${ifSet("Live")}Yayına alındı.${elseBranch}Zamanı gelince yayımlanacak.${end}` +
    `${returned}Düzeltip yeniden gönderebilirsin.${rejected}Gerekçe panelde.` +
    `${declined}Öteki yayın yerleri etkilenmez.${removed}Öteki yayın yerleri etkilenmez.${elseBranch}Ayrıntısı panelde.${end}`;

  return (
    <Shell preview={preview} brand="skylab" reason={null}>
      {forwarded}
      <Context tone="wait">Haberler ve duyurular</Context>
      <Title>YK Onayına İletildi</Title>
      <Paragraph>Gönderdiğin {kind} lider ön onayından geçti, şimdi YK onayını bekliyor.</Paragraph>
      {approved}
      <Context tone="ok">Haberler ve duyurular</Context>
      {ifSet("Live")}
      <Title>Onaylandı ve Yayında</Title>
      <Paragraph>
        Gönderdiğin {kind} onaylandı ve yayında.
        {ifSet("Late")} Yayın zamanı onay beklerken geçtiği için hemen yayımlandı.{end}
      </Paragraph>
      {elseBranch}
      <Title>Onaylandı</Title>
      <Paragraph>Gönderdiğin {kind} onaylandı. Zamanı gelince yayımlanacak.</Paragraph>
      {end}
      {returned}
      <Context tone="wait">Haberler ve duyurular</Context>
      <Title>Sana Geri Döndü</Title>
      <Paragraph>Gönderdiğin {kind} geri döndü. Gerekçe panelde; düzeltip yeniden gönderebilirsin.</Paragraph>
      {rejected}
      <Context tone="bad">Haberler ve duyurular</Context>
      <Title>Reddedildi</Title>
      <Paragraph>Gönderdiğin {kind} reddedildi. Gerekçe panelde.</Paragraph>
      {declined}
      <Context tone="neutral">Haberler ve duyurular</Context>
      <Title>Ekip Sitesine Alınmadı</Title>
      <Paragraph>
        Gönderdiğin {kind} bir ekibin sitesine alınmadı. Öteki yayın yerleri etkilenmez. Yalnız o siteyi seçtiysen bu hâliyle onaylanamaz.
        Gerekçe yazıldıysa panelde.
      </Paragraph>
      {removed}
      <Context tone="neutral">Haberler ve duyurular</Context>
      <Title>Ekip Sitesinden Kaldırıldı</Title>
      <Paragraph>
        Gönderdiğin {kind} bir ekibin sitesinden kaldırıldı. Öteki yayın yerleri etkilenmez. Yalnız o sitedeyse yayından kalkmış ya da
        taslağa dönmüş olabilir; son durumu panelde.
      </Paragraph>
      {elseBranch}
      <Context>Haberler ve duyurular</Context>
      <Title>Karar Verildi</Title>
      <Paragraph>Gönderdiğin {kind} hakkında karar verildi. Ayrıntısı panelde.</Paragraph>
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
      <Cta href={v("Url")}>Kaydı Aç</Cta>
      {end}
    </Shell>
  );
}
