import * as React from "react";
import { Context, Cta, Note, Paragraph, RowItem, Rows, RowsEnd, Shell, Strong, Title } from "./theme";
import { cond, elseBranch, elseIfEq, end, ifEq, ifSet, v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "mail.approval-resolved",
  name: "Mail Onayı · Sonuçlandı",
  // The outcome is the first thing the reader needs, and Decision is sent on
  // every notification, so it is safe in a subject (a missing variable would
  // print "<no value>" here, unlike in the body).
  // The last branch is deliberately vague rather than "reddedildi": a decision
  // this template does not know yet must not be reported as a rejection.
  subject:
    ifEq("Decision", "approved") + cond("ScheduledAt", "Gönderimin onaylandı ve zamanlandı", "Gönderimin onaylandı ve gitti") +
    elseIfEq("Decision", "rejected") + "Gönderimin reddedildi" +
    elseIfEq("Decision", "returned") + "Gönderimin sana geri döndü" +
    elseIfEq("Decision", "expired") + "Gönderimin süresi doldu" +
    elseIfEq("Decision", "declined") + "Gönderimdeki düzenleme kabul edilmedi" +
    elseIfEq("Decision", "cancelled") + "Gönderimin iptal edildi" +
    elseBranch + "Gönderim isteğin sonuçlandı" + end,
  system: false,
  contentSensitive: false,
  brand: "mail",
  trigger:
    "SkyNotify, bir onay isteği sonuçlandığında. approved/rejected/returned/expired/cancelled talebi açana, declined onaycılara gider. Bildirim türü kayıtlı (zorunlu, kutu + e-posta, system şeridi): SKYNOTIFY_APPROVAL_INBOX=on iken SkyNotify talebi açanın kutusuna da yazar; kararı kendisi verdiyse yazmaz.",
  // AudienceKind is the request's audience.kind: mailing_list, single or
  // people. RecipientCount is in digits: once approved, how many it was sent
  // to; before that, how many it would reach ("?" when Keycloak did not name a
  // group's members in time). Channels is the channels in words; ScheduledAt
  // when it goes, on the club's clock: with it an approval has sent nothing
  // yet. A SkyNotify before them gives neither, and the mail reads as it did.
  variables: [
    "TemplateName",
    "AudienceName",
    "AudienceKind",
    "RecipientCount",
    "Channels",
    "ScheduledAt",
    "Decision",
    "DecidedBy",
    "DecisionNote",
    "RequestUrl",
    "DeadlineAt",
  ],
  notification: {
    category: null,
    required: true,
    defaultChannels: ["email", "inbox"],
    lane: "system",
    // SkyNotify writes the item itself and gives it RequestId, TemplateName
    // and Decision only (skynotify-backend docs/inbox.md, "Mail onayı"): who
    // decided and their note stay in the e-mail.
    inbox: {
      title:
        ifEq("Decision", "approved") + "Gönderimin onaylandı" +
        elseIfEq("Decision", "rejected") + "Gönderimin reddedildi" +
        elseIfEq("Decision", "returned") + "Gönderimin değişiklikle geri döndü" +
        elseIfEq("Decision", "expired") + "Gönderiminin süresi doldu" +
        elseIfEq("Decision", "cancelled") + "Gönderimin iptal edildi" +
        elseBranch + "Gönderim isteğin sonuçlandı" + end,
      summary: v("TemplateName"),
      link: `https://notify.yildizskylab.com/mail-approvals/show/${v("RequestId")}`,
    },
    sample: {
      RequestId: "6f3d2c61-0b8e-4f57-a1c9-2d7e5b90c384",
      TemplateName: "GECEKODU Duyurusu",
      Decision: "returned",
    },
  },
  sample: {
    TemplateName: "GECEKODU Duyurusu",
    AudienceName: "GECEKODU katılımcıları",
    AudienceKind: "mailing_list",
    RecipientCount: "312",
    Channels: "E-posta ve uygulama içi kutu",
    ScheduledAt: "28.09.2026 18:00",
    Decision: "returned",
    DecidedBy: "Elif Kaya",
    DecisionNote: "Tarih satırını düzelttim, bir de başlığı kısalttım. Sana uyuyorsa onayla.",
    RequestUrl: "https://notify.yildizskylab.com/mail-approvals/show/6f3d2c61",
    DeadlineAt: "26 Eyl 2026 18:00",
  },
};

/**
 * One template for six outcomes, because they share everything but a sentence:
 * the same request, the same details, the same note from whoever decided.
 *
 * Only `returned` asks the reader to do something, so only it gets the button.
 * Giving every outcome one would teach people to ignore it, and the one that
 * matters is the one that would then be missed.
 *
 * `declined` is the odd one: it goes to the approvers rather than to whoever
 * submitted, and it is impersonal on purpose — "the edit that was made", never
 * "your edit". More than one approver can receive it and only one of them made
 * the edit; an approver may also approve their own request, in which case the
 * reader is the person who declined, and "your edit was not accepted" would be
 * exactly backwards.
 *
 * `cancelled` is an approved send called off before its time.
 *
 * An approval says where the mail went, or goes at its time (ScheduledAt): a list by name ("… listesine"),
 * people by how many ("3 kişiye"). A sender that does not give AudienceKind
 * (a SkyNotify before it did) gets "alıcılara", as before.
 */
export default function MailApprovalResolved() {
  const approved = ifEq("Decision", "approved");
  const rejected = elseIfEq("Decision", "rejected");
  const returned = elseIfEq("Decision", "returned");
  const expired = elseIfEq("Decision", "expired");
  const declined = elseIfEq("Decision", "declined");
  const cancelled = elseIfEq("Decision", "cancelled");

  return (
    <Shell preview={`Notify onay isteği sonuçlandı: ${v("TemplateName")}`} brand="mail" reason={null}>
      {approved}
      <Context tone="ok">Onaylandı</Context>
      {rejected}
      <Context tone="bad">Reddedildi</Context>
      {returned}
      <Context tone="wait">Sana geri döndü</Context>
      {expired}
      <Context tone="bad">Süresi doldu</Context>
      {declined}
      <Context tone="bad">Kabul edilmedi</Context>
      {cancelled}
      <Context tone="bad">İptal edildi</Context>
      {elseBranch}
      <Context>{v("Decision")}</Context>
      {end}
      <Title>
        {approved}Gönderimin Onaylandı
        {rejected}Gönderimin Reddedildi
        {returned}Gönderimin Sana Geri Döndü
        {expired}Gönderimin Süresi Doldu
        {declined}Düzenleme Kabul Edilmedi
        {cancelled}Gönderimin İptal Edildi
        {elseBranch}Gönderim İsteğin Sonuçlandı
        {end}
      </Title>

      <Paragraph>
        {approved}
        <Strong>{v("TemplateName")}</Strong> gönderimin {v("DecidedBy")} tarafından onaylandı
        {ifSet("ScheduledAt")}. <Strong>{v("ScheduledAt")}</Strong> (İstanbul saati) zamanında{elseBranch} ve{end}
        {ifEq("AudienceKind", "mailing_list")} <Strong>{v("AudienceName")}</Strong> listesine
        {elseIfEq("AudienceKind", "people")} <Strong>{v("RecipientCount")} kişiye</Strong>
        {elseIfEq("AudienceKind", "single")} <Strong>{v("RecipientCount")} kişiye</Strong>
        {elseBranch} alıcılara
        {end} {ifSet("ScheduledAt")}gidecek{elseBranch}iletildi{end}.
        {rejected}
        <Strong>{v("TemplateName")}</Strong> gönderimin {v("DecidedBy")} tarafından reddedildi ve
        gönderilmedi.
        {returned}
        <Strong>{v("TemplateName")}</Strong> gönderimini {v("DecidedBy")} düzenledi ve senin onayına
        geri gönderdi.
        {expired}
        <Strong>{v("TemplateName")}</Strong> gönderimi için süresi içinde karar verilmedi, o yüzden
        gönderilmedi. Gerekiyorsa yeni bir istek aç.
        {declined}
        <Strong>{v("TemplateName")}</Strong> gönderiminde yapılan düzenlemeyi {v("DecidedBy")} kabul
        etmedi, gönderim yapılmadı.
        {cancelled}
        <Strong>{v("TemplateName")}</Strong> gönderimin {v("DecidedBy")} tarafından iptal edildi ve
        gönderilmedi.
        {elseBranch}
        <Strong>{v("TemplateName")}</Strong> gönderim isteğinin durumu {v("DecidedBy")} tarafından
        güncellendi.
        {end}
      </Paragraph>

      {ifSet("DecisionNote")}
      <Note label="Karar notu">{v("DecisionNote")}</Note>
      {end}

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
        {ifSet("RecipientCount")}
        <RowItem label="Alıcı sayısı">{v("RecipientCount")}</RowItem>
        {end}
        {ifSet("Channels")}
        <RowItem label="Kanal">{v("Channels")}</RowItem>
        {end}
        {ifSet("ScheduledAt")}
        <RowItem label="Gidiş zamanı">{v("ScheduledAt")} (İstanbul saati)</RowItem>
        {end}
        {ifSet("DeadlineAt")}
        <RowItem label="Son tarih">{v("DeadlineAt")}</RowItem>
        {end}
        <RowItem label="Karar veren">{v("DecidedBy")}</RowItem>
        <RowsEnd />
      </Rows>

      {/* Only the outcome that needs the reader to act carries a button. */}
      {ifEq("Decision", "returned")}
      {ifSet("RequestUrl")}
      <Cta href={v("RequestUrl")}>Düzenlemeyi İncele</Cta>
      {end}
      {end}
    </Shell>
  );
}
