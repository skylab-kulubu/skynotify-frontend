import * as React from "react";
import { Context, Cta, Paragraph, RowItem, Rows, RowsEnd, Shell, Strong, Title } from "./theme";
import { end, ifSet, v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "core.certificate-revoked",
  name: "Katılım Sertifikası İptali",
  subject: `${v("EventName")} sertifikan iptal edildi`,
  system: true,
  contentSensitive: false,
  brand: "skylab",
  trigger:
    "core-backend, katılım sertifikası iptal edilince sahibine; 10 dakika içinde aynı bilete yeni sertifika üretilirse gitmez. Neden gönderilmez. Üyeye bildirim olarak (zorunlu, system şeridi; POST /v1/notifications: kutu + e-posta), misafire yalnız bu e-posta (POST /v1/mail_tasks/single). Her değişken her zaman gelir; FirstName boş olabilir.",
  // core.certificate'ın değişkenleri, VerifyURL hariç: sayfanın adresi Serial'dan.
  variables: ["FirstName", "EventName", "Serial", "OwnerTeam", "Theme", "EventBannerUrl"],
  requiredVariables: [
    { name: "EventName", reason: "Hangi etkinliğin sertifikasının iptal edildiğini söyleyen tek alan." },
    { name: "Serial", reason: "İptal edilen sertifikanın numarası ve sayfasının adresi; kaldırılırsa hangi sertifika olduğu anlaşılmaz." },
  ],
  notification: {
    category: null,
    required: true,
    defaultChannels: ["email", "inbox"],
    lane: "system",
    inbox: {
      title: `${v("EventName")} sertifikan iptal edildi`,
      summary: "",
      link: `https://yildizskylab.com/sertifika/${v("Serial")}`,
    },
  },
  sample: {
    FirstName: "Ada",
    EventName: "GECEKODU 2026",
    Serial: "9F86D081884C7D659A2FEAA0C55AD015",
    OwnerTeam: "SKY LAB: Bilgisayar Bilimleri Kulübü",
    // The club's own look; "artlab" previews the ARTLAB theme.
    Theme: "",
    EventBannerUrl: "",
  },
};

export default function CoreCertificateRevoked() {
  return (
    <Shell preview={`${v("EventName")} sertifikan iptal edildi.`} brand="skylab" reason={null} themed>
      <Context tone="bad">{v("EventName")}</Context>
      <Title>Sertifikan İptal Edildi</Title>

      <Paragraph>
        {ifSet("FirstName")}Merhaba {v("FirstName")}, {end}
        <Strong>{v("EventName")}</Strong> katılım sertifikan iptal edildi ve artık geçerli değil. Bir yanlışlık varsa
        info@yildizskylab.com adresine yaz.
      </Paragraph>

      <Rows>
        {ifSet("OwnerTeam")}
        <RowItem label="Düzenleyen">{v("OwnerTeam")}</RowItem>
        {end}
        <RowItem label="Sertifika No">{v("Serial")}</RowItem>
        <RowsEnd />
      </Rows>

      <Cta href={`https://yildizskylab.com/sertifika/${v("Serial")}`}>Sertifika Sayfasını Aç</Cta>
    </Shell>
  );
}
