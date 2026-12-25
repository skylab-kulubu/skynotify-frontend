'use client';

// While SkyNotify runs with MAIL_SENDER=paused, as during a restore from backup
// (skynotify-backend ticket 28), a send is queued and never goes out. The home
// screen and the send list say so above everything else, with no way to close
// it: the notice lasts as long as the pause.

import { SENDER_PAUSED_TEXT } from '@/lib/sends';
import { Notice } from '@skylab-kulubu/skylcn-ui';

export function SenderPausedNotice() {
  return <Notice tone="warning">{SENDER_PAUSED_TEXT}</Notice>;
}
