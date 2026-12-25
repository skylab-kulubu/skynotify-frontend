/**
 * The send form in three steps (Notify yeni gönderim, 2026-12-01; a
 * stepped form): Kime, İçerik, Gözden geçir. Each step holds the sender back
 * only for what is its own: the audience on Kime, the template and its
 * fields on İçerik. The last step reads the send back and sends it, or
 * submits it for approval; anything wrong found there takes the sender to
 * the step that holds it. Nothing here changes what is sent (send.ts).
 */
import type { FormSource } from "../form-mail-source";
import type { ListRow } from "../mailing-lists";
import { formatCount } from "../sends";
import { peopleReady, sentRowIndexes, type PersonRow } from "./audience";
import type { SendProblems } from "./send";
import { teamName, type TeamAudience } from "./teams";

export const SEND_STEPS = [
  { id: "kime", label: "Kime" },
  { id: "icerik", label: "İçerik" },
  { id: "gozden", label: "Gözden geçir" },
] as const;

export type SendStep = 0 | 1 | 2;

export const AUDIENCE_STEP = 0;
export const CONTENT_STEP = 1;
export const REVIEW_STEP = 2;

/** Whether the audience keeps the send from going: no list, no Team, or people who cannot be sent to. */
export function audienceHeld(problems: SendProblems | null): boolean {
  if (!problems) return false;
  return Boolean(problems.list || problems.teams || (problems.people && !peopleReady(problems.people)));
}

/** Whether what is sent keeps it from going: no channel or no inbox text, no template, or a field that cannot go as it is. */
export function contentHeld(problems: SendProblems | null): boolean {
  if (!problems) return false;
  return Boolean(problems.delivery || problems.template || Object.keys(problems.fields).length > 0);
}

/**
 * The first step with something to fix; null when nothing keeps the send
 * from going. `crowded`: more people than a request for approval takes, for
 * a send that can only go for approval (Kime's to fix).
 */
export function stepToFix(problems: SendProblems | null, { crowded = false }: { crowded?: boolean } = {}): SendStep | null {
  if (crowded || audienceHeld(problems)) return AUDIENCE_STEP;
  if (contentHeld(problems)) return CONTENT_STEP;
  return null;
}

/**
 * Where the form opens: on İçerik when the audience came with it — a list's
 * link, a request filled in again, a Forms source — and may be sent to; else
 * on Kime, as for more people than a request for approval takes (`crowded`,
 * a Forms transfer of over 100).
 */
export function openingStep({
  audienceGiven,
  problems,
  crowded = false,
}: {
  audienceGiven: boolean;
  problems: SendProblems | null;
  crowded?: boolean;
}): SendStep {
  return audienceGiven && !crowded && !audienceHeld(problems) ? CONTENT_STEP : AUDIENCE_STEP;
}

/** Who the send goes to, in a line: a name, and how many when known. */
export type AudienceLine = Readonly<{ name: string; count: string | null }>;

const people = (count: number) => `${formatCount(count)} kişi`;

export function audienceLine({
  audience,
  list,
  size,
  rows,
  formSource,
  teams,
}: {
  audience: "list" | "people" | "form" | "team";
  list: Pick<ListRow, "name"> | null;
  /** The list's size: undefined while it is counted, null when it could not be. */
  size: number | null | undefined;
  rows: readonly PersonRow[];
  formSource: Pick<FormSource, "form_title" | "recipient_count"> | null;
  teams: readonly Pick<TeamAudience, "display_name" | "code" | "path" | "recipient_count">[];
}): AudienceLine | null {
  if (audience === "list") {
    if (!list) return null;
    return { name: list.name, count: size === undefined ? "sayılıyor…" : size === null ? null : people(size) };
  }
  if (audience === "form") {
    return formSource ? { name: `“${formSource.form_title}” formunu yanıtlayanlar`, count: people(formSource.recipient_count) } : null;
  }
  if (audience === "team") {
    if (teams.length === 0) return null;
    const counts = teams.map((team) => team.recipient_count);
    const total = counts.every((count): count is number => count !== null) ? counts.reduce((sum, count) => sum + count, 0) : null;
    return { name: teams.map(teamName).join(", "), count: total === null ? null : people(total) };
  }
  const sent = sentRowIndexes(rows).map((index) => rows[index]);
  if (sent.length === 0) return null;
  if (sent.length === 1) {
    const [person] = sent;
    const name = person.name.trim();
    return { name: name || person.email.trim(), count: name ? person.email.trim() : null };
  }
  return { name: "Kişiler", count: people(sent.length) };
}
