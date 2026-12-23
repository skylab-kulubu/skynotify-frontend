/**
 * Monaco for the code editor in the module, in place of src/lib/template-editor/monaco.ts. On
 * SkyNotify's own site Monaco's loader fetches its files one by one; no digest would pin those here.
 * So the editor is part of the build, with the two languages of a source and the two an HTML
 * source has inside it.
 */
import { loader } from '@monaco-editor/react';
import 'monaco-editor/esm/vs/basic-languages/css/css.contribution.js';
import 'monaco-editor/esm/vs/basic-languages/html/html.contribution.js';
import 'monaco-editor/esm/vs/basic-languages/javascript/javascript.contribution.js';
import 'monaco-editor/esm/vs/basic-languages/typescript/typescript.contribution.js';
import * as monaco from 'monaco-editor/esm/vs/editor/editor.api.js';
import 'monaco-editor/esm/vs/editor/edcore.main.js';
import 'monaco-editor/esm/vs/language/html/monaco.contribution.js';
import * as typescript from 'monaco-editor/esm/vs/language/typescript/monaco.contribution.js';

/**
 * Monaco's own builds of its workers, each one script. They come as text in files of the module's
 * own, loaded when first needed: a worker has no digest to be checked by, those files have.
 */
const WORKERS = {
  editor: () => import('monaco-editor/min/vs/assets/editor.worker-Be8ye1pW.js?raw'),
  html: () => import('monaco-editor/min/vs/assets/html.worker-B51mlPHg.js?raw'),
  typescript: () => import('monaco-editor/min/vs/assets/ts.worker-CMbG-7ft.js?raw'),
};
type WorkerKind = keyof typeof WORKERS;

const urls: Partial<Record<WorkerKind, Promise<string>>> = {};

async function startWorker(_: string, label: string): Promise<Worker> {
  const kind = label === 'html' || label === 'typescript' ? label : 'editor';
  const url = (urls[kind] ??= WORKERS[kind]().then(({ default: code }) => URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))));
  // One that did not come is asked for again the next time
  url.catch(() => delete urls[kind]);
  return new Worker(await url, { name: label });
}

export function prepareMonaco(): void {
  // `monaco` is on the page as Monaco's own loader leaves it on the site: the browser tests write into the editor by it
  Object.assign(globalThis, { MonacoEnvironment: { getWorker: startWorker }, monaco });
  loader.config({ monaco: { ...monaco, typescript } as typeof monaco });
}
