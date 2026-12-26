/**
 * Where a send goes: by e-mail, to the in-app inbox of its people, or both
 * (skynotify-backend docs/inbox.md). The inbox needs accounts, so only a club
 * group, Teams or a form's respondents get one; a list's addresses and people
 * typed in are mailed.
 * While SkyNotify does not take the inbox (`inbox_available`, tracking.ts) the
 * form says nothing of channels and sends what it always did.
 */
import type { ListRow } from "../mailing-lists";
import type { DeliveryInput } from "../mail-approvals/plan";
import { goesByMail, inboxSkips, type SendChannels } from "../send-channels";
import { formatCount } from "../sends";
import { skipLine, type SkipCount } from "./skips";

/** How a send went before the channels, and goes unless the inbox is picked. */
export const MAIL_ALONE: DeliveryInput = { email: true, inbox: false, title: "", summary: "", link: "" };

/** What a send, a request for approval or a draft says of it: nothing for mail alone. */
export type DeliveryFields = Readonly<{ channels: SendChannels; inbox: Readonly<{ title: string; summary: string; link: string }> }>;

export function deliveryFields({ email, inbox, title, summary, link }: DeliveryInput): DeliveryFields | Record<string, never> {
  if (!inbox) return {};
  return { channels: email ? ["email", "inbox"] : ["inbox"], inbox: { title: title.trim(), summary: summary.trim(), link: link.trim() } };
}

/** The channels the form offers: null for none to pick; `closed` is why the inbox cannot be. */
export type ChannelOffer = Readonly<{ closed: string | null }>;

export function channelOffer({
  available,
  audience,
  list,
  legacyPeople = false,
}: {
  available: boolean;
  audience: "list" | "people" | "form" | "team";
  list: Pick<ListRow, "external"> | null;
  /** The people came from a legacy Forms transfer: respondents, but known by address alone. */
  legacyPeople?: boolean;
}): ChannelOffer | null {
  if (!available) return null;
  if (legacyPeople) return { closed: "Forms'tan eski yolla aktarılan kişilere yalnız e-posta gider." };
  const accounts = audience === "team" || audience === "form" || (audience === "list" && list?.external === true);
  return { closed: accounts ? null : "Kutu yalnız kulüp gruplarına, ekiplere ve form yanıtlayanlarına açık." };
}

/** Where the send goes: as picked where the audience has an inbox, else by mail; the inbox text stays with the form. */
export const deliveryFor = (picked: DeliveryInput, offer: ChannelOffer | null): DeliveryInput =>
  offer !== null && offer.closed === null ? picked : { ...picked, email: true, inbox: false };

/** Whether it sends no mail: the mail's own content, preview, tracking and test are then nothing to ask of. */
export const inboxAlone = ({ email, inbox }: Pick<DeliveryInput, "email" | "inbox">) => inbox && !email;

/** Who of a form's respondents gets an inbox item: SkyNotify knows them by address, and asks core as it sends. */
const formInbox = (purpose: unknown) =>
  purpose === "islem" ? "Yalnız hesabı olan yanıtlayanlara yazılır." : "Yalnız hesabı olan ve duyuruyu alabilen yanıtlayanlara yazılır.";

/** The same for a send or a request, and what the inbox alone leaves out. */
export const formInboxNotes = (item: Readonly<{ channels?: SendChannels | null; purpose?: unknown }>): string[] => [
  formInbox(item.purpose),
  ...(goesByMail(item) ? [] : ["E-posta gitmez; hesabı olmayan yanıtlayanlar hiçbir şey almaz."]),
];

/** A channel on Gözden geçir: how many it reaches, and who it does not, by why. */
export type ChannelLine = Readonly<{ label: string; count: string | null; notes: readonly string[] }>;

/** The channels of a send that goes to the inbox; null for mail alone, which reads as before. `count` is null while nothing counted it; Teams are not counted here, and the inbox line says where the number will be; nor are a form's respondents, and it says who gets an item. */
export function channelLines(request: Partial<DeliveryFields> & Readonly<{ team_ids?: unknown; form_source_id?: unknown; purpose?: unknown }>, count: SkipCount | null): ChannelLine[] | null {
  if (!request.channels?.includes("inbox")) return null;
  const people = (n: number) => `${formatCount(n)} kişi`;
  const lines: ChannelLine[] = [];
  if (goesByMail(request)) {
    const skips = count ? skipLine(count) : null;
    lines.push({
      label: "E-posta",
      count: count ? people(count.recipients - count.not_sent) : null,
      notes: skips?.reasons ? [count!.not_sent > 0 ? `${people(count!.not_sent)} almayacak: ${skips.reasons}` : skips.reasons] : [],
    });
  }
  const uncounted = request.form_source_id ? formInboxNotes(request) : request.team_ids ? ["Kutu sayısı sunduktan sonra istekte görünür."] : [];
  lines.push({ label: "Kutu", count: count?.inbox ? people(count.inbox.written) : null, notes: count?.inbox ? inboxSkips(count.inbox) : uncounted });
  return lines;
}
