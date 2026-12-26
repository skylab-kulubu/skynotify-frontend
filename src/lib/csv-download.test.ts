import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { json, scriptedClient } from "./api/testing";
import { csvProblem, downloadCsv } from "./csv-download";

const SOURCE = { path: "/mail_tasks.csv", query: { status: "failed" }, name: "gonderimler.csv" };

describe("CSV indir", () => {
  it("saves the file under the API's name, or a short one of its own", async () => {
    const saved: string[] = [];
    const { api } = scriptedClient(
      new Response("a;b", { headers: { "Content-Disposition": 'attachment; filename="gonderimler-20261223-1504.csv"' } }),
      new Response("a;b"),
    );
    const save = (blob: Blob, name: string) => saved.push(`${name} ${blob.size}`);
    await downloadCsv(api, SOURCE, save);
    await downloadCsv(api, SOURCE, save);
    assert.deepEqual(saved, ["gonderimler-20261223-1504.csv 3", "gonderimler.csv 3"]);
  });

  it("does not pass off the whole list as the filtered one: a backend that does not know the filter names the file without it", async () => {
    const saved: string[] = [];
    const named = (name: string) => new Response("a;b", { headers: { "Content-Disposition": `attachment; filename="${name}"` } });
    const { api } = scriptedClient(named("gonderim-alicilari-ulasmayan-20261223-1504.csv"), named("gonderim-alicilari-20261223-1504.csv"));
    const source = { path: "/mail_tasks/g1/recipients.csv", query: { status: "not_reached" }, name: "gonderim-alicilari.csv", narrowed: true };
    const save = (_: Blob, name: string) => saved.push(name);
    await downloadCsv(api, source, save);
    const error = await downloadCsv(api, source, save).catch((reason: unknown) => reason);
    assert.deepEqual(saved, ["gonderim-alicilari-ulasmayan-20261223-1504.csv"]);
    assert.equal(csvProblem(error), "Süzgeçle indirme henüz kullanıma açılmadı.");
  });

  it("saves nothing when it is refused, and says it in words", async () => {
    // The panel's server refuses a path it does not know without a code of the API's.
    for (const [status, body, said] of [
      [404, { code: "server.not_found" }, "CSV indirme henüz kullanıma açılmadı."],
      [404, {}, "CSV indirme henüz kullanıma açılmadı."],
      [429, { code: "csv.download_limit" }, "Şu an başka bir indirme sürüyor. Biraz sonra tekrar dene."],
      [403, { code: "server.forbidden" }, "Bu işlem için yetkin yok."],
    ] as const) {
      const { api } = scriptedClient(json(status, body));
      const error = await downloadCsv(api, SOURCE, () => assert.fail("saved")).catch((reason: unknown) => reason);
      assert.equal(csvProblem(error), said);
    }
  });
});
