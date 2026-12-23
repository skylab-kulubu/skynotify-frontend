import * as React from "react";
import { Context, Cta, Paragraph, RowItem, Rows, RowsEnd, Shell, Strong, Title } from "./theme";
import { cond, elseBranch, end, ifSet, short, v } from "./go";
import type { TemplateMeta } from "./types";

/**
 * An inbox text fails on a variable that did not come, and may call no printf
 * to cut a long one (skynotify-backend docs/inbox.md). So `index` asks for the
 * Award first, and one over 60 bytes stands in the summary, not in the title.
 */
const inboxAward = (fits: "le" | "gt", text: string) => `{{if index . \`AwardName\`}}{{if ${fits} (len .AwardName) 60}}${text}{{end}}{{end}}`;

export const meta: TemplateMeta = {
  key: "core.certificate-revoked",
  name: "Sertifika İptali",
  subject: `${v("EventName")}${ifSet("AwardName")}: ${short("AwardName")}${end} sertifikan iptal edildi`,
  system: true,
  contentSensitive: false,
  brand: "skylab",
  trigger:
    "core-backend, katılım ya da derece sertifikası iptal edilince sahibine; 10 dakika içinde yerine aynı türden yenisi üretilirse gitmez. Neden gönderilmez. Üyeye bildirim olarak (zorunlu, system şeridi; POST /v1/notifications: kutu + e-posta), misafire yalnız bu e-posta (POST /v1/mail_tasks/single). AwardName derece sertifikasında ödülün adıdır, katılım sertifikasında boştur, eski core hiç göndermez; öteki değişkenler her zaman gelir, FirstName boş olabilir.",
  // core.certificate'ın değişkenleri, VerifyURL hariç: sayfanın adresi Serial'dan. AwardName zorunlu olamaz: gelmeyebilir.
  variables: ["FirstName", "EventName", "AwardName", "Serial", "OwnerTeam", "Theme", "EventBannerUrl"],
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
      title: `${v("EventName")}${inboxAward("le", `: ${v("AwardName")}`)} sertifikan iptal edildi`,
      summary: inboxAward("gt", v("AwardName")),
      link: `https://yildizskylab.com/sertifika/${v("Serial")}`,
    },
  },
  sample: {
    FirstName: "Ada",
    EventName: "GECEKODU 2026",
    // An Award certificate's; empty for a participation certificate.
    AwardName: "",
    Serial: "9F86D081884C7D659A2FEAA0C55AD015",
    OwnerTeam: "SKY LAB: Bilgisayar Bilimleri Kulübü",
    // The club's own look; "artlab" previews the ARTLAB theme.
    Theme: "",
    EventBannerUrl: "",
  },
};

export default function CoreCertificateRevoked() {
  return (
    <Shell preview={`${v("EventName")}${cond("AwardName", `: ${v("AwardName")}`)} sertifikan iptal edildi.`} brand="skylab" reason={null} themed>
      <Context tone="bad">{v("EventName")}</Context>
      <Title>Sertifikan İptal Edildi</Title>

      <Paragraph>
        {ifSet("FirstName")}Merhaba {v("FirstName")}, {end}
        <Strong>{v("EventName")}</Strong>{" "}
        {ifSet("AwardName")}
        etkinliğindeki <Strong>{v("AwardName")}</Strong>
        {elseBranch}
        katılım
        {end}{" "}
        sertifikan iptal edildi ve artık geçerli değil. Bir yanlışlık varsa
        info@yildizskylab.com adresine yaz.
      </Paragraph>

      <Rows>
        {ifSet("AwardName")}
        <RowItem label="Ödül">{v("AwardName")}</RowItem>
        {end}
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
