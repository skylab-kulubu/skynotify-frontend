// What the panel is to this module: where it serves the files and what it hands over at run time.

/** The module's name in core's app catalogue, and so in its address. */
export const MODULE_ID = 'notify';

/** Everything the panel gives. It is never bundled: a second React breaks hooks, a second skylcn-ui or contract loses its context. */
const onlyCopy = { singleton: true, import: false, requiredVersion: false } as const;

export const FROM_PANEL = {
  react: onlyCopy,
  'react/jsx-runtime': onlyCopy,
  'react-dom': onlyCopy,
  '@skylab-kulubu/skylcn-ui': onlyCopy,
  // The panel may carry two majors for a while; the range picks the one this module is built for.
  '@skylab-kulubu/panel-modul': { singleton: false, import: false, requiredVersion: '^1.0.0' },
} as const;

/** `sha-1a2b3c4`, the build's name in its path and its image tag, from the commit it is built of. */
export function versionOf(commit: string): string {
  if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error(`MODULE_COMMIT is not a full commit SHA: ${commit || '(empty)'}`);
  return `sha-${commit.slice(0, 7)}`;
}

export const pathOf = (version: string): string => `/_mf/${MODULE_ID}/${version}/`;
