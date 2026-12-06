/**
 * The rules of a send's page (hub spec skynotify-frontend-rewrite §8.3, ticket
 * 04) that are not drawing: which filters the recipients have, whether the
 * table has a Neden or a Tıkladı column, what a Tıkladı cell says, and which
 * part of the page an old tab address asks for.
 */
import { linkNames, mailButtons, type LinkFacts } from "@/components/common/links";
import {
  formatCount,
  RECIPIENT_SHOWN_LABEL,
  type RecipientFilter,
  type Send,
  type SendRecipientCounts,
  type SendTab,
} from "@/lib/sends";

export type FilterOption = Readonly<{ value: RecipientFilter; label: string; count: number }>;

/**
 * Tümü, Ulaşmayan, Sırada, and Açmayan when the opens are known (a tracked
 * send small enough to join, `notOpened` its count); an older link's
 * Gönderiliyor or Ulaştı still filters, so it is offered while asked for.
 * Ulaşmayan counts the returned mail only where the list shows it too (a
 * joined list): the queue's own filter cannot find a mail that went out.
 */
export function detailFilters(counts: SendRecipientCounts, current: RecipientFilter, notOpened: number | null = null): FilterOption[] {
  const total = counts.pending + counts.processing + counts.sent + counts.failed;
  const filters: FilterOption[] = [
    { value: "all", label: "Tümü", count: total },
    { value: "failed", label: "Ulaşmayan", count: notOpened !== null ? counts.failed + (counts.undelivered ?? 0) : counts.failed },
    { value: "pending", label: RECIPIENT_SHOWN_LABEL.pending, count: counts.pending },
  ];
  if (notOpened !== null) filters.push({ value: "not_opened", label: "Açmayan", count: notOpened });
  if (current === "processing" || current === "sent") {
    filters.push({ value: current, label: RECIPIENT_SHOWN_LABEL[current], count: counts[current] });
  }
  return filters;
}

/** Whether the list has a Neden column: a send with failures, or one retried by hand. */
export function showsReasons(send: Pick<Send, "failures" | "recipient_counts" | "retry_rounds">): boolean {
  return send.failures !== undefined && (send.recipient_counts.failed > 0 || (send.retry_rounds ?? 0) > 0);
}

export type ClickedLink = Readonly<{ link_id: number }>;

/**
 * The mail's own buttons (B-2's `content` rows) and each one's name, from
 * the send's whole link list. None for a mail without buttons, a send before
 * B-2, a backend without it: then the table has no Tıkladı column at all.
 */
export function mailButtonNames<T extends LinkFacts>(links: readonly T[] | null | undefined): ReadonlyMap<number, string> {
  const all = [...(links ?? [])];
  const names = linkNames(all);
  const buttons = new Map<number, string>();
  for (const link of mailButtons(all)) {
    const name = names.get(link);
    if (link.id !== undefined && name) buttons.set(link.id, name);
  }
  return buttons;
}

/** "Haberi oku, Etkinlik sayfası": the mail's buttons a recipient pressed, by name, in the mail's order; a dash for none. */
export function clickedButtonsText(clicked: readonly ClickedLink[], buttons: ReadonlyMap<number, string>): string {
  const pressed = new Set(clicked.map((link) => link.link_id));
  const names = [...buttons.entries()].filter(([id]) => pressed.has(id)).map(([, name]) => name);
  return names.length > 0 ? names.join(", ") : "—";
}

/** The page's parts an old tab address scrolls to: `?tab=takip|icerik|gecmis` opens the one page. */
export const SECTION_ID: Readonly<Record<Exclude<SendTab, "recipients">, string>> = {
  tracking: "acilma-ve-tiklama",
  content: "ayrintilar",
  history: "gecmis",
};

/** "12 kişiden 1–12": the footer's line, empty while nothing is shown. */
export function shownRange(total: number | null, page: number, shown: number, pageSize: number): string {
  if (total === null || shown === 0) return "";
  const first = (page - 1) * pageSize + 1;
  return `${formatCount(total)} kişiden ${formatCount(first)}–${formatCount(first + shown - 1)}`;
}
