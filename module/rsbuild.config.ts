import { pluginModuleFederation } from '@module-federation/rsbuild-plugin';
import { defineConfig, rspack } from '@rsbuild/core';
import { pluginReact } from '@rsbuild/plugin-react';

// The panel serves the module under its own origin, at a path that never changes for a version
// (ADR 0108): /_mf/<module>/<version>/. Chunks load from there too.
const VERSION = process.env.MODULE_VERSION ?? '0.0.0-deneme';
const PREFIX = `/_mf/notify/${VERSION}/`;

// Everything the panel hands over: never bundled here (import: false), so there is one React.
const fromShell = {
  singleton: true,
  import: false as const,
  requiredVersion: false as const,
};

export default defineConfig({
  plugins: [
    pluginReact(),
    pluginModuleFederation({
      name: 'skynotify',
      filename: 'remoteEntry.js',
      exposes: {
        './menu': './src/menu.tsx',
      },
      shared: {
        react: fromShell,
        'react/jsx-runtime': fromShell,
        'react-dom': fromShell,
        '@skylab-kulubu/skylcn-ui': fromShell,
      },
      dts: false,
      manifest: true,
    }),
  ],
  server: { port: 3101, cors: true },
  output: {
    assetPrefix: PREFIX,
    filenameHash: true,
  },
  performance: { chunkSplit: { strategy: 'all-in-one' } },
  tools: {
    htmlPlugin: false,
    rspack: {
      // A module is not an app: no html page, no entry of its own beyond the container.
      // crossOriginLoading: chunk <script>s get crossorigin, which SRI needs.
      output: { uniqueName: 'skynotify_panel_module', crossOriginLoading: 'anonymous' },
      // Each chunk's digest is written into the container, and the container's own loader puts it
      // on the chunk's <script> (ADR 0108 karar 7); the panel pins the container's digest.
      plugins: [new rspack.SubresourceIntegrityPlugin({ hashFuncNames: ['sha384'], enabled: true, htmlPlugin: false as unknown as string })],
    },
  },
  source: { entry: { index: './src/bootstrap.ts' } },
});
