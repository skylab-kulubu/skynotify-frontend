import { fileURLToPath } from 'node:url';
import { defineConfig } from '@rsbuild/core';
import { source } from '../../rsbuild.config.ts';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/**
 * A page that stands in for the panel. Built, it loads the module's build the way the panel does;
 * under `yarn dev` it draws the module's source, with hot reload.
 */
export default defineConfig({
  ...source,
  root: here('.'),
  source: { entry: { index: './main.tsx' } },
  html: { title: 'Notify modülü' },
  output: { distPath: { root: here('../../dist-test') }, cleanDistPath: true },
  // Every page of the module is this one document
  server: { port: 3101, strictPort: true, historyApiFallback: true },
});
