/**
 * Kişi geçmişi's box takes an address or a mail's id (hub spec
 * skynotify-frontend-rewrite §8.8): a Message-ID as SkyNotify writes it,
 * `<queue row id@SMTP_FQDN>`, with or without its angle brackets, or the
 * bare queue row id. skynotify-backend B-1 (hub ticket 21) finds the row's
 * send by `GET /v1/mail_queue/{itemId}`.
 */

/** A queue row id: hex and dashes, a UUID at the backend (it answers 400 for anything else). */
const ROW_ID = /^[0-9a-f][0-9a-f-]{15,}$/i;

/**
 * The queue row id the box names, or null when it names an address. A
 * Message-ID's part before the @ is the row id; no person's address starts
 * with one.
 */
export function mailIdOf(raw: string): string | null {
  const text = raw.trim().replace(/^<(.*)>$/, "$1").trim();
  if (!text || /\s/.test(text)) return null;
  const at = text.indexOf("@");
  const local = at === -1 ? text : text.slice(0, at);
  if (!ROW_ID.test(local) || !/[0-9]/.test(local) || !local.includes("-")) return null;
  return local.toLowerCase();
}
