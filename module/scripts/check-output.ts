import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { parse } from 'postcss';
import { isOwnRule, SCOPE } from './own-styles.ts';

export const ENTRY = 'remoteEntry.js';
export const LICENSES = 'LICENSES.txt';

/** Strings only React's own code has. */
const REACT = /react\.transitional\.element|__(?:CLIENT_INTERNALS|DOM_INTERNALS)_DO_NOT_USE/;
/** Addresses the club's products have in one environment only: the panel tells them (`ctx.productUrl`, `ctx.bff`). */
const ENVIRONMENT = /[\w-]+\.(?:yildizskylab\.com|skyl\.app)/;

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
    if (isOwnRule(rule)) loose.push(...rule.selectors.filter((selector) => !plain(selector).includes(plain(SCOPE))));
  });
  return loose;
}

/** Everything that keeps the built files in `dir` from being served as a module; empty when they may be. */
export function problems(dir: string): string[] {
  const files = filesUnder(dir);
  if (!files.includes(ENTRY)) return [`${ENTRY} is missing`];
  const entry = readFileSync(join(dir, ENTRY), 'utf8');
  const found: string[] = [];
  for (const file of files) {
    if (file === LICENSES) continue;
    if (!/\.(?:js|css)$/.test(file)) {
      found.push(`${file}: only JavaScript and stylesheets are served`);
      continue;
    }
    const bytes = readFileSync(join(dir, file));
    const code = bytes.toString('utf8');
    const loose = file.endsWith('.css') ? looseSelectors(code) : [];
    if (loose.length > 0) found.push(`${file}: reaches the whole panel (${loose.slice(0, 3).join(', ')}); scripts/own-styles.ts keeps styles to the module`);
    if (REACT.test(code)) found.push(`${file}: React's own code is in it; the panel gives React`);
    const host = ENVIRONMENT.exec(code)?.[0];
    if (host) found.push(`${file}: names ${host}; one build serves sandbox and production`);
    if (file !== ENTRY && !entry.includes(integrityOf(bytes))) found.push(`${file}: ${ENTRY} does not carry its digest`);
  }
  return found;
}
