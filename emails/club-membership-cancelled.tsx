import * as React from "react";
import { Context, Paragraph, RowItem, Rows, RowsEnd, Shell, Title } from "./theme";
import { v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "club.membership-cancelled",
  name: "Kulüp · Üyelik Kaydın İptal Edildi",
  subject: `${v("YearLabel")} SKY LAB üyelik kaydın iptal edildi`,
  system: true,
  contentSensitive: false,
  brand: "skylab",
  trigger:
    "core-backend, yanlış girilen bir yıllık kulüp üyeliği kaydı iptal edilince o kişiye (core-backend docs/club-membership.md); CLUB_MEMBERSHIP_NOTIFICATION açıkken. İptal yalnız bu nedenle yapılır, bu yüzden neden sabittir. Hesabı olana bildirim olarak (zorunlu, system şeridi; POST /v1/notifications: kutu + e-posta), olmayana yalnız bu e-posta (POST /v1/mail_tasks/single). Her değişken her zaman gelir.",
  variables: ["YearLabel"],
  requiredVariables: [{ name: "YearLabel", reason: "Hangi yılın kaydının iptal edildiğini söyleyen tek alan." }],
  notification: {
    category: null,
    required: true,
    defaultChannels: ["email", "inbox"],
    lane: "system",
    inbox: {
      title: `${v("YearLabel")} üyelik kaydın iptal edildi`,
      summary: "Kayıt yanlış girildiği için iptal edildi.",
      link: "https://my.yildizskylab.com",
    },
  },
  sample: { YearLabel: "2026–2027" },
};

export default function ClubMembershipCancelled() {
  return (
    <Shell preview={`${v("YearLabel")} üyelik kaydın iptal edildi.`} brand="skylab" reason={null}>
      <Context tone="bad">Kulüp üyeliği</Context>
      <Title>Üyelik Kaydın İptal Edildi</Title>

      <Paragraph>Kayıt yanlış girildiği için iptal edildi. Bir sorun varsa info@yildizskylab.com adresine yaz.</Paragraph>

      <Rows>
        <RowItem label="Üyelik yılı">{v("YearLabel")}</RowItem>
        <RowsEnd />
      </Rows>
    </Shell>
  );
}
