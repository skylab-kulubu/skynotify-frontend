import * as React from "react";
import { Img } from "@react-email/components";
import { Context, Cta, Paragraph, RowItem, Rows, RowsEnd, Shell, Small, TextLink, TicketNote, Title } from "./theme";
import { elseBranch, end, ifNotSet, ifSet, v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "event.ticket-created",
  name: "Etkinlik · Bilet Oluşturuldu",
  subject: `${v("EventName")} biletin hazır`,
  system: false,
  contentSensitive: true,
  brand: "skylab",
  trigger:
    "core-backend, Member apply / Guest apply / Apply-for-other bir Ticket yazdığında, yayında ve bitmemiş bir etkinlikte (TICKET_CREATED_NOTIFICATION=on; docs/ticket-created-notification.md), ve panelden yeniden gönderimde. Üyeye bildirim olarak (POST /v1/notifications: kutu + e-posta + anlık bildirim), konuğa yalnız bu e-posta. TICKET_PAGE_URL açıkken core TicketUrl (bilet sayfası), TicketQrUrl (QR görseli; PUBLIC_API_ORIGIN boşsa boş) ve TicketCode da gönderir; kapalıyken göndermez ve satırları görünmez. EventUrl hiç gönderilmez. TicketNote ve TicketNoteParts düzenleyenin bilet duyurusudur (ör. WhatsApp grubu; core docs/ticket-note.md), boşsa bölüm görünmez. MapUrl yol tarifidir: Yer satırı ve Yol Tarifi butonu onu açar, boşsa ikisi de düz/yok. TicketNoteLink duyurunun buton adresidir (ilk WhatsApp adresi, yoksa ilk https adresi; boşsa buton yok), TicketNoteWhatsApp doluysa buton \"WhatsApp grubuna katıl\" der.",
  variables: ["EventName", "EventDate", "Venue", "TicketQrUrl", "TicketCode", "TicketUrl", "OwnerTeam", "EventUrl", "Theme", "EventBannerUrl", "MapUrl", "TicketNote", "TicketNoteParts", "TicketNoteLink", "TicketNoteWhatsApp"],
  sensitiveVariables: ["TicketCode", "TicketQrUrl", "TicketUrl"],
  notification: {
    category: null,
    required: true,
    defaultChannels: ["email", "inbox", "push"],
    lane: "system",
    // core always sends EventId, EventName, EventDate (empty without a
    // start), Venue and OwnerTeam: the inbox text reads only those.
    inbox: {
      title: `${v("EventName")} biletin hazır`,
      summary: `${ifSet("EventDate")}${v("EventDate")} · ${end}${v("Venue")}`,
      link: `/events/${v("EventId")}`,
    },
    sample: {
      EventId: "3f2a9c10-7b41-4a5e-9d38-5c0e8f6b2d17",
      EventName: "GECEKODU 2026",
      EventDate: "12–13 Nisan 2026, 10:00",
      Venue: "YTÜ Davutpaşa Kampüsü, D-Blok",
      OwnerTeam: "WEBLAB",
    },
  },
  sample: {
    EventName: "GECEKODU 2026",
    EventDate: "12–13 Nisan 2026, 10:00",
    Venue: "YTÜ Davutpaşa Kampüsü, D-Blok",
    TicketQrUrl: "https://api.yildizskylab.com/v1/public/tickets/7Q2MK4XRWZ3HN5TJVB6PDYCGEA/qr.png",
    TicketCode: "K7M2-QX9F",
    TicketUrl: "https://yildizskylab.com/bilet/7Q2MK4XRWZ3HN5TJVB6PDYCGEA",
    OwnerTeam: "WEBLAB",
    EventUrl: "https://skyl.app/gecekodu",
    MapUrl: "https://www.google.com/maps/dir/?api=1&destination=41.025376%2C28.889648",
    // The club's own look; "artlab" previews the ARTLAB theme.
    Theme: "",
    EventBannerUrl: "",
    // The organizer's announcement, a WhatsApp group (core cuts it at its https addresses).
    TicketNote: "Etkinlik duyuruları WhatsApp grubunda: https://chat.whatsapp.com/OrnekDavet123",
    TicketNoteParts: [
      { Text: "Etkinlik duyuruları WhatsApp grubunda: ", Url: "" },
      { Text: "https://chat.whatsapp.com/OrnekDavet123", Url: "https://chat.whatsapp.com/OrnekDavet123" },
    ],
    TicketNoteLink: "https://chat.whatsapp.com/OrnekDavet123",
    TicketNoteWhatsApp: "1",
  },
};

/**
 * The Ticket as the mail carries it: the QR on a white ground, the
 * code under it and a plain link to the Ticket page, as the page's pass shows
 * them. Only data, no instructions. core sends the three
 * only while TICKET_PAGE_URL is set; without them the mail is the event's rows
 * and nothing more. The link is the page's bearer key, so all three are
 * sensitive. With images blocked the QR's alt text stands in its place and
 * the code and the link still work; a code without a QR goes into the rows.
 * The Ticket's QR is signed and static, its page is a link: https://github.com/skylab-kulubu/e-skylab/blob/main/docs/adr/0082-the-ticket-qr-is-signed-and-static-the-ticket-page-is-a-link-and-core-renders-the-pdf.md
 */
export default function EventTicketCreated() {
  return (
    <Shell preview={`${v("EventName")} biletin hazır.`} brand="skylab" reason={null} themed>
      <Context tone="ok">{v("EventName")}</Context>
      <Title>Biletin Hazır</Title>

      <Rows>
        <RowItem label="Etkinlik">{v("EventName")}</RowItem>
        {ifSet("EventDate")}
        <RowItem label="Tarih">{v("EventDate")}</RowItem>
        {end}
        {ifSet("Venue")}
        <RowItem label="Yer">
          {ifSet("MapUrl")}
          <TextLink href={v("MapUrl")}>{v("Venue")}</TextLink>
          {elseBranch}
          {v("Venue")}
          {end}
        </RowItem>
        {end}
        {ifSet("OwnerTeam")}
        <RowItem label="Düzenleyen">{v("OwnerTeam")}</RowItem>
        {end}
        {ifSet("TicketCode")}
        {ifNotSet("TicketQrUrl")}
        <RowItem label="Bilet kodu">{v("TicketCode")}</RowItem>
        {end}
        {end}
        <RowsEnd />
      </Rows>

      {/* The QR keeps a white ground of its own: a scanner needs the contrast in either theme. */}
      {ifSet("TicketQrUrl")}
      <div style={{ marginTop: "28px", textAlign: "center" }}>
        <Img
          src={v("TicketQrUrl")}
          width="180"
          height="180"
          alt="Bilet QR kodu"
          style={{ margin: "0 auto", borderRadius: "8px", backgroundColor: "#ffffff", padding: "12px", border: "1px solid #e5e5e5" }}
        />
        {ifSet("TicketCode")}
        <Paragraph style={{ textAlign: "center" }}>{v("TicketCode")}</Paragraph>
        {end}
      </div>
      {end}

      {ifSet("TicketUrl")}
      <Paragraph style={{ margin: "16px 0 0", textAlign: "center" }}>
        <TextLink href={v("TicketUrl")}>Biletini aç</TextLink>
      </Paragraph>
      {end}

      <TicketNote />

      {ifSet("MapUrl")}
      <Cta href={v("MapUrl")}>Yol Tarifi</Cta>
      {end}

      {ifSet("EventUrl")}
      <Cta href={v("EventUrl")}>Etkinlik Sayfası</Cta>
      {end}

      {/* The photo notice goes in the registration mail, fixed, before the footer. */}
      <Small style={{ marginTop: "24px" }}>Etkinlikte fotoğraf ve video çekilir, Kulübün kanallarında paylaşılabilir.</Small>
    </Shell>
  );
}
