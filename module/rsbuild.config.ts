import { fileURLToPath } from 'node:url';
import { pluginModuleFederation } from '@module-federation/rsbuild-plugin';
import { rspack, type RsbuildConfig, type Rspack } from '@rsbuild/core';
import { pluginReact } from '@rsbuild/plugin-react';
import { OwnCopyPlugin } from './scripts/own-copy.ts';
import { FROM_PANEL, pathOf } from './scripts/panel.ts';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/** Shared with the test panel, which draws the same source without Module Federation in `yarn dev`. */
export const source: RsbuildConfig = {
  // The classic JSX runtime of development is not one the panel shares
  plugins: [pluginReact({ fastRefresh: false, swcReactOptions: { development: false } })],
  resolve: {
    // tsconfig.json sends next/* to the shims' types, which are no code
    aliasStrategy: 'prefer-alias',
    alias: {
      '@': here('../src'),
      'next/link$': '@skylab-kulubu/panel-modul/next-shim/link',
      'next/navigation$': '@skylab-kulubu/panel-modul/next-shim/navigation',
    },
  },
  // SkyNotify's own files (../src) find their packages here, not in the Next.js app's node_modules
  tools: { rspack: { resolve: { modules: [here('node_modules'), 'node_modules'] } } },
};

/** The module as the panel loads it. One build serves sandbox and production: nothing in it may name either. */
export function moduleConfig(version: string, ownCopy = new OwnCopyPlugin()): RsbuildConfig {
  return {
    ...source,
    root: here('.'),
    mode: 'production',
    plugins: [
      ...source.plugins!,
      pluginModuleFederation({
        name: 'skynotify',
        filename: 'remoteEntry.js',
        exposes: { './menu': './src/menu.ts', './app': './src/app.tsx' },
        shared: FROM_PANEL,
        // The panel takes the types from the contract package and the entry from its registry
        dts: false,
        manifest: false,
      }),
    ],
    output: { assetPrefix: pathOf(version), distPath: { js: '', jsAsync: 'js', css: 'css' }, legalComments: 'none' },
    tools: {
      htmlPlugin: false,
      rspack: [
        source.tools!.rspack as object,
        // SkyNotify's files only declare things, so what a screen does not use of them stays out
        { module: { rules: [{ test: /\.tsx?$/, include: here('../src'), sideEffects: false }] } },
        (config: Rspack.Configuration) => {
          // Rsbuild asks for an entry; the module has none but remoteEntry.js, which Module Federation adds
          config.entry = {};
        },
        {
          output: { uniqueName: 'skynotify_panel_modulu', crossOriginLoading: 'anonymous' },
          plugins: [
            ownCopy,
            // Writes every chunk's digest into remoteEntry.js; the panel's registry pins remoteEntry.js itself
            new rspack.SubresourceIntegrityPlugin({ hashFuncNames: ['sha384'], enabled: true }),
          ],
        },
      ],
    },
  };
}
