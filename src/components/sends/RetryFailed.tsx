'use client';

// "Başarısızları yeniden dene (N)" by a send's figures (hub ticket
// skymail-motor-ve-kutu 11; skynotify-backend motor 05): asks first, saying how
// many go back and what stays; to who oversees every send it also offers the
// mails that may have gone out, apart and with a warning (MK5). The outcome is
// said in the page's notice.

import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { Button, CheckboxCard } from '@skylab-kulubu/skylcn-ui';
import { PanelDialog, PrimaryActions } from '@/components/common/PanelDialog';
import { useConsole } from '@/components/layout/ConsoleContext';
import { asApiError } from '@/lib/api/errors';
import { useApi } from '@/lib/api/react';
import type { NoticeData } from '@/lib/notice';
import {
  offersUncertain,
  retryButton,
  retryErrorText,
  retryFailed,
  retryPlan,
  retryResultText,
  retryableUncertain,
} from '@/lib/send-retry';
import { formatCount, type Send } from '@/lib/sends';

export function RetryFailed({
  send,
  onChanged,
  onNotice,
}: {
  send: Send;
  onChanged: () => Promise<void>;
  onNotice: (notice: NoticeData) => void;
}) {
  const api = useApi();
  const { roles, user } = useConsole();
  // The send as the dialog opened on it: a refusal reads the send again, and the dialog keeps saying what was asked.
  const [opened, setOpened] = useState<Send | null>(null);
  const [withUncertain, setWithUncertain] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // Refused for what the send holds (409) or for the viewer's role (403): asking again would get the same answer.
  const [refused, setRefused] = useState(false);
  const button = retryButton(send, { roles, sub: user.sub });
  if (!button && !opened) return null;

  const shown = opened ?? send;
  const offers = offersUncertain(shown, roles);
  // With only the uncertain rows left, they are the one choice: the box is ticked and stays so.
  const onlyUncertain = (shown.retryable ?? 0) === 0;
  const chosen = offers && (withUncertain || onlyUncertain);
  const plan = retryPlan(shown, chosen);

  function start() {
    setWithUncertain(false);
    setProblem(null);
    setRefused(false);
    setOpened(send);
  }

  async function run() {
    setBusy(true);
    setProblem(null);
    try {
      const result = await retryFailed(api, send.id, chosen);
      setOpened(null);
      onNotice({ tone: 'success', text: retryResultText(result) });
      await onChanged();
    } catch (error) {
      setProblem(retryErrorText(error));
      const status = asApiError(error).status;
      if (status === 409 || status === 403) setRefused(true);
      // A refusal for what the send holds now (nothing left, past the window): its figures are read again.
      if (status === 409) await onChanged();
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {button ? (
        <Button variant="outline" size="sm" onClick={start}>
          <RotateCcw aria-hidden />
          {button.label}
        </Button>
      ) : null}
      <PanelDialog isOpen={opened !== null} onClose={busy ? () => {} : () => setOpened(null)} title="Başarısızlar yeniden denensin mi?">
        <p className="text-foreground">{formatCount(plan.count)} alıcıya yeniden denenecek.</p>
        {plan.stays ? <p className="mt-1 text-xs text-muted-foreground">Denenmeyecek: {plan.stays}</p> : null}
        {shown.paused_at ? <p className="mt-1 text-xs text-muted-foreground">Gönderim duraklatılmış; sürdürünce gider.</p> : null}
        {offers ? (
          <CheckboxCard
            className="mt-3"
            checked={chosen}
            onCheckedChange={(checked) => setWithUncertain(checked === true)}
            disabled={busy || onlyUncertain}
            label={`Gitmiş olabilecek ${formatCount(retryableUncertain(shown))} alıcıyı ${onlyUncertain ? 'dene' : 'da dene'}`}
            description="Posta gitmiş olabilir; ikinci kez gidebilir."
          />
        ) : null}
        {problem ? (
          <p role="alert" className="mt-3 text-xs text-destructive">
            {problem}
          </p>
        ) : null}
        <PrimaryActions
          onCancel={() => setOpened(null)}
          onConfirm={() => void run()}
          cancelLabel="Vazgeç"
          confirmLabel="Yeniden dene"
          pendingLabel="Deneniyor…"
          isPending={busy}
          confirmDisabled={refused}
        />
      </PanelDialog>
    </>
  );
}
