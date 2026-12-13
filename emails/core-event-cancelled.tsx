import * as React from "react";
import { Context, Note, Paragraph, Shell, Strong, Title } from "./theme";
import { end, ifSet, v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "core.event-cancelled",
  name: "Etkinlik İptali",
  subject: `${v("EventName")} iptal edildi`,
  system: true,
  contentSensitive: false,
  brand: "skylab",
  trigger:
    "core-backend, etkinlik iptal edilirken \"Bilet sahiplerine bildir\" seçiliyse, bilet sahiplerinin her birine bir kez (internal/eventstatusmail).",
  // core-backend/internal/eventstatusmail/service.go vars.
  variables: ["EventName", "EventStart", "CancelReason", "FirstName", "Theme", "EventBannerUrl"],
  requiredVariables: [{ name: "EventName", reason: "Hangi etkinliğin iptal edildiğini söyleyen tek alan; kaldırılırsa posta etkinliği adlandırmaz." }],
  sample: {
    EventName: "GECEKODU 2026",
    EventStart: "14.03.2026 19:00",
    CancelReason: "Salon bakımda olduğu için.",
    FirstName: "Yusuf",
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
