/**
 * Why a mail that went out did not reach its recipient, in words. The
 * backend names the reason on the row (`undelivered_reason`, from the
 * report's codes); a backend before it counted only addresses that do not
 * exist. A report on the mail's own page has the codes alone, read here by
 * the backend's rule (skynotify-backend dsn.FailureReason).
 */
export type UndeliveredReason = "no_address" | "mailbox_full" | "mailbox_disabled" | "unreachable" | "refused";

const LABEL: Readonly<Record<UndeliveredReason, string>> = {
  no_address: "Adres yok",
  mailbox_full: "Posta kutusu dolu",
  mailbox_disabled: "Posta kutusu kapalı",
  unreachable: "Alıcının sunucusuna ulaşılamadı",
  refused: "Alıcının sunucusu reddetti",
};

/** "Posta kutusu dolu"; "Adres yok" for a backend that gives no reason, "Geri döndü" for one the panel does not know. */
export function undeliveredLabel(reason: string | null | undefined): string {
  if (!reason) return LABEL.no_address;
  return Object.hasOwn(LABEL, reason) ? LABEL[reason as UndeliveredReason] : "Geri döndü";
}

/** The same inside a sentence: "posta kutusu dolu". */
export function undeliveredClause(reason: string | null | undefined): string {
  const label = undeliveredLabel(reason);
  return label.charAt(0).toLocaleLowerCase("tr") + label.slice(1);
}

/** A report's reason, by its kind (hard: the address does not exist) and its enhanced code. */
export function reportReason(kind: string, status: string | null | undefined): UndeliveredReason {
  const code = status?.trim() ?? "";
  if (kind === "hard") return "no_address";
  if (/^\d\.2\.2$/.test(code)) return "mailbox_full";
  if (code === "5.2.1") return "mailbox_disabled";
  if (/^\d\.4\.\d+$/.test(code) && code !== "5.4.1") return "unreachable";
  return "refused";
}
