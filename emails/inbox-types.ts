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
];
