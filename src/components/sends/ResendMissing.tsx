'use client';

// "Eksik kalanlara gönder" among a News send's header actions, for a direct
// sender: asks first, saying who gets the mail and which version goes. The
// extra send is a send of its own, so its page opens with the outcome in its
// notice. A refusal is said in the dialog.

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { UserPlus } from 'lucide-react';
import type { OverflowAction } from '@skylab-kulubu/skylcn-ui';
import { PanelDialog, PrimaryActions } from '@/components/common/PanelDialog';
import { useConsole } from '@/components/layout/ConsoleContext';
import { asApiError } from '@/lib/api/errors';
import { useApi } from '@/lib/api/react';
import { offersResend, resendMissing, resendPlan, resendRefusal, resendResultText } from '@/lib/news-source';
import { flashNotice } from '@/lib/notice';
import { sendHref, type Send } from '@/lib/sends';

export function useResendMissing(
  send: Send,
  /** Reads the send again quietly: a refusal means the page is behind. */
  onRefresh: () => Promise<unknown>,
): { action: OverflowAction | null; dialog: ReactNode } {
  const api = useApi();
  const router = useRouter();
  const { can } = useConsole().access;
  // The send as the dialog opened on it: a refusal reads the send again, and the dialog keeps what was asked.
  const [opened, setOpened] = useState<Send | null>(null);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<ReturnType<typeof resendRefusal> | null>(null);
  // Refused for what the send or its audience is: asking again would get the same answer.
  const [refused, setRefused] = useState(false);
  const offered = offersResend(send, can);

  function start() {
    setRefusal(null);
    setRefused(false);
    setOpened(send);
  }

  async function run() {
    setBusy(true);
    setRefusal(null);
    try {
      const result = await resendMissing(api, send.id);
      flashNotice(sendHref(result.id), { tone: 'success', text: resendResultText(result) });
      router.push(sendHref(result.id));
    } catch (error) {
      setRefusal(resendRefusal(error));
      const { status } = asApiError(error);
      if (status >= 400 && status < 500 && status !== 429) setRefused(true);
      if (status === 409) await onRefresh();
      setBusy(false);
    }
  }

  if (!offered && !opened) return { action: null, dialog: null };

  return {
    action: offered ? { key: 'resend', label: 'Eksik kalanlara gönder', icon: UserPlus, onSelect: start } : null,
    dialog: (
      <PanelDialog isOpen={opened !== null} onClose={busy ? () => {} : () => setOpened(null)} title="Eksik kalanlara gönderilsin mi?">
        {resendPlan(opened ?? send).map((line, index) => (
          <p key={line} className={index === 0 ? 'text-foreground' : 'mt-1 text-xs text-muted-foreground'}>
            {line}
          </p>
        ))}
        {refusal ? (
          <p role="alert" className="mt-3 text-xs text-destructive">
            {refusal.text}
            {refusal.openId ? (
              <>
                {' '}
                <Link href={sendHref(refusal.openId)} className="text-skylab-300 hover:underline">
                  Ek gönderime git
                </Link>
              </>
            ) : null}
          </p>
        ) : null}
        <PrimaryActions
          onCancel={() => setOpened(null)}
          onConfirm={() => void run()}
          cancelLabel="Vazgeç"
          confirmLabel="Gönder"
          pendingLabel="Gönderiliyor…"
          isPending={busy}
          confirmDisabled={refused}
        />
      </PanelDialog>
    ),
  };
}
