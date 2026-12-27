/**
 * Many people put on an internal list at once. The API takes them one by one
 * (`POST /mailing_lists/{id}/recipients`) and writes the name it is sent over
 * the person's name on every list, so whoever is on the list already is left
 * out rather than sent again.
 */
import type { ApiClient } from "./api/client";
import { asApiError } from "./api/errors";
import { addRecipient, type Recipient } from "./mailing-lists";
import type { PersonRow } from "./send-form/audience";
import { formatCount } from "./sends";

/** An address as compared: not Turkish text, so ALI@ is ali@. */
export const addressKey = (email: string) => email.trim().toLowerCase();

export const addressesOf = (recipients: readonly Pick<Recipient, "email">[]): Set<string> => new Set(recipients.map(({ email }) => addressKey(email)));

const FIRST_READ = 1000;

/** Every address on an internal list. A longer list is read again whole: pages could miss who moved between them. */
export async function fetchListAddresses(api: ApiClient, listId: string): Promise<Set<string>> {
  const read = (end: number) => api.getPage<Recipient>(`/mailing_lists/${listId}/recipients`, { query: { _start: 0, _end: end } });
  const first = await read(FIRST_READ);
  const all = first.total !== null && first.total > FIRST_READ ? await read(first.total) : first;
  return addressesOf(all.items);
}

/** The rows whose address is not on the list, and how many people were left out for being on it. */
export function newPeople<Row extends PersonRow>(rows: readonly Row[], onList: ReadonlySet<string>): { rows: Row[]; skipped: number } {
  const known = (row: Row) => onList.has(addressKey(row.email));
  return { rows: rows.filter((row) => !known(row)), skipped: new Set(rows.filter(known).map((row) => addressKey(row.email))).size };
}

/** The rows without the ones that repeat both the name and the address of one before. The same address under another name stays, to be decided. */
export function onceEach<Row extends PersonRow>(rows: readonly Row[]): Row[] {
  const seen = new Set<string>();
  return rows.filter((row) => {
    const key = `${row.name.trim()}\n${addressKey(row.email)}`;
    return !seen.has(key) && seen.add(key);
  });
}

export type AddOutcome = Readonly<{
  added: readonly PersonRow[];
  /** The API would not take the person as typed. */
  refused: readonly Readonly<{ person: PersonRow; reason: string }>[];
  /** Not tried, or not known: adding them again is safe, the API adds no one twice. */
  left: readonly PersonRow[];
  /** Why the rest was not tried: no answer, no permission, the list archived meanwhile. */
  stopped: string | null;
}>;

/** Adds each person in turn. `onEach` hears how many are done. */
export async function addPeople(api: ApiClient, listId: string, people: readonly PersonRow[], onEach?: (done: number) => void): Promise<AddOutcome> {
  const added: PersonRow[] = [];
  const refused: { person: PersonRow; reason: string }[] = [];
  for (const [index, person] of people.entries()) {
    try {
      await addRecipient(api, listId, { full_name: person.name, email: person.email });
      added.push(person);
    } catch (thrown) {
      const error = asApiError(thrown);
      if (error.status !== 400 && error.status !== 422) return { added, refused, left: people.slice(index), stopped: error.message };
      refused.push({ person, reason: error.message });
    }
    onEach?.(index + 1);
  }
  return { added, refused, left: [], stopped: null };
}

/** "12 kişi listeye eklendi, 3 kişi zaten listedeydi." */
export function addedText(added: number, skipped: number): string {
  const first = added > 0 ? `${formatCount(added)} kişi listeye eklendi` : "Kimse eklenmedi";
  return `${first}${skipped > 0 ? `, ${formatCount(skipped)} kişi zaten listedeydi` : ""}.`;
}
