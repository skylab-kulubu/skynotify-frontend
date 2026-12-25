/**
 * The nonce of this page's content policy, for a library that adds a <style>
 * of its own: the admin panel's policy keeps out a style without it. The
 * browser hides the attribute's value; the element's property still has it.
 * Undefined where no script carries one.
 */
export function pageNonce(): string | undefined {
  if (typeof document === "undefined") return undefined;
  return [...document.querySelectorAll<HTMLScriptElement>("script[nonce]")].find((script) => script.nonce)?.nonce;
}
