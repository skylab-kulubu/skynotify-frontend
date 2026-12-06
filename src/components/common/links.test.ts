import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { linkNames, linkTarget, mailButtons, type LinkFacts } from "./links";

const NEWS = "https://yildizskylab.com/haber/eylul-bulteni";
const EVENT = "https://www.yildizskylab.com/etkinlik/gecekodu?ref=bulten";

const names = (links: LinkFacts[]) => {
  const map = linkNames(links);
  return links.map((link) => map.get(link));
};

describe("a mail's buttons", () => {
  it("are none until the backend says what each link is (B-2): a row without a role is never one", () => {
    assert.deepEqual(mailButtons([{ id: 1, position: 0, url: NEWS }, { id: 2, position: 1, url: EVENT }]), []);
    assert.deepEqual(mailButtons([]), []);
    assert.deepEqual(mailButtons(null), []);
    assert.deepEqual(mailButtons(undefined), []);
  });

  it("leave out the links the frame adds", () => {
    const button = { id: 1, url: NEWS, label: "Haberi oku", label_source: "text", role: "content" } as const;
    const kvkk = { id: 2, url: "https://yildizskylab.com/kvkk", label: "KVKK", label_source: "text", role: "system" } as const;
    const old = { id: 3, url: EVENT, role: null };
    assert.deepEqual(mailButtons([kvkk, button, old]), [button]);
  });

  it("keep a button whose address and text were cleared after a year, so its clicks still count", () => {
    const cleared = { id: 1, url: null, label: null, label_source: "text", role: "content", clicks: 4 } as const;
    assert.deepEqual(mailButtons([cleared]), [cleared]);
  });
});

describe("a link's name", () => {
  it("is its text in the mail, or an image's alt text", () => {
    assert.deepEqual(
      names([
        { url: NEWS, label: "  Haberi oku ", label_source: "text", role: "content" },
        { url: EVENT, label: "Kapak görseli", label_source: "alt", role: "content" },
      ]),
      ["Haberi oku", "Kapak görseli"],
    );
  });

  it("tells two alike apart by where they sit: same text and same target", () => {
    assert.deepEqual(
      names([
        { url: NEWS, label: "Kayıt ol", label_source: "text", role: "content" },
        { url: EVENT, label: "Etkinlik", label_source: "text", role: "content" },
        { url: NEWS, label: "Kayıt ol", label_source: "text", role: "content" },
      ]),
      ["Kayıt ol · üstte", "Etkinlik", "Kayıt ol · altta"],
    );
  });

  it("tells two alike apart by their place in the mail, not the order they came in", () => {
    assert.deepEqual(
      names([
        { position: 4, url: NEWS, label: "Kayıt ol", label_source: "text", role: "content" },
        { position: 0, url: NEWS, label: "Kayıt ol", label_source: "text", role: "content" },
      ]),
      ["Kayıt ol · altta", "Kayıt ol · üstte"],
    );
  });

  it("puts a third alike between them", () => {
    const link = { url: NEWS, label: "Kayıt ol", label_source: "text", role: "content" } as const;
    assert.deepEqual(names([{ ...link }, { ...link }, { ...link }]), ["Kayıt ol · üstte", "Kayıt ol · ortada", "Kayıt ol · altta"]);
  });

  it("leaves the same text to two different targets as it is", () => {
    assert.deepEqual(
      names([
        { url: NEWS, label: "Oku", label_source: "text", role: "content" },
        { url: EVENT, label: "Oku", label_source: "text", role: "content" },
      ]),
      ["Oku", "Oku"],
    );
  });

  it("is its target when the text was personal and not kept, never \"Görsel:\"", () => {
    assert.deepEqual(names([{ url: EVENT, label: null, label_source: "personal", role: "content" }]), ["yildizskylab.com/etkinlik/gecekodu"]);
  });

  it("is \"Görsel: host\" only for an image link without alt text", () => {
    assert.deepEqual(names([{ url: EVENT, label: null, label_source: "none", role: "content" }]), ["Görsel: yildizskylab.com"]);
    assert.deepEqual(names([{ url: EVENT, label: "", label_source: "text", role: "content" }]), ["yildizskylab.com/etkinlik/gecekodu"]);
  });

  it("is empty when its address and text were cleared, never a placeholder", () => {
    assert.deepEqual(
      names([
        { url: null, label: null, label_source: "text", role: "content" },
        { url: null, label: null, label_source: "none", role: "content" },
        { url: null, label: null, label_source: "personal", role: "content" },
      ]),
      ["", "", ""],
    );
  });

  it("is never told by its place", () => {
    const every = names([
      { url: NEWS, label: null, label_source: "none", role: "content" },
      { url: NEWS, label: null, label_source: "none", role: "content" },
      { url: "not a url", label: null, label_source: "personal", role: "content" },
      { url: null, label: null, role: "content" },
    ]);
    for (const name of every) assert.doesNotMatch(name ?? "", /(\d+\. bağlantı|Bağlantı \d+|Bilinmeyen bağlantı)/i);
  });
});

describe("a link's target", () => {
  it("is the host without www and the path, shortened, with no query", () => {
    assert.equal(linkTarget(EVENT), "yildizskylab.com/etkinlik/gecekodu");
    assert.equal(linkTarget("https://yildizskylab.com/"), "yildizskylab.com");
    assert.equal(linkTarget("https://yildizskylab.com/haber/%C3%B6zel"), "yildizskylab.com/haber/özel");
    assert.equal(linkTarget("https://yildizskylab.com/a%E0%A4%A"), "yildizskylab.com/a%E0%A4%A");
    assert.equal(linkTarget(`https://yildizskylab.com/${"a".repeat(60)}`), `yildizskylab.com/${"a".repeat(22)}…`);
  });

  it("is the address as it came when it is not one, and nothing when there is none", () => {
    assert.equal(linkTarget("not a url"), "not a url");
    assert.equal(linkTarget(null), "");
  });
});
