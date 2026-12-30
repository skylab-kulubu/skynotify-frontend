import * as React from "react";
import { Context, Note, Paragraph, Shell, Strong, Title } from "./theme";
import { cond, end, ifSet, v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "core.event-cancelled",
  name: "Etkinlik İptali",
  subject: `${v("EventName")} iptal edildi`,
  system: true,
  contentSensitive: false,
  brand: "skylab",
  trigger:
    "core-backend, etkinlik iptal edilirken \"Bilet sahiplerine bildir\" seçiliyse, bilet sahiplerinin her birine bir kez (internal/eventstatusmail; docs/event-cancel.md). Misafire yalnız bu e-posta (POST /v1/mail_tasks/single); EVENT_STATUS_NOTIFICATION=on iken üyeye bildirim olarak (POST /v1/notifications: kutu + e-posta). EventId yalnız bildirimde gelir ve yalnız kutu bağlantısı içindir.",
  // core-backend/internal/eventstatusmail/service.go vars; EventId from internal/mail/event_status.go.
  variables: ["EventId", "EventName", "EventStart", "CancelReason", "FirstName", "Theme", "EventBannerUrl"],
  requiredVariables: [{ name: "EventName", reason: "Hangi etkinliğin iptal edildiğini söyleyen tek alan; kaldırılırsa posta etkinliği adlandırmaz." }],
  notification: {
    category: null,
    required: true,
    defaultChannels: ["email", "inbox"],
    lane: "system",
    inbox: {
      title: `${v("EventName")} iptal edildi`,
      // Also the lock screen's text: the organizer's reason stays in the mail
      // and on the Event's page. EventStart is always sent, empty when undated.
      summary: cond("EventStart", `${v("EventStart")} için planlanan etkinlik iptal edildi.`, "Etkinlik iptal edildi."),
      link: `/events/${v("EventId")}`,
    },
  },
  sample: {
    EventId: "6f1c2b9e-4d3a-4b7e-9a51-0c8d2e7f4a19",
    EventName: "GECEKODU 2026",
    EventStart: "14.03.2026 19:00",
    CancelReason: "Salon bakımda olduğu için.",
    FirstName: "Elif",
    // The club's own look; "artlab" previews the ARTLAB theme.
    Theme: "",
    EventBannerUrl: "",
  },
};

/**
 * No call to action: there is nothing to click. The cancellation can be
 * undone, so the mail does not say the ticket is void. An event's status is
 * stored and can be set back: https://github.com/skylab-kulubu/e-skylab/blob/main/docs/adr/0066-event-status-is-stored-and-copies-start-as-drafts.md
 */
export default function CoreEventCancelled() {
  return (
    <Shell preview={`${v("EventName")} iptal edildi.`} brand="skylab" reason={null} themed>
      <Context tone="bad">İptal</Context>
      <Title>Etkinlik İptal Edildi</Title>

      <Paragraph>
        {ifSet("FirstName")}Merhaba {v("FirstName")}, {end}
        <Strong>{v("EventName")}</Strong>
        {ifSet("EventStart")} ({v("EventStart")}){end} etkinliği iptal edildi.
      </Paragraph>

      {ifSet("CancelReason")}
      <Note tone="alert">{v("CancelReason")}</Note>
      {end}

      <Paragraph>Biletin silinmedi. Etkinlik yeniden yayına alınırsa biletin geçerli olur.</Paragraph>
    </Shell>
  );
}
