import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createRsbuild } from '@rsbuild/core';
import postcss from 'postcss';
import { moduleConfig } from '../rsbuild.config.ts';
import { ENTRY, filesUnder, integrityOf, looseSelectors, problems } from './check-output.ts';
import { classesOf, missingClasses } from './missing-classes.ts';
import withNonce from './monaco-nonce.ts';
import { OwnCopyPlugin } from './own-copy.ts';
import { ownStyles, SCOPE } from './own-styles.ts';
import { versionOf } from './panel.ts';

// Inside the module, so that a trial screen finds the module's packages
let dir: string;
before(() => (dir = mkdtempSync(fileURLToPath(new URL('../dist-test-', import.meta.url)))));
after(() => rmSync(dir, { recursive: true, force: true }));

/** Builds a module whose only screen is `source`, with the module's own configuration; what it was refused for. */
async function tryBuild(name: string, source: string): Promise<{ built: boolean; refused: string[] }> {
  writeFileSync(join(dir, `${name}.ts`), source);
  const ownCopy = new OwnCopyPlugin();
  const config = moduleConfig('sha-0000000', { ownCopy, exposes: { './app': join(dir, `${name}.ts`) } });
  config.output = { ...config.output, distPath: { ...(config.output?.distPath as object), root: join(dir, `${name}-dist`) } };
  config.logLevel = 'silent';
  const rsbuild = await createRsbuild({ config });
  const built = await rsbuild.build().then(
    () => true,
    () => false,
  );
  return { built, refused: ownCopy.refused };
}

test('a screen made of what the panel gives builds', async () => {
  const source = "import { useState } from 'react';\nimport Link from 'next/link';\nexport default [useState, Link];";
  assert.deepEqual(await tryBuild('good', source), { built: true, refused: [] });
  assert.deepEqual(problems(join(dir, 'good-dist')), []);
});

test('the module’s stylesheet is pinned to its digest and stays in the module', async () => {
  assert.deepEqual(await tryBuild('styled', "import '../src/styles.css';\nexport default 1;"), { built: true, refused: [] });
  const styled = join(dir, 'styled-dist');
  assert.equal(filesUnder(styled).filter((file) => file.endsWith('.css')).length, 1);
  assert.deepEqual(problems(styled), []);
});

test('a style is kept to the module, and what the panel has already is left out', () => {
  const styles = (css: string) => postcss([ownStyles('/sheet.css')]).process(css, { from: '/sheet.css' }).css.replace(/\s+/g, ' ').trim();
  assert.equal(styles('.a, .b:hover { x: y }'), `${SCOPE} .a, ${SCOPE} .b:hover { x: y }`);
  assert.equal(styles('@media (x) { .a { x: y } }'), `@media (x) { ${SCOPE} .a { x: y } }`);
  // A nested rule goes where its parent does
  assert.equal(styles('.a { &:hover { x: y } }'), `${SCOPE} .a { &:hover { x: y } }`);
  assert.equal(styles('@layer theme { :root, :host { --a: 1 } }'), `@layer theme { ${SCOPE} { --a: 1 } }`);
  assert.equal(styles('@keyframes k { from { x: y } }'), '@keyframes k { from { x: y } }');
  // The page's: its tokens, its base styles, its theme switch
  for (const css of [":root, [data-theme='dark'] { --a: 1 }", '@layer base { * { x: y } }', 'html:has(.a) { x: y }', ':root.t::view-transition-new(root) { x: y }']) {
    assert.equal(styles(css), '', css);
  }
  // What the page says of itself still counts for the module's own
  assert.equal(styles("[data-motion='reduced'] .a path { x: y }"), `[data-motion='reduced'] ${SCOPE} .a path { x: y }`);
  assert.equal(styles("body:has([x], [y]) .a { x: y }"), `body:has([x], [y]) ${SCOPE} .a { x: y }`);
  // Another sheet of the build (the test panel's) is left alone
  assert.equal(postcss([ownStyles('/sheet.css')]).process('.a { x: y }', { from: '/other.css' }).css, '.a { x: y }');
  assert.deepEqual(looseSelectors(`${SCOPE} .a, .b { x: y } @keyframes k { from { x: y } }`), ['.b']);
});

test('Monaco’s styles are kept to the module, but for what it adds to the end of the body', () => {
  const from = '/module/node_modules/monaco-editor/esm/a.css';
  const styles = (css: string) => postcss([ownStyles()]).process(css, { from }).css;
  assert.equal(styles('.monaco-editor .a, .b { x: y }'), `${SCOPE} .monaco-editor .a, ${SCOPE} .b { x: y }`);
  // Its page-wide values are the module's: the panel has no other Monaco
  assert.equal(styles(':root { --vscode-a: 1 }'), `${SCOPE} { --vscode-a: 1 }`);
  assert.equal(styles('.monaco-aria-container { x: y }'), '.monaco-aria-container { x: y }');
  assert.deepEqual(looseSelectors(styles('.monaco-editor, :root, .monaco-aria-container { x: y }')), []);
});

test('a <style> Monaco makes has the page’s nonce, or the build stops', () => {
  assert.match(withNonce("const style = document.createElement('style');"), /style = Object\.assign\(document\.createElement\('style'\), \{ nonce: pageNonce\(\) \?\? '' \}\);$/);
  assert.throws(() => withNonce("const style = make('style');"), /no nonce/);
});

test('a class the screens use and the module’s stylesheet does not have is named', async () => {
  const screen = join(dir, 'screen.tsx');
  writeFileSync(screen, `export default () => <p className="flex w-[137px] sm:hover:top-73.5 not-a-class" />;`);
  assert.deepEqual(classesOf(`${SCOPE} .w-\\[137px\\]{x:y}@media (x){.sm\\:hover\\:top-73\\.5:hover{x:y}}.\\31 0{x:y}`), new Set(['w-[137px]', 'sm:hover:top-73.5', '10']));
  // skylcn-ui's own classes are measured too, and these sheets have none of them
  const missing = async (css: string) => (await missingClasses([screen], css)).filter((name) => /137|73|^flex$|not-a-class/.test(name));
  assert.deepEqual(await missing('.flex{x:y}'), ['sm:hover:top-73.5', 'w-[137px]']);
  assert.deepEqual(await missing('.flex{x:y}.w-\\[137px\\]{x:y}.sm\\:hover\\:top-73\\.5{x:y}'), []);
});

for (const [request, owner] of [
  ['react-dom/client', 'react-dom'],
  ['@skylab-kulubu/skylcn-ui/charts', '@skylab-kulubu/skylcn-ui'],
  ['@skylab-kulubu/panel-modul/shell', '@skylab-kulubu/panel-modul'],
]) {
  test(`the build fails on a second copy: ${request}`, async () => {
    const { built, refused } = await tryBuild(owner.replaceAll('/', '-'), `import * as own from '${request}';\nexport default own;`);
    assert.equal(built, false);
    assert.ok(refused.some((line) => line.startsWith(`${owner} would be bundled`)), refused.join('\n'));
  });
}

function output(name: string, files: Record<string, string>): string {
  const root = join(dir, name);
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), content);
  }
  return root;
}
const digestOf = (code: string) => integrityOf(Buffer.from(code));

test('the output check passes pinned files and names everything else', () => {
  const chunk = [
    'export const list = 1, pictures = "cdn.yildizskylab.com";',
    // As Monaco and Module Federation read their own settings
    'const own = {get env(){return process.env},cwd:()=>process.env.VSCODE_CWD||process.cwd()};',
    'const written = {get env(){return process.env},cwd(){return process.env.VSCODE_CWD||process.cwd()}};',
    'const debug = "u">typeof process&&process.env&&process.env.FEDERATION_DEBUG;',
  ].join('');
  const runtime = 'const settings = "u">typeof process&&process.env?process.env:{};';
  // The render sandbox runs without an origin, with React's code of its own; a font runs nothing
  const unpinned = { 'render-sandbox/worker.js': 'Symbol.for("react.transitional.element")', 'font/codicon.0a1b2c3d.ttf': '' };
  assert.deepEqual(problems(output('pinned', { [ENTRY]: runtime + digestOf(chunk), 'js/a.js': chunk, ...unpinned })), []);

  const cases: Array<[string, Record<string, string>, RegExp]> = [
    ['no-entry', { 'js/a.js': chunk }, /remoteEntry\.js is missing/],
    ['unpinned', { [ENTRY]: '', 'js/a.js': chunk }, /does not carry its digest/],
    ['css', { [ENTRY]: digestOf('body{}'), 'css/a.css': 'body{}' }, /reaches the whole panel \(body\)/],
    ['map', { [ENTRY]: '', 'js/a.js.map': '{}' }, /only JavaScript, stylesheets and mail-frame\.html are served/],
    ['frame', { [ENTRY]: '', 'mail-frame.html': '<meta content="script-src \'unsafe-inline\'"><script>1</script>' }, /must allow 'sha256-/],
    ['react', { [ENTRY]: 'Symbol.for("react.transitional.element")' }, /React's own code/],
    ['setting', { [ENTRY]: 'fetch(process.env.NEXT_PUBLIC_API_URL)' }, /reads process\.env\.NEXT_PUBLIC_API_URL/],
    ['setting-by-name', { [ENTRY]: 'const read=e=>process.env[e]?.trim()' }, /reads process\.env\[e\]/],
    ['settings', { [ENTRY]: 'const url=(e=process.env)=>e.API_URL' }, /reads process\.env,/],
    ['settings-asked-first', { [ENTRY]: digestOf(runtime), 'js/a.js': runtime }, /^js\/a\.js: reads process\.env,/],
    ['settings-twice', { [ENTRY]: runtime + runtime }, /reads process\.env,/],
    ['settings-as-env', { [ENTRY]: 'const own={get env(){return process.env}}' }, /reads process\.env,/],
    ['host', { [ENTRY]: 'fetch("https://sandbox-api.yildizskylab.com/v1")' }, /names sandbox-api\.yildizskylab\.com/],
  ];
  for (const [name, files, expected] of cases) {
    const found = problems(output(name, files));
    assert.equal(found.length, 1, name);
    assert.match(found[0], expected);
  }
});

test('the version is the commit’s, never a guess', () => {
  assert.equal(versionOf('1a2b3c4d'.repeat(5)), 'sha-1a2b3c4');
  assert.throws(() => versionOf(''));
  assert.throws(() => versionOf('1a2b3c4'));
});
