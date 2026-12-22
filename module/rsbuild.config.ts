import { fileURLToPath } from 'node:url';
import { pluginModuleFederation } from '@module-federation/rsbuild-plugin';
import { rspack, type RsbuildConfig } from '@rsbuild/core';
import { pluginReact } from '@rsbuild/plugin-react';
import { OwnCopyPlugin } from './scripts/own-copy.ts';
import { FROM_PANEL, pathOf } from './scripts/panel.ts';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/** What Monaco's own files need (src/monaco.ts). */
const MONACO = [
  { test: /monaco-editor[\\/]esm[\\/]vs[\\/]base[\\/]browser[\\/](?:domStylesheets|ui[\\/]contextview[\\/]contextview)\.js$/, use: here('scripts/monaco-nonce.ts') },
  // Text to src/monaco.ts, which starts them from it. Rsbuild's own rule for `?raw` leaves out node_modules
  { test: /monaco-editor[\\/]min[\\/]vs[\\/]assets[\\/][\w.-]+\.js$/, resourceQuery: /^\?raw$/, type: 'asset/source' },
  // It names a file for each worker, which would be built as a file no digest pins; src/monaco.ts starts them
  { test: /monaco-editor[\\/]esm[\\/]vs[\\/]language[\\/]\w+[\\/]workerManager\.js$/, parser: { worker: false, url: false } },
];

/** Shared with the test panel, which draws the same source without Module Federation in `yarn dev`. */
export const source: RsbuildConfig = {
  // The classic JSX runtime of development is not one the panel shares
  plugins: [pluginReact({ fastRefresh: false, swcReactOptions: { development: false } })],
  resolve: {
    // tsconfig.json sends next/* to the shims' types, which are no code
    aliasStrategy: 'prefer-alias',
    alias: {
      // Monaco from the build itself, which pins it
      '@/lib/template-editor/monaco$': here('src/monaco.ts'),
      // The app's own source: checks.yml and module-ghcr.yml run for all of it
      '@': here('../src'),
      'next/dynamic$': here('src/next-dynamic.tsx'),
      'next/link$': '@skylab-kulubu/panel-modul/next-shim/link',
      'next/navigation$': '@skylab-kulubu/panel-modul/next-shim/navigation',
    },
  },
  // SkyNotify's own files (../src) find their packages here, not in the Next.js app's node_modules
  tools: { rspack: { resolve: { modules: [here('node_modules'), 'node_modules'] }, module: { rules: MONACO } } },
};

/** What the contract asks of a module. */
const EXPOSES: Record<string, string> = { './menu': './src/menu.ts', './app': './src/app.tsx' };

/** The module as the panel loads it. One build serves sandbox and production: nothing in it may name either. */
export function moduleConfig(version: string, { ownCopy = new OwnCopyPlugin(), exposes = EXPOSES } = {}): RsbuildConfig {
  return {
    ...source,
    root: here('.'),
    mode: 'production',
    plugins: [
      ...source.plugins!,
      pluginModuleFederation({
        name: 'skynotify',
        filename: 'remoteEntry.js',
        exposes,
        shared: FROM_PANEL,
        // The panel takes the types from the contract package and the entry from its registry
        dts: false,
        manifest: false,
      }),
    ],
    output: { assetPrefix: pathOf(version), distPath: { js: '', jsAsync: 'js', css: 'css', font: 'font' }, legalComments: 'none' },
    tools: {
      htmlPlugin: false,
      rspack: [
        source.tools!.rspack as object,
        // SkyNotify's files only declare things, so what a screen does not use of them stays out
        { module: { rules: [{ test: /\.tsx?$/, include: here('../src'), sideEffects: false }] } },
        { output: { uniqueName: 'skynotify_panel_modulu', crossOriginLoading: 'anonymous' } },
        (config, { appendPlugins }) => {
          // Rsbuild asks for an entry; the module has none but remoteEntry.js, which Module Federation adds
          config.entry = {};
          appendPlugins([
            ownCopy,
            // Writes every chunk's digest into remoteEntry.js; the panel's registry pins remoteEntry.js itself
            new rspack.SubresourceIntegrityPlugin({ hashFuncNames: ['sha384'], enabled: true }),
          ]);
        },
      ],
    },
  };
}

/** For `yarn dev:panel`: a panel under `next dev` asks a module's own dev server for this version. */
export default {
  ...moduleConfig('sha-0000000'),
  // The page is the panel's: reload it to see a change
  dev: { hmr: false, liveReload: false, assetPrefix: pathOf('sha-0000000') },
  server: { port: 3105, strictPort: true },
} satisfies RsbuildConfig;
