import { fileURLToPath } from 'node:url';

const PAGE_NONCE = fileURLToPath(new URL('../../src/lib/page-nonce.ts', import.meta.url));
const MADE = "document.createElement('style')";

/**
 * A loader for the files in which Monaco makes a <style> (rsbuild.config.ts). The panel's policy
 * keeps out a style without the page's nonce, and Monaco takes none.
 */
export default function withNonce(code: string): string {
  if (!code.includes(MADE)) throw new Error(`Monaco no longer makes its styles with ${MADE}: they would have no nonce`);
  return `import { pageNonce } from ${JSON.stringify(PAGE_NONCE)};\n${code.replaceAll(MADE, `Object.assign(${MADE}, { nonce: pageNonce() ?? '' })`)}`;
}
