'use client';

/**
 * Whether who opens the template's sends' content in the panel is recorded
 * (the template is sensitive: its link clicks are not counted either).
 * Nothing is hidden either way (B8, Yusuf 2026-11-24): whoever reads sends
 * reads their content as sent. Changed after a confirmation. A template whose mail carries a credential is locked
 * sensitive; its switch is on and cannot be turned off. The server records
 * who changed it.
 */
import { useState } from 'react';
import { Notice, ToggleRow } from '@skylab-kulubu/skylcn-ui';
import { PanelDialog, PrimaryActions } from '@/components/common/PanelDialog';
import { apiErrorMessage } from '@/lib/api/errors';
import { useApi } from '@/lib/api/react';
import { contentVisibility, setContentSensitive, type MailTemplate } from '@/lib/templates';
import { Disclosure } from './EditorParts';

export function ContentVisibilityPanel({ template }: { template: MailTemplate }) {
  const api = useApi();
  const [current, setCurrent] = useState(template);
  const [asking, setAsking] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const visibility = contentVisibility(current);
  if (!visibility) return null;

  async function confirm(record: boolean) {
    setBusy(true);
    setError(null);
    try {
      setCurrent(await setContentSensitive(api, current.id, record));
      setAsking(null);
    } catch (reason) {
      setError(apiErrorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Gönderilen içerik">
      <Disclosure title="Gönderilen içerik" summary={visibility.summary} attention={error !== null}>
        <ToggleRow
          title="İçeriği açanları kaydet"
          description={visibility.text}
          checked={visibility.recorded}
          disabled={visibility.locked || busy}
          onCheckedChange={(checked: boolean) => {
            setError(null);
            setAsking(checked);
          }}
        />
        {error && asking === null ? <Notice tone="danger">{error}</Notice> : null}
      </Disclosure>
      {asking !== null ? (
        <PanelDialog
          isOpen
          onClose={() => (busy ? undefined : setAsking(null))}
          title={asking ? 'İçeriği açanlar kaydedilsin mi?' : 'İçeriği açanlar kaydedilmesin mi?'}
        >
          <p>
            {asking
              ? `“${current.name}” ile gönderilen postaların, eskiler dahil, içeriğini panelde açan herkes kaydedilir. Bundan sonraki gönderimlerde bağlantı tıklamaları sayılmaz.`
              : `“${current.name}” ile bundan sonra gönderilen postaların içeriğini açanlar kaydedilmez. Postada kod ya da tek kullanımlık bağlantı varsa kapatma.`}
          </p>
          {error ? (
            <div className="mt-3">
              <Notice tone="danger">{error}</Notice>
            </div>
          ) : null}
          <PrimaryActions
            onCancel={() => setAsking(null)}
            onConfirm={() => void confirm(asking)}
            confirmLabel={asking ? 'Kaydı aç' : 'Kaydı kapat'}
            pendingLabel="Kaydediliyor…"
            isPending={busy}
          />
        </PanelDialog>
      ) : null}
    </section>
  );
}
