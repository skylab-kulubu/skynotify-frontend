import * as React from "react";
import { Context, Paragraph, RowItem, Rows, RowsEnd, Shell, Strong, Title } from "./theme";
import { end, ifSet, v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "competition.entry-removed",
  name: "Yarışma · Kaydın Kaldırıldı",
  subject: `${v("EventName")}: yarışma kaydın kaldırıldı`,
  system: true,
  contentSensitive: false,
  brand: "skylab",
  trigger:
    "core-backend, kişinin yarışma kaydını başkası kaldırınca o kişiye; kendi kaydını kaldırana gitmez. Neden gönderilmez. Üyeye bildirim olarak (zorunlu, system şeridi; POST /v1/notifications: kutu + e-posta), misafire yalnız bu e-posta (POST /v1/mail_tasks/single). EventId yalnız kutu bağlantısı içindir. Değişkenler competition.entry-added ile aynıdır; EventDate ve Venue gelir ama kullanılmaz.",
  variables: ["EventId", "EventName", "EventDate", "Venue", "OwnerTeam", "Theme", "EventBannerUrl"],
  requiredVariables: [{ name: "EventName", reason: "Hangi yarışmadaki kaydın kaldırıldığını söyleyen tek alan; kaldırılırsa posta yarışmayı adlandırmaz." }],
  notification: {
    category: null,
    required: true,
    defaultChannels: ["email", "inbox", "push"],
    lane: "system",
    inbox: {
      title: `${v("EventName")}: yarışma kaydın kaldırıldı`,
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

export default function CompetitionEntryRemoved() {
  return (
    <Shell preview={`${v("EventName")}: yarışma kaydın kaldırıldı.`} brand="skylab" reason={null} themed>
      <Context tone="bad">{v("EventName")}</Context>
      <Title>Yarışma Kaydın Kaldırıldı</Title>

      <Paragraph>
        <Strong>{v("EventName")}</Strong> kaydın kaldırıldı. Bir yanlışlık varsa info@yildizskylab.com
        adresine yaz.
      </Paragraph>

      <Rows>
        {ifSet("OwnerTeam")}
        <RowItem label="Düzenleyen">{v("OwnerTeam")}</RowItem>
        {end}
        <RowsEnd />
      </Rows>
    </Shell>
  );
}
