import * as React from "react";
import { Context, Cta, Note, Paragraph, RowItem, Rows, RowsEnd, Shell, Small, Strong, Title } from "./theme";
import { elseBranch, elseIfEq, end, ifEq, ifSet, v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "mail.approval-requested",
  name: "Mail Onayı · Onayını Bekliyor",
  subject: "Onayını bekleyen bir gönderim var",
  system: false,
  contentSensitive: false,
  brand: "mail",
  trigger:
    "SkyNotify, gönderme yetkisi olmayan biri taslak gönderdiğinde onaycılara. Bildirim türü kayıtlı (zorunlu, kutu + e-posta, system şeridi): SKYNOTIFY_APPROVAL_INBOX=on iken SkyNotify kutuya da yazar, istek karara bağlanınca kutudan kalkar.",
  // AudienceKind is the request's audience.kind: mailing_list, single or
  // people. RecipientCount is in digits, or "?" when Keycloak did not name a
  // group's members in time. Channels is the channels in words ("E-posta ve
  // uygulama içi kutu"); ScheduledAt the time asked for, on the club's clock,
  // empty when it goes out as it is approved. A SkyNotify before them gives
  // neither, and the mail reads as it did.
  variables: ["RequesterName", "TemplateName", "AudienceName", "AudienceKind", "RecipientCount", "Channels", "ScheduledAt", "PreviewUrl", "ApproveUrl"],
  notification: {
    category: null,
    required: true,
    defaultChannels: ["email", "inbox"],
    lane: "system",
    // SkyNotify writes the item itself and gives it RequestId and TemplateName
    // only (skynotify-backend docs/inbox.md, "Mail onayı"): who asked and whom
    // it goes to stay in the e-mail.
    inbox: {
      title: "Onayını bekleyen bir gönderim var",
      summary: v("TemplateName"),
      link: `https://notify.yildizskylab.com/mail-approvals/show/${v("RequestId")}`,
    },
    sample: { RequestId: "6f3d2c61-0b8e-4f57-a1c9-2d7e5b90c384", TemplateName: "GECEKODU Duyurusu" },
  },
  sample: {
    RequesterName: "Elif Yıldız",
    TemplateName: "GECEKODU Duyurusu",
    AudienceName: "GECEKODU katılımcıları",
    AudienceKind: "mailing_list",
    RecipientCount: "312",
    Channels: "E-posta ve uygulama içi kutu",
    ScheduledAt: "28.09.2026 18:00",
    PreviewUrl: "https://notify.yildizskylab.com/mail_tasks/ornek",
    ApproveUrl: "https://notify.yildizskylab.com/mail_tasks/ornek/onay",
  },
};

/**
 * A list is named ("… listesine"), people are counted ("3 kişiye"): a list's
 * members are not known by name here, and several people are named in
 * AudienceName already. A sender that does not give AudienceKind (a SkyNotify
 * before it did) gets neither sentence and the rows as they were.
 */
export default function MailApprovalRequested() {
  const toList = ifEq("AudienceKind", "mailing_list");
  const toPeople = elseIfEq("AudienceKind", "people");
  const toOne = elseIfEq("AudienceKind", "single");

  return (
    <Shell preview="Notify'da onayını bekleyen bir gönderim var." brand="mail" reason={null}>
      <Context tone="wait">Mail onayı</Context>
      <Title>Onayını Bekleyen Gönderim</Title>

      <Paragraph>
        <Strong>{v("RequesterName")}</Strong> bir gönderim hazırladı ve senin onayını bekliyor.
        {toList} Gönderim <Strong>{v("AudienceName")}</Strong> listesine gidecek.
        {toPeople} Gönderim <Strong>{v("RecipientCount")} kişiye</Strong> gidecek.
        {toOne} Gönderim <Strong>{v("RecipientCount")} kişiye</Strong> gidecek.
        {end}
      </Paragraph>

      <Rows>
        <RowItem label="Şablon">{v("TemplateName")}</RowItem>
        <RowItem
          label={
            <>
              {ifEq("AudienceKind", "people")}Alıcılar{elseIfEq("AudienceKind", "single")}Alıcı{elseBranch}Alıcı listesi
              {end}
            </>
          }
        >
          {v("AudienceName")}
        </RowItem>
        <RowItem label="Alıcı sayısı">{v("RecipientCount")}</RowItem>
        {ifSet("Channels")}
        <RowItem label="Kanal">{v("Channels")}</RowItem>
        {end}
        {ifSet("ScheduledAt")}
        <RowItem label="Gidiş zamanı">{v("ScheduledAt")} (İstanbul saati)</RowItem>
        {end}
        <RowsEnd />
      </Rows>

      <Note>
        {ifSet("ScheduledAt")}Onaylanırsa gidiş saatinde gönderilir; o saate kadar iptal edilebilir.
        {elseBranch}Onaydan sonra gönderim geri alınamaz.{end}
      </Note>

      <Cta href={v("ApproveUrl")}>Gönderimi İncele</Cta>

      {ifSet("PreviewUrl")}
      <Small style={{ wordBreak: "break-all" }}>Önizleme: {v("PreviewUrl")}</Small>
      {end}
    </Shell>
  );
}
