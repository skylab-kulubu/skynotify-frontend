/**
 * Bağlantılar (yeniden yazım prototipi), Yusuf 06.12: bağlantı sıra numarasıyla
 * ("1. bağlantı") hiç gösterilmez. Yalnız postada gerçekten olan düğme ve
 * bağlantılar, postadaki yazısıyla ve hedefiyle gösterilir. Sistemin eklediği
 * bağlantılar (üst bilgideki kulüp adı, KVKK, alt bilgi) düğme istatistiği
 * sayılmaz.
 *
 * Bunun için arka uç her izlenen bağlantının yazısını ve rolünü bilmeli
 * (skynotify-backend bileti B-2, önerilen alanlar: label, label_source, role).
 * Bugünkü arka uç (c6fb1337) yalnız id, position ve url veriyor, sistem
 * bağlantılarını da sayıyor. Bu alanlar gelmeden bağlantı bölümü, Tıklayan
 * sayısı ve Tıkladı sütunu hiç gösterilmez: yanlış veri yerine yok.
 */

export type LinkFacts = Readonly<{
  id?: number;
  link_id?: number;
  position?: number;
  url?: string | null;
  /** B-2: the link's text in the mail; an image link's alt text. */
  label?: string | null;
  /** B-2: where the label came from: the link's text, an image's alt, or nothing. */
  label_source?: 'text' | 'alt' | 'none' | null;
  /** B-2: `content`, a link the mail itself has; `system`, one the frame adds. */
  role?: 'content' | 'system' | null;
  clicks?: number;
  unique_clickers?: number;
}>;

/** Whether the backend says what each link is (B-2): every link carries its role. */
export function linkFactsServed(links: readonly LinkFacts[]): boolean {
  return links.every((link) => link.role === 'content' || link.role === 'system');
}

/** The mail's own buttons and links; none at all until the backend says which they are (B-2). */
export function mailLinks<T extends LinkFacts>(links: readonly T[]): T[] {
  if (!linkFactsServed(links)) return [];
  return links.filter((link) => link.role === 'content' && Boolean(link.url));
}

/** "yildizskylab.com/haber/eylul-bulteni", shortened; the whole address goes in the title. */
export function linkTarget(url: string | null | undefined): string {
  if (!url) return '';
  try {
    const parsed = new URL(url);
    const path = parsed.pathname === '/' ? '' : parsed.pathname;
    const short = `${parsed.host.replace(/^www\./, '')}${path}`;
    return short.length > 40 ? `${short.slice(0, 39)}…` : short;
  } catch {
    return url;
  }
}

function host(url: string | null | undefined): string {
  try {
    return url ? new URL(url).host.replace(/^www\./, '') : '';
  } catch {
    return '';
  }
}

const PLACE = ['üstte', 'ortada', 'altta'];

/**
 * A link's name: its text in the mail, an image's alt text, or "Görsel:
 * host" for an image with neither. Two links with the same name and target
 * are told apart by where they sit ("Kayıt ol · üstte", "· altta").
 */
export function linkNames<T extends LinkFacts>(links: readonly T[]): Map<T, string> {
  const base = links.map((link) => {
    const label = link.label?.trim();
    if (label) return label;
    return `Görsel: ${host(link.url)}`;
  });
  const names = new Map<T, string>();
  links.forEach((link, index) => {
    const same = links.map((other, i) => ({ other, i })).filter(({ other, i }) => base[i] === base[index] && other.url === link.url);
    if (same.length < 2) {
      names.set(link, base[index]);
      return;
    }
    const order = same.findIndex(({ i }) => i === index);
    const place = same.length === 2 ? (order === 0 ? PLACE[0] : PLACE[2]) : order === 0 ? PLACE[0] : order === same.length - 1 ? PLACE[2] : PLACE[1];
    names.set(link, `${base[index]} · ${place}`);
  });
  return names;
}
