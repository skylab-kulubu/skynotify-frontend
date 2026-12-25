'use client';

// A scheduled News send whose record has another version on the site now, or
// is not published any more. A changed one still goes as it was scheduled; who
// may change the send takes the new version here, and its time stays. One not
// published when its time comes does not go.

import { useState } from 'react';
import { Button, Notice } from '@skylab-kulubu/skylcn-ui';
import { useConsole } from '@/components/layout/ConsoleContext';
import { asApiError } from '@/lib/api/errors';
import { useApi } from '@/lib/api/react';
import type { NoticeData } from '@/lib/notice';
import { changesSchedule } from '@/lib/send-controls';
import { changeSchedule, scheduleRefusal, sendWaits, unanswered } from '@/lib/send-schedule';
import type { Send } from '@/lib/sends';

export function SourceChanged({
  send,
  onNotice,
  onChanged,
}: {
  send: Send;
  onNotice: (notice: NoticeData) => void;
  onChanged: () => Promise<void>;
}) {
  const api = useApi();
  const { access: { can }, user } = useConsole();
  const [busy, setBusy] = useState(false);
  const { source, schedule } = send;
  if (!source || !sendWaits(send)) return null;
  const gone = source.current_state === 'not_published';
  if (!gone && !source.changed) return null;

  async function refresh() {
    setBusy(true);
    try {
      await changeSchedule(api, send.id, { refresh_source: true, ...(schedule?.revision === undefined ? {} : { revision: schedule.revision }) });
      onNotice({ tone: 'success', text: 'Gönderim haberin yeni hâliyle güncellendi. Gidiş zamanı aynı.' });
    } catch (thrown) {
      const error = asApiError(thrown);
      const cause = unanswered(error);
      onNotice({ tone: 'error', text: cause ? `${cause} Güncelleme yapılmış olabilir; gönderim yeniden yüklendi.` : scheduleRefusal(error) });
    }
    await onChanged();
    setBusy(false);
  }

  return gone ? (
    <Notice tone="warning" title="Haber artık yayında değil">
      Gidiş saatinde de yayında değilse gönderilmez.
    </Notice>
  ) : (
    <Notice tone="warning" title="Haber zamanlandıktan sonra değişti">
      <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span>Gönderim zamanlandığı hâliyle gider.</span>
        {changesSchedule(send, { can, sub: user.sub }) ? (
          <Button variant="outline" size="sm" onClick={() => void refresh()} disabled={busy}>
            {busy ? 'Güncelleniyor…' : 'Yeni hâlini al'}
          </Button>
        ) : null}
      </span>
    </Notice>
  );
}
