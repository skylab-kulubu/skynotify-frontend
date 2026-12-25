/**
 * "Düzenle" on a scheduled send: the form as it opened, what the viewer
 * changed in it, and the same form once someone else changed the send
 * meanwhile. Only what differs from the form as it opened is a change.
 */
import { approvalFields, editedVariables, inputFromVariables, type EditResult } from "./mail-approvals/edit";
import type { FieldInput, FieldSource, VariableField } from "./send-form/fields";
import { scheduleInput, type ScheduleInput } from "./send-schedule";
import { sendVariables, type Send } from "./sends";

type Edited = Pick<Send, "body_variables" | "content_sensitive" | "schedule" | "template_key" | "source">;

/** A News send's values are the record's: the API takes no other for them. */
const editable = (send: Edited) => (send.source ? null : sendVariables(send));

export type OpenedEdit = Readonly<{
  /** The values the send had; null when they cannot be read: then only the time changes. */
  variables: Readonly<Record<string, unknown>> | null;
  fields: readonly VariableField[];
  when: ScheduleInput;
  input: FieldInput;
  /** The fields the Visual editor could not read back exactly. */
  inexact: readonly string[];
}>;

export type EditDraft = Readonly<{ when: ScheduleInput; input: FieldInput }>;

export function openEdit(send: Edited, source: FieldSource | null): OpenedEdit {
  const variables = editable(send);
  const fields = variables ? approvalFields(source, variables, send.template_key) : [];
  return { variables, fields, when: scheduleInput(send.schedule?.scheduled_at ?? ""), ...inputFromVariables(fields, variables) };
}

/** What the change is called: a News send's text is its record's, so only its time changes. */
export const editLabel = (send: Pick<Send, "source">) => (send.source ? "Saatini değiştir" : "Düzenle");

/** Why only the time can be changed; null when the values can be too. */
export function timeOnlyNote(send: Edited): string | null {
  if (send.source) return "Bu gönderimin metni haberden gelir; burada yalnız gidiş zamanı değişir.";
  if (sendVariables(send)) return null;
  return send.content_sensitive
    ? "Bu gönderimin içeriği gizli tutuluyor; yalnız gidiş zamanı değişir."
    : "Gönderimin değişkenleri okunamıyor; yalnız gidiş zamanı değişir.";
}

export const timeMoved = (opened: Pick<EditDraft, "when">, { when }: Pick<EditDraft, "when">) => when.day !== opened.when.day || when.time !== opened.when.time;

/** The values as the change sends them, whole: the API wants every one the template uses, an empty one too. */
export function draftVariables({ fields, variables, input: initial }: OpenedEdit, { input }: EditDraft): EditResult {
  const edit = editedVariables(fields, variables, initial, input);
  return edit.ok ? { ...edit, variables: { ...Object.fromEntries(fields.map(({ name }) => [name, ""])), ...edit.variables } } : edit;
}

/**
 * The form on the send as someone else left it: what the viewer wrote stays,
 * the rest is theirs. `clashes`: what both changed, by its label, where the
 * viewer's would go over theirs.
 */
export function rebaseEdit(opened: OpenedEdit, draft: EditDraft, now: OpenedEdit): { draft: EditDraft; clashes: string[] } {
  const holds = ({ input }: Pick<EditDraft, "input">, { name, kind }: VariableField) => (kind === "rich" ? input.rich[name] : input.values[name]) ?? "";
  const written = opened.fields.filter((field) => holds(draft, field) !== holds(opened, field));
  const values = { ...now.input.values };
  const rich = { ...now.input.rich };
  for (const field of written) (field.kind === "rich" ? rich : values)[field.name] = holds(draft, field);
  const moved = timeMoved(opened, draft);
  const kept: EditDraft = { when: moved ? draft.when : now.when, input: { values, rich } };
  return {
    draft: kept,
    clashes: [
      ...(moved && timeMoved(opened, now) && timeMoved(now, kept) ? ["Gidiş zamanı"] : []),
      ...written.filter((field) => holds(now, field) !== holds(opened, field) && holds(now, field) !== holds(kept, field)).map((field) => field.label),
    ],
  };
}

/** Whether the form differs from the send it is on. */
export function hasChanges(opened: OpenedEdit, draft: EditDraft): boolean {
  const edit = draftVariables(opened, draft);
  return timeMoved(opened, draft) || !edit.ok || edit.changed.length > 0;
}
