/**
 * Who a send would not reach, said on Gözden geçir before it goes
 * (skynotify-backend `POST /mail_tasks/skip-count`): how many, and why. The
 * backend counts by the send's own rules (the suppression list, the
 * preferences, the contact consents, an example domain) and answers numbers
 * only. A list is counted for whoever may send it or submit it; people only
 * for who sends to them at once. Teams and a Forms source are not counted.
 * An older backend, or any error, says nothing: the line is left out.
 */
import type { ApiClient } from "../api/client";
import { formatCount } from "../sends";
import type { PurposeFields } from "./purpose";
import type { SendPlan } from "./send";

/** `handlers.SkipCount`. */
export type SkipCount = Readonly<{
  recipients: number;
  not_sent: number;
  /** By failure class: suppressed, preference (no_consent included), reserved, render. */
  classes: Readonly<Record<string, number>>;
  no_consent: number;
  /** What core did not answer about, so is not counted: preference, consent. */
  unknown: readonly string[];
}>;

/** `requests.SkipCount`: the send as it would go. */
export type SkipCountRequest = {
  template_id: string;
  mail_list_id?: string;
  recipients?: { email: string; full_name: string }[];
  body_variables: Record<string, string>;
} & Partial<PurposeFields>;

function purposeOf(fields: Partial<PurposeFields>): Partial<PurposeFields> {
  const { purpose, category, transactional_statement, commercial_content_absent, own_event_statement } = fields;
  return Object.fromEntries(
    Object.entries({ purpose, category, transactional_statement, commercial_content_absent, own_event_statement }).filter(([, value]) => value !== undefined),
  );
}

/** What to count for a send: its list, or its people when `people` (the viewer sends to them at once); null for anything else. */
export function skipCountRequest(plan: SendPlan, { people }: { people: boolean }): SkipCountRequest | null {
  if (plan.kind === "list") {
    const { template_id, mail_list_id, body_variables } = plan.request;
    return { template_id, mail_list_id, body_variables, ...purposeOf(plan.request) };
  }
  if (plan.kind === "people" && people && plan.requests.length > 0) {
    const [first] = plan.requests;
    return {
      template_id: first.template_id,
      recipients: plan.requests.map((request) => ({ email: request.recipient_email, full_name: request.recipient_full_name })),
      body_variables: first.body_variables,
      ...purposeOf(first),
    };
  }
  return null;
}

export function fetchSkipCount(api: ApiClient, request: SkipCountRequest, signal?: AbortSignal): Promise<SkipCount> {
  return api.post<SkipCount>("/mail_tasks/skip-count", request, { signal });
}

/** Gözden geçir's line: how many, and why in a few words. */
export type SkipLine = Readonly<{ count: string; reasons: string | null }>;

export function skipLine(count: SkipCount): SkipLine {
  const of = (name: string) => count.classes[name] ?? 0;
  const parts: Array<[number, string]> = [
    [of("suppressed"), "engellenen adres"],
    [of("preference") - count.no_consent, "almak istemiyor"],
    [count.no_consent, "rıza yok"],
    [of("reserved"), "örnek adres"],
    [of("render"), "posta oluşmadı"],
  ];
  const reasons = parts.filter(([n]) => n > 0).map(([n, text]) => `${formatCount(n)} ${text}`);
  if (count.unknown.length > 0) {
    const unknown = count.unknown.includes("preference") && count.unknown.includes("consent")
      ? "tercih ve rıza okunamadı"
      : count.unknown.includes("consent") ? "rıza okunamadı" : "tercih okunamadı";
    reasons.push(unknown);
  }
  return {
    count: count.not_sent === 0 && count.unknown.length === 0 ? "Yok" : `${formatCount(count.not_sent)} kişi`,
    reasons: reasons.length > 0 ? reasons.join(", ") : null,
  };
}
