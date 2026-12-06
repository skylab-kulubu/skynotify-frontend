// Eski|yeni ekran görüntülerini tek PNG'de yan yana koyar (yeniden yazımın
// karşılaştırması). ekran.spec.ts'in iki dalda çektiği PNG'lerden:
//
//   node tests/e2e/ekran/yanyana.cjs <eskiDizin> <yeniDizin> <çıktıDizini> [ad …]
//
// Ad verilmezse iki dizinde de olan bütün PNG'ler. Numarasından sonra "m-"
// gelen (01m-, 20em-) telefon çekimidir: 390, ötekiler 1440 genişlikte. Çıktı
// <çıktıDizini>/eski-yeni-<ad>.png.
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("@playwright/test");

(async () => {
  const [eski, yeni, out, ...given] = process.argv.slice(2);
  if (!eski || !yeni || !out) {
    console.error("kullanım: node yanyana.cjs <eskiDizin> <yeniDizin> <çıktıDizini> [ad …]");
    process.exit(2);
  }
  const names = given.length
    ? given
    : fs
        .readdirSync(eski)
        .filter((file) => file.endsWith(".png") && fs.existsSync(path.join(yeni, file)))
        .map((file) => file.slice(0, -4));
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  for (const name of names) {
    const a = path.resolve(eski, `${name}.png`);
    const b = path.resolve(yeni, `${name}.png`);
    if (!fs.existsSync(a) || !fs.existsSync(b)) {
      console.log("atla", name);
      continue;
    }
    const width = /^\d+[a-z]*m-/.test(name) ? 390 : 1440;
    const figure = (label, file) =>
      `<figure style="margin:0"><figcaption style="padding:4px 0 10px">${label}</figcaption>` +
      `<img src="data:image/png;base64,${fs.readFileSync(file).toString("base64")}" style="width:${width}px;display:block;border:1px solid #999"></figure>`;
    await page.setViewportSize({ width: width * 2 + 24 + 32 + 4, height: 600 });
    await page.setContent(
      `<!doctype html><html><body style="margin:0;background:#d9d6d0;font:600 22px system-ui">` +
        `<div style="display:flex;gap:24px;padding:16px;align-items:flex-start">${figure("ESKİ", a)}${figure("YENİ", b)}</div></body></html>`,
      { waitUntil: "load" },
    );
    await page.screenshot({ path: path.join(out, `eski-yeni-${name}.png`), fullPage: true });
    console.log("ok", name);
  }
  await browser.close();
})();
