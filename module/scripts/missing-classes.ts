import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/postcss';
import postcss, { parse } from 'postcss';

/** Beside src/styles.css, so that Tailwind finds the same packages; no such file is written. */
const MEASURE = fileURLToPath(new URL('../src/measure.css', import.meta.url));

/** The classes a stylesheet has a rule for, as a `class` attribute names them. */
export function classesOf(css: string): Set<string> {
  const classes = new Set<string>();
  parse(css).walkRules(({ selector }) => {
    // An attribute's value (`[stroke-width='1.5']`) is no class
    for (const [, name] of selector.replace(/(?<!\\)\[[^\]]*\]/g, '').matchAll(/\.((?:\\[0-9a-f]{1,6}\s?|\\.|[\w-]|[^\x00-\x7f])+)/gi)) {
      classes.add(name.replace(/\\([0-9a-f]{1,6})\s?|\\(.)/gi, (_, code, char) => (code ? String.fromCodePoint(parseInt(code, 16)) : char)));
    }
  });
  return classes;
}

/**
 * The Tailwind classes the built files name and `css`, the module's own stylesheet, has no rule for.
 * What they name is measured from the files themselves, not from the folders src/styles.css lists: a
 * screen from another folder, or a rule lost on the way to the module, would be drawn without its
 * style, and the panel has only the classes it uses itself.
 */
export async function missingClasses(sources: Iterable<string>, css: string): Promise<string[]> {
  const scanned = [...sources].map((file) => `@source ${JSON.stringify(file)};`).join('\n');
  const measured = `@import 'tailwindcss' source(none);\n@import '@skylab-kulubu/skylcn-ui/theme.css';\n${scanned}`;
  const { css: needed } = await postcss([tailwindcss({ optimize: false })]).process(measured, { from: MEASURE });
  const present = classesOf(css);
  return [...classesOf(needed)].filter((name) => !present.has(name)).sort();
}
