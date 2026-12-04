import * as React from "react";
import { Context, Cta, Paragraph, RowItem, Rows, RowsEnd, Shell, TextLink, Title } from "./theme";
import { end, ifSet, v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "skymail.team-digest",
  name: "SkyMail · Ekip Özeti",
  subject: "SkyMail ekip özeti",
  system: true,
  // Two counts and two addresses.
  contentSensitive: false,
  brand: "account",
  trigger:
    "skymail-backend, her gün İstanbul 08:00'de, info@ / Sahipsiz'in Açık'ında konuşma ya da YK'dan çıkan birinin kulüp adresi için açık \"bırakılsın mı?\" sorusu varsa, kulüp adresi etkin olan her YK üyesine (yeni posta bildirimi tercihi \"kapalı\" olan hariç) (POST /v1/notifications: isteğe bağlı, kategori skymail, yalnız e-posta, system şeridi; kişi + gün başına bir; Idempotency-Key bildirimin rastgele kimliği, kişiyi anmaz). Yalnız sayılar (ortak kutu bilet 19).",
  // skymail-backend internal/mailnotify: OpenCount (conversations in Açık),
  // QuestionCount (open release questions), TeamUrl (SkyMail's info@ /
  // Sahipsiz) and QuestionsUrl (its Adresler), always; a count may be 0.
  variables: ["OpenCount", "QuestionCount", "TeamUrl", "QuestionsUrl"],
  requiredVariables: [
    { name: "OpenCount", reason: "Açık'ta bekleyen konuşma sayısı; kaldırılırsa posta ekibe ne beklediğini söylemez." },
    { name: "TeamUrl", reason: "SkyMail'de info@ / Sahipsiz'in adresi; kaldırılırsa posta ekibi kutuya ulaştırmaz." },
  ],
  notification: { category: "skymail", required: false, defaultChannels: ["email"], lane: "system" },
  sample: {
    OpenCount: 5,
    QuestionCount: 1,
    TeamUrl: "https://mail.yildizskylab.com/team",
    QuestionsUrl: "https://mail.yildizskylab.com/addresses",
  },
};

/** What waits for YK: open conversations of info@ / Sahipsiz, open "bırakılsın mı?" questions. */
export default function SkymailTeamDigest() {
  return (
    <Shell preview="info@ / Sahipsiz'de bekleyenler." brand="account" reason={null}>
      <Context tone="wait">SkyMail · info@ / Sahipsiz</Context>
      <Title>Ekipte Bekleyenler</Title>

      <Rows>
        <RowItem label="Açık konuşma">{v("OpenCount")}</RowItem>
        <RowItem label="Karar bekleyen adres sorusu">{v("QuestionCount")}</RowItem>
        <RowsEnd />
      </Rows>

      {ifSet("OpenCount")}
      <Cta href={v("TeamUrl")}>info@ / Sahipsiz'i aç</Cta>
      {end}

      {ifSet("QuestionCount")}
      <Paragraph>
        YK'dan çıkan birinin kulüp adresi için "bırakılsın mı?" sorusu yanıt bekliyor:{" "}
        <TextLink href={v("QuestionsUrl")}>Adresler'de yanıtla</TextLink>
      </Paragraph>
      {end}
    </Shell>
  );
}
