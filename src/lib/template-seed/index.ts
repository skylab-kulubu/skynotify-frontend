/**
 * The Template seed: writes the Mail templates in emails/ into SkyNotify by
 * Template key (`PUT /v1/templates/by-key/{key}`).
 *
 * Each template goes with its own .tsx source as the JSX source, and with the
 * render the render module makes of that source — the same text the panel's
 * JSX mode compiles, so the panel opens exactly what was seeded and sends the
 * same mail (jsx.test.ts compares that render with the component's).
 *
 * SkyNotify refuses a template an operator changed since the last seed
 * (ADR-0047) with 409 `template.seed_conflict`, and writes nothing to it. The
 * run goes on with the other templates, then lists the refused ones with the
 * rules that held and the command that forces each, and fails. A forced
 * template is written anyway; the operator's versions stay in its history.
 *
 * A Notification type goes the same way: 409 `notification_type.seed_conflict`
 * when an operator changed its channels or inbox text since the last seed.
 * Forcing a key forces its template and its type.
 *
 * scripts/seed-templates.ts is the command; this module is what it does, with
 * the network and the terminal handed in.
 */
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import type { InboxTypeMeta, TemplateMeta } from "../../../emails/types";
import { VARIABLE_LABELS } from "../../../emails/variable-labels";
import { apiErrorFromResponse } from "../api/errors";
import { renderSource } from "../mail-render";
import { referencedVariables } from "../mail-render/go-template";

const EMAILS_DIR = join(import.meta.dirname, "..", "..", "..", "emails");

/** The Template key a template's file declares in its meta. */
const DECLARED_KEY = /\bkey:\s*"([^"]+)"/;

/** How the seed is run, for the commands the report prints. */
export const SEED_COMMAND = "corepack yarn emails:seed";

/** A template as the repo holds it: its meta and the text of its .tsx file. */
export interface RepoTemplate {
  meta: TemplateMeta;
  source: string;
}

/**
 * Each template with the text of the .tsx file that declares its key — what
 * the seed sends as its JSX source. The folder also holds shared pieces
 * (theme, action-mail) that declare none. Two files declaring one key, or a
 * registered template with no file, is an error: the wrong text would be
 * seeded, or none.
 */
export async function templateSources(
  templates: { meta: TemplateMeta }[],
  dir = EMAILS_DIR,
): Promise<RepoTemplate[]> {
  const files = new Map<string, { file: string; text: string }>();
  for (const file of (await readdir(dir)).filter((name) => name.endsWith(".tsx")).sort()) {
    const text = await readFile(join(dir, file), "utf8");
    const key = DECLARED_KEY.exec(text)?.[1];
    if (key === undefined) {
      continue;
    }
    const other = files.get(key);
    if (other) {
      throw new Error(`key: "${key}" iki dosyada tanımlı: ${other.file} ve ${file}.`);
    }
    files.set(key, { file, text });
  }
  return templates.map(({ meta }) => {
    const found = files.get(meta.key);
    if (!found) {
      throw new Error(`${dir} içinde key: "${meta.key}" tanımlayan bir .tsx yok.`);
    }
    return { meta, source: found.text };
  });
}

/** Which templates a run writes over an operator's change. */
export interface ForceOption {
  all: boolean;
  keys: string[];
}

export interface SeedRun {
  /** The SkyNotify API root, without /v1. */
  baseUrl: string;
  token: string;
  templates: RepoTemplate[];
  /** The Notification types without a template, written after the templates. */
  inboxTypes?: InboxTypeMeta[];
  dryRun: boolean;
  force: ForceOption;
  /**
   * Writes only the templates of these keys: no other template and no
   * Notification type, not even a named template's own. Left out, the run
   * writes everything.
   */
  only?: string[];
  fetch: typeof globalThis.fetch;
  /** Prints one line of the run's report. */
  print: (line: string) => void;
  /**
   * Says "bir operatör" instead of the operator's name: the report of a run in
   * this public repo's Actions logs is public, one in a person's terminal is not.
   */
  hideNames?: boolean;
}

export type SeedArgs =
  | { ok: true; dryRun: boolean; allowStale: boolean; hideNames: boolean; force: ForceOption; only?: string[] }
  | { ok: false; message: string };

/**
 * Reads the command line: --dry-run, --force=<key>[,<key>] (repeatable),
 * --force-all, --only=<key>[,<key>] (repeatable) and --allow-stale (seed from
 * a checkout behind origin/main).
 * keys are the templates and types the run seeds; forcing any other is a mistake, since
 * it would run a seed that forces nothing. templateKeys are the templates among
 * them: --only takes no other, and none that is empty.
 */
export function parseSeedArgs(argv: string[], keys: string[], templateKeys: string[]): SeedArgs {
  let dryRun = false;
  let allowStale = false;
  let hideNames = false;
  let all = false;
  const forced: string[] = [];
  const only: string[] = [];
  for (const arg of argv) {
    if (arg === "--") {
      continue;
    }
    if (arg === "--dry-run") {
      dryRun = true;
    } else if (arg === "--allow-stale") {
      allowStale = true;
    } else if (arg === "--hide-names") {
      hideNames = true;
    } else if (arg === "--force-all") {
      all = true;
    } else if (arg === "--force" || arg.startsWith("--force=")) {
      const named = arg.slice("--force=".length).split(",").filter((key) => key !== "");
      if (named.length === 0) {
        return {
          ok: false,
          message: "--force hangi şablonların zorlanacağını söylemeli: --force=<anahtar>[,<anahtar>] ya da --force-all.",
        };
      }
      const unknown = named.filter((key) => !keys.includes(key));
      if (unknown.length > 0) {
        return {
          ok: false,
          message: `--force bilinmeyen anahtar: ${unknown.join(", ")}. Seed'in anahtarları emails/CATALOG.md'de.`,
        };
      }
      forced.push(...named.filter((key) => !forced.includes(key)));
    } else if (arg === "--only" || arg.startsWith("--only=")) {
      const named = arg.slice("--only=".length).split(",");
      if (named.includes("")) {
        return {
          ok: false,
          message: "--only yazılacak şablonları boş anahtar bırakmadan söylemeli: --only=<anahtar>[,<anahtar>].",
        };
      }
      const unknown = named.filter((key) => !templateKeys.includes(key));
      if (unknown.length > 0) {
        return {
          ok: false,
          message: `--only bilinmeyen şablon anahtarı: ${unknown.join(", ")}. Şablonların anahtarları emails/CATALOG.md'de.`,
        };
      }
      only.push(...named.filter((key, index) => !only.includes(key) && named.indexOf(key) === index));
    } else {
      return {
        ok: false,
        message: `Bilinmeyen seçenek: ${arg}. Seçenekler: --dry-run, --force=<anahtar>[,<anahtar>], --force-all, --only=<anahtar>[,<anahtar>], --allow-stale, --hide-names.`,
      };
    }
  }
  const outside = only.length > 0 ? forced.filter((key) => !only.includes(key)) : [];
  if (outside.length > 0) {
    return { ok: false, message: `--force, --only'de olmayan bir anahtarı zorlayamaz: ${outside.join(", ")}.` };
  }
  return { ok: true, dryRun, allowStale, hideNames, force: { all, keys: all ? [] : forced }, ...(only.length > 0 && { only }) };
}

/** A version a refusal or a force names: its summary, as skynotify-backend's version routes serve it. */
interface ConflictVersion {
  id: string;
  seq: number;
  subject: string;
  author: { kind: string; name: string | null };
  created_at: string;
  published_at: string | null;
}

/** What a forced seed wrote over (skynotify-backend handlers.SeedOverride). */
interface Override {
  rules: string[];
  published_version: ConflictVersion | null;
  operator_versions: ConflictVersion[];
}

/** The params of 409 template.seed_conflict, as far as the report reads them. */
interface SeedConflict {
  rules: string[];
  published_version: ConflictVersion | null;
  last_seed_version: ConflictVersion | null;
  operator_versions: ConflictVersion[];
  subject: string;
  requested_subject: string;
}

/** What a refusal that names nothing reads as. */
const NO_CONFLICT: SeedConflict = {
  rules: [],
  published_version: null,
  last_seed_version: null,
  operator_versions: [],
  subject: "",
  requested_subject: "",
};

interface Refusal {
  key: string;
  conflict: SeedConflict;
}

/** The params of 409 notification_type.seed_conflict. */
interface TypeConflict {
  changed_by_name: string | null;
  changed_at: string | null;
  fields: string[];
}

interface TypeRefusal {
  key: string;
  conflict: TypeConflict;
}

/** A Notification type's upsert body (skynotify-backend requests.PutNotificationType). */
interface NotificationTypePayload {
  category: string | null;
  required: boolean;
  default_channels: string[];
  lane: string;
  inbox?: { title: string; summary: string; link: string };
  sample_variables: Record<string, unknown>;
}

/** What SkyNotify adds for each recipient; an inbox text cannot read them. */
const RECIPIENT_VARIABLES = ["Email", "FullName", "UnsubscribeUrl"];

/**
 * A Notification type as the repo states it. Its sample, its own or else its
 * template's, is what an operator's
 * inbox text is checked and previewed with; a SkyNotify from before the field
 * ignores it.
 */
const notificationTypePayload = (
  n: NonNullable<TemplateMeta["notification"]>,
  templateSample: Record<string, unknown> = {},
): NotificationTypePayload => ({
  category: n.category,
  required: n.required,
  default_channels: n.defaultChannels,
  lane: n.lane,
  ...(n.inbox !== undefined && { inbox: n.inbox }),
  sample_variables: Object.fromEntries(Object.entries(n.sample ?? templateSample).filter(([name]) => !RECIPIENT_VARIABLES.includes(name))),
});

/** A template's upsert body: what the repo holds, and the module's render of its source. */
interface SeedPayload {
  name: string;
  subject: string;
  html_content: string;
  plain_text_content: string;
  react_email_content: string;
  system: boolean;
  content_sensitive: boolean;
  contract_required_variables: NonNullable<TemplateMeta["requiredVariables"]>;
  sensitive_variables?: string[];
  variable_labels: SeedVariableLabel[];
}

/** A variable's label as the seed writes it (skynotify-backend requests.VariableLabel). */
export interface SeedVariableLabel {
  name: string;
  label: string;
  description?: string;
}

const referenced = (text: string): string[] => {
  try {
    return referencedVariables(text);
  } catch {
    return [];
  }
};

/**
 * The labels of a template's variables from emails/variable-labels.ts: every
 * variable its meta declares, requires or samples, and every one its subject
 * or render references, that the list names. Sorted by name, byte by byte, as
 * SkyNotify keeps them.
 */
export function seedVariableLabels(meta: TemplateMeta, html: string): SeedVariableLabel[] {
  const names = new Set([
    ...meta.variables,
    ...(meta.requiredVariables ?? []).map(({ name }) => name),
    ...Object.keys(meta.sample),
    ...referenced(meta.subject),
    ...referenced(html),
  ]);
  return [...names]
    .filter((name) => Object.prototype.hasOwnProperty.call(VARIABLE_LABELS, name))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .map((name) => {
      const { label, description } = VARIABLE_LABELS[name];
      return description === undefined ? { name, label } : { name, label, description };
    });
}

/** Runs the seed and resolves to the exit code the command should end with. */
export async function runSeed(run: SeedRun): Promise<number> {
  // Every template renders before anything is sent: a broken one stops the
  // run with nothing half-written.
  const { only } = run;
  const inboxTypes = only ? [] : (run.inboxTypes ?? []);
  const templates = only ? run.templates.filter(({ meta }) => only.includes(meta.key)) : run.templates;
  const typeOf = (meta: TemplateMeta) => (only ? undefined : meta.notification);
  const payloads: { meta: TemplateMeta; payload: SeedPayload }[] = [];
  for (const { meta, source } of templates) {
    const rendered = await renderSource({ mode: "jsx", source });
    if (!rendered.ok) {
      run.print(`${meta.key}: ${rendered.message}`);
      run.print("Hiçbir şey gönderilmedi.");
      return 1;
    }
    payloads.push({
      meta,
      payload: {
        name: meta.name,
        subject: meta.subject,
        html_content: rendered.html,
        plain_text_content: rendered.plainText,
        react_email_content: source,
        system: meta.system,
        content_sensitive: meta.contentSensitive,
        // The repo is where the sending service's contract is known, so the
        // seed always sends it: none declared is an empty set, not a set left
        // alone.
        contract_required_variables: meta.requiredVariables ?? [],
        // Unlike the contract, a template that lists none sends nothing:
        // SkyNotify then keeps the list it has, and a SkyNotify from before the
        // field (skynotify-backend #65) never sees it.
        ...(meta.sensitiveVariables !== undefined && { sensitive_variables: meta.sensitiveVariables }),
        // Like the contract, always sent: the repo's labels replace the
        // seed's set on SkyNotify (an operator's label stays over one), and
        // change no version, so no request waiting on approval is
        // republished. A SkyNotify from before the field ignores it.
        variable_labels: seedVariableLabels(meta, rendered.html),
      },
    });
  }

  if (only) {
    run.print(`Yalnız şu şablonlar: ${only.join(", ")}. Başka şablon ve hiçbir bildirim türü yazılmaz.\n`);
  }

  if (run.dryRun) {
    run.print(`[kuru çalışma] ${run.baseUrl} üzerine hiçbir şey yazılmayacak.\n`);
    for (const { meta } of payloads) {
      const marks = [
        meta.system && "[sistem]",
        typeOf(meta) && "[bildirim türü]",
        isForced(run.force, meta.key) && "[zorla]",
      ]
        .filter(Boolean)
        .join(" ");
      run.print(`· ${meta.key.padEnd(34)} ${marks ? `${marks} ` : ""}"${meta.subject}"`);
    }
    for (const { key } of inboxTypes) {
      run.print(`· ${key.padEnd(34)} [bildirim türü]${isForced(run.force, key) ? " [zorla]" : ""} yalnız kutu`);
    }
    return 0;
  }

  const written: string[] = [];
  let types = 0;
  let failed = false;
  const refusals: Refusal[] = [];
  const typeRefusals: TypeRefusal[] = [];
  /** Writes a type and prints how it went; false when the run has to stop. */
  const seedType = async (key: string, payload: NotificationTypePayload): Promise<boolean> => {
    const outcome = await upsertNotificationType(run, key, payload, isForced(run.force, key));
    if (outcome.kind === "failed") {
      failed = true;
      run.print(`✗ ${key.padEnd(34)} bildirim türü yazılamadı: ${outcome.reason}`);
      return false;
    }
    if (outcome.kind === "refused") {
      typeRefusals.push({ key, conflict: outcome.conflict });
      run.print(`✗ ${key.padEnd(34)} bildirim türü reddedildi: son seed'den sonra bir operatör değiştirmiş`);
      return true;
    }
    types += 1;
    run.print(`✓ ${key.padEnd(34)} bildirim türü`);
    return true;
  };
  for (const [index, { meta, payload }] of payloads.entries()) {
    const forced = isForced(run.force, meta.key);
    const outcome = await upsert(run, meta.key, payload, forced);
    if (outcome.kind === "written") {
      written.push(meta.key);
      run.print(`✓ ${meta.key.padEnd(34)} ${outcome.id}${forced ? `  (${forceNote(outcome.overrode, run.hideNames ?? false)})` : ""}`);
    } else if (outcome.kind === "refused") {
      refusals.push({ key: meta.key, conflict: outcome.conflict });
      run.print(`✗ ${meta.key.padEnd(34)} reddedildi: son seed'den sonra bir operatör değiştirmiş`);
    }
    // The Notification type is written whether or not the template was
    // refused: a refused template still exists, with the operator's text.
    const notification = typeOf(meta);
    if (outcome.kind !== "failed" && notification) {
      if (await seedType(meta.key, notificationTypePayload(notification, meta.sample))) {
        continue;
      }
      const untried = [...payloads.slice(index + 1).map(({ meta }) => meta.key), ...inboxTypes.map(({ key }) => key)];
      if (untried.length > 0) {
        run.print(`Seed durdu; denenmeyenler: ${untried.join(", ")}`);
      }
      break;
    }
    if (outcome.kind === "failed") {
      // Anything else — a token that expired, a server that fails — would
      // fail the rest the same way.
      failed = true;
      run.print(`✗ ${meta.key.padEnd(34)} yazılamadı: ${outcome.reason}`);
      const untried = [...payloads.slice(index + 1).map(({ meta }) => meta.key), ...inboxTypes.map(({ key }) => key)];
      if (untried.length > 0) {
        run.print(`Seed durdu; denenmeyenler: ${untried.join(", ")}`);
      }
      break;
    }
  }

  for (const [index, { key, notification }] of (failed ? [] : inboxTypes).entries()) {
    if (await seedType(key, notificationTypePayload(notification))) {
      continue;
    }
    const untried = inboxTypes.slice(index + 1).map(({ key }) => key);
    if (untried.length > 0) {
      run.print(`Seed durdu; denenmeyenler: ${untried.join(", ")}`);
    }
    break;
  }

  run.print(`\n${written.length} şablon${types > 0 ? ` ve ${types} bildirim türü` : ""} ${run.baseUrl} üzerine yazıldı.`);
  if (only) {
    run.print(`Yazılan anahtarlar: ${written.join(", ") || "yok"}`);
  }
  // The commands a refusal names keep the run's --only: without it they would
  // seed everything.
  reportRefusals(run.print, refusals, run.hideNames ?? false, only);
  reportTypeRefusals(run.print, typeRefusals, run.hideNames ?? false);
  run.print(
    "\nRepoda olmayan anahtarlar silinmedi — canlı bir servisin çağırdığı şablonu arşivlemek postayı sessizce durdurur.",
  );
  return failed || refusals.length > 0 || typeRefusals.length > 0 ? 1 : 0;
}

const isForced = (force: ForceOption, key: string) => force.all || force.keys.includes(key);

type Outcome =
  | { kind: "written"; id: string; overrode: Override | null }
  | { kind: "refused"; conflict: SeedConflict }
  | { kind: "failed"; reason: string };

async function upsert(run: SeedRun, key: string, payload: SeedPayload, forced: boolean): Promise<Outcome> {
  const url = `${run.baseUrl}/v1/templates/by-key/${encodeURIComponent(key)}${forced ? "?force=true" : ""}`;
  let response: Response;
  try {
    response = await run.fetch(url, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${run.token}` },
      body: JSON.stringify(payload),
    });
  } catch (error) {
    const cause = error instanceof Error ? error.message : String(error);
    return { kind: "failed", reason: `sunucuya ulaşılamadı (${cause})` };
  }
  if (response.ok) {
    let saved: { id?: unknown; overrode?: Override };
    try {
      saved = (await response.json()) as typeof saved;
    } catch {
      saved = {};
    }
    if (typeof saved.id !== "string") {
      return { kind: "failed", reason: `sunucudan okunamayan bir yanıt geldi (HTTP ${response.status})` };
    }
    return { kind: "written", id: saved.id, overrode: saved.overrode ?? null };
  }
  const error = apiErrorFromResponse(response.status, await response.text());
  if (response.status === 409 && error.code === "template.seed_conflict") {
    return { kind: "refused", conflict: { ...NO_CONFLICT, ...(error.params as Partial<SeedConflict> | undefined) } };
  }
  return { kind: "failed", reason: `HTTP ${response.status} ${error.code} — ${error.message}` };
}

type TypeOutcome = { kind: "written" } | { kind: "refused"; conflict: TypeConflict } | { kind: "failed"; reason: string };

async function upsertNotificationType(
  run: SeedRun,
  key: string,
  payload: NotificationTypePayload,
  forced: boolean,
): Promise<TypeOutcome> {
  let response: Response;
  try {
    response = await run.fetch(`${run.baseUrl}/v1/notification_types/${encodeURIComponent(key)}${forced ? "?force=true" : ""}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${run.token}` },
      body: JSON.stringify(payload),
    });
  } catch (error) {
    const cause = error instanceof Error ? error.message : String(error);
    return { kind: "failed", reason: `sunucuya ulaşılamadı (${cause})` };
  }
  if (response.ok) {
    return { kind: "written" };
  }
  const error = apiErrorFromResponse(response.status, await response.text());
  if (response.status === 409 && error.code === "notification_type.seed_conflict") {
    const params = error.params as Partial<TypeConflict> | undefined;
    return {
      kind: "refused",
      conflict: { changed_by_name: params?.changed_by_name ?? null, changed_at: params?.changed_at ?? null, fields: params?.fields ?? [] },
    };
  }
  return { kind: "failed", reason: `HTTP ${response.status} ${error.code} — ${error.message}` };
}

const TYPE_FIELDS: Readonly<Record<string, string>> = {
  default_channels: "kanallar",
  "inbox.title": "kutu başlığı",
  "inbox.summary": "kutu özeti",
  "inbox.link": "kutu bağlantısı",
};

function reportTypeRefusals(print: (line: string) => void, refusals: TypeRefusal[], hideNames: boolean): void {
  if (refusals.length === 0) {
    return;
  }
  print(
    `\n${refusals.length} bildirim türü reddedildi: son seed'den sonra bir operatör değiştirmiş, yalnız örnek değişkenleri yazıldı.`,
  );
  for (const { key, conflict } of refusals) {
    const operator = hideNames ? "bir operatör" : (conflict.changed_by_name ?? "adı bilinmiyor");
    const fields = conflict.fields.map((field) => TYPE_FIELDS[field] ?? field).join(", ");
    print(`\n  ${key}`);
    print(`    ${operator}, ${dayOf(conflict.changed_at)}${fields ? `; repodan farklı: ${fields}` : ""}`);
    print(`    Zorlamak için: ${SEED_COMMAND} --force=${key}`);
  }
  print("\nZorlamak aynı anahtarlı şablonu da zorlar. Operatörün sürümü Notify'da türün geçmişinde kalır, geri getirilebilir.");
}

function reportRefusals(print: (line: string) => void, refusals: Refusal[], hideNames: boolean, only?: string[]): void {
  if (refusals.length === 0) {
    return;
  }
  const command = only ? `${SEED_COMMAND} --only=${only.join(",")}` : SEED_COMMAND;
  print(
    `\n${refusals.length} şablon reddedildi: son seed'den sonra bir operatör değiştirmiş, üzerlerine hiçbir şey yazılmadı.`,
  );
  for (const { key, conflict } of refusals) {
    print(`\n  ${key}`);
    for (const reason of reasons(conflict, hideNames)) {
      print(`    ${reason}`);
    }
    print(`    Zorlamak için: ${command} --force=${key}`);
  }
  const keys = refusals.map(({ key }) => key).join(",");
  print(`\nReddedilenlerin hepsini zorlamak için: ${command} --force=${keys}`);
  print(`${only ? "Seçilenlerin hepsini" : "Her şablonu"} zorlamak için: ${command} --force-all`);
  print(
    "Zorlamak operatörün çalışmasını silmez: sürümleri Notify'da şablonun geçmişinde kalır ve oradan geri getirilebilir.",
  );
  print("Repo, operatörün yayımladığı içeriği aynen tutarsa seed o şablonda çakışmadan geçer.");
  // A seed that forces nothing (the SkyNotify rename window's) leaves these
  // with the operator's text and the footer they had: someone has to say so.
  print(`\nAtlanan şablonlar: ${refusals.map(({ key }) => key).join(", ")}`);
  print(
    "Bunlar reponun bu hâlini, alt bilgi dahil, almadı; operatöre bildir: şablonu panelde elle güncellesin ya da tek tek zorlasın.",
  );
}

const who = (version: ConflictVersion, hideNames: boolean) =>
  hideNames ? "bir operatör" : (version.author.name ?? "adı bilinmiyor");

const DAY = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", timeZone: "Europe/Istanbul" });

// A report must not be more fragile than what it reports on: a missing or
// malformed timestamp says so instead of throwing (and losing the list of
// refused templates) or printing 1 January 1970 for a null.
function dayOf(value: string | null | undefined): string {
  const at = value ? new Date(value) : null;
  return at && !Number.isNaN(at.getTime()) ? DAY.format(at) : "tarih yok";
}

/**
 * What a forced seed says it wrote over: each operator version by number,
 * state, author and day, and an operator's subject — or that it overrode
 * nothing, when the template was the last seed's all along.
 */
function forceNote(overrode: Override | null, hideNames: boolean): string {
  if (!overrode) {
    return "zorlandı, ezilen yok";
  }
  const versions = new Map<string, ConflictVersion>();
  const published = overrode.published_version;
  if (published && published.author.kind === "operator") {
    versions.set(published.id, published);
  }
  for (const version of overrode.operator_versions) {
    versions.set(version.id, version);
  }
  const replaced = [...versions.values()]
    .sort((a, b) => a.seq - b.seq)
    .map((version) => {
      const state = version.published_at === null ? "taslak" : "yayımlanmış sürüm";
      const day = dayOf(version.published_at ?? version.created_at);
      return `#${version.seq} ${state}, ${who(version, hideNames)}, ${day}`;
    });
  if (overrode.rules.includes("operator_subject") && published) {
    replaced.push(`operatörün konusu "${published.subject}"`);
  }
  if (replaced.length === 0) {
    replaced.push(overrode.rules.join(", "));
  }
  return `zorlandı: ${replaced.join("; ")} — geçmişte duruyor, geri getirilebilir`;
}

const numbered = (version: ConflictVersion, hideNames: boolean) =>
  `#${version.seq} ${version.published_at === null ? "taslak" : "yayımlı"} (${who(version, hideNames)})`;

/** Each rule that held, in words, with the versions involved. */
function reasons(conflict: SeedConflict, hideNames: boolean): string[] {
  const lastSeed = conflict.last_seed_version;
  return conflict.rules.map((rule) => {
    switch (rule) {
      case "published_by_operator": {
        const since = lastSeed ? `son seed #${lastSeed.seq}` : "bu şablonu hiçbir seed yazmamış";
        const published = conflict.published_version;
        return published
          ? `Gönderilen sürüm #${published.seq} bir operatörün (${who(published, hideNames)}); ${since}.`
          : `Gönderilen sürüm son seed'in değil; ${since}.`;
      }
      case "newer_operator_version":
        return `Son seed'den sonra operatör sürümleri var: ${conflict.operator_versions.map((version) => numbered(version, hideNames)).join(", ")}.`;
      case "operator_subject":
        return `Konu operatörün: şu an "${conflict.subject}", repo "${conflict.requested_subject}" istiyor.`;
      default:
        return `Kural: ${rule}.`;
    }
  });
}
