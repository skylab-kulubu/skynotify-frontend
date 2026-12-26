/**
 * Who a News send goes to, in words. `members` is everyone with an account,
 * paid or not; `year_members` who paid the fee of one membership year. The two
 * read alike, so each is said in full wherever it is named.
 */
export type NewsAudienceType = "members" | "teams" | "year_members";

/** `handlers.NewsSendYear`: a membership year, "2026–2027". */
export type NewsYear = Readonly<{ season_id: string; label: string }>;

export const EVERYONE = "Kayıtlı herkes";

export const yearMembersName = (year: Pick<NewsYear, "label"> | null | undefined) => (year ? `${year.label} yılı üyeleri` : "Yılın üyeleri");

/** A team by its Group path's last name; null for one named by its id. */
const teamName = (path: string) => (path.includes("/") ? path.split("/").at(-1) || null : null);

/** The most teams an audience is named by; the rest are counted. */
const TEAMS_NAMED = 3;

/** The audience of a send already made; null for one the backend does not say. */
export function newsAudienceName({ audience_type: type, teams = [], year }: Readonly<{ audience_type?: string; teams?: readonly string[]; year?: NewsYear | null }>): string | null {
  if (type === "members") return EVERYONE;
  if (type === "year_members") return yearMembersName(year);
  if (type !== "teams" || teams.length === 0) return null;
  const names = teams.map(teamName);
  if (names.includes(null)) return `${teams.length} ekip`;
  const more = names.length - TEAMS_NAMED;
  return more > 0 ? `${names.slice(0, TEAMS_NAMED).join(", ")} +${more} ekip` : names.join(", ");
}
