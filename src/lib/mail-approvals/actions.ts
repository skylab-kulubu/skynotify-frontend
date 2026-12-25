/**
 * What a viewer can do with a request (ticket 20), as the API allows it
 * (ticket 19): approvers (`skynotify:mails:approve`) decide a pending request,
 * their own too; the submitter answers an edit returned to
 * them, takes a pending request back where the backend has it, and resubmits a
 * rejected, declined or withdrawn one; an expired request is
 * final, and its submitter can start a new one from it. An approved request
 * that waits for its time is cancelled by its submitter or an approver and
 * given another time by an approver; once cancelled, or given up, its
 * submitter resubmits it. The page offers
 * exactly these, so no button leads to a refusal the viewer could have been
 * spared.
 */
import type { Can } from "../access";
import { samePerson } from "../people";
import { approvedSchedule, effectiveState, type ApprovalItem, type ApprovalState } from "./approvals";
import { inboxTextMissing, timePassed } from "./plan";

export type ApprovalAction =
  /** Approve as it stands: it is sent as submitted. */
  | "approve"
  /** Edit the variables, then send the edit or return it to the submitter. */
  | "edit"
  /** Reject, with a reason. */
  | "reject"
  /** The submitter accepts a returned edit: it is sent as edited. */
  | "accept"
  /** The submitter declines a returned edit. */
  | "decline"
  /** The submitter takes a pending request back. */
  | "withdraw"
  /** The submitter edits a rejected, declined or withdrawn request and submits it again. */
  | "resubmit"
  /** The submitter starts a new request from an expired one. */
  | "copy"
  /** An approver gives an approved request that waits another time, or sends it now. */
  | "reschedule"
  /** The submitter or an approver cancels an approved request before its time. */
  | "cancel";

export type ViewerActions = Readonly<{
  /** The state as it stands now (effectiveState). */
  state: ApprovalState;
  actions: readonly ApprovalAction[];
  /** The viewer submitted it. */
  mine: boolean;
  /** The template was published again since: it cannot be sent as submitted. */
  republished: boolean;
}>;

export type ApprovalViewer = Readonly<{ sub: string | null; approver: boolean }>;

/** The signed-in person as the approval screens weigh them: their subject, and whether they approve. */
export function approvalViewer(can: Can, user: Readonly<{ sub?: string | null }>): ApprovalViewer {
  return { sub: user.sub ?? null, approver: can["approval.decide"] };
}

export function viewerActions(
  request: Pick<ApprovalItem, "state" | "revision" | "deadline_at" | "submitter" | "template" | "schedule" | "channels" | "inbox">,
  viewer: ApprovalViewer,
  now: Date = new Date(),
): ViewerActions {
  const state = effectiveState(request, now);
  const mine = samePerson(viewer.sub, request.submitter.sub);
  const republished = request.template.republished;
  const actions: ApprovalAction[] = [];
  // An erased inbox text goes nowhere until an approver writes it again.
  const unwritten = inboxTextMissing(request);
  if (viewer.approver && state === "pending") {
    actions.push(...(republished ? (["reject"] as const) : unwritten ? (["edit", "reject"] as const) : (["approve", "edit", "reject"] as const)));
  }
  const schedule = approvedSchedule(request);
  if (schedule === "scheduled") {
    // Another time does not help one whose template was published again: it is given up at any.
    if (viewer.approver && !republished) actions.push("reschedule");
    if (viewer.approver || mine) actions.push("cancel");
  }
  if (mine) {
    // An acceptance names no time: once the one asked for passed, the submitter declines and submits again.
    if (state === "returned") actions.push(...(republished || unwritten || timePassed(request, now) ? (["decline"] as const) : (["accept", "decline"] as const)));
    else if (schedule === "cancelled" || schedule === "fire_failed") actions.push("resubmit");
    else if (state === "pending" && request.revision !== undefined) actions.push("withdraw");
    else if (state === "rejected" || state === "declined" || state === "withdrawn") actions.push("resubmit");
    else if (state === "expired") actions.push("copy");
  }
  return { state, actions, mine, republished };
}
