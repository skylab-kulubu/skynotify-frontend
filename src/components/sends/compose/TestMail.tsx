'use client';

// "Test postası": the mail Gözden geçir shows, sent to a few addresses to
// look at in a real mailbox (send-form/test-mail.ts). It says which fields
// are empty, and what became of each address. The window stays open: another
// test is one press away.

import { useState } from 'react';
import { Notice } from '@skylab-kulubu/skylcn-ui';
import { FormTextArea } from '@/components/common/FormField';
import { PanelDialog, PrimaryActions } from '@/components/common/PanelDialog';
import { useApi } from '@/lib/api/react';
import { blankFields, sendTestMail, testAddresses, testFailure, testOutcomes, testsLeft, type TestMail, type TestMailAnswer } from '@/lib/send-form/test-mail';
import type { VariableLabel } from '@/lib/variable-labels';
import { personText } from './ConfirmSend';

/** What the window tests, as the form had it when it opened. */
export type Testing = Readonly<{ mail: TestMail; what: string; labels?: readonly VariableLabel[] | null }>;

export function TestMailDialog({
  testing: { mail, what, labels },
  to,
  onTo,
  onClose,
}: {
  testing: Testing;
  /** The addresses as written, kept when the window closes. */
  to: string;
  onTo: (to: string) => void;
  onClose: () => void;
}) {
  const api = useApi();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [sent, setSent] = useState<{ addresses: string[]; answer: TestMailAnswer } | null>(null);
  const blank = blankFields(mail, sent?.answer.missing, labels);
  const { sample_recipient: sample } = mail;

  async function send() {
    if (busy) return;
    const written = testAddresses(to);
    setProblem(written.ok ? null : written.problem);
    if (!written.ok) return;
    setBusy(true);
    setFailure(null);
    setSent(null);
    try {
      setSent({ addresses: written.addresses, answer: await sendTestMail(api, mail, written.addresses) });
    } catch (error) {
      setFailure(await testFailure(api, error, mail.template_id));
    }
    setBusy(false);
  }

  return (
    <PanelDialog isOpen onClose={busy ? () => {} : onClose} title="Test postası">
      <div className="space-y-4">
        <dl className="space-y-2">
          <div>
            <dt className="text-xs text-subtle-foreground">Gönderilecek</dt>
            <dd className="break-words text-foreground">{what}</dd>
          </div>
          <div>
            <dt className="text-xs text-subtle-foreground">Örnek alıcı</dt>
            <dd className="break-words text-foreground">{sample ? personText({ name: sample.full_name, email: sample.email }) : 'Sen'}</dd>
          </div>
        </dl>
        {blank.length > 0 ? <p className="text-xs text-warning">Boş kalan alanlar: {blank.join(', ')}</p> : null}
        <FormTextArea
          label="Adresler"
          hint="En çok 5 adres, her satıra bir tane. Konusu “[TEST]” ile başlar."
          error={problem}
          rows={3}
          value={to}
          onChange={(event) => onTo(event.target.value)}
          disabled={busy}
        />
        {failure ? <Notice tone="danger">{failure}</Notice> : null}
        {sent ? (
          <Notice tone={sent.answer.queued === sent.addresses.length ? 'success' : 'warning'}>
            <ul aria-label="Test sonucu" className="space-y-0.5 break-words">
              {testOutcomes(sent.addresses, sent.answer).map(({ address, text }, index) => (
                <li key={index}>
                  {address}: {text}
                </li>
              ))}
            </ul>
            <p className="mt-1 text-xs">{testsLeft(sent.answer.remaining)}</p>
          </Notice>
        ) : null}
      </div>
      <PrimaryActions
        onCancel={onClose}
        cancelLabel={sent ? 'Kapat' : undefined}
        onConfirm={() => void send()}
        confirmLabel="Gönder"
        pendingLabel="Gönderiliyor…"
        isPending={busy}
      />
    </PanelDialog>
  );
}
