'use client';

// Taslaklar: the sends the viewer began and has not sent, last written first.
// A row opens the send form with the draft in it.

import { useState } from 'react';
import { FileClock, Plus, Trash2 } from 'lucide-react';
import { AppShellFill, Button, ConfirmDialog, DataList, DataListFooter, IconButton, Notice, StateCard, type DataListColumn } from '@skylab-kulubu/skylcn-ui';
import { NavButton } from '@/components/common/NavButton';
import { loadFailureArt } from '@/components/common/load-failure';
import { PageHeader } from '@/components/layout/PageHeader';
import { useConsole } from '@/components/layout/ConsoleContext';
import { SCROLL_BOX } from '@/components/tables/scroll-box';
import { apiErrorMessage } from '@/lib/api/errors';
import { useApi, useApiLoad } from '@/lib/api/react';
import { formatClubTime } from '@/lib/format';
import { deleteDraft, draftAudience, draftHref, draftName, fetchDrafts, type DraftRow } from '@/lib/send-form/drafts';
import { composeHref } from '@/lib/sends';

const TITLE = 'Taslaklar';

export function DraftList() {
  const api = useApi();
  const canCompose = useConsole().access.can['approval.submit'];
  const state = useApiLoad((loader, signal) => fetchDrafts(loader, signal), 'drafts');
  const [asked, setAsked] = useState<DraftRow | null>(null);
  const [asking, setAsking] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function remove() {
    if (!asked) return;
    setDeleting(true);
    setProblem(null);
    try {
      await deleteDraft(api, asked.id);
      await state.reload();
    } catch (error) {
      setProblem(`“${draftName(asked)}” silinemedi. ${apiErrorMessage(error)}`);
    }
    setDeleting(false);
    setAsking(false);
  }

  const columns: readonly DataListColumn<DraftRow>[] = [
    {
      id: 'name',
      width: 'minmax(0,1.6fr)',
      header: 'Taslak',
      cell: (row) => (
        <div className="min-w-0 space-y-0.5">
          <p className="truncate text-sm font-medium text-foreground">{draftName(row)}</p>
          <p className="text-2xs truncate text-subtle-foreground sm:hidden">
            {draftAudience(row)} · {formatClubTime(row.updated_at)}
          </p>
        </div>
      ),
    },
    { id: 'audience', width: 'minmax(0,1fr)', from: 'sm', header: 'Kime', cell: (row) => <span className="truncate text-sm text-muted-foreground">{draftAudience(row)}</span> },
    { id: 'updatedAt', width: '10rem', from: 'sm', header: 'Son değişiklik', cell: (row) => <span className="text-xs text-muted-foreground tabular-nums">{formatClubTime(row.updated_at)}</span> },
    {
      id: 'actions',
      width: '2.5rem',
      label: 'İşlemler',
      align: 'end',
      interactive: true,
      cell: (row) => (
        <IconButton
          icon={Trash2}
          variant="ghost"
          size="sm"
          label={`Sil: ${draftName(row)}`}
          onClick={() => {
            setAsked(row);
            setAsking(true);
          }}
        />
      ),
    },
  ];
  const compose = canCompose ? (
    <NavButton variant="primary" href={composeHref()}>
      <Plus aria-hidden />
      Yeni gönderim
    </NavButton>
  ) : null;

  return (
    <AppShellFill className="gap-4">
      <PageHeader title={TITLE} actions={state.status === 'success' && state.data?.length ? compose : null} />
      {problem ? (
        <Notice tone="danger" onDismiss={() => setProblem(null)} dismissLabel="Bildirimi kapat">
          {problem}
        </Notice>
      ) : null}
      {state.status === 'error' ? (
        <StateCard {...loadFailureArt(state.error)} tone="danger" title="Taslaklar yüklenemedi" description={state.error.message}>
          <Button variant="outline" onClick={() => void state.reload()}>
            Tekrar dene
          </Button>
        </StateCard>
      ) : state.status === 'success' && state.data === null ? (
        <StateCard icon={FileClock} title="Taslaklar şu an kullanılamıyor" />
      ) : (
        <>
          <DataList<DraftRow>
            fill
            tabIndex={0}
            className={SCROLL_BOX}
            aria-label={TITLE}
            columns={columns}
            rows={state.status === 'success' ? (state.data ?? []) : []}
            loading={state.status === 'loading'}
            getRowId={(row) => row.id}
            rowHref={(row) => (canCompose ? draftHref(row.id) : undefined)}
            rowLabel={draftName}
            empty={{ title: 'Taslak yok.', children: compose }}
          />
          <DataListFooter>
            <p className="text-xs text-subtle-foreground">30 gün değişmeyen taslak silinir.</p>
          </DataListFooter>
        </>
      )}
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title="Taslak silinsin mi?"
        description={asked ? draftName(asked) : undefined}
        actionLabel="Sil"
        cancelLabel="Vazgeç"
        destructive
        pending={deleting}
        onAction={() => void remove()}
      />
    </AppShellFill>
  );
}
