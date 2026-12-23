/**
 * Previews only: a stored body, or a subject, with sample values in place of
 * its Go actions, so a template is judged the way a recipient reads it. The
 * result is shown and never saved or sent.
 *
 * It reads the actions the club's templates use, found by the same scanner
 * the rest of the module uses, and is not the mailer:
 *
 *  - `.X` and `$.X` become the sample value, HTML-escaped as html/template
 *    would, or «its label» when there is none (variable-labels.ts: the
 *    template's, the repo's, or words made from X); `safeHTML .X` goes in as
 *    markup;
 *  - `if` with a single field, `not` a single field or an `eq` against
 *    literals, or `and` of those (`and .X (eq .X "a")`, the guarded test the
 *    event theme uses), shows the branch the sample values select, `else if`
 *    and `else` included; any other condition shows as true;
 *  - `len .X` prints how many elements a list sample value has, and
 *    `if eq (len .X) 1` asks it; `if le (len .X) 60` and `gt` ask how many
 *    bytes a text has, and `if index . `X`` whether X came and is not empty;
 *  - `printf `%.60s` .X` prints the value cut at so many characters, and
 *    `if ne (printf `%.60s` .X) .X` asks whether that cut it;
 *  - an action holding only a literal prints it (the Visual editor writes
 *    braces an operator typed as {{`{{`}});
 *  - `range`, `with`, `define` and `block` stay as written, with everything
 *    inside them, since their dot is not the sample data;
 *  - comments go, trim markers trim, and any other action stays as written.
 */
import { variableLabel, type VariableLabel } from "../variable-labels";
import { actionInside, findActions, splitKeyword } from "./go-template";

/** Sample values by field name, as a template's `meta.sample` holds them. */
export type SampleValues = Record<string, unknown>;

export interface FillOptions {
  /** "html" escapes values for a body; "text" is for a subject shown as text. */
  as?: "html" | "text";
  /** The template's labels, for a field with no value; without them the repo's list or the name says it. */
  labels?: readonly VariableLabel[] | null;
}

type Frame =
  /** An if: whether its current branch shows, and whether a branch already has. */
  | { kind: "if"; outer: boolean; shown: boolean; decided: boolean }
  /** A block whose inside is copied as written. */
  | { kind: "verbatim"; shown: boolean };

const NAME = String.raw`[\p{L}_][\p{L}\p{N}_]*`;
const ONLY_FIELD = new RegExp(String.raw`^\$?\.(${NAME})$`, "u");
/** An action that prints a field as markup, not escaped (`safeHTML .X`, free.basic's BodyHtml): the field's name in group 1. */
export const SAFE_HTML = new RegExp(String.raw`^safeHTML\s+\$?\.(${NAME})$`, "u");
/** `len .X`: the field's name in group 1. */
const LEN_FIELD = new RegExp(String.raw`^len\s+\$?\.(${NAME})$`, "u");
/** `eq (len .X) 1`: the field in group 1, the number in group 2. */
const EQ_LEN = new RegExp(String.raw`^eq\s+\(len\s+\$?\.(${NAME})\)\s+(\d+)$`, "u");
/** `index . `X``: true for a value that came and is not empty; unlike `.X` it does not fail an inbox text without X. */
const INDEX_FIELD = new RegExp(String.raw`^index\s+\$?\.\s+[\x60"](${NAME})[\x60"]$`, "u");
/** `le (len .X) 60` or `gt`: the comparison in group 1, the field in group 2, the number in group 3. */
const LEN_LIMIT = new RegExp(String.raw`^(le|gt)\s+\(len\s+\$?\.(${NAME})\)\s+(\d+)$`, "u");
/** `printf `%.60s` .X`: the characters kept in group 1, the field in group 2. Go counts characters here, not bytes. */
const CUT = String.raw`printf\s+[\x60"]%\.(\d+)s[\x60"]\s+\$?\.(${NAME})`;
const CUT_FIELD = new RegExp(`^${CUT}$`, "u");
const IS_CUT = new RegExp(String.raw`^ne\s+\(${CUT}\)\s+\$?\.\2$`, "u");
const NOT_FIELD = new RegExp(String.raw`^not\s+\$?\.(${NAME})$`, "u");
const EQ = new RegExp(String.raw`^eq\s+\$?\.(${NAME})\s+([\s\S]+)$`, "u");
/** `and` of a field and one condition in parentheses: the field in group 1, the condition in group 2. */
const AND_GUARDED = new RegExp(String.raw`^and\s+(\$?\.${NAME})\s+\(([^()]+)\)$`, "u");
const LITERAL = /"(?:[^"\\\n]|\\.)*"|`[^`]*`|[+-]?\d+(?:\.\d+)?/gy;

const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** Go's truth: false, 0, nil and empty strings, lists and maps are false. */
function truthy(value: unknown): boolean {
  if (Array.isArray(value)) {
    return value.length > 0;
  }
  if (value !== null && typeof value === "object") {
    return Object.keys(value).length > 0;
  }
  return Boolean(value);
}

/** The literals after `eq .X`, or null when they are not all plain strings or numbers. */
function literals(text: string): string[] | null {
  const found: string[] = [];
  let rest = text.trim();
  while (rest !== "") {
    LITERAL.lastIndex = 0;
    const match = LITERAL.exec(rest);
    if (!match) {
      return null;
    }
    const literal = match[0];
    found.push(literal.startsWith('"') ? (JSON.parse(literal) as string) : literal.startsWith("`") ? literal.slice(1, -1) : literal);
    rest = rest.slice(literal.length).trimStart();
  }
  return found.length > 0 ? found : null;
}

function holds(condition: string, sample: SampleValues): boolean {
  const and = AND_GUARDED.exec(condition);
  if (and) {
    return holds(and[1], sample) && holds(and[2].trim(), sample);
  }
  const field = ONLY_FIELD.exec(condition);
  if (field) {
    return truthy(sample[field[1]]);
  }
  const not = NOT_FIELD.exec(condition);
  if (not) {
    return !truthy(sample[not[1]]);
  }
  const one = EQ_LEN.exec(condition);
  if (one && Array.isArray(sample[one[1]])) {
    return (sample[one[1]] as unknown[]).length === Number(one[2]);
  }
  const given = INDEX_FIELD.exec(condition);
  if (given) {
    return truthy(sample[given[1]]);
  }
  const limit = LEN_LIMIT.exec(condition);
  if (limit && typeof sample[limit[2]] === "string") {
    // Go's len of a string counts bytes.
    const fits = new TextEncoder().encode(sample[limit[2]] as string).length <= Number(limit[3]);
    return limit[1] === "le" ? fits : !fits;
  }
  const cut = IS_CUT.exec(condition);
  if (cut) {
    return [...String(sample[cut[2]] ?? "")].length > Number(cut[1]);
  }
  const eq = EQ.exec(condition);
  const candidates = eq ? literals(eq[2]) : null;
  if (eq && candidates) {
    const value = sample[eq[1]];
    return value !== undefined && value !== null && candidates.includes(String(value));
  }
  return true;
}

/** Said wherever a mail's subject comes out empty. A warning alone: the mail goes, without a subject. */
export const EMPTY_SUBJECT = "Konu boş.";

/** Whether a filled subject came out empty, by the server's rule (`subject_empty`). */
export const isEmptySubject = (subject: string) => subject.trim() === "";

export function fillSampleValues(body: string, sample: SampleValues, { as = "html", labels }: FillOptions = {}): string {
  const frames: Frame[] = [];
  const shown = () => frames.at(-1)?.shown ?? true;
  const verbatim = () => frames.some((frame) => frame.kind === "verbatim");
  const value = (name: string) =>
    sample[name] === undefined || sample[name] === null ? `«${variableLabel(name, labels)}»` : String(sample[name]);

  /** What an action leaves in the preview, and whether its trim markers apply. */
  function evaluate(action: string): { emit: string; trims: boolean } {
    const inside = actionInside(action);
    const [keyword, rest] = inside === null ? ["", ""] : splitKeyword(inside);

    if (verbatim()) {
      const visible = shown();
      if (["if", "range", "with", "define", "block"].includes(keyword)) {
        frames.push({ kind: "verbatim", shown: visible });
      } else if (keyword === "end") {
        frames.pop();
      }
      return { emit: visible ? action : "", trims: false };
    }
    if (inside === null) {
      return { emit: "", trims: true };
    }

    switch (keyword) {
      case "if": {
        const outer = shown();
        const holdsNow = outer && holds(rest, sample);
        frames.push({ kind: "if", outer, shown: holdsNow, decided: holdsNow });
        return { emit: "", trims: true };
      }
      case "else": {
        const frame = frames.at(-1);
        if (frame?.kind === "if") {
          const [branch, condition] = splitKeyword(rest);
          const holdsNow = !frame.decided && frame.outer && (branch === "if" ? holds(condition, sample) : true);
          frame.shown = holdsNow;
          frame.decided ||= holdsNow;
        }
        return { emit: "", trims: true };
      }
      case "end":
        frames.pop();
        return { emit: "", trims: true };
      case "range":
      case "with":
      case "define":
      case "block": {
        const visible = shown();
        frames.push({ kind: "verbatim", shown: visible });
        return { emit: visible ? action : "", trims: false };
      }
    }

    if (!shown()) {
      return { emit: "", trims: true };
    }
    const field = ONLY_FIELD.exec(inside);
    if (field) {
      const text = value(field[1]);
      return { emit: as === "html" ? escapeHtml(text) : text, trims: true };
    }
    const counted = LEN_FIELD.exec(inside);
    if (counted && Array.isArray(sample[counted[1]])) {
      return { emit: String((sample[counted[1]] as unknown[]).length), trims: true };
    }
    const cut = CUT_FIELD.exec(inside);
    if (cut) {
      const text = [...value(cut[2])].slice(0, Number(cut[1])).join("");
      return { emit: as === "html" ? escapeHtml(text) : text, trims: true };
    }
    const printed = literals(inside);
    if (printed?.length === 1) {
      return { emit: as === "html" ? escapeHtml(printed[0]) : printed[0], trims: true };
    }
    const safe = SAFE_HTML.exec(inside);
    if (safe) {
      return { emit: String(sample[safe[1]] ?? ""), trims: true };
    }
    return { emit: action, trims: false };
  }

  let filled = "";
  let copied = 0;
  let trimNext = false;
  for (const { start, end } of findActions(body)) {
    const action = body.slice(start, end);
    let text = body.slice(copied, start);
    const visible = shown();
    const { emit, trims } = evaluate(action);

    if (trimNext) {
      text = text.trimStart();
    }
    if (trims && /^\{\{-\s/.test(action)) {
      text = text.trimEnd();
    }
    filled += (visible ? text : "") + emit;
    trimNext = trims && /\s-\}\}$/.test(action);
    copied = end;
  }
  const tail = body.slice(copied);
  return filled + (shown() ? (trimNext ? tail.trimStart() : tail) : "");
}
