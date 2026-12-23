import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createRsbuild } from '@rsbuild/core';
import { moduleConfig } from '../rsbuild.config.ts';
import { ENTRY, integrityOf, problems } from './check-output.ts';
import { OwnCopyPlugin } from './own-copy.ts';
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

test('the output check passes pinned JavaScript and names everything else', () => {
  const chunk = 'export const list = 1;';
  assert.deepEqual(problems(output('pinned', { [ENTRY]: digestOf(chunk), 'js/a.js': chunk })), []);

  const cases: Array<[string, Record<string, string>, RegExp]> = [
    ['no-entry', { 'js/a.js': chunk }, /remoteEntry\.js is missing/],
    ['unpinned', { [ENTRY]: '', 'js/a.js': chunk }, /does not carry its digest/],
    ['css', { [ENTRY]: '', 'css/a.css': 'body{}' }, /stylesheet reaches the whole panel/],
    ['map', { [ENTRY]: '', 'js/a.js.map': '{}' }, /only JavaScript is served/],
    ['react', { [ENTRY]: 'Symbol.for("react.transitional.element")' }, /React's own code/],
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
