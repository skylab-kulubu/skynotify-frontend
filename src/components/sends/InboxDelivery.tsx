import { Section } from '@skylab-kulubu/skylcn-ui';
import { Facts } from '@/components/common/Facts';
import { goesToInbox, inboxSkips } from '@/lib/send-channels';
import { formatCount, type Send } from '@/lib/sends';

/**
 * Uygulama içi kutu, under a send's Teslim: how many items were written and
 * who got none, by why; and what the items say. Whether one was read is not
 * told. Nothing for a send without the inbox.
 */
export function InboxDelivery({ send }: { send: Pick<Send, 'channels' | 'inbox' | 'inbox_counts'> }) {
  if (!goesToInbox(send)) return null;
  const { inbox, inbox_counts: counts } = send;
  const skips = counts ? inboxSkips(counts) : [];
  return (
    <Section
      aria-label="Uygulama içi kutu"
      title="Uygulama içi kutu"
      level={2}
      action={counts ? <span className="text-2xs text-subtle-foreground tabular-nums">{formatCount(counts.written)} kişiye yazıldı</span> : undefined}
    >
      <div className="space-y-2">
        {skips.length > 0 ? <p className="text-2xs text-muted-foreground tabular-nums">Yazılmadı: {skips.join(' · ')}</p> : null}
        {inbox ? (
          <Facts
            items={[
              { label: 'Başlık', value: inbox.title },
              ...(inbox.summary ? [{ label: 'Özet', value: <span className="whitespace-pre-line">{inbox.summary}</span> }] : []),
              ...(inbox.link ? [{ label: 'Bağlantı', value: inbox.link }] : []),
            ]}
          />
        ) : null}
        {!counts && !inbox ? <p className="text-xs text-muted-foreground">Bilgi yok.</p> : null}
      </div>
    </Section>
  );
}
