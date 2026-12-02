/**
 * The name a person reads for a template variable. The API serves a
 * template's labels (`variable_labels`: an operator's over the repo's, the
 * Template seed's); a variable it does not label takes the repo's list
 * (emails/variable-labels.ts), which also covers a template not seeded since
 * labels came; anything else is read from its name ("EventUrl" →
 * "Event url"). The technical name never has to be shown to say what a field
 * is.
 */
import { VARIABLE_LABELS } from "../../emails/variable-labels";

/** A template's label of a variable, as the API serves it. */
export type VariableLabel = Readonly<{
  name: string;
  label: string;
  description: string | null;
  /** seed: the repo's; operator: written in the panel, over the repo's. */
  source: "seed" | "operator";
}>;

/** What a variable is called, and a sentence on it when there is one. */
export type VariableNaming = Readonly<{
  label: string;
  description: string | null;
  /** Where the label came from: the template's own, the repo's list, or the name. */
  from: "template" | "repo" | "name";
}>;

/**
 * A variable's name as words: split where a lower-case letter or digit meets
 * a capital, before the last capital of a run of capitals that starts a
 * word, and at underscores; the first word capitalised, the rest lower-case
 * unless all capitals ("VerifyURL" → "Verify URL").
 */
export function labelFromName(name: string): string {
  const words = name
    .replace(/_+/g, " ")
    .replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, "$1 $2")
    .replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, "$1 $2")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return name;
  return words
    .map((word, index) => {
      if (word.length > 1 && word === word.toLocaleUpperCase("tr")) return word;
      const lower = word.toLocaleLowerCase("tr");
      return index === 0 ? lower.charAt(0).toLocaleUpperCase("tr") + lower.slice(1) : lower;
    })
    .join(" ");
}

/** The repo's entry for a name; an own property only, so "constructor" finds none. */
function repoEntry(name: string) {
  return Object.prototype.hasOwnProperty.call(VARIABLE_LABELS, name) ? VARIABLE_LABELS[name] : undefined;
}

/** What `name` is called, from the template's labels, then the repo's list, then the name. */
export function variableNaming(name: string, labels?: readonly VariableLabel[] | null): VariableNaming {
  const own = labels?.find((entry) => entry.name === name);
  if (own) return { label: own.label, description: own.description, from: "template" };
  const repo = repoEntry(name);
  if (repo) return { label: repo.label, description: repo.description ?? null, from: "repo" };
  return { label: labelFromName(name), description: null, from: "name" };
}

/** The label of `name` alone. */
export function variableLabel(name: string, labels?: readonly VariableLabel[] | null): string {
  return variableNaming(name, labels).label;
}
