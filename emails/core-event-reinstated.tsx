import * as React from "react";
import { Context, Paragraph, Shell, Strong, Title } from "./theme";
import { end, ifSet, v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "core.event-reinstated",
  name: "Etkinlik Yeniden Yayında",
  subject: `${v("EventName")} yeniden yayında`,
  system: true,
  contentSensitive: false,
  brand: "skylab",
  trigger:
    "core-backend, iptal geri alınırken \"Katılımcılara tekrar bildir\" seçiliyse, iptal postası ulaşan her bilet sahibine bir kez (internal/eventstatusmail; docs/event-cancel.md). Misafire yalnız bu e-posta (POST /v1/mail_tasks/single); EVENT_STATUS_NOTIFICATION=on iken üyeye bildirim olarak (POST /v1/notifications: kutu + e-posta + anlık bildirim). EventId yalnız bildirimde gelir ve yalnız kutu bağlantısı içindir.",
  // core-backend/internal/eventstatusmail/service.go vars; EventId from internal/mail/event_status.go.
  variables: ["EventId", "EventName", "EventStart", "FirstName", "Theme", "EventBannerUrl"],
  requiredVariables: [{ name: "EventName", reason: "Hangi etkinliğin yeniden yayında olduğunu söyleyen tek alan; kaldırılırsa posta etkinliği adlandırmaz." }],
  notification: {
    category: null,
    required: true,
    defaultChannels: ["email", "inbox", "push"],
    lane: "system",
    inbox: {
      title: `${v("EventName")} yeniden yayında`,
      summary: "İptal geri alındı. Biletin geçerli.",
      link: `/events/${v("EventId")}`,
    },
    // Only what may stand on a lock screen (LOCK_SCREEN_FIELDS).
    sample: {
      EventId: "6f1c2b9e-4d3a-4b7e-9a51-0c8d2e7f4a19",
      EventName: "GECEKODU 2026",
      EventStart: "14.03.2026 19:00",
    },
  },
  sample: {
    EventId: "6f1c2b9e-4d3a-4b7e-9a51-0c8d2e7f4a19",
    EventName: "GECEKODU 2026",
    EventStart: "14.03.2026 19:00",
    FirstName: "Elif",
    // The club's own look; "artlab" previews the ARTLAB theme.
    Theme: "",
    EventBannerUrl: "",
  },
};

/** Goes only to who got the cancellation mail of the same Event. */
export default function CoreEventReinstated() {
  return (
    <Shell preview={`${v("EventName")} yeniden yayında.`} brand="skylab" reason={null} themed>
      <Context tone="ok">Yeniden yayında</Context>
      <Title>İptal Geri Alındı</Title>

      <Paragraph>
        {ifSet("FirstName")}Merhaba {v("FirstName")}, {end}
        <Strong>{v("EventName")}</Strong>
        {ifSet("EventStart")} ({v("EventStart")}){end} etkinliğinin iptali geri alındı. Biletin geçerli.
      </Paragraph>
    </Shell>
  );
}
