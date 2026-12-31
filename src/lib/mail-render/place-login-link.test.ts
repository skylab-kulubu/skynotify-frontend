/** YıldızPlace's login mail: Place sends the link and nothing else. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { findTemplate } from "../../../emails";
import { fillSampleValues, renderComponent } from ".";
import { words } from "./testing";

const LINK = "https://place.yildizskylab.com/play?token=deneme";

describe("account.place-login-link", () => {
  it("opens the link it is sent, says how long it works and that it is personal", async () => {
    const template = findTemplate("account.place-login-link");
    assert.ok(template);
    const rendered = await renderComponent(template.Component);
    assert.ok(rendered.ok);
    const html = fillSampleValues(rendered.html, { loginLink: LINK });
    assert.ok(html.includes(`href="${LINK}"`));
    const shown = words(html);
    assert.ok(shown.includes(`tarayıcına yapıştır: ${LINK}`));
    assert.ok(shown.includes("Bu bağlantı 1 saat geçerli. Sana özel, kimseyle paylaşma."));
    assert.ok(fillSampleValues(rendered.plainText, { loginLink: LINK }, { as: "text" }).includes(LINK));
  });

  it("reads no variable but the link", async () => {
    const template = findTemplate("account.place-login-link");
    assert.ok(template);
    const rendered = await renderComponent(template.Component);
    assert.ok(rendered.ok);
    assert.deepEqual(rendered.variables.filter((name) => name !== "UnsubscribeUrl"), ["loginLink"]);
  });
});
