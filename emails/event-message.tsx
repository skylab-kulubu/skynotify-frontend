import * as React from "react";
import { Context, Paragraph, Shell, Small, TextLink, Title } from "./theme";
import { elseBranch, end, ifSet, rangeOver, v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "event.message",
  name: "Etkinlik · Düzenleyenden mesaj",
  subject: `${v("EventName")}: ${v("Title")}`,
  system: false,
  contentSensitive: true,
  brand: "skylab",
  trigger:
    "Etkinlik düzenleyicisinin mesajı. Üyenin kutusuna ve tercihine göre e-postasına, misafirin yalnız e-postasına gider. Üyenin PreferencesUrl alanı dolu, misafirinki boştur. Paragraphs, Message metninin satırlarıdır.",
  variables: ["EventId", "EventName", "Title", "Message", "Paragraphs", "OrganizerName", "TicketUrl", "PreferencesUrl"],
  sensitiveVariables: ["TicketUrl"],
  notification: {
    category: "event.messages",
    required: false,
    defaultChannels: ["email", "inbox"],
    lane: "system",
    inbox: {
      // Go printf counts runes. Reserve two for the separator and 80 for the title.
      title: '{{printf "%.118s" .EventName}}: {{.Title}}',
      summary: v("Message"),
      link: `/events/${v("EventId")}`,
    },
  },
  sample: {
    EventId: "6f1c2b9e-4d3a-4b7e-9a51-0c8d2e7f4a19",
    EventName: "GECEKODU 2026",
    Title: "Atölye 15 dakika geç başlayacak",
    Message: "Atölyeye 19.15’te başlayacağız.\nD Blok girişinde buluşalım.",
    Paragraphs: ["Atölyeye 19.15’te başlayacağız.", "D Blok girişinde buluşalım."],
    OrganizerName: "WEBLAB",
    TicketUrl: "https://yildizskylab.com/bilet/ornek",
    PreferencesUrl: "https://my.yildizskylab.com/communication-preferences",
  },
};

export default function EventMessage() {
  return (
    <Shell
      preview={v("Title")}
      brand="skylab"
      reason={`Bu postayı ${v("EventName")} etkinliğinde kaydın ya da bekleme listesinde yerin olduğu için aldın.`}
    >
      <Context>{v("EventName")}{ifSet("OrganizerName")} · {v("OrganizerName")}{end}</Context>
      <Title>{v("Title")}</Title>

      {rangeOver("Paragraphs")}
      <Paragraph style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{"{{.}}"}</Paragraph>
      {end}

      {ifSet("PreferencesUrl")}
      <Small><TextLink href={v("PreferencesUrl")}>Etkinlik mesajı postalarını kapat</TextLink></Small>
      {elseBranch}
      {ifSet("TicketUrl")}
      <Small><TextLink href={v("TicketUrl")}>Kaydını görüntüle</TextLink></Small>
      {end}
      {end}
    </Shell>
  );
}
