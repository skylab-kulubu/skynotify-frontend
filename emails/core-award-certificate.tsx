import * as React from "react";
import { Context, Cta, LinkFallback, Paragraph, RowItem, Rows, RowsEnd, Shell, Strong, Title } from "./theme";
import { elseBranch, end, ifFits, ifTooLong, v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "core.award-certificate",
  name: "Derece Sertifikası",
  subject: `${v("AwardName")} sertifikan hazır`,
  system: true,
  contentSensitive: false,
  brand: "skylab",
  trigger:
    "core-backend, yarışmanın ilan edilen sonucundaki bir ödülün sertifikası üretildiğinde (core-backend docs/award-certificates.md); AWARD_CERTIFICATE_NOTIFICATION açıkken. Takımda her üyeye. Üyeye bildirim olarak (zorunlu, system şeridi; POST /v1/notifications: kutu + e-posta), misafire yalnız bu e-posta (POST /v1/mail_tasks/single). Her değişken her zaman gelir.",
  // core.certificate'ın değişkenleri, ödülün ve yarışmanın adıyla.
  variables: ["FirstName", "AwardName", "CompetitionName", "EventName", "VerifyURL", "Serial", "OwnerTeam", "Theme", "EventBannerUrl"],
  requiredVariables: [{ name: "VerifyURL", reason: "Sertifika sayfasının ve doğrulamasının adresi; kaldırılırsa kişi sertifikasına ulaşamaz." }],
  notification: {
    category: null,
    required: true,
    defaultChannels: ["email", "inbox", "push"],
    lane: "system",
    inbox: {
      title: `${ifFits("AwardName")}${v("AwardName")} sertifikan hazır${elseBranch}Derece sertifikan hazır${end}`,
      summary: `${ifTooLong("AwardName")}${v("AwardName")} · ${end}${v("CompetitionName")}`,
      link: `https://yildizskylab.com/sertifika/${v("Serial")}`,
    },
    sample: {
      AwardName: "Birincilik",
      CompetitionName: "Haftalık Yarışma 5",
      EventName: "GECEKODU 2026",
      Serial: "9F86D081884C7D659A2FEAA0C55AD015",
      OwnerTeam: "SKY LAB: Bilgisayar Bilimleri Kulübü",
    },
  },
  sample: {
    FirstName: "Ada",
    AwardName: "Birincilik",
    CompetitionName: "Haftalık Yarışma 5",
    EventName: "GECEKODU 2026",
    VerifyURL: "https://skyl.app/c/9F86D081884C7D659A2FEAA0C55AD015",
    Serial: "9F86D081884C7D659A2FEAA0C55AD015",
    OwnerTeam: "SKY LAB: Bilgisayar Bilimleri Kulübü",
    // The club's own look; "artlab" previews the ARTLAB theme.
    Theme: "",
    EventBannerUrl: "",
  },
};

export default function CoreAwardCertificate() {
  const verifyUrl = v("VerifyURL");

  return (
    <Shell preview={`${v("AwardName")} sertifikan hazır.`} brand="skylab" reason={null} themed>
      <Context tone="ok">{v("CompetitionName")}</Context>
      <Title>Sertifikan Hazır</Title>

      <Paragraph>
        Merhaba {v("FirstName")}, <Strong>{v("CompetitionName")}</Strong> yarışmasındaki <Strong>{v("AwardName")}</Strong>{" "}
        sertifikan hazır.
      </Paragraph>

      <Rows>
        <RowItem label="Yarışma">{v("CompetitionName")}</RowItem>
        <RowItem label="Ödül">{v("AwardName")}</RowItem>
        <RowItem label="Etkinlik">{v("EventName")}</RowItem>
        <RowItem label="Düzenleyen">{v("OwnerTeam")}</RowItem>
        <RowItem label="Sertifika No">{v("Serial")}</RowItem>
        <RowsEnd />
      </Rows>

      <Cta href={verifyUrl}>Sertifikamı Görüntüle</Cta>

      <LinkFallback href={verifyUrl} />
    </Shell>
  );
}
