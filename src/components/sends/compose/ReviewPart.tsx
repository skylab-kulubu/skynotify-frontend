'use client';

// The send form's last step (Gözden geçir): the send read back before it goes
// or is submitted for approval — to whom, what, its subject, its purpose,
// whether it is tracked — and what may be a slip in it. What used to be said
// in the last dialog is said here; the dialog only asks. The purpose's
// category and tracking are changed under "Diğer seçenekler", so they are
// read here.

import type { ReactNode } from 'react';
import { Notice } from '@skylab-kulubu/skylcn-ui';
import type { AudienceLine } from '@/lib/send-form/steps';

function Fact({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 border-b border-border-subtle py-3 last:border-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
      <dt className="shrink-0 text-sm text-muted-foreground">{term}</dt>
      <dd className="min-w-0 text-sm break-words text-foreground sm:text-right">{children}</dd>
    </div>
  );
}

export function ReviewPart({
  line,
  what,
  subject,
  purpose,
  tracking,
  untrackedNote,
  warnings,
  guestsNote,
}: {
  line: AudienceLine | null;
  /** What goes: a free announcement, or a template by name. */
  what: string;
  /** The subject as the sample recipient gets it. */
  subject: string;
  /** The purpose in words (purposeText); null when the send carries none. */
  purpose: string | null;
  /** Open and click tracking: on, off where it may be asked for, or nothing to say. */
  tracking: 'on' | 'off' | null;
  untrackedNote: string | null;
  /** What may be a slip (sendPlan's warnings), in words. */
  warnings: readonly string[];
  guestsNote: string | null;
}) {
  return (
    <div className="space-y-4">
      <dl className="rounded-md border border-border-subtle bg-card px-4">
        <Fact term="Kime">
          {line ? (
            <>
              {line.name}
              {line.count ? <span className="text-muted-foreground"> · {line.count}</span> : null}
            </>
          ) : (
            '—'
          )}
        </Fact>
        <Fact term="İçerik">{what}</Fact>
        <Fact term="Konu">{subject.trim() === '' ? '—' : subject}</Fact>
        {purpose ? <Fact term="Amaç">{purpose}</Fact> : null}
        {tracking ? (
          <Fact term="Açılma ve tıklama">
            {tracking === 'on' ? 'Takip edilir' : 'Takip edilmez'}
            {tracking === 'on' && untrackedNote ? <span className="block text-xs text-muted-foreground">{untrackedNote}</span> : null}
          </Fact>
        ) : null}
      </dl>
      {warnings.length > 0 ? (
        <Notice tone="warning">
          <p className="font-medium">Göndermeden önce bak:</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </Notice>
      ) : null}
      {guestsNote ? <Notice tone="info">{guestsNote}</Notice> : null}
    </div>
  );
}
