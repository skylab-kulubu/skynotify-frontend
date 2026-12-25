import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { parse } from 'postcss';
import { isOwnRule, MONACO_ARIA, SCOPE } from './own-styles.ts';

export const ENTRY = 'remoteEntry.js';
export const LICENSES = 'LICENSES.txt';
/** module/public: the one page the module serves. */
const MAIL_FRAME = 'mail-frame.html';
/**
 * The page a template is rendered in and its scripts, built for SkyNotify's own site
 * (scripts/build-editor-assets.ts at the root). It has React's code of its own and no digest: it runs
 * in a frame without an origin, where it reaches nothing of the panel.
 */
export const RENDER_SANDBOX = 'render-sandbox/';
/** Monaco's icons. A font runs nothing. */
const FONT = /^font\/[\w.-]+\.ttf$/;

/** Strings only React's own code has. */
const REACT = /react\.transitional\.element|__(?:CLIENT_INTERNALS|DOM_INTERNALS)_DO_NOT_USE/;
/** Addresses the club's products have in one environment only: the panel tells them (`ctx.productUrl`, `ctx.bff`). */
const ENVIRONMENT = /[\w-]+\.(?:yildizskylab\.com|skyl\.app)/g;
/** Where a mail's pictures are, whichever environment it is written in (src/lib/mail-render/visual-document.ts). */
const MAIL_PICTURES = 'cdn.yildizskylab.com';
/**
 * A setting of a server's or of Next.js's build, neither of which the module has: the page that reads
 * one breaks.
 */
const SETTING = /process\??\.env\b(?:\??\.\w+|(?:\?\.)?\[[^\]]*\])?/;

/**
 * The settings Monaco and Module Federation have of their own, as they read them: only where a server's
 * process is, or asking first whether there are any. FEDERATION_RUNTIME hands on all of them, so it
 * passes once, in the entry, where Module Federation's runtime is.
 */
const OWN_SETTINGS = /get env\(\)\{return process\.env\},cwd(?:\(\)\{return |:\(\)=>)process\.env\.VSCODE_CWD\b|(?:process\.env&&)?process\.env\.FEDERATION_\w+/g;
const FEDERATION_RUNTIME = 'process.env?process.env:{}';

export const integrityOf = (bytes: Uint8Array): string => `sha384-${createHash('sha384').update(bytes).digest('base64')}`;

export const filesUnder = (dir: string): string[] =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)))
    .sort();

const plain = (selector: string) => selector.replace(/["'\s]/g, '');

/** The selectors of a stylesheet that reach past the module. */
export function looseSelectors(css: string): string[] {
  const loose: string[] = [];
  parse(css).walkRules((rule) => {
    if (isOwnRule(rule)) loose.push(...rule.selectors.filter((selector) => selector !== MONACO_ARIA && !plain(selector).includes(plain(SCOPE))));
  });
  return loose;
}

/** A page without its script's digest in its policy would run nothing, one with a looser policy a mail's own scripts. */
function framePolicy(html: string): string | null {
  const [, script] = /<script>([\s\S]*?)<\/script>/.exec(html) ?? [];
  const allowed = /script-src ([^;"]*)/.exec(html)?.[1];
  const digest = script === undefined ? '' : createHash('sha256').update(script).digest('base64');
  return allowed === `'sha256-${digest}'` ? null : `its policy must allow 'sha256-${digest}' and no other script; it allows ${allowed}`;
}

/** Everything that keeps the built files in `dir` from being served as a module; empty when they may be. */
export function problems(dir: string): string[] {
  const files = filesUnder(dir);
  if (!files.includes(ENTRY)) return [`${ENTRY} is missing`];
  const entry = readFileSync(join(dir, ENTRY), 'utf8');
  const found: string[] = [];
  for (const file of files) {
    if (file === LICENSES || file.startsWith(RENDER_SANDBOX) || FONT.test(file)) continue;
    if (file === MAIL_FRAME) {
      const problem = framePolicy(readFileSync(join(dir, file), 'utf8'));
      if (problem) found.push(`${file}: ${problem}`);
      continue;
    }
    if (!/\.(?:js|css)$/.test(file)) {
      found.push(`${file}: only JavaScript, stylesheets and ${MAIL_FRAME} are served`);
      continue;
    }
    const bytes = readFileSync(join(dir, file));
    const code = bytes.toString('utf8');
    const loose = file.endsWith('.css') ? looseSelectors(code) : [];
    if (loose.length > 0) found.push(`${file}: reaches the whole panel (${loose.slice(0, 3).join(', ')}); scripts/own-styles.ts keeps styles to the module`);
    if (REACT.test(code)) found.push(`${file}: React's own code is in it; the panel gives React`);
    const host = code.match(ENVIRONMENT)?.find((name) => name !== MAIL_PICTURES);
    if (host) found.push(`${file}: names ${host}; one build serves sandbox and production`);
    const own = (file === ENTRY ? code.replace(FEDERATION_RUNTIME, '') : code).replace(OWN_SETTINGS, '');
    const setting = SETTING.exec(own);
    if (setting) {
      const around = own.slice(Math.max(0, setting.index - 60), setting.index + 90);
      found.push(`${file}: reads ${setting[0]}, which no browser has: …${around}…`);
    }
    if (file !== ENTRY && !entry.includes(integrityOf(bytes))) found.push(`${file}: ${ENTRY} does not carry its digest`);
  }
  return found;
}
