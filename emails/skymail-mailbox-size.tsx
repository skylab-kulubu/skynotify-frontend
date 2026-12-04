import * as React from "react";
import { Context, Paragraph, RowItem, Rows, RowsEnd, Shell, TextLink, Title } from "./theme";
import { v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "skymail.mailbox-size",
  name: "SkyMail · Kutu Doluyor",
  subject: "info@ kutusu %{{.Percent}} dolu",
  system: true,
  // Sizes and a percent.
  contentSensitive: false,
  brand: "account",
  trigger:
    "skymail-backend, info@'nun günlük boyut ölçümünde (İstanbul 06:00) kutu eşiği (varsayılan %80) geçtiğinde, eşikten başlayıp her 5 puanlık bant için bir kez, kulüp adresi etkin olan her YK üyesine (POST /v1/notifications: isteğe bağlı, kategori skymail, yalnız e-posta, system şeridi; kişi + bant + gün başına bir). Yalnız boyut ve oran (ortak kutu bilet 20).",
  // skymail-backend internal/mailboxsize: UsedGb (one decimal, as text),
  // QuotaGb, Percent and AlertPercent (whole numbers) and TeamUrl, always.
  variables: ["UsedGb", "QuotaGb", "Percent", "AlertPercent", "TeamUrl"],
  requiredVariables: [
    { name: "Percent", reason: "Kutunun doluluk oranı; kaldırılırsa posta ne kadar dolduğunu söylemez." },
    { name: "UsedGb", reason: "Kullanılan boyut; kaldırılırsa posta kutunun büyüklüğünü söylemez." },
  ],
  notification: { category: "skymail", required: false, defaultChannels: ["email"], lane: "system" },
  sample: {
    UsedGb: "81.4",
    QuotaGb: 100,
    Percent: 81,
    AlertPercent: 80,
    TeamUrl: "https://mail.yildizskylab.com/team",
  },
};

/** info@ is getting full: its size, its quota, what YK decides. */
export default function SkymailMailboxSize() {
  return (
    <Shell preview="info@ kutusu dolmaya yaklaşıyor." brand="account" reason={null}>
      <Context tone="wait">SkyMail · info@</Context>
      <Title>Kutu Doluyor</Title>

      <Rows>
        <RowItem label="Kullanılan">{v("UsedGb")} GB</RowItem>
        <RowItem label="Kota">{v("QuotaGb")} GB</RowItem>
        <RowItem label="Doluluk">%{v("Percent")}</RowItem>
        <RowsEnd />
      </Rows>

      <Paragraph>
        info@ %{v("AlertPercent")} eşiğini geçti. SkyMail hiçbir iletiyi silmez: çevrimiçi arşiv ya da eski eklerin dışa
        alınması YK'nın kararı. <TextLink href={v("TeamUrl")}>info@ / Sahipsiz'i aç</TextLink>
      </Paragraph>
    </Shell>
  );
}
