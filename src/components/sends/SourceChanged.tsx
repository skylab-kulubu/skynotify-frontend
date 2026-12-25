'use client';

// A scheduled News send whose record has another version on the site now, or
// is not published any more. A changed one still goes as it was scheduled; who
// may change the send takes the new version here, and its time stays. Once core
// approved what it mails, that is what goes: another text takes another send.
// One not published when its time comes does not go. While the site does not
// answer, the page says that it cannot tell.

import { useState } from 'react';
import { Button, Notice } from '@skylab-kulubu/skylcn-ui';
import { useConsole } from '@/components/layout/ConsoleContext';
import { asApiError } from '@/lib/api/errors';
import { useApi, useApiLoad } from '@/lib/api/react';
import { fetchNewsApproved } from '@/lib/news-send';
import type { NoticeData } from '@/lib/notice';
import { changesSchedule } from '@/lib/send-controls';
import { SCHEDULE_APPROVED, changeSchedule, scheduleRefusal, sendWaits, unanswered } from '@/lib/send-schedule';
import type { Send } from '@/lib/sends';

type Props = {
  send: Send;
  onNotice: (notice: NoticeData) => void;
  onChanged: () => Promise<void>;
};

export function SourceChanged(props: Props) {
  const { source } = props.send;
  if (!source || !sendWaits(props.send)) return null;
  if (source.current_state === 'not_published') {
    return (
      <Notice tone="warning" title="Haber artık yayında değil">
        Gidiş saatinde de yayında değilse gönderilmez.
      </Notice>
    );
  }
  if (source.current_state === 'unavailable') return <p className="text-xs text-muted-foreground">Haberin son hâli şu an okunamıyor.</p>;
  return source.changed ? <NewerVersion {...props} /> : null;
}

function NewerVersion({ send, onNotice, onChanged }: Props) {
  const api = useApi();
  const { access: { can }, user } = useConsole();
  const [busy, setBusy] = useState(false);
  /** The server said it was approved, after the page had read that it was not. */
  const [refused, setRefused] = useState(false);
  const { schedule } = send;
  const changes = changesSchedule(send, { can, sub: user.sub });
  const approval = useApiLoad((client, signal) => fetchNewsApproved(client, send.id, signal), `news-approved:${send.id}:${schedule?.revision}`);
  const approved = refused || (approval.status === 'success' && approval.data);

  async function refresh() {
    setBusy(true);
    try {
      await changeSchedule(api, send.id, { refresh_source: true, ...(schedule?.revision === undefined ? {} : { revision: schedule.revision }) });
      onNotice({ tone: 'success', text: 'Gönderim haberin yeni hâliyle güncellendi. Gidiş zamanı aynı.' });
    } catch (thrown) {
      const error = asApiError(thrown);
      const cause = unanswered(error);
      if (error.code === SCHEDULE_APPROVED) setRefused(true);
      onNotice({ tone: 'error', text: cause ? `${cause} Güncelleme yapılmış olabilir; gönderim yeniden yüklendi.` : scheduleRefusal(error) });
    }
    await onChanged();
    setBusy(false);
  }

  if (approved) {
    return (
      <Notice tone="warning" title="Haber onaylandıktan sonra değişti">
        Gönderim onaylanan hâliyle gider.{changes ? ' Yeni hâli gitsin istiyorsan gönderimi iptal edip yeniden zamanla.' : ''}
      </Notice>
    );
  }
  return (
    <Notice tone="warning" title="Haber zamanlandıktan sonra değişti">
      <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span>Gönderim zamanlandığı hâliyle gider.</span>
        {/* Not while it is being asked: an approved send has nothing to take. A server that cannot say refuses it itself. */}
        {changes && approval.status !== 'loading' ? (
          <Button variant="outline" size="sm" onClick={() => void refresh()} disabled={busy}>
            {busy ? 'Güncelleniyor…' : 'Yeni hâlini al'}
          </Button>
        ) : null}
      </span>
    </Notice>
  );
}
