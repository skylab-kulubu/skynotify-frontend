import * as React from "react";
import { Context, Paragraph, RowItem, Rows, RowsEnd, Shell, Strong, Title } from "./theme";
import { end, ifSet, v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "club.membership-renewal",
  name: "Kulüp · Üyeliğini Yenile",
  subject: `${v("YearLabel")} SKY LAB üyeliğini yenile`,
  system: true,
  contentSensitive: false,
  brand: "skylab",
  trigger:
    "core-backend, panelden yenileme postası gönderilince, geçen yılın bu yıl üye olmamış üyelerine (core-backend docs/club-membership.md); CLUB_MEMBERSHIP_RENEWAL_MAIL açıkken. Duyuru sayılır: duyuruları kapatmış kişiye gitmez, yalnız e-postadır, bulk şeridinden gider. Hesabı olmayan üyeye kaydındaki adresle gider; UnsubscribeUrl onda SkyNotify'ın, hesabı olanda core'un bağlantısıdır. Kişinin adı gövdede yer almaz. Her değişken her zaman gelir; PaymentNote yılın ödeme notu yoksa boştur.",
  variables: ["YearLabel", "PreviousYearLabel", "Amount", "PaymentNote", "UnsubscribeUrl"],
  requiredVariables: [
    { name: "YearLabel", reason: "Üyeliğin hangi yıl için yenileneceğini söyleyen tek alan." },
    { name: "UnsubscribeUrl", reason: "Duyuruları kapatma bağlantısı; duyuru postası çıkış yolu olmadan gönderilmez." },
  ],
  notification: { category: "club.duyuru", required: false, defaultChannels: ["email"], lane: "bulk" },
  sample: {
    YearLabel: "2027–2028",
    PreviousYearLabel: "2026–2027",
    Amount: "20 TL",
    PaymentNote: "Kulüp odasında nakit ya da havaleyle ödeyebilirsin.",
  },
};

/** The address may be the one typed at the desk, somebody else's: the mail greets nobody and names nobody. */
export default function ClubMembershipRenewal() {
  return (
    <Shell
      preview={`${v("YearLabel")} üyelik ücreti ${v("Amount")}.`}
      brand="skylab"
      reason={`Bu e-postayı ${v("PreviousYearLabel")} yılı SKY LAB üyesi olduğun için alıyorsun.`}
    >
      <Context tone="brand">Kulüp üyeliği</Context>
      <Title>Üyeliğini Yenile</Title>

      <Paragraph>
        <Strong>{v("YearLabel")}</Strong> üyelik yılı başladı. Üyeliğin, bu yılın ücretini ödeyince yenilenir.
      </Paragraph>

      <Rows>
        <RowItem label="Üyelik yılı">{v("YearLabel")}</RowItem>
        <RowItem label="Ücret">{v("Amount")}</RowItem>
        <RowsEnd />
      </Rows>

      {ifSet("PaymentNote")}
      <Paragraph>
        <Strong>Nasıl ödenir</Strong>
      </Paragraph>
      <Paragraph style={{ marginTop: "4px", whiteSpace: "pre-line" }}>{v("PaymentNote")}</Paragraph>
      {end}
    </Shell>
  );
}
