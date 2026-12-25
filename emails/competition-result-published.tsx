import * as React from "react";
import { Context, Cta, Paragraph, RowItem, Rows, RowsEnd, Shell, Strong, Title } from "./theme";
import { elseBranch, end, ifFits, ifSet, ifTooLong, short, v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "competition.result-published",
  name: "Yarışma · Sonuç Açıklandı",
  subject: `${short("CompetitionName")}: sonuç açıklandı`,
  system: true,
  contentSensitive: false,
  brand: "skylab",
  trigger:
    "core-backend, bir yarışmanın sonucu ilk kez yayınlanınca sonuçtaki herkese, takımda her üyeye (docs/competitions.md); COMPETITION_RESULT_NOTIFICATION açıkken. Düzeltilen sonuçta gitmez. Sıra, puan ve ödül gönderilmez. Üyeye bildirim olarak (zorunlu, system şeridi; POST /v1/notifications: kutu + e-posta), misafire yalnız bu e-posta (POST /v1/mail_tasks/single). CompetitionId kullanılmaz, EventId yalnız kutu bağlantısı içindir. ResultUrl sonuç sayfasının tam adresidir: yalnız sayfa herkese açıkken doludur, yoksa boştur ya da gelmez; o zaman düğme çıkmaz. Öteki değişkenler her zaman gelir.",
  // ResultUrl zorunlu olamaz: gelmeyebilir.
  variables: ["CompetitionId", "CompetitionName", "EventId", "EventName", "ResultUrl", "OwnerTeam", "Theme", "EventBannerUrl"],
  requiredVariables: [{ name: "CompetitionName", reason: "Hangi yarışmanın sonucu olduğunu söyleyen alan; kaldırılırsa posta yarışmayı adlandırmaz." }],
  notification: {
    category: null,
    required: true,
    defaultChannels: ["email", "inbox"],
    lane: "system",
    inbox: {
      title: `${ifFits("CompetitionName")}${v("CompetitionName")}: sonuç açıklandı${elseBranch}Yarışma sonucu açıklandı${end}`,
      summary: `${ifTooLong("CompetitionName")}${v("CompetitionName")} · ${end}${v("EventName")}`,
      link: `/events/${v("EventId")}`,
    },
  },
  sample: {
    CompetitionId: "b7d2f4a1-9c3e-4f58-8a6d-2e1c0b9f7d35",
    CompetitionName: "Haftalık Yarışma 5",
    EventId: "6f1c2b9e-4d3a-4b7e-9a51-0c8d2e7f4a19",
    EventName: "GECEKODU 2026",
    // Empty while the result has no public page.
    ResultUrl: "https://yildizskylab.com/yarisma/haftalik-yarisma-5-1f9c2e",
    OwnerTeam: "SKY LAB: Bilgisayar Bilimleri Kulübü",
    // The club's own look; "artlab" previews the ARTLAB theme.
    Theme: "",
    EventBannerUrl: "",
  },
};

export default function CompetitionResultPublished() {
  return (
    <Shell preview={`${v("CompetitionName")}: sonuç açıklandı.`} brand="skylab" reason={null} themed>
      <Context tone="ok">{v("CompetitionName")}</Context>
      <Title>Sonuç Açıklandı</Title>

      <Paragraph>
        <Strong>{v("CompetitionName")}</Strong> yarışmasının sonucu açıklandı.
      </Paragraph>

      <Rows>
        <RowItem label="Etkinlik">{v("EventName")}</RowItem>
        {ifSet("OwnerTeam")}
        <RowItem label="Düzenleyen">{v("OwnerTeam")}</RowItem>
        {end}
        <RowsEnd />
      </Rows>

      {ifSet("ResultUrl")}
      <Cta href={v("ResultUrl")}>Sonuçları gör</Cta>
      {end}
    </Shell>
  );
}
