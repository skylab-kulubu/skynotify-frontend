import * as React from "react";
import { Context, Paragraph, RowItem, Rows, RowsEnd, Shell, Title } from "./theme";
import { v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "skymail.club-address-removed",
  name: "SkyMail · Kulüp Adresi Kaldırıldı",
  subject: "Kulüp adresin hesabından kaldırıldı",
  system: true,
  contentSensitive: false,
  brand: "account",
  trigger:
    "skymail-backend, kişinin etkin kulüp adresi bırakılınca (YK bıraktı, YK'dan çıkış sorusuna \"bırak\" dedi ya da kişi üyelikten çıktı), kişiye bildirim olarak (POST /v1/notifications: zorunlu, kutu + e-posta, system şeridi; Idempotency-Key adres + geçiş + dönem). Posta içeriği taşımaz. Hesabı olmayana ve hesap silmede gönderilmez.",
  variables: ["ClubAddress"],
  // SkyMail always passes the address (ClubAddress); it is all the mail says.
  requiredVariables: [{ name: "ClubAddress", reason: "Hangi kulüp adresinin kaldırıldığını söyleyen tek alan; kaldırılırsa posta adresi adlandırmaz." }],
  notification: {
    category: null,
    required: true,
    defaultChannels: ["email", "inbox"],
    lane: "system",
    // The address itself stays in the e-mail.
    inbox: {
      title: "Kulüp adresin hesabından kaldırıldı",
      summary: "",
      link: "https://my.yildizskylab.com/email",
    },
  },
  sample: {
    ClubAddress: "ayse.yilmaz@yildizskylab.com",
  },
};

/** The person's club address was released: it is off their account and no longer signs in. */
export default function SkymailClubAddressRemoved() {
  return (
    <Shell preview="Kulüp adresin hesabından kaldırıldı." brand="account" reason={null}>
      <Context tone="neutral">Kulüp e-postası</Context>
      <Title>Kulüp Adresin Hesabından Kaldırıldı</Title>

      <Paragraph>Kulüp adresin hesabından kaldırıldı.</Paragraph>

      <Rows>
        <RowItem label="Adres">{v("ClubAddress")}</RowItem>
        <RowsEnd />
      </Rows>
    </Shell>
  );
}
