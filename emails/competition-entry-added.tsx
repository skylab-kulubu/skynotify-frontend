import * as React from "react";
import { Context, Paragraph, RowItem, Rows, RowsEnd, Shell, Strong, Title } from "./theme";
import { end, ifSet, v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "competition.entry-added",
  name: "Yarışma · Kaydın Yapıldı",
  subject: `${v("EventName")}: yarışma kaydın yapıldı`,
  system: true,
  contentSensitive: false,
  brand: "skylab",
  trigger:
    "core-backend, kişiyi yarışmaya başkası kaydedince ya da kaldırılmış kaydını geri alınca o kişiye; kendini kaydedene gitmez, içe aktarmada kişi başına tek bildirim. Üyeye bildirim olarak (zorunlu, system şeridi; POST /v1/notifications: kutu + e-posta), misafire yalnız bu e-posta (POST /v1/mail_tasks/single). EventId yalnız kutu bağlantısı içindir. Her değişken her zaman gelir; EventDate ve Venue boş olabilir.",
  // The event's rows as event.waitlist-joined has them.
  variables: ["EventId", "EventName", "EventDate", "Venue", "OwnerTeam", "Theme", "EventBannerUrl"],
  requiredVariables: [{ name: "EventName", reason: "Hangi yarışmaya kaydedildiğini söyleyen tek alan; kaldırılırsa posta yarışmayı adlandırmaz." }],
  notification: {
    category: null,
    required: true,
    defaultChannels: ["email", "inbox", "push"],
    lane: "system",
    inbox: {
      title: `${v("EventName")}: yarışma kaydın yapıldı`,
      summary: "",
      link: `/events/${v("EventId")}`,
    },
    sample: {
      EventId: "6f1c2b9e-4d3a-4b7e-9a51-0c8d2e7f4a19",
      EventName: "GECEKODU 2027",
      EventDate: "12.04.2027 10:00",
      Venue: "YTÜ Davutpaşa Kampüsü, D-Blok",
      OwnerTeam: "SKY LAB: Bilgisayar Bilimleri Kulübü",
    },
  },
  sample: {
    EventId: "6f1c2b9e-4d3a-4b7e-9a51-0c8d2e7f4a19",
    EventName: "GECEKODU 2027",
    EventDate: "12.04.2027 10:00",
    Venue: "YTÜ Davutpaşa Kampüsü, D-Blok",
    OwnerTeam: "SKY LAB: Bilgisayar Bilimleri Kulübü",
    // The club's own look; "artlab" previews the ARTLAB theme.
    Theme: "",
    EventBannerUrl: "",
  },
};

export default function CompetitionEntryAdded() {
  return (
    <Shell preview={`${v("EventName")}: yarışma kaydın yapıldı.`} brand="skylab" reason={null} themed>
      <Context tone="ok">{v("EventName")}</Context>
      <Title>Yarışma Kaydın Yapıldı</Title>

      <Paragraph>
        <Strong>{v("EventName")}</Strong> kaydın yapıldı.
      </Paragraph>

      <Rows>
        {ifSet("EventDate")}
        <RowItem label="Tarih">{v("EventDate")}</RowItem>
        {end}
        {ifSet("Venue")}
        <RowItem label="Yer">{v("Venue")}</RowItem>
        {end}
        {ifSet("OwnerTeam")}
        <RowItem label="Düzenleyen">{v("OwnerTeam")}</RowItem>
        {end}
        <RowsEnd />
      </Rows>
    </Shell>
  );
}
