/**
 * The variable fields a send asks for, built from the Mail template it sends
 * (ticket 16). Only the published version is ever sent, so they come from
 * the template row — its subject and HTML are the published copy — and its
 * Required variables:
 *
 *  - a Required variable's field is required and says why, with the
 *    contract's reason when the sending service's contract holds it: a mail
 *    without it cannot do its job, so an empty one keeps the send from going;
 *  - any other field may go empty, as the old form let it (CONTEXT.md:
 *    not every variable a sender supplies is required). An empty one the
 *    subject uses, an address that does not look like one and an empty
 *    announcement are warned about, not refused;
 *  - a variable the body takes as markup (`{{safeHTML .X}}`, free.basic's
 *    BodyHtml) is written in the Visual editor and sent as its render
 *    (free-body.ts); one named like a link (…Url, …Link, …Href) is an address;
 *  - what the mailer fills per recipient, Email, FullName and the
 *    unsubscribe link of a duyuru mail (the footer's UnsubscribeUrl), is not
 *    asked for.
 *
 * Every field goes out, an empty one as "", so a subject never prints Go's
 * `<no value>` and an `{{if .X}}` sees an empty field as unset.
 */
import { freeBodyFromSource } from "../mail-render/free-body";
import { actionInside, findActions, referencedVariables } from "../mail-render/go-template";
import { SAFE_HTML } from "../mail-render/preview";
import {
  fillRecipientName,
  fillRecipientNameMarkup,
  hasRecipientNameTag,
  markupHasRecipientNameTag,
  recipientName,
} from "../mail-render/recipient-name";
import { linkAddressProblem } from "../mail-render/visual-document";
import type { MailTemplate } from "../templates";
import { variableNaming, type VariableLabel } from "../variable-labels";

export type FieldKind = "text" | "url" | "rich";

export type VariableField = Readonly<{
  name: string;
  /** In words: the template's label, else the repo's, else made from the name (variable-labels.ts). */
  label: string;
  /** A sentence on what goes in it, when its label has one. */
  about: string | null;
  kind: FieldKind;
  /** A Required variable of the template: the send does not go while it is empty. */
  required: boolean;
  /** Why it is required; null when it is not. */
  why: string | null;
  /** The subject uses it: an empty one is warned about. */
  inSubject: boolean;
}>;

/** What a template's fields are built from: the published copy on its row, and its labels when known. */
export type FieldSource = Pick<
  MailTemplate,
  "subject" | "html_content" | "contract_required_variables" | "operator_required_variables" | "variable_labels"
>;

/** Filled in by the mailer for each recipient (internal/mailer, renderAndQueue). */
export const MAILER_PROVIDED: readonly string[] = ["Email", "FullName", "UnsubscribeUrl"];

/** The variables a body takes as markup: `{{safeHTML .X}}`. */
function markupVariables(html: string): Set<string> {
  const found = new Set<string>();
  for (const { start, end } of findActions(html)) {
    const match = SAFE_HTML.exec(actionInside(html.slice(start, end))?.trim() ?? "");
    if (match) found.add(match[1]);
  }
  return found;
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** `names` in the order `text` first uses them. */
function inOrderOfUse(text: string, names: readonly string[]): string[] {
  const placed: string[] = [];
  for (const { start, end } of findActions(text)) {
    const action = text.slice(start, end);
    for (const name of names) {
      if (!placed.includes(name) && new RegExp(`\\.${escapeRegExp(name)}(?![\\p{L}\\p{N}_])`, "u").test(action)) placed.push(name);
    }
  }
  return [...placed, ...names.filter((name) => !placed.includes(name))];
}

const read = (text: string): string[] => {
  try {
    return referencedVariables(text);
  } catch {
    return [];
  }
};

export function variableFields(template: FieldSource): VariableField[] {
  const inSubject = read(template.subject);
  const inBody = read(template.html_content);
  const names = [...new Set([...inOrderOfUse(template.subject, inSubject), ...inOrderOfUse(template.html_content, inBody)])].filter(
    (name) => !MAILER_PROVIDED.includes(name),
  );
  const markup = markupVariables(template.html_content);
  const contract = new Map((template.contract_required_variables ?? []).map(({ name, reason }) => [name, reason]));
  const operator = new Set(template.operator_required_variables ?? []);

  return names.map((name) => {
    const why = contract.has(name)
      ? `Zorunlu: ${contract.get(name) ?? "gönderen servis bekliyor."}`
      : operator.has(name)
        ? "Zorunlu alan."
        : null;
    const kind: FieldKind = markup.has(name) ? "rich" : kindByName(name);
    const { label, description } = variableNaming(name, template.variable_labels);
    return { name, label, about: description, kind, required: why !== null, why, inSubject: inSubject.includes(name) };
  });
}

/** A text field, or an address when its name says it is one (…Url, …Link, …Href). */
const kindByName = (name: string): FieldKind => (/(url|link|href)$/i.test(name) ? "url" : "text");

/**
 * A field for a variable known only by its name — a request's value with no
 * template version to read it from (ticket 20): labelled as the form labels
 * it, never marked required (the API still checks Required variables).
 */
export function namedField(
  name: string,
  kind: FieldKind = kindByName(name),
  labels?: readonly VariableLabel[] | null,
): VariableField {
  const { label, description } = variableNaming(name, labels);
  return { name, label, about: description, kind, required: false, why: null, inSubject: false };
}

/**
 * Whether the mail uses the recipient's name, so a person sent to needs one:
 * the template prints it, or a field the mailer fills it in (the subject's,
 * a markup body) holds its tag (recipient-name.ts).
 */
export function usesRecipientName(
  template: Pick<FieldSource, "subject" | "html_content">,
  filled?: { fields: readonly VariableField[]; values: Readonly<Record<string, string>> },
): boolean {
  if ([template.subject, template.html_content].some((text) => read(text).includes("FullName"))) return true;
  return (filled?.fields ?? []).some((field) => {
    const value = filled!.values[field.name] ?? "";
    return field.kind === "rich" ? markupHasRecipientNameTag(value) : field.inSubject && hasRecipientNameTag(value);
  });
}

/** A field the mailer fills the recipient's name tags in: one the subject prints, or a markup body. */
const takesRecipientName = (field: VariableField) => field.kind === "rich" || field.inSubject;

/**
 * The fields' values as one recipient gets them: the recipient's name filled
 * in the fields the mailer fills it in, as it fills it — a preview's.
 */
export function withRecipientName(
  fields: readonly VariableField[],
  values: Readonly<Record<string, string>>,
  fullName: string,
): Record<string, string> {
  const name = recipientName(fullName);
  const filled: Record<string, string> = { ...values };
  for (const field of fields) {
    const value = values[field.name];
    if (value === undefined || !takesRecipientName(field)) continue;
    filled[field.name] = field.kind === "rich" ? fillRecipientNameMarkup(value, name) : fillRecipientName(value, name);
  }
  return filled;
}

/** What the sender filled in: a text per field, and a markup field's Visual source. */
export type FieldInput = Readonly<{
  values: Readonly<Record<string, string>>;
  /** A markup field's Visual source (the editor's JSON text); none is an empty body. */
  rich: Readonly<Record<string, string>>;
}>;

/** A markup field's body: its render, or what keeps it from going out. */
function richBody(input: FieldInput, name: string) {
  const source = input.rich[name];
  return source === undefined ? ({ ok: true, html: "" } as const) : freeBodyFromSource(source);
}

/**
 * What keeps the send from going, by field; empty when it may go: an empty
 * Required variable, or a body the server would not keep.
 */
export function fieldProblems(fields: readonly VariableField[], input: FieldInput): Record<string, string> {
  const problems: Record<string, string> = {};
  for (const field of fields) {
    if (field.kind === "rich") {
      const body = richBody(input, field.name);
      if (!body.ok) problems[field.name] = `${field.label} gönderilemez: ${body.problems.join("; ")}`;
      else if (field.required && body.html === "") problems[field.name] = `${field.label} boş bırakılamaz.`;
    } else if (field.required && (input.values[field.name] ?? "").trim() === "") {
      problems[field.name] = `${field.label} boş bırakılamaz.`;
    }
  }
  return problems;
}

/**
 * What may be a slip but goes if the sender wants it, by field: an empty
 * field the subject uses, an address that does not look like one, and an
 * empty field `expected` names (a free announcement's body).
 */
export function fieldWarnings(
  fields: readonly VariableField[],
  input: FieldInput,
  { expected = [] }: { expected?: readonly string[] } = {},
): Record<string, string> {
  const warnings: Record<string, string> = {};
  const values = fieldValues(fields, input);
  for (const field of fields) {
    const value = values[field.name];
    if (value === "") {
      // An empty Required variable is a problem (fieldProblems), not a warning.
      if (field.required) continue;
      if (field.inSubject) warnings[field.name] = "Konuda geçiyor: boş giderse konu eksik görünür.";
      else if (expected.includes(field.name)) warnings[field.name] = `${field.label} boş: duyuru metinsiz gider.`;
      continue;
    }
    const address = field.kind === "url" ? linkAddressProblem(value) : null;
    if (address) warnings[field.name] = `Bir adres gibi görünmüyor: ${address}.`;
  }
  return warnings;
}

/**
 * What each field would carry now, whether or not the send may go: a text
 * trimmed, a markup field as its render, or "" while it cannot render. The
 * preview shows this.
 */
export function fieldValues(fields: readonly VariableField[], input: FieldInput): Record<string, string> {
  const values: Record<string, string> = {};
  for (const field of fields) {
    const body = field.kind === "rich" ? richBody(input, field.name) : null;
    values[field.name] = body ? (body.ok ? body.html : "") : (input.values[field.name] ?? "").trim();
  }
  return values;
}

/** The send's `body_variables`: every field, trimmed, a markup field as its render; or what is wrong. */
export function bodyVariables(
  fields: readonly VariableField[],
  input: FieldInput,
): { ok: true; variables: Record<string, string> } | { ok: false; problems: Record<string, string> } {
  const problems = fieldProblems(fields, input);
  return Object.keys(problems).length > 0 ? { ok: false, problems } : { ok: true, variables: fieldValues(fields, input) };
}
