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
  retryButtonCount,
  retryErrorText,
  retryFailed,
  retryPlan,
  retryResultText,
  uncertainCount,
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
  const [open, setOpen] = useState(false);
  const [withUncertain, setWithUncertain] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const count = retryButtonCount(send, { roles, sub: user.sub });
  if (count === null) return null;

  const offers = offersUncertain(send, roles);
  const chosen = offers && withUncertain;
  const plan = retryPlan(send, chosen);

  function start() {
    setWithUncertain(false);
    setProblem(null);
    setOpen(true);
  }

  async function run() {
    setBusy(true);
    setProblem(null);
    try {
      const result = await retryFailed(api, send.id, chosen);
      setOpen(false);
      onNotice({ tone: 'success', text: retryResultText(result) });
      await onChanged();
    } catch (error) {
      setProblem(retryErrorText(error));
      // A refusal for what the send holds now (nothing left, past the window): its figures are read again.
      if (asApiError(error).status === 409) await onChanged();
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button variant="outline" size="sm" onClick={start}>
        <RotateCcw aria-hidden />
        Başarısızları yeniden dene ({formatCount(count)})
      </Button>
      <PanelDialog isOpen={open} onClose={busy ? () => {} : () => setOpen(false)} title="Başarısızlar yeniden denensin mi?">
        <p className="text-foreground">{formatCount(plan.count)} alıcıya yeniden denenecek.</p>
        {plan.stays ? <p className="mt-1 text-xs text-muted-foreground">Denenmeyecek: {plan.stays}</p> : null}
        {send.paused_at ? <p className="mt-1 text-xs text-muted-foreground">Gönderim duraklatılmış; sürdürünce gider.</p> : null}
        {offers ? (
          <CheckboxCard
            className="mt-3"
            checked={withUncertain}
            onCheckedChange={(checked) => setWithUncertain(checked === true)}
            disabled={busy}
            label={`Gitmiş olabilecek ${formatCount(uncertainCount(send))} alıcıyı da dene`}
            description="Posta gitmiş olabilir; ikinci kez gidebilir."
          />
        ) : null}
        {problem ? (
          <p role="alert" className="mt-3 text-xs text-destructive">
            {problem}
          </p>
        ) : null}
        <PrimaryActions
          onCancel={() => setOpen(false)}
          onConfirm={() => void run()}
          cancelLabel="Vazgeç"
          confirmLabel="Yeniden dene"
          pendingLabel="Deneniyor…"
          isPending={busy}
        />
      </PanelDialog>
    </>
  );
}
