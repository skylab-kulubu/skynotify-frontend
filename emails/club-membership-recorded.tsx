import * as React from "react";
import { Context, Paragraph, RowItem, Rows, RowsEnd, Shell, Strong, Title } from "./theme";
import { end, ifSet, v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "club.membership-recorded",
  name: "Kulüp · Üyeliğin İşlendi",
  subject: `${v("YearLabel")} SKY LAB üyeliğin işlendi`,
  system: true,
  contentSensitive: false,
  brand: "skylab",
  trigger:
    "core-backend, bir kişinin yıllık kulüp üyeliği hesabına kaydedilince o kişiye (core-backend docs/club-membership.md); CLUB_MEMBERSHIP_NOTIFICATION açıkken. Hesabı olmayan üyeye club.membership-invite gider. Bildirim türü kayıtlı (zorunlu, kutu + e-posta, system şeridi): POST /v1/notifications ile gider. Her değişken her zaman gelir; EndedOn yalnız yıl bittikten sonra girilen kayıtta doludur.",
  // YearLabel: "2026–2027", or "2027" for a year within one calendar year.
  // Amount: "20 TL". ReceivedOn and EndedOn: "dd.MM.yyyy".
  variables: ["YearLabel", "Amount", "ReceivedOn", "EndedOn"],
  requiredVariables: [{ name: "YearLabel", reason: "Üyeliğin hangi yıl için olduğunu söyleyen tek alan." }],
  notification: {
    category: null,
    required: true,
    defaultChannels: ["email", "inbox"],
    lane: "system",
    inbox: {
      title: `${v("YearLabel")} üyeliğin işlendi`,
      summary: `${v("Amount")} · ${v("ReceivedOn")}${ifSet("EndedOn")} · Üyelik yılı ${v("EndedOn")} tarihinde bitti${end}`,
      link: "https://my.yildizskylab.com",
    },
  },
  sample: {
    YearLabel: "2026–2027",
    Amount: "20 TL",
    ReceivedOn: "01.10.2026",
    // The year's last day, only when the payment was entered after it.
    EndedOn: "",
  },
};

export default function ClubMembershipRecorded() {
  return (
    <Shell preview={`${v("YearLabel")} üyeliğin işlendi.`} brand="skylab" reason={null}>
      <Context tone="ok">Kulüp üyeliği</Context>
      <Title>Üyeliğin İşlendi</Title>

      <Paragraph>
        Ödemeni aldık, <Strong>{v("YearLabel")}</Strong> SKY LAB üyeliğin hesabına işlendi.
      </Paragraph>
      {ifSet("EndedOn")}
      <Paragraph>Üyelik yılı {v("EndedOn")} tarihinde bitti.</Paragraph>
      {end}

      <Rows>
        <RowItem label="Üyelik yılı">{v("YearLabel")}</RowItem>
        <RowItem label="Tutar">{v("Amount")}</RowItem>
        <RowItem label="Ödeme günü">{v("ReceivedOn")}</RowItem>
        <RowsEnd />
      </Rows>
    </Shell>
  );
}
