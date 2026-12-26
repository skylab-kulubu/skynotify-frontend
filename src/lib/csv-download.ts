/**
 * The lists the API gives as a CSV file: the sends (sendsCsv), a send's
 * recipients (recipientsCsv) and the blocked addresses (suppressionsCsv).
 * The request goes with the person's own session, so the file comes by fetch
 * and is saved from here: a plain link could not carry it.
 */
import type { ApiClient } from "./api/client";
import { asApiError } from "./api/errors";

/**
 * A CSV route, the filters it is asked with, and the file's name when the API gives none.
 * `narrowed`: an older backend gives the whole list whatever the filters. One that knows
 * them says so in the file's name (`gonderim-alicilari-ulasmayan-…`, not `gonderim-alicilari-2026…`).
 */
export type CsvSource = Readonly<{ path: string; query?: Readonly<Record<string, string>>; name: string; narrowed?: boolean }>;

const NOT_OPEN = "CSV indirme henüz kullanıma açılmadı.";
const FILTER_NOT_OPEN = "Süzgeçle indirme henüz kullanıma açılmadı.";

class WholeListInstead extends Error {}

/** Whether the file the API named holds only what was asked for. */
function isNarrowed(name: string | null | undefined, source: CsvSource): boolean {
  const whole = source.name.replace(/\.csv$/, "-");
  return Boolean(name?.startsWith(whole) && !/^\d/.test(name.slice(whole.length)));
}

/** What went wrong with a download. The page has just read the same records, so a 404 is a server without the route. */
export function csvProblem(error: unknown): string {
  if (error instanceof WholeListInstead) return FILTER_NOT_OPEN;
  const refusal = asApiError(error);
  return refusal.status === 404 ? NOT_OPEN : refusal.message;
}

/** Hands the browser a file to save. */
function saveFile(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  // The browser takes the file after the click: let go of it later.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Asks for the file and saves it once all of it has come. */
export async function downloadCsv(api: ApiClient, source: CsvSource, save: (blob: Blob, name: string) => void = saveFile): Promise<void> {
  const file = await api.download(source.path, { query: source.query });
  if (source.narrowed && !isNarrowed(file.name, source)) throw new WholeListInstead();
  save(file.blob, file.name ?? source.name);
}
