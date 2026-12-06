/**
 * Kişi geçmişi's box takes an address or a mail's id (hub spec
 * skynotify-frontend-rewrite §8.8): a Message-ID as SkyNotify writes it,
 * `<queue row id@SMTP_FQDN>` (as a mail client shows it, with its angle
 * brackets, maybe after "Message-ID:"), or the bare queue row id.
 * skynotify-backend B-1 (hub ticket 21) finds the row's send by
 * `GET /v1/mail_queue/{itemId}`.
 */

/** A queue row id as the backend makes it: a UUID. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A bare or bracketed id: hex and dashes (the backend answers 400 for one that is not a UUID). */
const ROW_ID = /^[0-9a-f][0-9a-f-]{15,}$/i;

export type MailId = Readonly<{
  rowId: string;
  /** Could also be read as an address (an unbracketed "x@y"): if no mail has the id, the address is searched. */
  alsoAddress: boolean;
}>;

/**
 * The queue row id the box names, or null when it names an address. With
 * angle brackets or without an @ it is an id when it looks like one; an
 * unbracketed "local@domain" only when its local part is a whole UUID, which
 * no person's address is.
 */
export function mailIdOf(raw: string): MailId | null {
  const trimmed = raw.trim().replace(/^message-id:\s*/i, "");
  const bracketed = /^<.*>$/.test(trimmed);
  const text = trimmed.replace(/^<(.*)>$/, "$1").trim();
  if (!text || /\s/.test(text)) return null;
  const at = text.indexOf("@");
  const local = at === -1 ? text : text.slice(0, at);
  if (at !== -1 && !bracketed) return UUID.test(local) ? { rowId: local.toLowerCase(), alsoAddress: true } : null;
  if (!ROW_ID.test(local) || !/[0-9]/.test(local) || !local.includes("-")) return null;
  return { rowId: local.toLowerCase(), alsoAddress: false };
}
