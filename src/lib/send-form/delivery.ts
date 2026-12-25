/**
 * Where a send goes: by e-mail, to the in-app inbox of its people, or both
 * (skynotify-backend docs/inbox.md). The inbox needs accounts, so only a club
 * group or Teams get one; a list's addresses and people typed in are mailed.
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
}: {
  available: boolean;
  audience: "list" | "people" | "form" | "team";
  list: Pick<ListRow, "external"> | null;
}): ChannelOffer | null {
  if (!available) return null;
  const accounts = audience === "team" || (audience === "list" && list?.external === true);
  return { closed: accounts ? null : "Kutu yalnız kulüp gruplarına ve ekiplere açık." };
}

/** Where the send goes: as picked where the audience has an inbox, else by mail; the inbox text stays with the form. */
export const deliveryFor = (picked: DeliveryInput, offer: ChannelOffer | null): DeliveryInput =>
  offer !== null && offer.closed === null ? picked : { ...picked, email: true, inbox: false };

/** Whether it sends no mail: the mail's own content, preview, tracking and test are then nothing to ask of. */
export const inboxAlone = ({ email, inbox }: Pick<DeliveryInput, "email" | "inbox">) => inbox && !email;

/** A channel on Gözden geçir: how many it reaches, and who it does not, by why. */
export type ChannelLine = Readonly<{ label: string; count: string | null; notes: readonly string[] }>;

/** The channels of a send that goes to the inbox; null for mail alone, which reads as before. `count` is null while nothing counted it; Teams are not counted here, and the inbox line says where the number will be. */
export function channelLines(request: Partial<DeliveryFields> & Readonly<{ team_ids?: unknown }>, count: SkipCount | null): ChannelLine[] | null {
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
  lines.push({ label: "Kutu", count: count?.inbox ? people(count.inbox.written) : null, notes: count?.inbox ? inboxSkips(count.inbox) : request.team_ids ? ["Kutu sayısı sunduktan sonra istekte görünür."] : [] });
  return lines;
}
