'use client';

/**
 * Whether the content of the template's sends opens on a send's page as sent
 * or masked (skynotify-backend, sent mail content): masked, the server hides
 * every code and one-time link and shows the rest. Either way, with a
 * confirmation. A template whose mail carries a credential is locked masked;
 * its switch is off and cannot be turned on. The server records who changed
 * it.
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

  async function confirm(show: boolean) {
    setBusy(true);
    setError(null);
    try {
      setCurrent(await setContentSensitive(api, current.id, !show));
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
          title="İçerik panelde maskesiz görünsün"
          description={visibility.text}
          checked={visibility.shown}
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
          title={asking ? 'İçerik panelde maskesiz görünsün mü?' : 'İçerik maskelensin mi?'}
        >
          <p>
            {asking
              ? `“${current.name}” ile bundan sonra gönderilen postaların içeriği (konu, gövde) gönderim sayfasında maskesiz, gönderildiği hâliyle açılabilecek: gönderene, toplu gönderimlerde gönderme yetkisi olanlara ve Notify yöneticilerine. Daha önce maskeli gönderilenler maskeli kalır. Postada kod ya da tek kullanımlık bağlantı varsa açma.`
              : `“${current.name}” ile gönderilen postaların içeriği maskeli saklanacak: kodlar ve tek kullanımlık bağlantılar gizlenir, gerisi görünür; her açılış kaydedilir. Bitmiş gönderimlerin saklanan içeriği de birkaç dakika içinde maskelenir; gizlenen değerler geri gelmez.`}
          </p>
          {error ? (
            <div className="mt-3">
              <Notice tone="danger">{error}</Notice>
            </div>
          ) : null}
          <PrimaryActions
            onCancel={() => setAsking(null)}
            onConfirm={() => void confirm(asking)}
            confirmLabel={asking ? 'Maskesiz göster' : 'Maskele'}
            pendingLabel="Kaydediliyor…"
            isPending={busy}
          />
        </PanelDialog>
      ) : null}
    </section>
  );
}
