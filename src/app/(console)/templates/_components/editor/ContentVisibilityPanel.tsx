'use client';

/**
 * Whether who opens the template's sends' content in the panel is recorded
 * (the template is sensitive: its link clicks are not counted either).
 * Nothing is hidden either way (B8, Yusuf 2026-11-24): whoever reads sends
 * reads their content as sent. Changed after a confirmation. A template whose mail carries a credential is locked
 * sensitive; its switch is on and cannot be turned off. The server records
 * who changed it, and the panel lists those changes under the switch.
 */
import { useEffect, useState } from 'react';
import { Button, Notice, ToggleRow } from '@skylab-kulubu/skylcn-ui';
import { PanelDialog, PrimaryActions } from '@/components/common/PanelDialog';
import { useConsole } from '@/components/layout/ConsoleContext';
import { apiErrorMessage } from '@/lib/api/errors';
import { useApi, useApiLoad } from '@/lib/api/react';
import { formatClubTime } from '@/lib/format';
import { authorLabel } from '@/lib/template-history/history';
import {
  contentSensitiveLabel,
  contentVisibility,
  fetchContentSensitiveEvents,
  setContentSensitive,
  type MailTemplate,
} from '@/lib/templates';
import { Panel } from './EditorParts';

/** How many changes show before Tümünü göster; all of them is at most a page of the API's. */
const FIRST_CHANGES = 5;
const ALL_CHANGES = 100;

/** `readOnly`: the read-only page's (a reader, DK): the setting and its changes, no switch to change it. */
export function ContentVisibilityPanel({
  template,
  readOnly = false,
  onRecorded,
}: {
  template: MailTemplate;
  readOnly?: boolean;
  /** Told whether openings are recorded now, after a change too: the editor's tab marks it. */
  onRecorded?: (recorded: boolean) => void;
}) {
  const api = useApi();
  const [current, setCurrent] = useState(template);
  const recorded = contentVisibility(current)?.recorded ?? false;
  useEffect(() => {
    onRecorded?.(recorded);
  }, [recorded, onRecorded]);
  const [asking, setAsking] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Bumped by a change, so the list of changes is read again.
  const [changes, setChanges] = useState(0);
  const visibility = contentVisibility(current);
  if (!visibility) return null;

  async function confirm(record: boolean) {
    setBusy(true);
    setError(null);
    try {
      setCurrent(await setContentSensitive(api, current.id, record));
      setAsking(null);
      setChanges((count) => count + 1);
    } catch (reason) {
      setError(apiErrorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Gönderilen içerik">
      <Panel title="Gönderilen içerik" summary={visibility.summary}>
        <ToggleRow
          title="İçeriği açanları kaydet"
          description={visibility.text}
          checked={visibility.recorded}
          disabled={readOnly || visibility.locked || busy}
          onCheckedChange={(checked: boolean) => {
            setError(null);
            setAsking(checked);
          }}
        />
        {error && asking === null ? <Notice tone="danger">{error}</Notice> : null}
        <ChangeList templateId={current.id} round={changes} />
      </Panel>
      {asking !== null && !readOnly ? (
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

/** Who changed the switch, when, from what to what; newest first. */
function ChangeList({ templateId, round }: { templateId: string; round: number }) {
  const { user } = useConsole();
  const [all, setAll] = useState(false);
  const limit = all ? ALL_CHANGES : FIRST_CHANGES;
  const state = useApiLoad((api, signal) => fetchContentSensitiveEvents(api, templateId, limit, signal), `${templateId}:${round}:${limit}`);

  if (state.status === 'loading') return null;
  if (state.status === 'error') return <p className="mt-3 text-xs text-subtle-foreground">Değişiklikler yüklenemedi.</p>;
  const { events, total } = state.data;
  return (
    <div className="mt-3 border-t border-border-subtle pt-3">
      <h3 className="text-xs font-medium text-secondary-foreground">Değişiklikler</h3>
      {events.length === 0 ? (
        <p className="mt-1 text-xs text-subtle-foreground">Bu ayar hiç değiştirilmedi.</p>
      ) : (
        <ul aria-label="Değişiklikler" className="mt-1 space-y-1 text-xs text-secondary-foreground">
          {events.map((event) => (
            <li key={event.id}>
              <span className="text-foreground">{sentenceStart(authorLabel(event.actor, user.sub ?? null))}</span>
              {`: ${contentSensitiveLabel(event.old_value)} → ${contentSensitiveLabel(event.new_value)} · `}
              <span className="tabular-nums">{formatClubTime(event.created_at)}</span>
            </li>
          ))}
        </ul>
      )}
      {!all && total > events.length ? (
        <Button variant="ghost" size="xs" className="mt-1" onClick={() => setAll(true)}>
          Tümünü göster ({total})
        </Button>
      ) : all && total > events.length ? (
        <p className="mt-1 text-xs text-subtle-foreground">En yeni {events.length} değişiklik gösteriliyor ({total} değişiklik var).</p>
      ) : null}
    </div>
  );
}

/** "sen" opens a line as "Sen". */
function sentenceStart(text: string): string {
  return text.charAt(0).toLocaleUpperCase('tr-TR') + text.slice(1);
}
