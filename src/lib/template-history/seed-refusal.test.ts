/**
 * Story 41: a Template seed refused because an operator changed the template
 * (ADR-0047, ticket 09's `seed_refusal`) is said on the template in plain
 * Turkish — when, which rule held, what forcing it would mean, and what the
 * operator can do — so they know a repo change is waiting on a decision.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { seedRefusalBadge, seedRefusalText, seedRuleText } from "./seed-refusal";

const refusal = (rules: string[]) => ({
  refused_at: "2026-09-22T21:10:00Z",
  rules,
  payload_sha256: "a".repeat(64),
});

describe("a refused Template seed", () => {
  it("is nothing to say when no seed is refused", () => {
    assert.equal(seedRefusalText(null, "core.welcome"), null);
    assert.equal(seedRefusalText(undefined, "core.welcome"), null);
    assert.equal(seedRefusalBadge(null), null);
  });

  // refused_at is the first refusal of that content, in the club's time.
  it("says when, in Istanbul, and that an operator's change is why", () => {
    const text = seedRefusalText(refusal(["published_by_operator"]), "core.welcome");
    assert.equal(
      text?.headline,
      "23 Eyl 2026 00:10 tarihinde depodaki sürüm uygulanmadı: bir operatör şablonu değiştirmiş. Şablona hiçbir şey yazılmadı.",
    );
  });

  it("names each rule that held, in the order the API lists them", () => {
    const text = seedRefusalText(refusal(["published_by_operator", "newer_operator_version", "operator_subject"]), "core.welcome");
    assert.deepEqual(text?.reasons, [
      "Gönderilen sürümü depodan gelen güncelleme değil, bir operatör yayımladı.",
      "Depodaki sürüm son uygulandıktan sonra bir operatör yeni bir sürüm yazdı; yayımlanmamış taslak da sayılır.",
      "Gönderilen konuyu bir operatör değiştirdi; depodaki sürüm onun yerine kendi konusunu yazacaktı.",
    ]);
  });

  it("says each rule on its own", () => {
    assert.equal(seedRuleText("published_by_operator"), "Gönderilen sürümü depodan gelen güncelleme değil, bir operatör yayımladı.");
    assert.equal(
      seedRuleText("newer_operator_version"),
      "Depodaki sürüm son uygulandıktan sonra bir operatör yeni bir sürüm yazdı; yayımlanmamış taslak da sayılır.",
    );
    assert.equal(seedRuleText("operator_subject"), "Gönderilen konuyu bir operatör değiştirdi; depodaki sürüm onun yerine kendi konusunu yazacaktı.");
  });

  // A rule a newer backend adds is still shown, not dropped or blanked.
  it("still shows a rule it has no words for", () => {
    assert.equal(seedRuleText("repo_theme_changed"), "Kural: repo_theme_changed.");
    assert.equal(seedRuleText("constructor"), "Kural: constructor.");
  });

  // Forcing is a developer's step, by the template's key; the operator's versions survive it.
  it("says forcing means a developer re-running the seed with its force flag, and what that replaces", () => {
    const text = seedRefusalText(refusal(["newer_operator_version"]), "core.welcome");
    assert.equal(
      text?.forcing,
      "Zorlamak için bir geliştirici depodaki sürümü zorla bayrağıyla (--force=core.welcome) yeniden koşar: operatörün içeriğinin yerine depodaki geçer ve gönderilen posta değişir. Operatörlerin sürümleri geçmişte kalır ve geri getirilebilir; süren taslaklar bayatlar.",
    );
  });

  it("names the flag generically for a template with no key", () => {
    assert.match(seedRefusalText(refusal(["published_by_operator"]), null)?.forcing ?? "", /\(--force=<key>\)/);
  });

  it("says what the operator can do: nothing is required, ask a developer for the repo's version, or keep theirs", () => {
    const text = seedRefusalText(refusal(["operator_subject"]), "core.welcome");
    assert.deepEqual(text?.whatToDo, [
      "Panelde yapman gereken bir şey yok.",
      "Depodaki hâli istiyorsan bir geliştiriciden bu şablon için zorlamasını iste.",
      "Kendi içeriğini tutmak istiyorsan bir şey yapma; biri zorlayana kadar gönderilen posta değişmez.",
    ]);
  });

  it("is short enough to stand in the template's header", () => {
    assert.equal(seedRefusalBadge(refusal(["operator_subject"])), "Depodaki sürüm uygulanmadı · 23 Eyl 2026 00:10");
  });

  it("says a refusal with no valid time without losing it", () => {
    const text = seedRefusalText({ ...refusal(["operator_subject"]), refused_at: "" }, "core.welcome");
    assert.match(text?.headline ?? "", /^Depodaki sürüm uygulanmadı: bir operatör şablonu değiştirmiş\./);
    assert.equal(seedRefusalBadge({ ...refusal([]), refused_at: "yok" }), "Depodaki sürüm uygulanmadı");
  });
});
