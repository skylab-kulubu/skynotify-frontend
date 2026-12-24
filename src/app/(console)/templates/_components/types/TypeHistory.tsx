'use client';

/**
 * A Notification type's revisions: who left it so and when, any two side by
 * side in words, and, for a writer, any one written again as the type's next.
 */
import { useState } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Badge, Button, DataList, DataListFooter, IconButton, Notice, Pagination, StateCard, type DataListColumn } from '@skylab-kulubu/skylcn-ui';
import { PanelDialog, PrimaryActions } from '@/components/common/PanelDialog';
import { useConsole } from '@/components/layout/ConsoleContext';
import { useApi, useApiLoad } from '@/lib/api/react';
import { formatClubTime } from '@/lib/format';
import { knownPageCount } from '@/lib/list-view';
import {
  INBOX_FIELDS,
  INBOX_FIELD_LABEL,
  REVISION_PAGE_SIZE,
  fetchTypeRevisions,
  restoreTypeRevision,
  revisionFacts,
  typeProblem,
  type ChangedType,
  type NotificationTypeDetail,
  type TypeProblem,
  type TypeRevision,
} from '@/lib/notification-type-edit';
import { authorLabel, togglePick } from '@/lib/template-history/history';
import { FactRow } from '../history/HistoryDialogs';

type Picked = TypeRevision & { id: string };

export function TypeHistory({
  type,
  canWrite,
  waiting,
  onRestored,
  onConflict,
}: {
  type: NotificationTypeDetail & { revision: number };
  canWrite: boolean;
  /** What is typed and not saved keeps a restore waiting: it would be lost. */
  waiting: boolean;
  onRestored: (changed: ChangedType, from: TypeRevision) => void;
  /** Someone else wrote the type first. */
  onConflict: () => void;
}) {
  const api = useApi();
  const { user } = useConsole();
  const viewerSub = user.sub ?? null;
  const [page, setPage] = useState(1);
  const [picked, setPicked] = useState<Picked[]>([]);
  const [comparing, setComparing] = useState(false);
  const [restoring, setRestoring] = useState<{ row: TypeRevision; problem: TypeProblem | null } | null>(null);
  const [busy, setBusy] = useState(false);

  // A change is a new revision: the list is read again with it.
  const state = useApiLoad((client, signal) => fetchTypeRevisions(client, type.key, page, signal), `${type.key}:${type.revision}:${page}`);
  const lastPage = state.status === 'success' ? knownPageCount({ total: state.data.total, rows: state.data.revisions.length }, page, REVISION_PAGE_SIZE) : null;

  async function restore(row: TypeRevision) {
    setBusy(true);
    try {
      const changed = await restoreTypeRevision(api, type.key, row.revision, type.revision);
      setRestoring(null);
      setComparing(false);
      setPicked([]);
      setPage(1);
      onRestored(changed, row);
    } catch (error) {
      const problem = typeProblem(error);
      if (problem.conflict) {
        setRestoring(null);
        setComparing(false);
        onConflict();
      } else setRestoring({ row, problem });
    } finally {
      setBusy(false);
    }
  }

  const mayRestore = (row: TypeRevision) => canWrite && row.revision !== type.revision;
  const askRestore = (row: TypeRevision) => setRestoring({ row, problem: null });

  const columns: readonly DataListColumn<TypeRevision>[] = [
    {
      id: 'pick',
      width: '1.5rem',
      label: 'Karşılaştırmak için seç',
      interactive: true,
      cell: (row) => (
        <label className="grid size-6 cursor-pointer place-items-center">
          <input
            type="checkbox"
            checked={picked.some((pick) => pick.revision === row.revision)}
            onChange={() => setPicked((current) => togglePick(current, { ...row, id: String(row.revision) }))}
            aria-label={`Karşılaştırmak için seç: sürüm #${row.revision}`}
            className="accent-skylab-500 h-4 w-4 cursor-pointer"
          />
        </label>
      ),
    },
    {
      id: 'revision',
      width: 'minmax(0,1fr)',
      header: 'Sürüm',
      cell: (row) => (
        <div className="min-w-0 space-y-0.5">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-mono text-sm font-medium text-foreground">#{row.revision}</span>
            {row.revision === type.revision ? <Badge tone="brand" size="xs">Şu anki</Badge> : null}
            {row.snapshot.inbox ? <span className="min-w-0 truncate text-sm text-secondary-foreground">{row.snapshot.inbox.title}</span> : null}
          </div>
          <p className="text-xs text-muted-foreground tabular-nums">
            {authorLabel(row.author, viewerSub)} · {formatClubTime(row.createdAt)}
          </p>
        </div>
      ),
    },
    {
      id: 'actions',
      width: { base: canWrite ? '5.5rem' : '2.5rem', sm: '9rem' },
      label: 'İşlemler',
      align: 'end',
      interactive: true,
      cell: (row) =>
        mayRestore(row) ? (
          <div className="flex flex-col items-end gap-0.5">
            <Button
              variant="ghost"
              size="sm"
              className="max-sm:hidden"
              disabled={waiting}
              aria-label={`Bu sürüme dön: #${row.revision}`}
              onClick={() => askRestore(row)}
            >
              Bu sürüme dön
            </Button>
            <span className="sm:hidden">
              <IconButton
                icon={RotateCcw}
                label={`Bu sürüme dön: #${row.revision}`}
                variant="ghost"
                size="icon-sm"
                tooltip={false}
                disabled={waiting}
                onClick={() => askRestore(row)}
              />
            </span>
            {waiting ? <p className="text-xs text-muted-foreground">Önce kaydet.</p> : null}
          </div>
        ) : null,
    },
  ];

  const [older, newer] = [...picked].sort((a, b) => a.revision - b.revision);

  return (
    <section aria-labelledby="type-history-heading" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="type-history-heading" className="text-sm font-medium">
          Sürüm geçmişi
        </h2>
        <Button variant="outline" size="sm" disabled={picked.length !== 2} title={picked.length === 2 ? undefined : 'İki sürüm seç.'} onClick={() => setComparing(true)}>
          Seçilenleri karşılaştır
        </Button>
      </div>
      {state.status === 'error' ? (
        <StateCard icon={AlertTriangle} tone="danger" title="Sürümler yüklenemedi" description={state.error.message}>
          <Button variant="outline" onClick={() => void state.reload()}>
            Tekrar dene
          </Button>
        </StateCard>
      ) : (
        <div>
          <DataList
            aria-label="Türün sürümleri"
            columns={columns}
            rows={state.status === 'success' ? state.data.revisions : []}
            loading={state.status === 'loading'}
            getRowId={(row) => String(row.revision)}
            rowLabel={(row) => `Sürüm #${row.revision}`}
            empty={{ title: 'Henüz sürüm yok.' }}
          />
          {(lastPage ?? 1) > 1 ? (
            <DataListFooter>
              <Pagination aria-label="Sürüm sayfaları" current={page} totalPages={lastPage ?? 1} onPageChange={setPage} />
            </DataListFooter>
          ) : null}
        </div>
      )}

      {comparing && older && newer ? (
        <PanelDialog isOpen onClose={() => setComparing(false)} title="Sürümleri karşılaştır">
          <table aria-label="Farklar" className="w-full table-fixed rounded-lg border border-border">
            <tbody className="[&_td]:pr-4 [&_th]:pl-4">
              {revisionFacts(older.snapshot, newer.snapshot).map((fact) => (
                <FactRow key={fact.label} fact={fact} olderSeq={older.revision} newerSeq={newer.revision} />
              ))}
            </tbody>
          </table>
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            {[older, newer].filter(mayRestore).map((row) => (
              <Button key={row.revision} variant="outline" disabled={waiting} onClick={() => askRestore(row)}>
                #{row.revision} sürümüne dön
              </Button>
            ))}
            <Button variant="outline" onClick={() => setComparing(false)}>
              Kapat
            </Button>
          </div>
          {waiting && canWrite ? <p className="mt-2 text-right text-xs text-muted-foreground">Dönmek için önce değişiklikleri kaydet ya da geri al.</p> : null}
        </PanelDialog>
      ) : null}
      {restoring ? (
        <PanelDialog isOpen onClose={() => (busy ? undefined : setRestoring(null))} title={`#${restoring.row.revision} sürümüne dön`}>
          <p>
            {restoring.row.snapshot.inbox ? 'Kanallar ve kutu metni o sürümdeki hâline döner.' : 'Kanallar o sürümdeki hâline döner, kutu metni değişmez.'} Bundan
            sonraki bildirimler onu kullanır.
          </p>
          {restoring.problem ? (
            <div className="mt-3">
              <Notice tone="danger">
                <p>{restoring.problem.message}</p>
                {INBOX_FIELDS.map((field) => {
                  const why = restoring.problem?.fields[field];
                  return why ? (
                    <p key={field}>
                      {INBOX_FIELD_LABEL[field]}: {why}
                    </p>
                  ) : null;
                })}
              </Notice>
            </div>
          ) : null}
          <PrimaryActions
            onCancel={() => setRestoring(null)}
            onConfirm={() => void restore(restoring.row)}
            confirmLabel="Bu sürüme dön"
            pendingLabel="Dönülüyor…"
            isPending={busy}
          />
        </PanelDialog>
      ) : null}
    </section>
  );
}
