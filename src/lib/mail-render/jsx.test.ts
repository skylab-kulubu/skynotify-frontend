/**
 * JSX mode is the panel's code editor. The property that has to hold is the one
 * ADR-0046 kept the in-browser compiler for: a template written in the repo
 * opens in the panel exactly as it is, and the panel sends the same mail the
 * Template seed would have written.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement } from "react";
import { render } from "@react-email/render";
import { templates } from "../../../emails";
import { templateSources } from "../template-seed";
import { renderComponent, renderSource } from ".";

/**
 * react-email's formatted HTML with the content of each element that keeps its
 * whitespace pulled back against its tags, which is all the render module
 * does differently (render.ts keepWhitespace).
 */
const againstTags = (html: string) =>
  html.replace(/(white-space:(?:pre|pre-wrap|pre-line|break-spaces)\b[^"]*"[^>]*>)\s*([^<]*?)\s*(<\/)/g, "$1$2$3");

/**
 * Such an element holding markup of its own (forms.form-copy's answer, with
 * its "Boş bırakıldı" span) is laid out by the formatter across lines, tags
 * included, which againstTags cannot undo. Compared as tags and words, with
 * the whitespace between them gone.
 */
const keepsMarkupInside = (html: string) => /white-space:(?:pre|pre-wrap|pre-line|break-spaces)\b[^"]*"[^>]*>[^<]*<(?!\/)/.test(html);
const tagsAndWords = (html: string) => html.replace(/\s+/g, " ").replace(/\s*([<>])\s*/g, "$1");

// The Template seed sends each template's file as its JSX source, and the
// render of that text as its body (lib/template-seed). Compiled here as the
// panel's JSX mode compiles it, the text must give the mail the component
// gives — what the seed wrote before it sent the source, and what
// emails:render shows. A template with no element that keeps its whitespace
// comes out as react-email's own render, byte for byte.
describe("a template from the repo, compiled from its file as it is", async () => {
  const sources = await templateSources(templates);

  for (const [index, { meta, Component }] of templates.entries()) {
    it(`${meta.key} comes out as the Template seed has always written it`, async () => {
      const result = await renderSource({ mode: "jsx", source: sources[index].source });
      const seeded = await renderComponent(Component);

      assert.equal(result.ok, true, result.ok ? "" : result.message);
      assert.ok(result.ok && seeded.ok);
      assert.equal(result.html, seeded.html);
      const formatted = againstTags(await render(createElement(Component), { pretty: true }));
      if (keepsMarkupInside(result.html)) {
        assert.equal(tagsAndWords(result.html), tagsAndWords(formatted));
      } else {
        assert.equal(result.html, formatted);
      }
      assert.equal(result.plainText, await render(createElement(Component), { plainText: true }));
    });
  }
});

describe("JSX mode", () => {
  it("renders a component written in the editor", async () => {
    const result = await renderSource({
      mode: "jsx",
      source: 'import { Text } from "@react-email/components";\nexport default () => <Text>Merhaba</Text>;',
    });

    assert.equal(result.ok, true, result.ok ? "" : result.message);
    assert.match(result.html, /<p[^>]*>\s*Merhaba\s*<\/p>/);
    assert.equal(result.plainText, "Merhaba");
  });

  it("still compiles a body written for the old editor, which offered React Email without imports", async () => {
    const result = await renderSource({
      mode: "jsx",
      source: "export default function Email() {\n  return <Html><Body><Text>Eski editör</Text></Body></Html>;\n}\n",
    });

    assert.equal(result.ok, true, result.ok ? "" : result.message);
    assert.match(result.plainText, /Eski editör/);
  });

  // React Email's Heading is an <h1>, and html-to-text upper-cases a heading —
  // {{.FirstName}} would reach the mailer as {{.FIRSTNAME}}. A source that
  // imports gets what it imports and nothing besides, so forgetting the
  // theme's Heading is an error rather than a different component.
  it("does not stand React Email in for a club component a source forgot to import", async () => {
    const result = await renderSource({
      mode: "jsx",
      source:
        'import { Text } from "@react-email/components";\nimport { v } from "./go";\n\nexport default () => <Heading>Merhaba {v("FirstName")}</Heading>;\n',
    });

    assert.equal(result.ok, false);
    assert.ok(!result.ok);
    assert.equal(result.reason, "compile", result.message);
    assert.match(result.message, /"Heading"/);
    assert.match(result.message, /\.\/theme/);
  });

  it("names every value a source uses without importing it", async () => {
    const result = await renderSource({
      mode: "jsx",
      source: 'import { Heading } from "./theme";\n\nexport default () => <Heading>{v("FirstName")}<Undefined /></Heading>;\n',
    });

    assert.ok(!result.ok);
    assert.equal(result.reason, "compile", result.message);
    assert.match(result.message, /"v"/);
    assert.match(result.message, /\.\/go/);
    assert.match(result.message, /"Undefined"/);
  });

  // The plain text of whichever mode is main is sent (story 30), and the
  // mailer parses it as a template: an action in it must survive html-to-text.
  it("keeps Go actions intact in the plain text, even inside React Email's heading", async () => {
    const result = await renderSource({
      mode: "jsx",
      source:
        'import { Heading, Text } from "@react-email/components";\n\nexport default () => (\n  <>\n    <Heading>Merhaba {"{{.FirstName}}"}</Heading>\n    <Text>{"{{ if  .Link }}"}Bağlantı{"{{ end }}"}</Text>\n  </>\n);\n',
    });

    assert.equal(result.ok, true, result.ok ? "" : result.message);
    assert.match(result.plainText, /^MERHABA \{\{\.FirstName\}\}$/m);
    assert.match(result.plainText, /\{\{ if {2}\.Link \}\}Bağlantı\{\{ end \}\}/);
  });

  for (const wrapper of ["memo", "forwardRef"]) {
    it(`renders a default export wrapped in ${wrapper}`, async () => {
      const result = await renderSource({
        mode: "jsx",
        source: `import { ${wrapper} } from "react";\nimport { Text } from "@react-email/components";\n\nexport default ${wrapper}(() => <Text>Sarılı</Text>);\n`,
      });

      assert.equal(result.ok, true, result.ok ? "" : result.message);
      assert.equal(result.plainText, "Sarılı");
    });
  }

  it("lets a source name its own component after a React Email one", async () => {
    const result = await renderSource({
      mode: "jsx",
      source: "const Heading = () => <p>Kendi başlığım</p>;\nexport default () => <Heading />;",
    });

    assert.equal(result.ok, true, result.ok ? "" : result.message);
    assert.equal(result.plainText, "Kendi başlığım");
  });

  const failures: { name: string; source: string; reason: string; says?: RegExp }[] = [
    {
      name: "code Babel cannot compile",
      source: "export default () => <p>Merhaba</p",
      reason: "compile",
    },
    {
      name: "an import nothing provides",
      source: 'import { Wat } from "left-pad";\nexport default () => <p>{Wat}</p>;',
      reason: "compile",
      says: /"left-pad"/,
    },
    {
      // What older versions of seed-templates.ts wrote into react_email_content.
      name: "the seed's pointer comment",
      source: "// Kaynak: skynotify-frontend/emails/core-welcome.tsx — burada düzenlersen repodaki kaynakla ayrışır.\n",
      reason: "no-component",
    },
    {
      name: "a default export that is not a component",
      source: 'export default "Merhaba";',
      reason: "no-component",
    },
    {
      name: "a default export that is an element rather than a component",
      source: 'import { Text } from "@react-email/components";\nexport default <Text>Merhaba</Text>;',
      reason: "no-component",
    },
    {
      name: "a module that throws while it loads",
      source: 'throw new Error("yüklenirken");\nexport default () => <p>Merhaba</p>;',
      reason: "render",
      says: /yüklenirken/,
    },
    {
      name: "a component that throws",
      source: 'export default function Email() { throw new Error("render sırasında"); }',
      reason: "render",
      says: /render sırasında/,
    },
    {
      name: "a component that throws below the root",
      source:
        'const Broken = () => { throw new Error("alt bileşende"); };\nexport default () => <div><p>Merhaba</p><Broken /></div>;',
      reason: "render",
      says: /alt bileşende/,
    },
    {
      name: "a component that renders nothing",
      source: "export default () => null;",
      reason: "empty",
    },
  ];

  for (const { name, source, reason, says } of failures) {
    it(`reports ${name} as ${reason}, with no body`, async () => {
      const result = await renderSource({ mode: "jsx", source });

      assert.equal(result.ok, false);
      assert.ok(!result.ok);
      assert.equal(result.reason, reason, result.message);
      assert.ok(!("html" in result), "a failed render must not carry a body");
      if (says) {
        assert.match(result.message, says);
      }
    });
  }

  // emails:render and the seed await every render; one that never settles
  // would hang them, and the editor's preview with them.
  it("gives up on a component that waits for ever, once the deadline passes", { timeout: 10_000 }, async () => {
    const result = await renderSource(
      {
        mode: "jsx",
        source:
          'import { use } from "react";\nexport default function Email() {\n  use(new Promise(() => {}));\n  return <p>Merhaba</p>;\n}\n',
      },
      { deadlineMs: 300 },
    );

    assert.equal(result.ok, false);
    assert.ok(!result.ok);
    assert.equal(result.reason, "render", result.message);
    assert.match(result.message, /bitmedi/);
  });
});
