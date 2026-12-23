/**
 * The panel's colours come from skylcn's tokens alone: a token follows the
 * theme, a raw colour does not, and in the dark theme it is the one that
 * goes unreadable. This test finds raw colours in the panel's own code: an
 * arbitrary colour class (`bg-[#fff]`, `text-[rgb(…)]`), a class of
 * Tailwind's own palette (`text-red-500`, `bg-white`) and a colour literal
 * in an inline style.
 *
 * Left out: the mails' own HTML (mail-render, template-seed, the editor's
 * starting document), whose colours are the mail's; the code editor's
 * Monaco themes, which Monaco takes as hex values only; and the preview
 * frame's backdrop, which paints the mail's own canvas behind it.
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, it } from "node:test";

const SRC = join(import.meta.dirname, "..");

const SKIPPED = [/^lib\/mail-render\//, /^lib\/template-seed\//, /^lib\/template-editor\/editor-state\.ts$/, /\/editor\/CodeEditor\.tsx$/];

/** A raw colour the panel draws with on purpose, by file: the mail's own canvas behind the preview frame, and its cards behind an image. */
const ALLOWED: Readonly<Record<string, readonly string[]>> = {
  "components/mail-preview/MailPreview.tsx": ["bg-[#08070b]", "bg-[#ffffff]"],
  "components/visual-editor/image-surfaces.ts": ['background: "#ffffff', 'background: "#0a0a0a'],
};

const PALETTE =
  "red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone";
const UTILITY = "text|bg|border|border-[trblxy]|ring|ring-offset|fill|stroke|from|via|to|outline|decoration|divide|placeholder|caret|accent|shadow";
const RAW = [
  // An arbitrary colour value in a class.
  new RegExp(`\\b(?:${UTILITY})-\\[(?:#[0-9a-fA-F]{3,8}|(?:rgb|rgba|hsl|hsla|oklch|oklab|lab|lch|color)\\()[^\\]]*\\]`, "g"),
  // Tailwind's own palette, black and white.
  new RegExp(`(?<![\\w-])(?:[a-z0-9:-]+:)?(?:${UTILITY})-(?:(?:${PALETTE})-\\d{2,3}|black|white)(?:/\\d+)?(?![\\w-])`, "g"),
  // A colour literal in an inline style or a style object.
  /\b(?:color|background|backgroundColor|borderColor|fill|stroke)\s*:\s*['"`](?:#[0-9a-fA-F]{3,8}|(?:rgb|rgba|hsl|hsla|oklch)\()/g,
];

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(join(dir, entry.name)) : /\.tsx?$/.test(entry.name) && !entry.name.endsWith(".test.ts") ? [join(dir, entry.name)] : [],
  );
}

describe("raw colours", () => {
  it("draws with skylcn's tokens only, outside the mails' own HTML", () => {
    const found: string[] = [];
    for (const file of files(SRC)) {
      const path = relative(SRC, file).split("\\").join("/");
      if (SKIPPED.some((pattern) => pattern.test(path))) continue;
      const text = readFileSync(file, "utf8");
      for (const pattern of RAW) {
        for (const match of text.matchAll(pattern)) {
          if (ALLOWED[path]?.includes(match[0])) continue;
          found.push(`${path}: ${match[0]}`);
        }
      }
    }
    assert.deepEqual(found, []);
  });

  it("would catch each kind of raw colour", () => {
    const hits = (text: string) => RAW.flatMap((pattern) => [...text.matchAll(pattern)].map((match) => match[0]));
    assert.deepEqual(hits(`className="bg-[#fff] text-[rgb(0,0,0)] border-red-500 dark:text-white hover:bg-sky-300/40"`), [
      "bg-[#fff]",
      "text-[rgb(0,0,0)]",
      "border-red-500",
      "dark:text-white",
      "hover:bg-sky-300/40",
    ]);
    assert.deepEqual(hits(`style={{ color: '#123456' }}`), ["color: '#123456"]);
    assert.deepEqual(hits(`className="text-foreground bg-card border-border text-skylab-300 text-destructive bg-success/10"`), []);
  });
});
