/**
 * A Template seed refused for a template because an operator changed it
 * (ADR-0047; ticket 09's `seed_refusal` on the template), in the words the
 * panel shows it in (story 41): when it was first refused with the content it
 * asked for last, which rules held, what forcing it would mean, and what the
 * operator can do. The record lasts until a seed goes through, so while it is
 * there a repo change is waiting on a decision.
 *
 * The rules are the ones the seed's own report names
 * (src/lib/template-seed/index.ts), said here for an operator rather than a
 * developer: forcing is the developer's step, and the payload hash is only
 * the API's way to tell the same content from new.
 */
import { formatClubTime } from "../format";
import type { SeedConflictRule, SeedRefusal } from "../templates";

// A Map: the rule comes from the answer, and "constructor" must not find what every object inherits.
const RULE_TEXT: ReadonlyMap<string, string> = new Map<SeedConflictRule, string>([
  ["published_by_operator", "Gönderilen sürümü depodan gelen güncelleme değil, bir operatör yayımladı."],
  [
    "newer_operator_version",
    "Depodaki sürüm son uygulandıktan sonra bir operatör yeni bir sürüm yazdı; yayımlanmamış taslak da sayılır.",
  ],
  // After the migration the seed cannot tell an operator's subject from an
  // older repo one; the API errs on the operator's side, and so do the words.
  ["operator_subject", "Gönderilen konuyu bir operatör değiştirdi; depodaki sürüm onun yerine kendi konusunu yazacaktı."],
]);

/** One conflict rule in plain Turkish; one the panel has no words for is named as it came. */
export function seedRuleText(rule: string): string {
  return RULE_TEXT.get(rule) ?? `Kural: ${rule}.`;
}

export type SeedRefusalText = Readonly<{
  /** When, and that an operator's change is why. */
  headline: string;
  /** Each rule that held. */
  reasons: readonly string[];
  /** What forcing the seed would mean. */
  forcing: string;
  /** What the operator can do: nothing is required of them. */
  whatToDo: readonly string[];
}>;

/** "23 Eyl 2026 00:10", or null for a time that is not one. */
function refusedAt(refusal: SeedRefusal): string | null {
  const when = formatClubTime(refusal.refused_at);
  return when === "—" ? null : when;
}

/**
 * The refusal in words; `key` is the template's Template key, which the
 * seed's force flag names (a seeded template always has one).
 */
export function seedRefusalText(refusal: SeedRefusal | null | undefined, key: string | null): SeedRefusalText | null {
  if (!refusal) return null;
  const when = refusedAt(refusal);
  return {
    headline: `${when ? `${when} tarihinde depodaki` : "Depodaki"} sürüm uygulanmadı: bir operatör şablonu değiştirmiş. Şablona hiçbir şey yazılmadı.`,
    reasons: refusal.rules.map(seedRuleText),
    forcing: `Zorlamak için bir geliştirici depodaki sürümü zorla bayrağıyla (--force=${key ?? "<key>"}) yeniden koşar: operatörün içeriğinin yerine depodaki geçer ve gönderilen posta değişir. Operatörlerin sürümleri geçmişte kalır ve geri getirilebilir; süren taslaklar bayatlar.`,
    whatToDo: [
      "Panelde yapman gereken bir şey yok.",
      "Depodaki hâli istiyorsan bir geliştiriciden bu şablon için zorlamasını iste.",
      "Kendi içeriğini tutmak istiyorsan bir şey yapma; biri zorlayana kadar gönderilen posta değişmez.",
    ],
  };
}

/** The refusal in a few words, for the template's header. */
export function seedRefusalBadge(refusal: SeedRefusal | null | undefined): string | null {
  if (!refusal) return null;
  const when = refusedAt(refusal);
  return when ? `Depodaki sürüm uygulanmadı · ${when}` : "Depodaki sürüm uygulanmadı";
}
