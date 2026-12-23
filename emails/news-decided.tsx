import * as React from "react";
import { Context, Cta, Paragraph, RowItem, Rows, RowsEnd, Shell, Title } from "./theme";
import { elseBranch, elseIfEq, end, ifEq, ifSet, v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "news.decided",
  name: "Haber · Karar Verildi",
  subject:
    ifEq("decision", "forwarded") + "Gönderdiğin haber ya da duyuru YK onayına iletildi" +
    elseIfEq("decision", "approved") + "Gönderdiğin haber ya da duyuru onaylandı" +
    elseIfEq("decision", "returned", "leader_returned") + "Gönderdiğin haber ya da duyuru sana geri döndü" +
    elseIfEq("decision", "rejected", "leader_rejected") + "Gönderdiğin haber ya da duyuru reddedildi" +
    elseBranch + "Gönderdiğin haber ya da duyuru hakkında karar verildi" + end,
  system: true,
  contentSensitive: false,
  brand: "skylab",
  trigger:
    "core-backend, bir sürüm hakkında karar verilince sürümü gönderene; kararı kendisi verdiyse gitmez. decision: `forwarded` (lider YK'ya iletti), `leader_returned`, `leader_rejected`, `approved`, `returned` ya da `rejected`. Gerekçe gelmez, kaydın sayfasındadır. Zorunlu bildirim türü, yalnız e-posta, system şeridi (POST /v1/notifications). core henüz göndermiyor.",
  // core-backend internal/news NoticeItem by its JSON names: this notice is
  // never gathered, so its one item's fields are the variables themselves.
  // late comes only when true: the version's own publish time passed while it
  // waited, and the approval put it live at once.
  variables: ["newsId", "versionNumber", "decision", "late", "at"],
  requiredVariables: [
    { name: "newsId", reason: "Kaydın sayfasının adresi; kaldırılırsa kişi kayda ulaşamaz." },
    { name: "decision", reason: "Verilen karar; kaldırılırsa posta kararın ne olduğunu söylemez." },
  ],
  notification: { category: null, required: true, defaultChannels: ["email"], lane: "system" },
  sample: {
    newsId: "6f1c2b9e-4d3a-4b7e-9a51-0c8d2e7f4a19",
    versionNumber: 2,
    decision: "returned",
    at: "2027-01-05T09:10:00Z",
  },
};

/** One decision on a version, to who sent it. A decision this mail does not know is not told as a refusal. */
export default function NewsDecided() {
  const forwarded = ifEq("decision", "forwarded");
  const approved = elseIfEq("decision", "approved");
  const returned = elseIfEq("decision", "returned", "leader_returned");
  const rejected = elseIfEq("decision", "rejected", "leader_rejected");

  return (
    <Shell preview={`${forwarded}YK onayına iletildi.${approved}Onaylandı.${returned}Düzeltip yeniden gönderebilirsin.${rejected}Reddedildi.${elseBranch}Karar verildi.${end}`} brand="skylab" reason={null}>
      {forwarded}
      <Context tone="wait">Haberler ve duyurular</Context>
      <Title>YK Onayına İletildi</Title>
      <Paragraph>Lider, gönderdiğin haber ya da duyuruyu YK onayına iletti.</Paragraph>
      {approved}
      <Context tone="ok">Haberler ve duyurular</Context>
      <Title>Onaylandı</Title>
      <Paragraph>
        Gönderdiğin haber ya da duyuru onaylandı.
        {ifSet("late")} Yayın zamanı onay beklerken geçtiği için hemen yayımlandı.{end}
      </Paragraph>
      {returned}
      <Context tone="wait">Haberler ve duyurular</Context>
      <Title>Sana Geri Döndü</Title>
      <Paragraph>Gönderdiğin haber ya da duyuru geri döndü. Gerekçe kaydın sayfasında; düzeltip yeniden gönderebilirsin.</Paragraph>
      {rejected}
      <Context tone="bad">Haberler ve duyurular</Context>
      <Title>Reddedildi</Title>
      <Paragraph>Gönderdiğin haber ya da duyuru reddedildi. Gerekçe kaydın sayfasında.</Paragraph>
      {elseBranch}
      <Context>Haberler ve duyurular</Context>
      <Title>Karar Verildi</Title>
      <Paragraph>Gönderdiğin haber ya da duyuru hakkında karar verildi. Ayrıntısı kaydın sayfasında.</Paragraph>
      {end}

      <Rows>
        <RowItem label="Sürüm">{v("versionNumber")}</RowItem>
        <RowsEnd />
      </Rows>

      <Cta href={`https://admin.yildizskylab.com/news/${v("newsId")}`}>Kaydı Aç</Cta>
    </Shell>
  );
}
