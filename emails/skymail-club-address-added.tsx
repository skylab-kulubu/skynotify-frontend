import * as React from "react";
import { Context, Paragraph, RowItem, Rows, RowsEnd, Shell, Title } from "./theme";
import { v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "skymail.club-address-added",
  name: "SkyMail · Kulüp Adresi Eklendi",
  subject: "Kulüp adresin hesabına eklendi",
  system: true,
  contentSensitive: false,
  brand: "account",
  trigger:
    "skymail-backend, kişinin kulüp adresi etkin olunca (Exchange'te eklendiği onaylanınca ya da bırakılmış adres aynı kişiye geri verilince), kişiye bildirim olarak (POST /v1/notifications: zorunlu, kutu + e-posta, system şeridi; Idempotency-Key adres + geçiş + dönem). Posta içeriği taşımaz. Hesap silmede gönderilmez.",
  variables: ["ClubAddress"],
  // SkyMail always passes the address (ClubAddress); it is all the mail says.
  requiredVariables: [{ name: "ClubAddress", reason: "Hangi kulüp adresinin eklendiğini söyleyen tek alan; kaldırılırsa posta adresi adlandırmaz." }],
  notification: {
    category: null,
    required: true,
    defaultChannels: ["email", "inbox"],
    lane: "system",
    // The address itself stays in the e-mail.
    inbox: {
      title: "Kulüp adresin hesabına eklendi",
      summary: "Bununla giriş de yapabilirsin",
      link: "https://my.yildizskylab.com/email",
    },
  },
  sample: {
    ClubAddress: "ayse.yilmaz@yildizskylab.com",
  },
};

/** The person's club address became active: it is on their account and signs in too. No button: nothing to do. */
export default function SkymailClubAddressAdded() {
  return (
    <Shell preview="Kulüp adresin hesabına eklendi." brand="account" reason={null}>
      <Context tone="ok">Kulüp e-postası</Context>
      <Title>Kulüp Adresin Hesabına Eklendi</Title>

      <Paragraph>Kulüp adresin hesabına eklendi; bununla da giriş yapabilirsin.</Paragraph>

      <Rows>
        <RowItem label="Adres">{v("ClubAddress")}</RowItem>
        <RowsEnd />
      </Rows>
    </Shell>
  );
}
