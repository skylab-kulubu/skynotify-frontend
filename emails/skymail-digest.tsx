import * as React from "react";
import { Context, Cta, ListHeader, Paragraph, Shell, Title, colors } from "./theme";
import { elseBranch, end, ifSet, rangeOver, v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "skymail.digest",
  name: "SkyMail · Günlük Özet",
  subject: `SkyMail'de ${v("UnreadCount")} okunmamış konuşma`,
  system: true,
  // Who wrote to the person and about what: theirs alone.
  contentSensitive: true,
  brand: "account",
  trigger:
    "skymail-backend, her gün İstanbul 08:00'de, yeni posta bildirimi tercihi \"günlük\" (varsayılan) olan ve kulüp adresi etkin olan kişiye, son bildiriminden beri Benim postalarım'ın Gelen kutusuna okunmamış posta geldiyse (POST /v1/notifications: isteğe bağlı, kategori skymail, yalnız e-posta, system şeridi; tercih SkyMail'de, kişi + gün başına bir; Idempotency-Key bildirimin rastgele kimliği, kişiyi anmaz). Gövde ve ek taşımaz (ortak kutu bilet 19).",
  // skymail-backend internal/mailnotify: UnreadCount (unread conversations
  // in the Inbox), NewCount (unread messages since the last notice), Items
  // (the newest five unread conversations, each { From, Subject }: the
  // sender's name, else their address) and MailUrl (SkyMail), always.
  variables: ["UnreadCount", "NewCount", "Items", "MailUrl"],
  requiredVariables: [
    { name: "UnreadCount", reason: "Okunmamış konuşma sayısı; konu ve gövde onu söyler, kaldırılırsa posta kaç posta beklediğini söylemez." },
    { name: "MailUrl", reason: "SkyMail'in adresi; kaldırılırsa posta kişiyi postalarına ulaştırmaz." },
  ],
  notification: { category: "skymail", required: false, defaultChannels: ["email"], lane: "system" },
  sample: {
    UnreadCount: 4,
    NewCount: 3,
    Items: [
      { From: "Ayşe Yılmaz", Subject: "Sponsor görüşmesi" },
      { From: "Dış Firma", Subject: "Re: GECEKODU 2026 stant" },
      { From: "bilgi@example.com", Subject: "Toplantı notları" },
    ],
    MailUrl: "https://mail.yildizskylab.com",
  },
};

/** The person's unread mail in one line each: who wrote, and the subject. No body. */
export default function SkymailDigest() {
  return (
    <Shell preview={`SkyMail'de ${v("UnreadCount")} okunmamış konuşma var.`} brand="account" reason={null}>
      <Context>SkyMail</Context>
      <Title>Okunmamış Postan Var</Title>

      <Paragraph>
        Benim postalarım'da {v("UnreadCount")} okunmamış konuşma var; son bildirimden beri {v("NewCount")} yeni ileti geldi.
      </Paragraph>

      <ListHeader title="Son gelenler" />
      <table role="presentation" width="100%" cellPadding="0" cellSpacing="0" border={0} style={{ width: "100%", borderCollapse: "collapse" }}>
        <tbody>
          {rangeOver("Items")}
          <tr>
            <td className="hair" style={{ borderTop: `1px solid ${colors.hair}`, padding: "10px 0" }}>
              <p className="t-muted" style={{ margin: 0, fontSize: "12px", lineHeight: "18px", color: colors.muted }}>
                {v("From")}{" "}
              </p>
              <p className="t-primary" style={{ margin: 0, fontSize: "14px", lineHeight: "20px", fontWeight: 500, color: colors.primary }}>
                {ifSet("Subject")}
                {v("Subject")}
                {elseBranch}(Konu yok){end}{" "}
              </p>
            </td>
          </tr>
          {end}
          <tr>
            <td className="hair" style={{ borderTop: `1px solid ${colors.hair}`, fontSize: 0, lineHeight: 0, height: "1px" }}>
              &nbsp;
            </td>
          </tr>
        </tbody>
      </table>

      <Cta href={v("MailUrl")}>SkyMail'i aç</Cta>
    </Shell>
  );
}
