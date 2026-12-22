import * as React from "react";
import { Context, Cta, Paragraph, RowItem, Rows, RowsEnd, Shell, Small, Strong, TextLink, Title } from "./theme";
import { elseBranch, end, ifEq, ifSet, v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "club.team-invitation",
  name: "Kulüp · Ekip Daveti",
  // TeamName comes on every send, so the subject may read it.
  subject: `SKY LAB ekip daveti: ${v("TeamName")}`,
  system: true,
  // The decline link acts for the address without a sign-in.
  contentSensitive: true,
  brand: "account",
  trigger:
    "core-backend, bir ekibin yöneticisi bir e-posta adresini ekibe davet ettiğinde ve daveti yeniden gönderdiğinde, o adrese (POST /v1/mail_tasks/single, template_key). Adresin SKY LAB hesabı olmayabilir, bu yüzden bildirim türü değildir. İşlem postası: iletişim tercihine bakmaz. Her değişken her zaman gelir; InviterName boş olabilir. Davetlinin adı gönderilmez ve postada yeri yoktur. ExpiresAt \"dd.MM.yyyy\" (İstanbul) ve son gündür: davet o günün sonuna kadar geçerlidir. YtuLogin metindir, `yes` ya da `no`; `yes` dışındaki her metin \"bu adresle devam et\" yazar. JSON boolean gönderilmez, posta render edilmez.",
  // InviterName: who invited, their full name; empty when it cannot be shown,
  // and the mail then says only that the address was invited. TeamName:
  // "KOD · Türkçe ad". ExpiresAt: the last day, "dd.MM.yyyy" (Istanbul);
  // the invitation holds until the end of it. InvitationsUrl: Account center's
  // invitations page; it carries no key. DeclineUrl: declines without a
  // sign-in, its key after the "#". YtuLogin: `yes` when the address is a YTÜ
  // one, so its owner signs in with the YTÜ account, else `no`; a text, since
  // the text "false" would count as filled. NoticeUrl: the published privacy
  // notice.
  variables: ["InviterName", "TeamName", "ExpiresAt", "InvitationsUrl", "DeclineUrl", "YtuLogin", "NoticeUrl"],
  sensitiveVariables: ["DeclineUrl"],
  requiredVariables: [
    { name: "TeamName", reason: "Hangi ekibe davet edildiği; kaldırılırsa posta daveti adlandırmaz." },
    { name: "ExpiresAt", reason: "Davetin son günü; kaldırılırsa kişi ne zamana kadar yanıt vereceğini bilemez." },
    { name: "InvitationsUrl", reason: "Davetin kabul edildiği sayfa; kaldırılırsa kişi ekibe katılamaz." },
    { name: "DeclineUrl", reason: "Daveti giriş yapmadan reddetme bağlantısı; kaldırılırsa hesabı olmayan kişi daveti reddedemez." },
    { name: "NoticeUrl", reason: "Aydınlatma metninin bağlantısı; kaldırılırsa davet edilen kişi adresinin nasıl işlendiğini okuyamaz." },
  ],
  sample: {
    InviterName: "Ada Lovelace",
    TeamName: "WEBLAB · Web Geliştirme",
    ExpiresAt: "05.01.2027",
    InvitationsUrl: "https://my.example.com/davetler",
    DeclineUrl: "https://my.example.com/davet/reddet#t=q8Zr2LkV0xNw4TfH6yPa1cHn3Ks7Qw9Ld2Vx5Mb8Rt0",
    YtuLogin: "no",
    NoticeUrl: "https://example.com/aydinlatma-metni.pdf",
  },
};

/**
 * Whoever invites types only an address, and an address may belong to anyone:
 * the mail greets nobody and has no place for a name. The links close their
 * sentences with no full stop, so the plain-text address is not followed by
 * one.
 */
export default function ClubTeamInvitation() {
  const team = <Strong>{v("TeamName")}</Strong>;
  return (
    <Shell
      preview={`Davet ${v("ExpiresAt")} tarihine kadar geçerli.`}
      brand="account"
      reason={
        <>
          Bu postayı, {ifSet("InviterName")}
          {v("InviterName")} bu adresi SKY LAB&apos;de {v("TeamName")} ekibine davet ettiği için aldın.{elseBranch}bu adres SKY LAB&apos;de{" "}
          {v("TeamName")} ekibine davet edildiği için aldın.{end} Katılmazsan davet {v("ExpiresAt")} tarihinde sona erer ve adresin davet
          kaydından silinir.{" "}
          <TextLink href={v("NoticeUrl")}>Aydınlatma metni</TextLink>
        </>
      }
    >
      <Context tone="wait">Ekip daveti</Context>
      <Title>Ekibe Davet Edildin</Title>

      <Paragraph>
        {ifSet("InviterName")}
        <Strong>{v("InviterName")}</Strong> seni SKY LAB&apos;de {team} ekibine davet etti.
        {elseBranch}
        SKY LAB&apos;de {team} ekibine davet edildin.
        {end}
      </Paragraph>
      <Paragraph>
        Katılmak için {ifEq("YtuLogin", "yes")}YTÜ hesabınla giriş yap{elseBranch}bu adresle devam et{end} ve daveti{" "}
        <Strong>{v("ExpiresAt")}</Strong> tarihine kadar kabul et.
      </Paragraph>

      <Rows>
        <RowItem label="Ekip">{v("TeamName")}</RowItem>
        {ifSet("InviterName")}
        <RowItem label="Davet eden">{v("InviterName")}</RowItem>
        {end}
        <RowItem label="Son gün">{v("ExpiresAt")}</RowItem>
        <RowsEnd />
      </Rows>

      <Cta href={v("InvitationsUrl")}>Daveti Gör</Cta>

      <Small>
        Katılmak istemiyorsan giriş yapmadan <TextLink href={v("DeclineUrl")}>bu daveti reddet</TextLink>
      </Small>
    </Shell>
  );
}
