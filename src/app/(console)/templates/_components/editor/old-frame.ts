/**
 * A stored body in the club's mail frame (emails/theme.tsx) from before the
 * frame marked its own links: its header, KVKK and credit links carry no
 * `data-skynotify-notrack`, so the tracker cannot tell them from the mail's
 * buttons and the send's button statistics stay hidden (spec §4.3, ticket 22).
 * Publishing again renders it in today's frame, which carries
 * `data-skynotify-frame` on its root.
 */
const FRAME_SIGNS = ['class="email-bg', 'kvkk-metni.pdf'] as const;
const FRAME_MARK = 'data-skynotify-frame';

/**
 * Whether today's frame marks its links (emails/theme.tsx, ticket 20). Until
 * it does, publishing again writes the same unmarked frame, so the note would
 * ask for something that changes nothing: it stays off. Ticket 20 turns it on.
 */
export const FRAME_MARKS_LINKS = false;

export function inOldFrame(html: string | null | undefined, frameMarksLinks: boolean = FRAME_MARKS_LINKS): boolean {
  if (!frameMarksLinks || !html) return false;
  if (html.includes(FRAME_MARK)) return false;
  return FRAME_SIGNS.every((sign) => html.includes(sign));
}
