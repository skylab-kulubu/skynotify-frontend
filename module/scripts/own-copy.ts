import { isAbsolute, relative, sep } from 'node:path';
import type { Rspack } from '@rsbuild/core';
import { FROM_PANEL } from './panel.ts';

const NAME = 'module-own-copy';

/** Packages that may never be in the output: the panel's, the parts of React they bring, and Next.js, which has no server here. */
const REFUSED = new Set([...Object.keys(FROM_PANEL).map(packageName), 'scheduler', 'react-is', 'next', 'next-auth']);

/** The one part of the contract package a module does bundle: it reaches the rest by the package's name. */
const NEXT_SHIM = /[\\/]@skylab-kulubu[\\/]panel-modul[\\/]dist[\\/]next-shim[\\/]/;

function packageName(request: string): string {
  return request.split('/').slice(0, request.startsWith('@') ? 2 : 1).join('/');
}

/** The npm package a file belongs to and its folder; null for the module's own source. */
export function packageOf(file: string): { name: string; dir: string } | null {
  const root = file.lastIndexOf(`node_modules${sep}`);
  if (root === -1) return null;
  const start = root + `node_modules${sep}`.length;
  const name = packageName(file.slice(start).split(sep).join('/'));
  return { name, dir: file.slice(0, start) + name.split('/').join(sep) };
}

/**
 * Fails the build when it would carry its own copy of something the panel gives. `import: false`
 * alone does not see to it: an address the panel does not share (`react-dom/client`,
 * `@skylab-kulubu/skylcn-ui/charts`) is bundled without a word.
 */
export class OwnCopyPlugin {
  /** Every package that is bundled, with its folder, for their licences. */
  readonly packages = new Map<string, string>();
  /** The module's own files in the build: its screens, their parts and what they read. */
  readonly sources = new Set<string>();
  /** What the build was refused for. */
  readonly refused: string[] = [];

  apply(compiler: Rspack.Compiler): void {
    compiler.hooks.compilation.tap(NAME, (compilation) => {
      compilation.hooks.finishModules.tap(NAME, (modules) => {
        for (const module of modules) {
          const file = (module as { resource?: string }).resource?.split('?')[0];
          if (!file) continue;
          const owner = packageOf(file);
          if (!owner) {
            if (isAbsolute(file)) this.sources.add(file);
            continue;
          }
          this.packages.set(owner.name, owner.dir);
          if (!REFUSED.has(owner.name) || NEXT_SHIM.test(file)) continue;
          const by = compilation.moduleGraph.getIssuer(module) as { resource?: string } | null;
          const message =
            `${owner.name} would be bundled (${relative(owner.dir, file)}, for ${by?.resource ? relative(compiler.context, by.resource) : 'an entry'}). ` +
            'It comes from the panel: import it by an address in FROM_PANEL (scripts/panel.ts), or add the address there once the panel shares it.';
          this.refused.push(message);
          compilation.errors.push(new compiler.webpack.WebpackError(message));
        }
      });
    });
  }
}
