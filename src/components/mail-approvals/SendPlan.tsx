'use client';

// What an approval would do, said before it is given: the channels with at
// most how many people each, and when it goes; and the inbox item as its
// people would read it. A backend before the channels says none of these, and
// nothing is drawn.

import { Notice } from '@skylab-kulubu/skylcn-ui';
import { Facts, type Fact } from '@/components/common/Facts';
import type { MailApproval } from '@/lib/mail-approvals/approvals';
import { channelReach, goesWhen, reachText } from '@/lib/mail-approvals/plan';
import type { InboxMessage } from '@/lib/send-channels';

/** Kanallar and Gidiş as rows, for the facts of the page and of the confirmation. */
export function planFacts(approval: MailApproval, now: Date = new Date()): Fact[] {
  const reach = channelReach(approval);
  const when = goesWhen(approval, now);
  return [
    ...(reach
      ? [
          {
            label: reach.length > 1 ? 'Kanallar' : 'Kanal',
            value: reach.map((channel) => (
              <span key={channel.channel} className="block">
                {reachText(channel)}
                {channel.notes.map((note) => (
                  <span key={note} className="block text-xs text-muted-foreground">
                    {note}
                  </span>
                ))}
              </span>
            )),
          },
        ]
      : []),
    ...(when ? [{ label: 'Gidiş', value: when }] : []),
  ];
}

export function SendPlan({ approval, now }: { approval: MailApproval; now?: Date }) {
  const items = planFacts(approval, now);
  return items.length > 0 ? <Facts items={items} className="rounded-md border border-border-subtle px-3 py-2.5" /> : null;
}

/** The inbox item: its title, summary and link as plain text. Its text is erased with an account it named. */
export function InboxCard({ message }: { message: InboxMessage | null }) {
  return (
    <section aria-label="Uygulama içi kutu" className="space-y-2">
      <h3 className="text-xs font-medium text-muted-foreground">Uygulama içi kutu</h3>
      {message ? (
        <div className="space-y-1 rounded-lg border border-border-subtle bg-card px-3.5 py-3">
          <p className="text-sm font-medium break-words text-foreground">{message.title || 'Başlık yok'}</p>
          {message.summary ? <p className="text-sm break-words whitespace-pre-line text-secondary-foreground">{message.summary}</p> : null}
          {message.link ? <p className="text-2xs break-all text-subtle-foreground">{message.link}</p> : null}
        </div>
      ) : (
        <Notice tone="warning">Kutu metni silindi: içinde adı geçen bir hesap silinmiş. Yeniden yazılmadan gönderilemez.</Notice>
      )}
    </section>
  );
}
