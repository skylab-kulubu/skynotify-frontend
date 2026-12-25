/**
 * Who sent a test mail (skynotify-backend `GET /mail_test_sends`): every test
 * of a send (`POST /mail_tasks/test`) and of a News send, newest first, paged
 * with `X-Total-Count`: of which template, to how many addresses and how many
 * of them it went to. The addresses are kept nowhere.
 */
import type { ApiClient, ApiPage } from "./api/client";
import type { Can } from "./access";
import { AUDIT_PAGE_SIZE, type RecordActor } from "./audit-records";
import { pageRange } from "./list-view";

export type TestMailRecord = Readonly<{
  id: number;
  actor: RecordActor;
  kind: "send" | "news";
  template_id: string;
  template_name: string | null;
  /** The version's number in the template's history; null when it is not known. */
  template_version_seq: number | null;
  recipients: number;
  queued: number;
  created_at: string;
}>;

/** Whether the viewer reads who sent a test mail. */
export function readsTestMails(can: Can): boolean {
  return can["test_mail.read"];
}

export function fetchTestMails(api: ApiClient, page: number, signal?: AbortSignal): Promise<ApiPage<TestMailRecord>> {
  return api.getPage<TestMailRecord>("/mail_test_sends", { query: pageRange(page, AUDIT_PAGE_SIZE), signal });
}

/** Under the template's name: which version went, and that it was a News record's test. */
export function testMailNote({ kind, template_version_seq }: Pick<TestMailRecord, "kind" | "template_version_seq">): string {
  return [kind === "news" && "Haber denemesi", template_version_seq !== null && `Sürüm ${template_version_seq}`].filter(Boolean).join(" · ");
}
