/**
 * "Test postası": the mail of a send not made yet, sent to up to five
 * addresses to look at in a real mailbox (skynotify-backend
 * docs/test-postasi.md). It is no send: it is on no list and in no count.
 *
 * It goes to an endpoint of its own, `POST /mail_tasks/test`, and this file
 * knows no other: whatever the answer, a test is never sent as the send. A
 * mail with fields left out goes too, and is told what it lacks.
 */
import type { ApiClient } from "../api/client";
import { apiErrorMessage, asApiError } from "../api/errors";
import { isPlausibleEmail } from "../mailing-lists";
import { unanswered } from "../send-schedule";
import { formatCount } from "../sends";
import { variableLabel, type VariableLabel } from "../variable-labels";
import { parsePeople, type PersonRow } from "./audience";
import { carriedPurpose, type PurposeFields } from "./purpose";
import { missingPart, type SendPlan } from "./send";

/** How many addresses one test goes to (`requests.SendTestMail`). */
export const TEST_ADDRESS_LIMIT = 5;

/** The mail to test: the send's template, values and purpose, and whom it reads as. */
export type TestMail = {
  template_id: string;
  body_variables: Record<string, string>;
  /** Nothing is sent to them. Without one the mail reads as its sender's own. */
  sample_recipient?: { full_name: string; email: string };
} & Partial<PurposeFields>;

/** `handlers.TestMail`: `recipients` in the request's order, without the addresses. */
export type TestMailAnswer = Readonly<{
  queued: number;
  /** How many tests the sender has left this hour. */
  remaining: number;
  recipients: readonly Readonly<{ queued: boolean; skip_reason: string | null }>[];
  /** The variables the mail lacks, by name; absent from a backend before it. */
  missing?: readonly string[];
}>;

/** The mail a send would be, to its first person when it names people; null for Teams, whose purpose is the server's. */
export function testMail(plan: SendPlan): TestMail | null {
  if (plan.kind === "team") return null;
  if (plan.kind !== "people") {
    const { template_id, body_variables } = plan.request;
    return { template_id, body_variables, ...carriedPurpose(plan.request) };
  }
  const [first] = plan.requests;
  return {
    template_id: first.template_id,
    body_variables: first.body_variables,
    sample_recipient: { full_name: first.recipient_full_name, email: first.recipient_email },
    ...carriedPurpose(first),
  };
}

/** The addresses written, one a line or split by commas; or what is wrong with them. */
export function testAddresses(text: string): { ok: true; addresses: string[] } | { ok: false; problem: string } {
  const addresses = parsePeople(text).map(({ email }: PersonRow) => email);
  if (addresses.length === 0) return { ok: false, problem: "En az bir adres yaz." };
  if (addresses.length > TEST_ADDRESS_LIMIT) return { ok: false, problem: `En çok ${TEST_ADDRESS_LIMIT} adres yazılır.` };
  const wrong = addresses.filter((address) => !isPlausibleEmail(address));
  return wrong.length > 0 ? { ok: false, problem: `Geçerli bir adres değil: ${wrong.join(", ")}` } : { ok: true, addresses };
}

export function sendTestMail(api: ApiClient, mail: TestMail, recipients: readonly string[]): Promise<TestMailAnswer> {
  return api.post<TestMailAnswer>("/mail_tasks/test", { ...mail, recipients });
}

/** The fields the mail goes without, in words: those left empty, and those the server names besides. */
export function blankFields(
  { body_variables }: Pick<TestMail, "body_variables">,
  missing: readonly string[] = [],
  labels?: readonly VariableLabel[] | null,
): string[] {
  const empty = Object.keys(body_variables).filter((name) => body_variables[name].trim() === "");
  return [...new Set([...empty, ...missing])].map((name) => variableLabel(name, labels));
}

const SKIPPED: ReadonlyMap<string, string> = new Map([
  ["duplicate", "iki kez yazılmış"],
  ["reserved_domain", "örnek adres"],
  ["suppressed", "engellenen adres"],
  ["unsubscribed", "abonelikten çıkmış"],
  ["opted_out", "almak istemiyor"],
  ["inactive", "hesabı etkin değil"],
  ["ambiguous", "birden çok hesabın adresi"],
  ["no_consent", "tanıtım izni yok"],
]);

/** What became of each address, by its place in the request. */
export function testOutcomes(addresses: readonly string[], { recipients }: TestMailAnswer): { address: string; text: string }[] {
  return addresses.map((address, index) => {
    const outcome = recipients[index];
    if (outcome?.queued) return { address, text: "sıraya alındı" };
    const why = SKIPPED.get(outcome?.skip_reason ?? "");
    return { address, text: why ? `gönderilmedi, ${why}` : "gönderilmedi" };
  });
}

export const testsLeft = (remaining: number) => `Bu saat ${formatCount(remaining)} test hakkın kaldı.`;

/**
 * Why a test failed, in a sentence. A 404 or 405 is a server that sends no
 * tests, unless the template is gone (send.ts missingPart asks).
 */
export async function testFailure(api: ApiClient, error: unknown, templateId: string): Promise<string> {
  const refusal = asApiError(error);
  if (refusal.status === 404 || refusal.status === 405) {
    return (await missingPart(api, { templateId, list: null })) ?? "Test postası şu an kullanılamıyor.";
  }
  // core did not say whom it may go to: nothing went.
  if (refusal.code === "mail_task.preference_unavailable") return refusal.message;
  const cause = unanswered(refusal);
  if (cause) return `${cause} Test gitmiş olabilir.`;
  if (refusal.code === "validation.error") return "Adreslerden biri geçerli değil.";
  const detail = refusal.code === "mail_test.content_invalid" && typeof refusal.params?.error === "string" ? ` (${refusal.params.error})` : "";
  return `${apiErrorMessage(refusal)}${detail}`;
}
