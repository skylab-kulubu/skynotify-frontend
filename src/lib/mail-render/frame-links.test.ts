/**
 * The frame's own links are not tracked (hub spec skynotify-frontend-rewrite
 * §4.3, ticket 20): the header's name, the footer's report, KVKK,
 * unsubscribe and preferences links and the credit lines each carry
 * `data-skynotify-notrack`, so skynotify-backend (internal/tracking/links.go)
 * counts only the mail's own buttons and links. The frame's outer table
 * carries `data-skynotify-frame="2"` (ticket 22 reads it). A mail's own
 * links carry nothing. The same frame wraps every system template and every
 * JSX or Visual template written in the panel.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement } from "react";
import { templates } from "../../../emails";
import { Cta, LinkFallback, Shell, SolidButton, TextLink, type Brand } from "../../../emails/theme";
import { renderComponent, renderSource } from ".";

/** Every `<a …>` start tag of the HTML. */
const anchors = (html: string) => [...html.matchAll(/<a\b[^>]*>/g)].map((match) => match[0]);
const href = (tag: string) => /\shref="([^"]*)"/.exec(tag)?.[1] ?? "";
const notTracked = (tag: string) => /\sdata-skynotify-notrack="true"/.test(tag);
const frameMarks = (html: string) => html.match(/\sdata-skynotify-frame="2"/g)?.length ?? 0;

/** How many links the frame adds for a brand: the header's name, the footer's row, the credit lines (product and developer each). */
const FRAME_LINKS: Record<Brand, number> = {
  account: 1 + 2 + 2 + 2,
  forms: 1 + 4 + 2 + 2,
  mail: 1 + 4 + 2,
  skylab: 1 + 4 + 2,
};

/** The mail's own links: a Cta, a TextLink, a SolidButton (LinkFallback prints its address as text, no link). */
const OWN = ["https://example.test/cta", "https://example.test/text", "https://example.test/button"];

function Mail() {
  return createElement(Shell, {
    preview: "Deneme",
    children: [
      createElement(TextLink, { key: "text", href: OWN[1], children: "Metin" }),
      createElement(Cta, { key: "cta", href: OWN[0], children: "Haberi oku" }),
      createElement(SolidButton, { key: "button", href: OWN[2], children: "Kayıt ol" }),
      createElement(LinkFallback, { key: "fallback", href: OWN[0] }),
    ],
  });
}

describe("the frame's links", () => {
  it("are each marked not to be tracked, and the mail's own links are not", async () => {
    const rendered = await renderComponent(Mail);
    assert.ok(rendered.ok);
    const tags = anchors(rendered.html);
    const own = tags.filter((tag) => OWN.includes(href(tag)));
    const frame = tags.filter((tag) => !OWN.includes(href(tag)));
    assert.equal(own.length, OWN.length, "the mail's own links are drawn");
    assert.deepEqual(own.filter(notTracked), [], "a mail's own link is marked");
    assert.equal(frame.length, FRAME_LINKS.skylab);
    assert.deepEqual(frame.filter((tag) => !notTracked(tag)), [], "a frame link is not marked");
    assert.equal(frameMarks(rendered.html), 1);
  });

  for (const { meta, Component } of templates) {
    it(`${meta.key}: the frame is marked and its ${FRAME_LINKS[meta.brand]} links are not tracked`, async () => {
      const rendered = await renderComponent(Component);
      assert.ok(rendered.ok);
      assert.equal(frameMarks(rendered.html), 1, `${meta.key}: frame mark`);
      const marked = anchors(rendered.html).filter(notTracked);
      assert.equal(marked.length, FRAME_LINKS[meta.brand], `${meta.key}: ${marked.map(href).join(", ")}`);
    });
  }

  it("frame a JSX template written in the panel the same way", async () => {
    const source = `import { Shell, Cta, Paragraph } from "./theme";
export default function Mail() {
  return <Shell preview="Duyuru"><Paragraph>Merhaba</Paragraph><Cta href="https://example.test/cta">Haberi oku</Cta></Shell>;
}`;
    const result = await renderSource({ mode: "jsx", source });
    assert.ok(result.ok, JSON.stringify(result));
    assert.equal(frameMarks(result.html), 1);
    const tags = anchors(result.html);
    assert.deepEqual(tags.filter((tag) => href(tag) === OWN[0]).filter(notTracked), []);
    assert.equal(tags.filter(notTracked).length, FRAME_LINKS.skylab);
  });
});
