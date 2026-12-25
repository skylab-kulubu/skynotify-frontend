import * as React from "react";
import { Context, Cta, Paragraph, RowItem, Rows, RowsEnd, Shell, Strong, Title } from "./theme";
import { end, ifSet, v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "club.membership-invite",
  name: "Kulüp · Üyeliğin İşlendi, Hesabını Aç",
  subject: `${v("YearLabel")} SKY LAB üyeliğin işlendi, hesabını aç`,
  system: true,
  contentSensitive: false,
  brand: "skylab",
  trigger:
    "core-backend, hesabı olmayan bir kişinin yıllık kulüp üyeliği adresiyle kaydedilince ve kaydeden postayı yeniden gönderince, o adrese (POST /v1/mail_tasks/single, template_key; core-backend docs/club-membership.md); CLUB_MEMBERSHIP_NOTIFICATION açıkken. Alıcının hesabı olmadığı için bildirim türü değildir. Kişinin adı gövdede yer almaz. RegisterURL herkeste aynıdır, kişiye özel bir şey taşımaz. Her değişken her zaman gelir; EndedOn yalnız yıl bittikten sonra girilen kayıtta doludur.",
  // The variables of club.membership-recorded, and RegisterURL: the page where
  // an account is opened, the same for everybody.
  variables: ["YearLabel", "Amount", "ReceivedOn", "EndedOn", "RegisterURL"],
  requiredVariables: [
    { name: "YearLabel", reason: "Üyeliğin hangi yıl için olduğunu söyleyen tek alan." },
    { name: "RegisterURL", reason: "Hesap açma sayfası; kaldırılırsa kişi üyeliğini hesabına bağlayamaz." },
  ],
  sample: {
    YearLabel: "2026–2027",
    Amount: "20 TL",
    ReceivedOn: "01.10.2026",
    // The year's last day, only when the payment was entered after it.
    EndedOn: "",
    RegisterURL: "https://my.example.com",
  },
};

/**
 * The address was typed by whoever recorded the payment and may be somebody
 * else's: the mail greets nobody and names nobody.
 */
export default function ClubMembershipInvite() {
  return (
    <Shell
      preview={`${v("YearLabel")} üyeliğin işlendi. Bu adresle hesap aç, üyeliğin hesabına bağlanır.`}
      brand="skylab"
      reason={null}
    >
      <Context tone="ok">Kulüp üyeliği</Context>
      <Title>Üyeliğin İşlendi</Title>

      <Paragraph>
        Ödemeni aldık, <Strong>{v("YearLabel")}</Strong> SKY LAB üyeliğin işlendi.
      </Paragraph>
      {ifSet("EndedOn")}
      <Paragraph>Üyelik yılı {v("EndedOn")} tarihinde bitti.</Paragraph>
      {end}
      <Paragraph>Bu adresle hesap aç, üyeliğin hesabına bağlanır. Hesabın varsa bu adresi orada doğrula.</Paragraph>

      <Rows>
        <RowItem label="Üyelik yılı">{v("YearLabel")}</RowItem>
        <RowItem label="Tutar">{v("Amount")}</RowItem>
        <RowItem label="Ödeme günü">{v("ReceivedOn")}</RowItem>
        <RowsEnd />
      </Rows>

      <Cta href={v("RegisterURL")}>Hesap Aç</Cta>
    </Shell>
  );
}
