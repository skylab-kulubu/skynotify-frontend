/**
 * The Notification types that go to the inbox alone: no mail, so no template
 * and no .tsx here. The seed writes them after the templates.
 */
import { v } from "./go";
import type { InboxTypeMeta } from "./types";

export const inboxTypes: InboxTypeMeta[] = [
  {
    key: "core.guest-items-linked",
    trigger:
      "core-backend, misafir olarak alınmış bilet ya da sertifikalar kişinin hesabına kendiliğinden bağlanınca; bir turda bağlananlar tek bildirimdir. Yeni alınırken bağlanan bilet ve geçmiş için tek seferlik komut bildirim üretmez.",
    // Count: o turda bağlanan bilet ve sertifika sayısı.
    variables: ["Count"],
    notification: {
      category: null,
      required: true,
      defaultChannels: ["inbox"],
      lane: "system",
      // No page lists a person's Tickets yet.
      inbox: { title: "Misafir kayıtların hesabına eklendi", summary: `${v("Count")} kayıt`, link: "" },
      sample: { Count: 2 },
    },
  },
  // What a send made by hand writes to the inbox (skynotify-backend
  // docs/inbox.md, "Elle gönderim"). SkyNotify writes those items itself with
  // the text of the send: no service sends these types, and their text here is
  // what the panel shows of them.
  {
    key: "operator.send",
    trigger: "SkyNotify'dan elle bir gruba yapılan gönderim, kanalları arasında uygulama içi kutu seçilince. Metni gönderimde yazılır, buradaki metin kullanılmaz.",
    variables: ["Title", "Summary"],
    notification: {
      // The send follows the category it was made with, not the type's.
      category: null,
      required: false,
      defaultChannels: ["inbox"],
      lane: "bulk",
      inbox: { title: v("Title"), summary: v("Summary"), link: "" },
      sample: { Title: "Buluşma cuma günü", Summary: "Saat 18.00, Davutpaşa" },
    },
  },
  {
    key: "news.sent",
    trigger: "Haberden gönderim, kanalları arasında uygulama içi kutu seçilince. Metni kaydın başlığı ve özetidir ya da gönderimde yazılır, buradaki metin kullanılmaz.",
    variables: ["Title", "Summary"],
    notification: {
      category: null,
      required: false,
      defaultChannels: ["inbox"],
      lane: "bulk",
      inbox: { title: v("Title"), summary: v("Summary"), link: "" },
      sample: { Title: "Bahar kayıtları açıldı", Summary: "Başvurular 1 Mart'a kadar açık" },
    },
  },
];
