import { Inbox, Mail } from 'lucide-react';
import { channelsText, goesByMail, goesToInbox, type SendChannels } from '@/lib/send-channels';

/** In a list, where a send goes besides the mail every send is: nothing for one that goes by mail alone. */
export function ChannelIcons({ channels }: { channels?: SendChannels | null }) {
  if (!goesToInbox({ channels })) return null;
  const text = channelsText(channels) ?? undefined;
  return (
    <span role="img" aria-label={`Kanal: ${text}`} title={text} className="inline-flex shrink-0 items-center gap-1 text-subtle-foreground">
      {goesByMail({ channels }) ? <Mail className="size-3.5" strokeWidth={1.75} aria-hidden /> : null}
      <Inbox className="size-3.5" strokeWidth={1.75} aria-hidden />
    </span>
  );
}
