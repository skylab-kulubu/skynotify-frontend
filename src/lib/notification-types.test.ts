import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { inboxTypes } from "../../emails/inbox-types";
import { channelsLabel, notificationTypeLine, notificationTypeRows, parseNotificationTypes, searchNotificationTypes, textFromSend } from "./notification-types";

const ticket = {
  key: "event.ticket-created",
  category: null,
  required: true,
  default_channels: ["email", "inbox"],
  lane: "system",
  archived_at: null,
  inbox: { title: "{{.EventName}} biletin hazır", summary: "", link: "/events/{{.EventId}}" },
};

describe("notification types", () => {
  it("reads SkyNotify's list by key", () => {
    const types = parseNotificationTypes([ticket, { ...ticket, key: "event.reminder", required: false, category: "events", default_channels: ["inbox"], lane: "bulk", archived_at: "2026-10-25T09:00:00Z" }]);
    assert.ok(types);
    assert.deepEqual(types.get("event.ticket-created"), {
      key: "event.ticket-created",
      category: null,
      required: true,
      channels: ["email", "inbox"],
      lane: "system",
      archived: false,
      inboxTitle: "{{.EventName}} biletin hazır",
      sample: null,
    });
    assert.equal(types.get("event.reminder")?.archived, true);
  });

  it("says a type goes by push", () => {
    const type = parseNotificationTypes([{ ...ticket, default_channels: ["email", "inbox", "push"] }])?.get(ticket.key);
    assert.ok(type);
    assert.equal(notificationTypeLine(type), "Zorunlu · E-posta, Uygulama içi kutu, Anlık bildirim");
  });

  it("leaves out a channel it does not know and refuses a body that is not the list", () => {
    assert.deepEqual(parseNotificationTypes([{ ...ticket, default_channels: ["email", "sms", "constructor"] }])?.get(ticket.key)?.channels, ["email"]);
    assert.equal(parseNotificationTypes({ items: [] }), null);
    assert.equal(parseNotificationTypes([{ ...ticket, lane: "fast" }]), null);
    assert.equal(parseNotificationTypes([{ ...ticket, required: "yes" }]), null);
  });

  it("says a type in one line", () => {
    const types = parseNotificationTypes([
      ticket,
      { ...ticket, key: "a", required: false, category: "events", default_channels: ["inbox"] },
      { ...ticket, key: "b", required: false, category: null, default_channels: [], archived_at: "2026-10-25T09:00:00Z" },
    ]);
    assert.ok(types);
    assert.equal(notificationTypeLine(types.get(ticket.key)!), "Zorunlu · E-posta, Uygulama içi kutu");
    assert.equal(notificationTypeLine(types.get("a")!), "Kategori: events · Uygulama içi kutu");
    assert.equal(notificationTypeLine(types.get("b")!), "İsteğe bağlı · Kanal yok · arşivli");
    assert.equal(channelsLabel(types.get("a")!), "Uygulama içi kutu");
  });

  const rowsOf = (types: unknown[], templates: Parameters<typeof notificationTypeRows>[1]) =>
    notificationTypeRows(parseNotificationTypes(types)!.values(), templates);

  it("calls a type by its template's name, and says its inbox title in the preview's words", () => {
    const template = {
      key: ticket.key,
      name: "Etkinlik · Bilet oluşturuldu",
      variable_labels: [{ name: "EventName", label: "Etkinliğin adı", description: null, source: "operator" as const }],
    };
    const said = (type: object) => rowsOf([{ ...ticket, ...type }], [template]).map(({ name, title }) => [name, title]);
    assert.deepEqual(said({ sample_variables: { EventName: "GECEKODU 2026" } }), [[template.name, "GECEKODU 2026 biletin hazır"]]);
    assert.deepEqual(said({}), [[template.name, "«Etkinliğin adı» biletin hazır"]]);
    assert.deepEqual(said({ inbox: null }), [[template.name, null]]);
  });

  it("calls a type without a template by its inbox title, and one without a title by its key", () => {
    const group = {
      ...ticket,
      key: "club.group",
      inbox: { title: '{{.GroupName}} {{if eq .Action "added"}}grubuna eklendin{{else}}grubundan çıkarıldın{{end}}' },
      sample_variables: { GroupName: "ARTLAB", Action: "added" },
    };
    const rows = rowsOf([group, { ...ticket, key: "account.closed", inbox: null }], []);
    assert.deepEqual(rows.map(({ name, title }) => [name, title]), [["ARTLAB grubuna eklendin", null], ["account.closed", null]]);
  });

  it("calls the types a send made by hand writes by what they are, not by a sample title", () => {
    const seeded = inboxTypes.map(({ key, notification }) => ({
      ...ticket,
      key,
      required: notification.required,
      default_channels: notification.defaultChannels,
      inbox: notification.inbox,
      sample_variables: notification.sample,
    }));
    const named = Object.fromEntries(rowsOf(seeded, []).map(({ key, name, title }) => [key, [name, title]]));
    assert.deepEqual(named["operator.send"], ["Elle gönderim", null]);
    assert.deepEqual(named["news.sent"], ["Haber gönderimi", null]);
    assert.deepEqual(named["core.guest-items-linked"], ["Misafir kayıtların hesabına eklendi", null]);
    // Exactly the types whose title is the send's own have their text from it.
    assert.deepEqual(
      inboxTypes.filter(({ key }) => textFromSend(key)).map(({ key }) => key),
      inboxTypes.filter(({ notification }) => notification.inbox.title === "{{.Title}}").map(({ key }) => key),
    );
  });

  it("finds a type by its name, its key or its inbox title, and orders them by name", () => {
    const rows = rowsOf(
      [
        { ...ticket, key: "event.reminder", inbox: { title: "İçerik yarın" } },
        { ...ticket, key: "account.club-address", inbox: { title: "Kulüp adresin açıldı" } },
        { ...ticket, key: "team.old", inbox: null },
      ],
      [{ key: "event.reminder", name: "Etkinlik hatırlatması" }, { key: "team.old", name: "Çekirdek ekip" }, { key: null, name: "Duyuru" }],
    );
    const found = (q: string) => searchNotificationTypes(rows, q).map((type) => type.key);
    assert.deepEqual(found(""), ["team.old", "event.reminder", "account.club-address"]);
    assert.deepEqual(found("HATIRLATMA"), ["event.reminder"]);
    assert.deepEqual(found(" içerik "), ["event.reminder"]);
    assert.deepEqual(found("adresin"), ["account.club-address"]);
    assert.deepEqual(found("TEAM.OLD"), ["team.old"]);
    assert.deepEqual(found("yok"), []);
  });
});
