import { fileURLToPath } from 'node:url';
import type { AtRule, Plugin, Rule } from 'postcss';

/**
 * Where the module's styles reach: its own pages (src/app.tsx) and what opens at the end of the body
 * over them (skylcn-ui's dialogs, menus, tooltips). `:where` adds no weight: a rule weighs what it did.
 */
export const SCOPE = ":where([data-panel-modul='notify'],body>[data-base-ui-portal])";

/** What Monaco reads out to a screen reader: the one element it adds to the end of the body and styles by a class. */
export const MONACO_ARIA = '.monaco-aria-container';

/** Monaco's own stylesheets, which are one more part of the build (src/monaco.ts). */
const MONACO = /[\\/]node_modules[\\/]monaco-editor[\\/]/;

/** A selector of Monaco's kept to the module; its page-wide values too. */
const keptOfMonaco = (selector: string): string => (selector === MONACO_ARIA ? selector : selector === ':root' ? SCOPE : `${SCOPE} ${selector}`);

const OURS = fileURLToPath(new URL('../src/styles.css', import.meta.url));

/** A selector that starts at the page itself (tokens, theme, reduced motion), and what it goes on to inside the page. */
const FROM_THE_PAGE = /^((?::root|:host|html|body|\[data-theme|\[data-motion)(?:[^\s>+~()]|\((?:[^()]|\([^()]*\))*\))*)(?:\s+(.+))?$/s;

/** One selector kept to the module; null for a rule of the page itself, which is the panel's to give. */
function kept(selector: string): string | null {
  const [, page, inside] = FROM_THE_PAGE.exec(selector) ?? [];
  if (!page) return `${SCOPE} ${selector}`;
  return inside ? `${page} ${SCOPE} ${inside}` : null;
}

/** The rules a selector is written for: not a keyframe, nor one nested in another rule, which has its place already. */
export const isOwnRule = (rule: Rule): boolean => {
  for (let at = rule.parent; at && at.type !== 'root'; at = at.parent as typeof at) {
    if (at.type === 'rule' || (at as AtRule).name.endsWith('keyframes')) return false;
  }
  return true;
};

const inLayer = (rule: Rule, name: string): boolean => {
  const { parent } = rule;
  return parent?.type === 'atrule' && (parent as AtRule).name === 'layer' && (parent as AtRule).params === name;
};

/**
 * Keeps the module's stylesheet to the module. A stylesheet reaches the whole page, and Tailwind's
 * classes have the panel's names: a `.flex` that comes after the panel's own `max-lg:hidden` would
 * show what the panel hides. The base layer goes: the panel's page has it already. Runs after
 * Tailwind, on src/styles.css and Monaco's (the test panel's sheet is the page's).
 */
export function ownStyles(from = OURS): Plugin {
  return {
    postcssPlugin: 'module-own-styles',
    OnceExit(root) {
      const file = root.source?.input.file ?? '';
      if (MONACO.test(file)) {
        root.walkRules((rule) => {
          if (isOwnRule(rule)) rule.selectors = rule.selectors.map(keptOfMonaco);
        });
        return;
      }
      if (file !== from) return;
      root.walkAtRules('layer', (layer) => {
        if (layer.params === 'base') layer.remove();
      });
      root.walkRules((rule) => {
        if (!isOwnRule(rule)) return;
        // Tailwind's own values (`--spacing`), of which the panel's sheet has only those it uses itself
        const selectors = inLayer(rule, 'theme') ? [SCOPE] : rule.selectors.map(kept).filter((selector) => selector !== null);
        if (selectors.length === 0) rule.remove();
        else rule.selectors = selectors;
      });
      root.walkAtRules((at) => {
        if (at.nodes?.length === 0) at.remove();
      });
    },
  };
}
