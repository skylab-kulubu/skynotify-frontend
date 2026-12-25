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
import type { InboxCounts } from "../send-channels";
import { formatCount } from "../sends";
import type { DeliveryFields } from "./delivery";
import { carriedPurpose, type PurposeFields } from "./purpose";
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
  /** In no other count here; absent for anything but a group, and from an older backend. */
  group_skipped?: GroupSkipped;
  /** The inbox items it would write; null or absent for a send that does not go there. */
  inbox?: InboxCounts | null;
}>;

/** `requests.SkipCount`: the send as it would go. */
export type SkipCountRequest = {
  template_id: string;
  mail_list_id?: string;
  recipients?: { email: string; full_name: string }[];
  body_variables: Record<string, string>;
} & Partial<PurposeFields> &
  Partial<DeliveryFields>;

/** What to count for a send: its list, or its people when `people` (the viewer sends to them at once); null for anything else. */
export function skipCountRequest(plan: SendPlan, { people }: { people: boolean }): SkipCountRequest | null {
  if (plan.kind === "list") {
    const { template_id, mail_list_id, body_variables, channels, inbox } = plan.request;
    return { template_id, mail_list_id, body_variables, ...carriedPurpose(plan.request), ...(channels && inbox ? { channels, inbox } : {}) };
  }
  if (plan.kind === "people" && people && plan.requests.length > 0) {
    const [first] = plan.requests;
    return {
      template_id: first.template_id,
      recipients: plan.requests.map((request) => ({ email: request.recipient_email, full_name: request.recipient_full_name })),
      body_variables: first.body_variables,
      ...carriedPurpose(first),
    };
  }
  return null;
}

export function fetchSkipCount(api: ApiClient, request: SkipCountRequest, signal?: AbortSignal): Promise<SkipCount> {
  return api.post<SkipCount>("/mail_tasks/skip-count", request, { signal });
}

/** Gözden geçir's line: how many, and why in a few words. */
export type SkipLine = Readonly<{ count: string; reasons: string | null; /** The group's members left out, said under its name; absent when none are. */ members?: string }>;

/** `handlers.GroupSkipped`: a Keycloak group's members a send leaves out. */
export type GroupSkipped = Readonly<{ disabled: number; no_email: number; unverified: number }>;

/** How many of the group's members are left out and why; null when none are, or the backend does not say. */
export function membersLeftOut(skipped: GroupSkipped | undefined): string | null {
  if (!skipped) return null;
  const { disabled, no_email, unverified } = skipped;
  const parts: Array<[number, string]> = [[disabled, "hesabı kapalı"], [no_email, "e-postası yok"], [unverified, "e-postası doğrulanmamış"]];
  const reasons = parts.filter(([n]) => n > 0).map(([n, text]) => `${formatCount(n)} ${text}`);
  return reasons.length > 0 ? `${formatCount(disabled + no_email + unverified)} üye atlanacak: ${reasons.join(", ")}` : null;
}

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
  const members = membersLeftOut(count.group_skipped);
  return {
    ...(members ? { members } : {}),
    count: count.not_sent === 0 && count.unknown.length === 0 ? "Yok" : `${formatCount(count.not_sent)} kişi`,
    reasons: reasons.length > 0 ? reasons.join(", ") : null,
  };
}
