/**
 * What SkyNotify refuses a Template seed's write for, whatever is stored
 * there: the one copy of its rules on this side, so that a text it would
 * refuse fails a test here and not the seed, which stops at the first
 * refusal. An operator's change (409) is not one of them.
 *
 * Read from skynotify-backend; a rule changed there is changed here:
 *
 *  - pkg/validator/validator.go: the Template key and variable name shapes;
 *  - internal/requests/template.go (UpsertTemplateByKey) and
 *    internal/requests/notification.go (PutNotificationType, InboxVariant):
 *    what is required, and the lengths;
 *  - internal/requiredvars/requiredvars.go (CheckParts, CheckBody): the
 *    subject, the plain text and the HTML parse, and the HTML references
 *    every contract Required variable;
 *  - internal/mailer/mailer.go (htmlFuncs, textFuncs): the functions a mail has;
 *  - internal/handlers/variable_labels.go (labelSet): no blank label;
 *  - internal/handlers/notification.go (PutType, checkPushChannel): the
 *    category's shape, and that push needs the inbox;
 *  - internal/handlers/inbox.go (checkInboxVariant, inboxFieldProblem,
 *    validLink) and internal/handlers/notification_type_edit.go
 *    (checkInboxTextActions): the inbox text.
 *
 * Whether a text parses is read action by action (goProblem), not with Go's
 * parser: it finds an unclosed or unbalanced action and a function that is not
 * there, not every mistake Go would.
 */
import { fillSampleValues } from "../mail-render/preview";
import { actionInside, blankLiterals, findActions, isVariableName, referencedVariables, splitKeyword } from "../mail-render/go-template";

const TEMPLATE_KEY = /^[a-z0-9][a-z0-9.-]{1,62}[a-z0-9]$/;
const CATEGORY = /^[a-z0-9][a-z0-9._-]{0,62}[a-z0-9]$/;
const CHANNELS = ["email", "inbox", "push"];
const LANES = ["system", "bulk"];

/** The longest each inbox field may be: as it is written, and rendered. */
const INBOX_MAX = { title: [1000, 200], summary: [4000, 1000], link: [2048, 2048] } as const;

/** The functions an inbox text may call: none that builds text (print, printf, html, ...). */
const INBOX_FUNCTIONS = ["and", "or", "not", "len", "index", "slice", "eq", "ne", "lt", "le", "gt", "ge"];
/** text/template's own, and the mailer's two. */
const MAIL_FUNCTIONS = [...INBOX_FUNCTIONS, "print", "printf", "println", "html", "js", "urlquery", "call", "add1", "safeHTML"];

/** As Go's validator and utf8 count: code points. */
const characters = (text: string) => [...text].length;

const FIELDS_AND_VARIABLES = /\$[\p{L}\p{N}_]*(?:\.[\p{L}_][\p{L}\p{N}_]*)*|(?:\.[\p{L}_][\p{L}\p{N}_]*)+/gu;
const IDENTIFIER = /[\p{L}_][\p{L}\p{N}_]*/gu;
/** A range over a named variable's list: `.Items`, `$.Items`, `$i, $x := .Items`. */
const NAMED_RANGE = /^(?:\$\w+(?:\s*,\s*\$\w+)?\s*:?=\s*)?\$?\w*(?:\.[\p{L}_][\p{L}\p{N}_]*)+$/u;

/** The first thing in a text Go would not parse, or an inbox text may not use; null when there is none. */
function goProblem(text: string, functions: readonly string[], inbox = false): string | null {
  const actions = findActions(text);
  if (text.slice(actions.at(-1)?.end ?? 0).includes("{{")) return "an action is not closed";
  const open: { keyword: string; otherwise: boolean }[] = [];
  for (const { start, end } of actions) {
    const inside = actionInside(text.slice(start, end));
    if (inside === null) continue;
    const blanked = blankLiterals(inside);
    let [keyword, code] = splitKeyword(blanked);
    if (inbox && ["define", "block", "template"].includes(keyword)) return `${keyword} is not allowed`;
    if (keyword === "range" && inbox) {
      if (open.some((frame) => frame.keyword === "range" && !frame.otherwise)) return "a range inside a range is not allowed";
      if (!NAMED_RANGE.test(code.trim())) return "a range over anything but a named variable is not allowed";
    }
    if (keyword === "end") {
      if (!open.pop()) return "an end closes nothing";
      continue;
    }
    if (keyword === "else") {
      const frame = open.at(-1);
      if (!frame) return "an else belongs to nothing";
      frame.otherwise = true;
      if (code.trim() === "") continue;
      [keyword, code] = splitKeyword(code.trim());
      if (keyword !== "if" && keyword !== "with") return `else ${code}`;
    } else if (["if", "range", "with", "define", "block"].includes(keyword)) {
      open.push({ keyword, otherwise: false });
    }
    if (["break", "continue"].includes(keyword)) continue;
    const bare = code.replaceAll('""', " ");
    if (code.trim() === "") return "an action is empty";
    if (/["'`]/.test(bare)) return "a string is not closed";
    if (bare.split("(").length !== bare.split(")").length) return "parentheses do not match";
    for (const [name] of bare.replace(FIELDS_AND_VARIABLES, " ").matchAll(IDENTIFIER)) {
      if (!functions.includes(name) && !["true", "false", "nil"].includes(name)) return `${name} is not allowed`;
    }
  }
  return open.length > 0 ? `${open.at(-1)?.keyword} is not ended` : null;
}

const clubHost = (host: string) =>
  /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/.test(host) && !host.includes("..") && (host === "yildizskylab.com" || host.endsWith(".yildizskylab.com"));

/** Empty, an in-app path, or an https address on the club's domain with its host written out. */
function clubLink(link: string): boolean {
  if (link === "") return true;
  if (link.startsWith("/")) return !link.startsWith("//") && !link.startsWith("/\\");
  return link.startsWith("https://") && clubHost(link.slice("https://".length).split(/[/?#]/, 1)[0]);
}

export interface TemplateWrite {
  name: string;
  subject: string;
  html_content: string;
  plain_text_content: string;
  react_email_content: string;
  contract_required_variables: readonly { name: string; reason?: string }[];
  sensitive_variables?: readonly string[];
  variable_labels: readonly { name: string; label: string; description?: string }[];
}

/** Why `PUT /v1/templates/by-key/{key}` would refuse the body; empty when it would not. */
export function templateRefusals(key: string, body: TemplateWrite): string[] {
  const refusals: string[] = [];
  const refuse = (is: boolean, why: string) => void (is && refusals.push(why));
  refuse(!TEMPLATE_KEY.test(key), "the key's shape");
  for (const field of ["name", "subject", "html_content", "plain_text_content", "react_email_content"] as const) {
    refuse(body[field] === "", `${field} is empty`);
  }
  for (const field of ["subject", "plain_text_content", "html_content"] as const) {
    const problem = goProblem(body[field], MAIL_FUNCTIONS);
    refuse(problem !== null, `${field}: ${problem}`);
  }
  const contract = body.contract_required_variables;
  const sensitive = body.sensitive_variables ?? [];
  const referenced = referencedVariables(body.html_content);
  for (const { name, reason = "" } of contract) {
    refuse(!referenced.includes(name), `html_content does not reference the Required variable ${name}`);
    refuse(characters(reason) > 300, `the reason of ${name} is too long`);
  }
  for (const { name, label, description = "" } of body.variable_labels) {
    refuse(label.trim() === "" || characters(label) > 80 || characters(description) > 300, `the label of ${name}`);
  }
  for (const name of [...contract.map((variable) => variable.name), ...sensitive, ...body.variable_labels.map((variable) => variable.name)]) {
    refuse(!isVariableName(name), `the variable name ${name}`);
  }
  refuse(contract.length > 50 || sensitive.length > 50 || body.variable_labels.length > 100, "too many variables");
  return refusals;
}

export interface TypeWrite {
  category: string | null;
  default_channels: readonly string[];
  lane: string;
  inbox?: { title: string; summary: string; link: string };
  sample_variables: Record<string, unknown>;
}

/**
 * Why `PUT /v1/notification_types/{key}` would refuse the body, and why its
 * inbox text would leave a person without the item, rendered with the type's
 * own sample; empty when neither.
 */
export function typeRefusals(key: string, body: TypeWrite): string[] {
  const refusals: string[] = [];
  const refuse = (is: boolean, why: string) => void (is && refusals.push(why));
  const { category, default_channels: channels, inbox, sample_variables: sample } = body;
  refuse(!TEMPLATE_KEY.test(key), "the key's shape");
  refuse(category !== null && !CATEGORY.test(category), "the category's shape");
  refuse(channels.length === 0 || new Set(channels).size !== channels.length || channels.some((channel) => !CHANNELS.includes(channel)), "the channels");
  refuse(!LANES.includes(body.lane), "the lane");
  refuse(channels.includes("push") && !channels.includes("inbox"), "push goes with the inbox channel");
  refuse(channels.includes("inbox") !== (inbox !== undefined), "an inbox text goes with the inbox channel, and only with it");
  if (!inbox) return refusals;

  refuse(inbox.title === "", "inbox.title is empty");
  refuse(!clubLink(inbox.link), "inbox.link leaves the club's domain");
  for (const field of ["title", "summary", "link"] as const) {
    const [written, rendered] = INBOX_MAX[field];
    refuse(characters(inbox[field]) > written, `inbox.${field} is too long`);
    const problem = goProblem(inbox[field], INBOX_FUNCTIONS, true);
    refuse(problem !== null, `inbox.${field}: ${problem}`);
    if (problem !== null) continue;
    const unknown = referencedVariables(inbox[field]).filter((name) => !(name in sample));
    refuse(unknown.length > 0, `inbox.${field} reads ${unknown.join(", ")}, which the sample does not have`);
    const shown = fillSampleValues(inbox[field], sample, { as: "text" }).trim();
    refuse(characters(shown) > rendered, `inbox.${field} renders too long`);
    refuse(field === "title" && shown === "", "inbox.title renders empty");
    refuse(field === "link" && (!clubLink(shown) || [...shown].some((character) => character <= " " || character === "\x7f" || character === "\\")), "inbox.link does not render as a link");
  }
  return refusals;
}
