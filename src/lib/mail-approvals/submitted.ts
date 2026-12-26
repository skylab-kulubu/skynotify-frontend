/**
 * A submission whose answer was lost may be waiting for an approver already,
 * and `POST /mail_approvals` opens a second one for the same send. So before
 * the form submits again it looks for the one that was lost among the
 * viewer's own requests.
 */
import type { ApiClient } from "../api/client";
import { pageRange } from "../list-view";
import { goesToInbox } from "../send-channels";
import { APPROVAL_PAGE_SIZE, type ApprovalItem } from "./approvals";
import type { ApprovalRequest } from "./edit";

/** A submission not answered, and when it was made. */
export type LostSubmission = Readonly<{ request: ApprovalRequest; at: number }>;

/** How far apart the two clocks may be. */
const SLACK = 10 * 60_000;

const sorted = (values: readonly string[]) => [...values].map((value) => value.toLowerCase()).sort().join();

function sameAudience(item: ApprovalItem, request: ApprovalRequest): boolean {
  if ("team_ids" in request) return sorted(item.team_ids ?? []) === sorted(request.team_ids);
  if ((item.team_ids ?? []).length > 0) return false;
  if ("mail_list_id" in request) return item.audience.kind === "mailing_list" && item.audience.mail_list_id === request.mail_list_id;
  // A Forms source is used once: the server gives the same request back.
  if ("form_source_id" in request) return false;
  return item.audience.kind !== "mailing_list" && sorted(item.recipients.map(({ email }) => email)) === sorted(request.recipients.map(({ email }) => email));
}

function sameDelivery(item: ApprovalItem, request: ApprovalRequest): boolean {
  const { channels, inbox } = "channels" in request ? request : { channels: undefined, inbox: undefined };
  const inboxToo = channels?.includes("inbox") ?? false;
  if (goesToInbox(item) !== inboxToo) return false;
  if (item.channels && item.channels.includes("email") !== (channels?.includes("email") ?? true)) return false;
  if (inboxToo && (item.inbox?.title !== inbox?.title || (item.inbox?.summary ?? "") !== inbox?.summary || (item.inbox?.link ?? "") !== inbox?.link)) return false;
  const at = item.schedule?.scheduled_at ?? null;
  return request.scheduled_at ? at !== null && Date.parse(at) === Date.parse(request.scheduled_at) : at === null;
}

/** Whether a request is what `request` asks for. */
export function sameSubmission(item: ApprovalItem, request: ApprovalRequest): boolean {
  const variables = item.body_variables ?? {};
  const names = new Set([...Object.keys(variables), ...Object.keys(request.body_variables)]);
  return (
    item.template.id === request.template_id &&
    sameAudience(item, request) &&
    sameDelivery(item, request) &&
    [...names].every((name) => (variables[name] ?? "") === (request.body_variables[name] ?? ""))
  );
}

/** The lost submission among the viewer's newest requests: one still undecided, or one made since; null when it never got there. */
export async function findSubmitted(api: ApiClient, { request, at }: LostSubmission): Promise<ApprovalItem | null> {
  const page = await api.getPage<ApprovalItem>("/mail_approvals", { query: { mine: true, ...pageRange(1, APPROVAL_PAGE_SIZE) } });
  return page.items.find((item) => (item.state === "pending" || Date.parse(item.created_at) >= at - SLACK) && sameSubmission(item, request)) ?? null;
}
