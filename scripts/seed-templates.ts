/**
 * Puts the templates in emails/ into a SkyNotify instance, addressed by key.
 *
 * Seeding is an upsert: a template that was archived comes back, and nothing
 * is deleted — a key that is no longer in emails/ is left alone, because
 * archiving something a live service still calls is how mail silently stops.
 * Each template goes with its .tsx source as its JSX source, the render of
 * that source, its subject and its contract Required variables.
 *
 * SkyNotify refuses a template an operator changed since the last seed
 * (ADR-0047). The run goes on with the others, lists the refused ones with
 * why and the command that forces each, and exits non-zero. Forcing writes
 * over the operator's change; their versions stay in the template's history.
 * The same holds for a Notification type an operator changed.
 * What the run does is src/lib/template-seed; this is its command line:
 *
 *   --dry-run                       nothing is sent; lists what would be
 *   --force=<key>[,<key>]           writes these even over an operator's change
 *   --force-all                     writes every template so
 *   --only=<key>[,<key>]            writes these templates alone: no other template,
 *                                   no Notification type
 *   --allow-stale                   seeds even from a checkout behind origin/main
 *   --hide-names                    names no operator in the report (public CI logs)
 *
 * Credentials come from the environment and are never printed:
 *
 *   SKYNOTIFY_URL                 http://localhost:3000 (varsayılan)
 *   SKYNOTIFY_TOKEN               hazır bir bearer token, ya da
 *   KEYCLOAK_TOKEN_URL          client-credentials ile alınsın:
 *   KEYCLOAK_CLIENT_ID
 *   KEYCLOAK_CLIENT_SECRET
 *
 * The seed renders from the working tree, so before the first request it
 * refuses a checkout that is behind origin/main in the templates or in what
 * renders them, and warns about one that has diverged from it
 * (src/lib/template-seed/freshness).
 *
 * Needs skynotify:access + skynotify:templates:write, and a skynotify-backend that
 * knows the conflict rule (ticket 09): an older one ignores --force and keeps
 * an operator's subject without a word.
 */
import { execFileSync } from "node:child_process";
import { templates } from "../emails";
import { inboxTypes } from "../emails/inbox-types";
import { SEED_COMMAND, parseSeedArgs, runSeed, templateSources } from "../src/lib/template-seed";
import { checkFreshness, divergedMessage, staleMessage } from "../src/lib/template-seed/freshness";
import { seedToken } from "../src/lib/template-seed/token";

const BASE_URL = (process.env.SKYNOTIFY_URL ?? "http://localhost:3000").replace(/\/+$/, "");

/** Runs git, or null when it fails — a missing remote and a tarball both land here. */
function git(args: string[]): string | null {
  try {
    return execFileSync("git", args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 15_000,
      // A credential prompt would hang the seed instead of failing it.
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
    }).trim();
  } catch {
    return null;
  }
}

async function main(): Promise<number> {
  const templateKeys = templates.map(({ meta }) => meta.key);
  const args = parseSeedArgs(
    process.argv.slice(2),
    [...templateKeys, ...inboxTypes.map(({ key }) => key)],
    templateKeys,
  );
  if (!args.ok) {
    console.error(args.message);
    return 2;
  }

  if (!args.allowStale) {
    const freshness = checkFreshness(git);
    for (const note of freshness.notes) {
      console.log(`${note}\n`);
    }
    if (freshness.state === "stale") {
      console.error(staleMessage(freshness.commits, SEED_COMMAND));
      return 1;
    }
    if (freshness.state === "diverged") {
      console.log(`${divergedMessage(freshness.commits)}\n`);
    }
  }

  const sources = await templateSources(templates);
  const token = args.dryRun ? "" : await seedToken(process.env, fetch);
  return runSeed({
    baseUrl: BASE_URL,
    token,
    templates: sources,
    inboxTypes,
    dryRun: args.dryRun,
    force: args.force,
    only: args.only,
    hideNames: args.hideNames,
    fetch,
    print: (line) => console.log(line),
  });
}

main().then(
  (exitCode) => {
    process.exitCode = exitCode;
  },
  (error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  },
);
