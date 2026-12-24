// Builds the module and refuses to leave files the panel should not load:
//   dist/public/_mf/notify/<version>/  what the image serves
//   dist/modul.json                    the line core's module registry takes
// MODULE_COMMIT names the commit; without it, the one that is checked out.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { createRsbuild } from '@rsbuild/core';
import { moduleConfig } from '../rsbuild.config.ts';
import { ENTRY, filesUnder, integrityOf, LICENSES, problems, RENDER_SANDBOX } from './check-output.ts';
import { missingClasses } from './missing-classes.ts';
import { OwnCopyPlugin } from './own-copy.ts';
import { MODULE_ID, pathOf, versionOf } from './panel.ts';

const commit = process.env.MODULE_COMMIT || execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const version = versionOf(commit);
const dist = fileURLToPath(new URL('../dist', import.meta.url));
const served = join(dist, 'public', pathOf(version));
// Built with the site's packages, which are not the module's: a template is rendered alike in both places
const sandbox = fileURLToPath(new URL(`../../public/${RENDER_SANDBOX}`, import.meta.url));
if (!existsSync(sandbox)) throw new Error('There is no public/render-sandbox: run `yarn install` and `yarn editor:assets` in the repository’s root first');
rmSync(dist, { recursive: true, force: true });

const ownCopy = new OwnCopyPlugin();
const config = moduleConfig(version, { ownCopy });
config.output = { ...config.output, distPath: { ...(config.output?.distPath as object), root: served } };
const rsbuild = await createRsbuild({ config });
await (await rsbuild.build()).close();
cpSync(sandbox, join(served, RENDER_SANDBOX), { recursive: true });

const found = problems(served);
const styles = filesUnder(served).filter((file) => file.endsWith('.css'));
const missing = await missingClasses(ownCopy.sources, styles.map((file) => readFileSync(join(served, file), 'utf8')).join('\n'));
if (missing.length > 0) found.push(`the module's stylesheet has no rule for ${missing.join(' ')}: src/styles.css scans no folder with them`);
if (found.length > 0) {
  console.error(`The build is refused:\n${found.map((line) => `  ${line}`).join('\n')}`);
  process.exit(1);
}

// What the stylesheet is made of comes by @import, which the bundler does not see
for (const name of ['tailwindcss', 'tw-animate-css']) ownCopy.packages.set(name, join(import.meta.dirname, '../node_modules', name));
writeFileSync(join(served, LICENSES), licenses(ownCopy.packages));
const integrity = integrityOf(readFileSync(join(served, ENTRY)));
const line = { id: MODULE_ID, version, entry: `${pathOf(version)}${ENTRY}`, integrity };
writeFileSync(join(dist, 'modul.json'), `${JSON.stringify(line)}\n`);

for (const file of filesUnder(served)) {
  const bytes = readFileSync(join(served, file));
  console.log(`${file}  ${bytes.length} B, gzip ${gzipSync(bytes).length} B`);
}
console.log(JSON.stringify(line));

/** The licence of every package that is in the output, as its author wrote it. */
function licenses(packages: ReadonlyMap<string, string>): string {
  return [...packages]
    .sort(([a], [b]) => a.localeCompare(b))
    .filter(([name]) => !name.startsWith('@skylab-kulubu/'))
    .map(([name, dir]) => {
      const { version: installed, license } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
      const files = readdirSync(dir).filter((entry) => /^(?:licen[cs]e|thirdpartynotices)/i.test(entry));
      if (files.length === 0) throw new Error(`${name} is in the output and has no licence file`);
      return `${name} ${installed} (${license})\n\n${files.map((file) => readFileSync(join(dir, file), 'utf8').trim()).join('\n\n')}\n`;
    })
    .join(`\n${'-'.repeat(80)}\n\n`);
}
