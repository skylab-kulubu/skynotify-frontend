'use client';

// The send form's last step (Gözden geçir): the send read back before it goes
// or is submitted for approval — to whom, what, its subject, its purpose,
// whether it is tracked — and what may be a slip in it. What used to be said
// in the last dialog is said here; the dialog only asks. The purpose's
// category and tracking are changed under "Diğer seçenekler", so they are
// read here.

import type { ReactNode } from 'react';
import { Notice } from '@skylab-kulubu/skylcn-ui';
import { SubjectText } from '@/components/mail-preview/MailPreview';
import { OWN_EVENT_SUMMARY } from '@/lib/send-form/purpose';
import type { ChannelLine } from '@/lib/send-form/delivery';
import type { InboxMessage } from '@/lib/send-channels';
import type { SkipLine } from '@/lib/send-form/skips';
import type { AudienceLine } from '@/lib/send-form/steps';

function Fact({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-border-subtle py-3 last:border-0">
      <dt className="shrink-0 text-sm text-muted-foreground">{term}</dt>
      <dd className="min-w-0 text-right text-sm break-words text-foreground">{children}</dd>
    </div>
  );
}

export function ReviewPart({
  line,
  skips = null,
  channels = null,
  inbox = null,
  what,
  subject,
  purpose,
  category,
  ownEvent,
  tracking,
  trackingNotes,
  warnings,
  guestsNote,
}: {
  line: AudienceLine | null;
  /** Who it would not reach (skips.ts): while counted, or not counted at all (null), the line is left out or says so. */
  skips?: SkipLine | 'counting' | null;
  /** The channels of a send that goes to the inbox, each with its count and who it does not reach; then `skips` says only the group's members left out. Null for mail alone. */
  channels?: readonly ChannelLine[] | null;
  /** What its inbox items say; null for mail alone. */
  inbox?: InboxMessage | null;
  /** What goes: a free announcement, or a template by name; null when no mail does. */
  what: string | null;
  /** The subject as the sample recipient gets it; null when no mail goes. */
  subject: string | null;
  /** The purpose in words; null when the send carries none. */
  purpose: string | null;
  /** A duyuru's category in words (categoryText); null for none. */
  category: string | null;
  /** The list's own event statement is ticked: said, since it sends to guests without their consent. */
  ownEvent: boolean;
  /** Open and click tracking: on, off where it may be asked for, or nothing to say. */
  tracking: 'on' | 'off' | null;
  /** What a tracked send does not count or may wait for, a sentence each. */
  trackingNotes: readonly string[];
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
          {skips && skips !== 'counting' && skips.members ? <span className="block text-muted-foreground">{skips.members}</span> : null}
        </Fact>
        {channels ? (
          <Fact term="Kanallar">
            {channels.map(({ label, count, notes }) => (
              <span key={label} className="block">
                {label}
                {count || skips === 'counting' ? <span className="text-muted-foreground">: {count ?? 'sayılıyor…'}</span> : null}
                {notes.map((note) => (
                  <span key={note} className="block text-xs text-muted-foreground">
                    {note}
                  </span>
                ))}
              </span>
            ))}
          </Fact>
        ) : null}
        {skips && !channels ? (
          <Fact term="Gitmeyecek">
            {skips === 'counting' ? (
              <span className="text-muted-foreground">sayılıyor…</span>
            ) : (
              <>
                {skips.count}
                {skips.reasons ? <span className="text-muted-foreground"> ({skips.reasons})</span> : null}
              </>
            )}
          </Fact>
        ) : null}
        {what !== null ? <Fact term="İçerik">{what}</Fact> : null}
        {subject !== null ? (
          <Fact term="Konu">
            <SubjectText subject={subject} />
          </Fact>
        ) : null}
        {inbox ? (
          <Fact term="Kutu">
            <span className="block">{inbox.title}</span>
            {inbox.summary ? <span className="block text-xs whitespace-pre-line text-muted-foreground">{inbox.summary}</span> : null}
            {inbox.link ? <span className="block text-xs break-all text-muted-foreground">{inbox.link}</span> : null}
          </Fact>
        ) : null}
        {purpose ? <Fact term="Amaç">{purpose}</Fact> : null}
        {category ? <Fact term="Kategori">{category}</Fact> : null}
        {ownEvent ? <Fact term="Beyan">{OWN_EVENT_SUMMARY}</Fact> : null}
        {tracking ? (
          <Fact term="Açılma ve tıklama">
            {tracking === 'on' ? 'Takip edilir' : 'Takip edilmez'}
            {tracking === 'on'
              ? trackingNotes.map((note) => (
                  <span key={note} className="block text-xs text-muted-foreground">
                    {note}
                  </span>
                ))
              : null}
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
