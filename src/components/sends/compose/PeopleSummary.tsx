'use client';

import Link from 'next/link';
import { RotateCcw, Send as SendIcon } from 'lucide-react';
import { ToneBadge, type Tone } from '@/components/common/ToneBadge';
import { scheduleWords } from '@/lib/send-schedule';
import { SEND_LIST_PATH, formatCount, sendHref } from '@/lib/sends';
import type { PersonOutcome } from '@/lib/send-form/send';
import { Button, Notice } from '@skylab-kulubu/skylcn-ui';
import { NavButton } from '@/components/common/NavButton';

const BADGE: Readonly<Record<PersonOutcome['status'], { tone: Tone; label: string }>> = {
  sent: { tone: 'good', label: 'Gönderime alındı' },
  final: { tone: 'bad', label: 'Açılamadı' },
  notSent: { tone: 'busy', label: 'Gönderilmedi' },
  uncertain: { tone: 'busy', label: 'Açılmış olabilir' },
};

/** The same for a send that was scheduled. */
const LATER_BADGE: typeof BADGE = {
  sent: { tone: 'idle', label: 'Zamanlandı' },
  final: { tone: 'bad', label: 'Zamanlanamadı' },
  notSent: { tone: 'busy', label: 'Zamanlanmadı' },
  uncertain: { tone: 'busy', label: 'Zamanlanmış olabilir' },
};

/** The outcomes in one sentence. */
function summaryOf(outcomes: readonly PersonOutcome[], later: boolean): string {
  const count = (status: PersonOutcome['status']) => outcomes.filter((outcome) => outcome.status === status).length;
  const sent = count('sent');
  const opened = later ? 'zamanlandı' : 'açıldı';
  if (sent === outcomes.length) return `${formatCount(sent)} kişinin hepsine gönderim ${opened}.`;
  const parts = [
    count('final') > 0 ? `${formatCount(count('final'))} kişiye ${later ? 'zamanlanamadı' : 'açılamadı'}` : null,
    count('notSent') > 0 ? `${formatCount(count('notSent'))} kişiye ${later ? 'zamanlanmadı' : 'gönderilmedi'}` : null,
    count('uncertain') > 0 ? `${formatCount(count('uncertain'))} kişiye ${later ? 'zamanlanıp zamanlanmadığı' : 'açılıp açılmadığı'} belli değil` : null,
  ].filter(Boolean);
  return `${formatCount(outcomes.length)} kişiden ${formatCount(sent)} kişiye gönderim ${opened}; ${parts.join(', ')}.`;
}

/**
 * How it went for each person: sent ones link to their send, the others say
 * why. Only those who have not got the mail for sure can be sent to again,
 * and only through a confirmation (ConfirmSend) that names who may get it
 * twice; a refusal is final.
 */
export function PeopleSummary({
  what,
  later = false,
  outcomes,
  canOpen,
  canRetry,
  busy,
  trackingNote = null,
  onRetry,
  onNew,
}: {
  /** What was sent, in words. */
  what: string;
  /** It was scheduled, not sent. */
  later?: boolean;
  outcomes: readonly PersonOutcome[];
  /** The viewer may open a send's page (`mails:read`). */
  canOpen: boolean;
  /** Someone has not got the mail for sure. */
  canRetry: boolean;
  busy: boolean;
  /** A send that asked for tracking and came back untracked. */
  trackingNote?: string | null;
  onRetry: () => void;
  onNew: () => void;
}) {
  const badge = later ? LATER_BADGE : BADGE;
  const allSent = outcomes.every((outcome) => outcome.status === 'sent');
  return (
    <section aria-labelledby="people-summary-heading" className="space-y-4">
      <div className="space-y-1">
        <h2 id="people-summary-heading" className="text-sm font-medium text-foreground">
          Gönderim sonucu
        </h2>
        <p className="text-xs text-subtle-foreground">{what}</p>
      </div>
      <Notice tone={allSent && !trackingNote ? 'success' : 'warning'}>
        {summaryOf(outcomes, later)}
        {trackingNote ? ` ${trackingNote}` : ''}
      </Notice>
      <ul className="divide-y divide-border-subtle rounded-lg border border-border" aria-label="Kişiler">
        {outcomes.map((outcome) => (
          <li key={outcome.email} className="flex flex-col gap-1.5 px-4 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
            <div className="min-w-0">
              <p className="text-sm break-words text-foreground">{outcome.name || outcome.email}</p>
              {outcome.name ? <p className="text-xs break-all text-subtle-foreground">{outcome.email}</p> : null}
              {outcome.status === 'sent' ? (
                outcome.at ? <p className="mt-1 text-xs text-muted-foreground">Gidiş: {scheduleWords(outcome.at)}</p> : null
              ) : (
                <p className={`mt-1 text-xs ${outcome.status === 'final' ? 'text-destructive' : 'text-warning'}`}>{outcome.reason}</p>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-3">
              <ToneBadge tone={badge[outcome.status].tone} label={badge[outcome.status].label} />
              {outcome.status === 'sent' && canOpen ? (
                <Link href={sendHref(outcome.sendId)} className="text-skylab-300 text-xs hover:underline">
                  Gönderimi gör
                </Link>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        {canRetry ? (
          <Button variant="primary" onClick={onRetry} disabled={busy}>
            <RotateCcw className="h-4 w-4" aria-hidden />
            {later ? 'Yeniden zamanla…' : 'Yeniden gönder…'}
          </Button>
        ) : null}
        <Button variant="outline" onClick={onNew} disabled={busy}>
          <SendIcon className="h-4 w-4" aria-hidden />
          Yeni gönderim
        </Button>
        {canOpen ? (
          <NavButton variant="outline" href={SEND_LIST_PATH} disabled={busy}>
            Gönderimlere git
          </NavButton>
        ) : null}
      </div>
    </section>
  );
}
