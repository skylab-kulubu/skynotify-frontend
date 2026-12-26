'use client';

/**
 * One Notification type (`/templates/types/<key>`): the channels it goes by
 * and its inbox text, which a templates:write may change here; what the
 * club's code decides for it, read only; and its history. The e-mail text is
 * the template of the same key, in the template editor.
 *
 * Where the server cannot change a type yet (no `revision`), the page shows
 * it and offers nothing; nor does it for a type whose items take their text
 * from the send.
 */
import Link from 'next/link';
import { useState } from 'react';
import { SearchX } from 'lucide-react';
import { Badge, Button, Notice, StateCard, ToggleRow } from '@skylab-kulubu/skylcn-ui';
import { Facts } from '@/components/common/Facts';
import { loadFailureArt } from '@/components/common/load-failure';
import { OutcomeNotice } from '@/components/common/OutcomeNotice';
import { useConsole } from '@/components/layout/ConsoleContext';
import { PageHeader } from '@/components/layout/PageHeader';
import { useApi, useApiLoad } from '@/lib/api/react';
import { formatClubTime } from '@/lib/format';
import type { NoticeData } from '@/lib/notice';
import {
  changeNotificationType,
  changeOf,
  channelLock,
  channelsOf,
  draftOf,
  fetchEmailTemplate,
  fetchNotificationType,
  insertableVariables,
  laneLabel,
  textProblems,
  typeProblem,
  withChannel,
  type ChangedType,
  type NotificationTypeDetail,
  type TypeDraft,
  type TypeProblem,
} from '@/lib/notification-type-edit';
import { CHANNEL_LABEL, notificationTypeHref, notificationTypeName, textFromSend } from '@/lib/notification-types';
import { UNKNOWN_AUTHOR, templateHref, type MailTemplate } from '@/lib/templates';
import { useUnsavedChanges } from '@/lib/ui/use-unsaved-changes';
import { EditorNote, Panel } from '../editor/EditorParts';
import { InboxPreviewPanel, InboxTextPanel } from './InboxText';
import { TypeHistory } from './TypeHistory';
import { useInboxPreview } from './use-inbox-preview';

const PUSH_HINT = 'Telefona giden metin kutu metnidir; kişi kapatabilir.';

export function NotificationTypePage({ typeKey }: { typeKey: string }) {
  const state = useApiLoad(async (api, signal) => {
    const [type, template] = await Promise.all([
      fetchNotificationType(api, typeKey, signal),
      // Without it the page stands; only the link to it is missing.
      fetchEmailTemplate(api, typeKey, signal).catch(() => undefined),
    ]);
    return { type, template, loadedAt: Date.now() };
  }, typeKey);

  if (state.status === 'loading') return <StateCard loading title="Bildirim türü yükleniyor" />;
  if (state.status === 'error') {
    if (state.error.status === 404) {
      return (
        <StateCard icon={SearchX} title="Bildirim türü bulunamadı" description="Bu anahtarda bir bildirim türü yok.">
          <Link href={notificationTypeHref.index} className="text-skylab-300 text-sm hover:underline">
            Bildirim türlerine dön
          </Link>
        </StateCard>
      );
    }
    return (
      <StateCard {...loadFailureArt(state.error)} tone="danger" title="Bildirim türü yüklenemedi" description={state.error.message}>
        <Button variant="outline" onClick={() => void state.reload()}>
          Tekrar dene
        </Button>
      </StateCard>
    );
  }
  // Read again (someone else changed it), the page starts from what was read.
  return <TypeEditor key={state.data.loadedAt} loaded={state.data.type} template={state.data.template} reload={state.reload} />;
}

function TypeEditor({
  loaded,
  template,
  reload,
}: {
  loaded: NotificationTypeDetail;
  /** Null when no template in use has the type's key; undefined when it could not be read. */
  template: MailTemplate | null | undefined;
  reload: () => Promise<void>;
}) {
  const api = useApi();
  const { access: { can } } = useConsole();
  const [type, setType] = useState(loaded);
  const [draft, setDraft] = useState(() => draftOf(loaded));
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const [problem, setProblem] = useState<TypeProblem | null>(null);
  const [conflict, setConflict] = useState(false);
  const [notice, setNotice] = useState<NoticeData | null>(null);

  const { revision } = type;
  const name = notificationTypeName(type, template);
  const unused = textFromSend(type.key);
  const canWrite = can['template.write'] && revision !== null && !unused;
  const change = changeOf(type, draft);
  const dirty = change !== null;
  const leaving = useUnsavedChanges(dirty);

  const { title } = draft.inbox;
  const titled = title.trim() !== '';
  const own = textProblems(type, draft, template?.variable_labels);
  // An empty title is said once one was taken out or a save was tried, not while the field waits for its first word.
  const said = tried || titled || title !== draftOf(type).inbox.title ? own : {};
  const preview = useInboxPreview(type, draft.inbox, revision !== null && titled && Object.keys(own).length === 0);
  const faulty = Object.keys(own).length > 0 || Object.keys(preview.fields).length > 0;

  function edit(next: Partial<TypeDraft>) {
    setDraft((current) => ({ ...current, ...next }));
    setProblem(null);
    setNotice(null);
  }

  function landed({ type: changed, unchecked }: ChangedType, text: string) {
    setType(changed);
    setTried(false);
    setProblem(null);
    setNotice(
      unchecked
        ? { tone: 'warning', text: `${text} Bu türün örnek değerleri yok; değişken adları denetlenemedi.` }
        : { tone: 'success', text },
    );
  }

  async function save() {
    setTried(true);
    if (revision === null || !change || Object.keys(own).length > 0) return;
    setBusy(true);
    setProblem(null);
    try {
      landed(await changeNotificationType(api, type.key, revision, change), 'Kaydedildi. Bundan sonraki bildirimler bunu kullanır.');
    } catch (error) {
      const refused = typeProblem(error);
      setNotice(null);
      if (refused.conflict) setConflict(true);
      else setProblem(refused);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title={name}
        meta={
          <>
            {name !== type.key ? <span className="font-mono text-xs break-all text-muted-foreground">{type.key}</span> : null}
            {type.archived ? <Badge tone="neutral" size="xs">Arşivli</Badge> : null}
            {dirty ? <span className="text-xs text-warning">kaydedilmedi</span> : null}
          </>
        }
        actions={
          canWrite ? (
            <div className="flex items-center gap-2">
              {dirty ? (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => {
                    edit(draftOf(type));
                    setTried(false);
                  }}
                >
                  Geri al
                </Button>
              ) : null}
              <Button variant="primary" size="sm" disabled={!dirty || busy || conflict} onClick={() => void save()}>
                {busy ? 'Kaydediliyor…' : 'Kaydet'}
              </Button>
            </div>
          ) : null
        }
      />

      {notice ? <OutcomeNotice notice={notice} onDismiss={() => setNotice(null)} /> : null}
      {conflict ? (
        <Notice
          tone="warning"
          action={
            <Button variant="link" size="sm" onClick={() => void reload()}>
              Yeniden yükle
            </Button>
          }
        >
          Başka biri bu türü değiştirdi; kaydedilmedi. Yeniden yükleyince yazdıkların silinir.
        </Notice>
      ) : null}
      {problem ? (
        <Notice tone="danger">
          <p className="font-medium">Kaydedilmedi</p>
          <p className="mt-1">{problem.message}</p>
        </Notice>
      ) : null}
      {type.changedAt ? (
        <EditorNote>
          Son değişiklik: {type.changedBy ?? UNKNOWN_AUTHOR}, {formatClubTime(type.changedAt)}. Depodaki sürüm bunun üzerine yazılmaz.
        </EditorNote>
      ) : null}
      {unused ? <EditorNote>Metin gönderimde yazılır; buradaki metin kullanılmaz.</EditorNote> : null}
      {revision === null && can['template.write'] && !unused ? <EditorNote>Bu tür şimdilik buradan değiştirilemiyor.</EditorNote> : null}

      <div className="grid items-start gap-4 xl:grid-cols-2">
        <div className="min-w-0 space-y-4">
          <section aria-labelledby="channels-heading">
            <Panel title="Kanallar" headingId="channels-heading">
              {channelsOf(type).map((channel) => {
                const lock = canWrite ? channelLock(type, draft, channel, template) : null;
                return (
                  <ToggleRow
                    key={channel}
                    title={CHANNEL_LABEL[channel]}
                    description={lock ?? (channel === 'push' ? PUSH_HINT : undefined)}
                    checked={draft.channels.includes(channel)}
                    disabled={!canWrite || lock !== null}
                    onCheckedChange={(on) => edit({ channels: withChannel(draft.channels, channel, on) })}
                  />
                );
              })}
            </Panel>
          </section>
          {canWrite || type.inbox ? (
            <InboxTextPanel
              text={draft.inbox}
              variables={insertableVariables(type)}
              labels={template?.variable_labels}
              problems={{ ...preview.fields, ...problem?.fields, ...said }}
              shown={preview.shown}
              open={draft.channels.includes('inbox')}
              onChange={canWrite ? (inbox) => edit({ inbox }) : undefined}
            />
          ) : null}
        </div>
        <div className="min-w-0 space-y-4">
          {revision !== null && (canWrite || type.inbox) ? (
            <InboxPreviewPanel preview={preview} text={!titled ? 'untitled' : faulty ? 'faulty' : 'fine'} sampled={type.sample !== null} />
          ) : null}
          <section aria-labelledby="type-facts-heading">
            <Panel title="Tür" headingId="type-facts-heading" summary="Bunları depodaki sürüm belirler.">
              <Facts
                items={[
                  { label: 'Zorunlu', value: type.required ? 'Evet' : 'Hayır' },
                  { label: 'Kategori', value: type.category ?? '—' },
                  { label: 'Kuyruk', value: laneLabel(type.lane) },
                  ...(template === undefined ? [] : [{ label: 'E-posta metni', value: <EmailTemplate template={template} canWrite={can['template.write']} /> }]),
                ]}
              />
            </Panel>
          </section>
        </div>
      </div>

      {revision !== null ? (
        <TypeHistory
          type={{ ...type, revision }}
          canWrite={canWrite && !conflict}
          waiting={dirty || busy}
          onRestored={(changed, from) => {
            setDraft(draftOf(changed.type));
            const what = from.snapshot.inbox ? 'Kanallar ve kutu metni' : 'Kanallar';
            const kept = from.snapshot.inbox ? '' : ' Kutu metni değişmedi.';
            const same = changed.type.revision === revision;
            landed(changed, (same ? `${what} zaten #${from.revision} sürümündeki gibi.` : `#${from.revision} sürümüne dönüldü.`) + kept);
          }}
          onConflict={() => setConflict(true)}
        />
      ) : null}
      {leaving}
    </div>
  );
}

/** The way to the type's e-mail text, in the editor or, for a reader, on its page. */
function EmailTemplate({ template, canWrite }: { template: MailTemplate | null; canWrite: boolean }) {
  if (!template) return 'Şablonu yok';
  return (
    <Link href={canWrite ? templateHref.edit(template.id) : templateHref.show(template.id)} className="text-skylab-300 hover:underline">
      {template.name}
    </Link>
  );
}
