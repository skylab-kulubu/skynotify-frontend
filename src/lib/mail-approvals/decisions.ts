/**
 * A decision on a request (ticket 20), whole in one record: what the
 * confirmation calls it and says will happen, the text it asks for, the
 * API action it posts to (ticket 19), and what the page says once it went
 * through. An approver approves (as it stands, or with an edit), returns an
 * edit or rejects; the submitter accepts or declines a returned edit.
 */

export type Decision = "approve" | "approveEdited" | "return" | "reject" | "accept" | "decline";

export type DecisionWords = Readonly<{
  /** The confirmation's title, and its button. */
  title: string;
  /** The button while the decision is on its way. */
  pending: string;
  /** What the confirmation says will happen. */
  explains: string;
  /** What the page says once it went through. */
  done: string;
  /** The API's action: `POST /mail_approvals/:id/<path>`. */
  path: "approve" | "return" | "reject" | "accept" | "decline";
  /** The text the confirmation asks for — a rejection's reason is required — or none. */
  text: Readonly<{ required: boolean; label: string; placeholder?: string }> | null;
  /** The approver's edit goes with it, shown beside what was submitted. */
  withEdit: boolean;
  /** It refuses rather than sends: its button is the red one. */
  refusal: boolean;
}>;

const NOTE = { required: false, label: "İsteyene not (isteğe bağlı)" } as const;

export const DECISIONS: Readonly<Record<Decision, DecisionWords>> = {
  approve: {
    title: "Onayla ve gönder",
    pending: "Gönderiliyor…",
    explains: "Olduğu gibi hemen gönderilir; geri alınamaz. İsteyene e-postayla bildirilir.",
    done: "Onaylandı: gönderime alındı.",
    path: "approve",
    text: NOTE,
    withEdit: false,
    refusal: false,
  },
  approveEdited: {
    title: "Düzenlemeyle gönder",
    pending: "Gönderiliyor…",
    explains:
      "Düzenlenmiş hâli hemen gönderilir; geri alınamaz. Değişiklik kayda geçer ve isteyene bildirilir.",
    done: "Düzenlemeyle onaylandı: gönderime alındı.",
    path: "approve",
    text: NOTE,
    withEdit: true,
    refusal: false,
  },
  return: {
    title: "İsteyene geri gönder",
    pending: "Geri gönderiliyor…",
    explains: "Hiçbir şey gönderilmez. İstek düzenlemenle isteyene döner; kabul ederse gönderilir. Karar için 7 günü olur.",
    done: "İsteyene geri gönderildi: kabul ederse gönderilir.",
    path: "return",
    text: NOTE,
    withEdit: true,
    refusal: false,
  },
  reject: {
    title: "Reddet",
    pending: "Reddediliyor…",
    explains: "Hiçbir şey gönderilmez. İsteyen gerekçeni görür, düzeltip yeniden sunabilir.",
    done: "Reddedildi: isteyen gerekçeni görecek.",
    path: "reject",
    text: { required: true, label: "Ret gerekçesi", placeholder: "İsteyen bunu görecek." },
    withEdit: false,
    refusal: true,
  },
  accept: {
    title: "Kabul et ve gönder",
    pending: "Gönderiliyor…",
    explains: "Onaycının düzenlemesiyle hemen gönderilir; geri alınamaz.",
    done: "Düzenlemeyi kabul ettin: gönderime alındı.",
    path: "accept",
    text: null,
    withEdit: false,
    refusal: false,
  },
  decline: {
    title: "Düzenlemeyi kabul etme",
    pending: "Kaydediliyor…",
    explains: "Hiçbir şey gönderilmez. Sonra kendi değerlerinle yeniden sunabilirsin.",
    done: "Düzenlemeyi kabul etmedin: kendi değerlerinle yeniden sunabilirsin.",
    path: "decline",
    text: { required: false, label: "Neden (isteğe bağlı)" },
    withEdit: false,
    refusal: true,
  },
};

/**
 * What a decision posts: a rejection's reason; the approver's edit, whole,
 * with a note when there is one; else a note, or nothing — an approval
 * without an edit sends the request as it stands.
 */
export function decisionBody(decision: Decision, text: string, edited: Readonly<Record<string, unknown>> | null): unknown {
  if (decision === "reject") return { reason: text };
  const note = text ? { note: text } : {};
  if (DECISIONS[decision].withEdit) return { body_variables: edited, ...note };
  return text ? note : undefined;
}
