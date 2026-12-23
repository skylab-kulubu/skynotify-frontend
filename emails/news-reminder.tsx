import * as React from "react";
import { Context, Cta, Paragraph, RowItem, Rows, RowsEnd, Shell, Title } from "./theme";
import { elseBranch, end, ifEq, v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "news.reminder",
  name: "Haber · Onay Hatırlatması",
  subject: "Hatırlatma: onay bekleyen haber ya da duyuru var",
  system: true,
  contentSensitive: false,
  brand: "skylab",
  trigger:
    "core-backend, bir sürüm 48 saattir karar bekliyorsa bir kez: lider ön onayındaysa (decision `leader_review`) sahip ekibin liderlerine, YK onayındaysa (`in_review`) haber onaylayanlara. Zorunlu bildirim türü, yalnız e-posta, system şeridi (POST /v1/notifications). core henüz göndermiyor.",
  // core-backend internal/news NoticeItem by its JSON names: this notice is
  // never gathered, so its one item's fields are the variables themselves.
  // decision is the state it waits in.
  variables: ["newsId", "versionNumber", "decision", "at"],
  requiredVariables: [{ name: "newsId", reason: "Kaydın sayfasının adresi; kaldırılırsa kişi kayda ulaşamaz." }],
  notification: { category: null, required: true, defaultChannels: ["email"], lane: "system" },
  sample: {
    newsId: "6f1c2b9e-4d3a-4b7e-9a51-0c8d2e7f4a19",
    versionNumber: 2,
    decision: "in_review",
    at: "2027-01-05T09:10:00Z",
  },
};

/** A version that waited 48 hours, to those who decide where it waits. */
export default function NewsReminder() {
  return (
    <Shell preview="Bir haber ya da duyuru 48 saattir karar bekliyor." brand="skylab" reason={null}>
      <Context tone="wait">Haberler ve duyurular</Context>
      <Title>Onay Bekliyor</Title>

      <Paragraph>
        Bir haber ya da duyuru 48 saattir {ifEq("decision", "leader_review")}lider ön onayını{elseBranch}YK onayını{end} bekliyor. Karar
        verilmezse taslağa döner.
      </Paragraph>

      <Rows>
        <RowItem label="Sürüm">{v("versionNumber")}</RowItem>
        <RowsEnd />
      </Rows>

      <Cta href={`https://admin.yildizskylab.com/news/${v("newsId")}`}>Kaydı Aç</Cta>
    </Shell>
  );
}
