/**
 * The rewrite's small, compared figures (hub spec skynotify-frontend-rewrite
 * §2.2): each number beside its change against the previous period.
 */

/** The change from `before` to `now` in whole percent; null when there was nothing before, so no change is said. */
export function changeOf(now: number, before: number): number | null {
  if (!Number.isFinite(now) || !Number.isFinite(before) || before === 0) return null;
  return Math.round(((now - before) / before) * 100);
}
