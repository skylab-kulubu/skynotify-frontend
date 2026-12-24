/**
 * What the auditor (DK) reads under Özet of what people did: who downloaded a
 * CSV file (csv-download-records.ts) and who sent a test mail
 * (test-mail-records.ts). Each list is newest first, paged with
 * `X-Total-Count`, and has a permission of its own that the roles doing the
 * thing do not give.
 */
export const AUDIT_PAGE_SIZE = 20;

/** Who did it, as their token named them then; Account erasure replaces both. */
export type RecordActor = Readonly<{ sub: string | null; name: string | null }>;

/**
 * Whether a list's section shows: once the API answered, so nothing appears
 * and goes on a backend without the route (404) or for a permission taken
 * away since (403). It stays while another page of it loads (`paged`).
 */
export function showsAuditRecords(
  answer: Readonly<{ status: "loading" } | { status: "error"; code: number } | { status: "success" }>,
  paged: boolean,
): boolean {
  if (answer.status === "loading") return paged;
  return answer.status === "success" || (answer.code !== 403 && answer.code !== 404);
}
