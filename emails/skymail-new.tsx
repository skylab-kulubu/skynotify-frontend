import * as React from "react";
import { Context, Cta, ListHeader, Paragraph, Shell, Title, colors } from "./theme";
import { elseBranch, end, ifSet, rangeOver, v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "skymail.new",
  name: "SkyMail · Yeni Posta",
  subject: "SkyMail'e yeni posta geldi",
  system: true,
  // Who wrote to the person and about what: theirs alone.
  contentSensitive: true,
  brand: "account",
  trigger:
    "skymail-backend, yeni posta bildirimi tercihi \"anlık\" olan ve kulüp adresi etkin olan kişiye, Benim postalarım'ın Gelen kutusuna okunmamış posta gelince; kişiye en çok 10 dakikada bir, arada gelenler bir sonrakinde toplanır (POST /v1/notifications: isteğe bağlı, kategori skymail, yalnız e-posta, system şeridi; tercih SkyMail'de). Gövde ve ek taşımaz (ortak kutu bilet 19).",
  // skymail-backend internal/mailnotify: as skymail.digest's. NewCount is
  // the unread messages that came since the last notice.
  variables: ["UnreadCount", "NewCount", "Items", "MailUrl"],
  requiredVariables: [
    { name: "NewCount", reason: "Yeni gelen ileti sayısı; kaldırılırsa posta kaç posta geldiğini söylemez." },
    { name: "MailUrl", reason: "SkyMail'in adresi; kaldırılırsa posta kişiyi postalarına ulaştırmaz." },
  ],
  notification: { category: "skymail", required: false, defaultChannels: ["email"], lane: "system" },
  sample: {
    UnreadCount: 2,
    NewCount: 1,
    Items: [
      { From: "Ayşe Yılmaz", Subject: "Sponsor görüşmesi" },
      { From: "Dış Firma", Subject: "Re: GECEKODU 2026 stant" },
    ],
    MailUrl: "https://mail.yildizskylab.com",
  },
};

/** New mail came in: how many, and the newest unread conversations in one line each. No body. */
export default function SkymailNew() {
  return (
    <Shell preview={`SkyMail'e ${v("NewCount")} yeni ileti geldi.`} brand="account" reason={null}>
      <Context>SkyMail</Context>
      <Title>Yeni Posta</Title>

      <Paragraph>
        Benim postalarım'a {v("NewCount")} yeni ileti geldi; okunmamış konuşma sayısı {v("UnreadCount")}.
      </Paragraph>

      <ListHeader title="Okunmamışlar" />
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
