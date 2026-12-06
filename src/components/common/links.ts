/**
 * A mail's buttons and links (hub spec skynotify-frontend-rewrite §2.7;
 * Yusuf 06.12: "buton varsa buton vardır"). A link is never shown by its
 * place ("1. bağlantı", "Bağlantı 1", "Bilinmeyen bağlantı"): only the
 * buttons and links the mail itself has, each by its text in the mail and
 * its target. The links the frame adds (the header's club name, KVKK, the
 * footer, unsubscribe) are not buttons.
 *
 * The backend says which is which from skynotify-backend ticket B-2 on
 * (hub ticket 22): each tracked link carries `label`, `label_source` and
 * `role`. Until then (`role` empty) no link is shown at all: no data rather
 * than wrong data. Not to be confused with the news form's `mailLinks`
 * (src/lib/news-send.ts), the links a news mail is built with.
 */

export type LinkLabelSource = 'text' | 'alt' | 'none' | 'personal';

export type LinkFacts = Readonly<{
  /** `clicks_by_link[].id`. */
  id?: number;
  /** `clicked_links[].link_id`. */
  link_id?: number;
  position?: number;
  /** Cleared a year after the send (`url_cleared_reason`); the role stays. */
  url?: string | null;
  /** B-2: the link's text in the mail; an image link's alt text. */
  label?: string | null;
  /**
   * B-2: where the label came from: the link's `text`, an image's `alt`;
   * `none`, an image link without alt text; `personal`, text that differed
   * from recipient to recipient, not kept (it is personal data).
   */
  label_source?: LinkLabelSource | null;
  /** B-2: `content`, a link the mail itself has; `system`, one the frame adds. */
  role?: 'content' | 'system' | null;
  clicks?: number;
  unique_clickers?: number;
}>;

/**
 * The mail's own buttons and links: the rows B-2 marks `content`. A row
 * without a role (a send before B-2, a backend without it) and a `system`
 * row are never one, so a send before B-2 has none. A row whose address and
 * text were cleared after a year stays, so its clicks still count.
 */
export function mailButtons<T extends LinkFacts>(links: readonly T[] | null | undefined): T[] {
  return (links ?? []).filter((link) => link.role === 'content');
}

/** A link's target as it reads in a narrow column: host without www and the path, "yildizskylab.com/haber/eylul-bulteni"; the whole address goes in the title. */
export function linkTarget(url: string | null | undefined): string {
  if (!url) return '';
  try {
    const parsed = new URL(url);
    const path = parsed.pathname === '/' ? '' : parsed.pathname;
    const short = `${parsed.host.replace(/^www\./, '')}${readable(path)}`;
    return short.length > 40 ? `${short.slice(0, 39)}…` : short;
  } catch {
    return url;
  }
}

/** A path as it reads: "/haber/%C3%B6zel" → "/haber/özel"; one that does not decode, as it came. */
function readable(path: string): string {
  try {
    return decodeURI(path);
  } catch {
    return path;
  }
}

function host(url: string | null | undefined): string {
  if (!url) return '';
  try {
    return new URL(url).host.replace(/^www\./, '');
  } catch {
    return '';
  }
}

/** One link's name before two alike are told apart; empty when nothing is left to name it by. */
function baseName(link: LinkFacts): string {
  // Text that was personal is not kept: the link goes by its target.
  if (link.label_source === 'personal') return linkTarget(link.url);
  const label = link.label?.trim();
  if (label) return label;
  // An image link without alt text: "Görsel: host".
  if (link.label_source === 'none') {
    const name = host(link.url);
    return name ? `Görsel: ${name}` : '';
  }
  // Text or alt text cleared after a year: only the target is left, if that.
  return linkTarget(link.url);
}

const TOP = 'üstte';
const MIDDLE = 'ortada';
const BOTTOM = 'altta';

/**
 * Each link's name: its text in the mail, an image's alt text, its target
 * when the text was personal, or "Görsel: host" for an image link without
 * alt text. Two links with the same name and target are told apart by where
 * they sit in the mail, by `position` (else the order given): "Kayıt ol ·
 * üstte", "· altta", a third between them "· ortada". An empty name says
 * nothing is left to name the link by (its address and text cleared): the
 * screen shows no placeholder for it.
 *
 * Call it with the send's whole link list (`clicks_by_link`) and look a
 * clicked link up by its id: a recipient's clicks alone would not see the
 * twin they were told apart from.
 */
export function linkNames<T extends LinkFacts>(links: readonly T[]): Map<T, string> {
  const base = links.map(baseName);
  const names = new Map<T, string>();
  links.forEach((link, index) => {
    if (!base[index]) {
      names.set(link, '');
      return;
    }
    const same = links.map((_, i) => i).filter((i) => base[i] === base[index] && (links[i].url ?? '') === (link.url ?? ''));
    if (same.length < 2) {
      names.set(link, base[index]);
      return;
    }
    const at = (i: number) => links[i].position ?? i;
    const order = [...same].sort((x, y) => at(x) - at(y) || x - y).indexOf(index);
    const place = order === 0 ? TOP : order === same.length - 1 ? BOTTOM : MIDDLE;
    names.set(link, `${base[index]} · ${place}`);
  });
  return names;
}
