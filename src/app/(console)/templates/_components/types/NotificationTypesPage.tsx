'use client';

/**
 * Every Notification type (`/templates/types`): what core may send a person,
 * with its channels, each under the name its own page has and opening there.
 * The types that go to the inbox alone have no template, so this is the one
 * list they are in.
 */
import { useState } from 'react';
import { Badge, Button, DataList, DataListFooter, SearchInput, StateCard, type DataListColumn } from '@skylab-kulubu/skylcn-ui';
import { loadFailureArt } from '@/components/common/load-failure';
import { PageHeader } from '@/components/layout/PageHeader';
import type { ApiClient } from '@/lib/api/client';
import { useApiLoad } from '@/lib/api/react';
import {
  channelsLabel,
  fetchNotificationTypes,
  notificationTypeHref,
  notificationTypeKind,
  notificationTypeRows,
  searchNotificationTypes,
  type NotificationTypeRow,
} from '@/lib/notification-types';
import { fetchSendableTemplates } from '@/lib/send-form/send';

const COLUMNS: readonly DataListColumn<NotificationTypeRow>[] = [
  {
    id: 'type',
    width: 'minmax(0,1.6fr)',
    header: 'Tür',
    cell: (type) => (
      <div className="min-w-0 space-y-0.5">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <span className="min-w-0 text-sm font-medium break-words text-foreground">{type.name}</span>
          {type.archived ? <Badge tone="neutral" size="xs">Arşivli</Badge> : null}
        </div>
        {type.name !== type.key ? <p className="text-2xs font-mono break-all text-subtle-foreground">{type.key}</p> : null}
        {type.title ? <p className="truncate text-xs text-secondary-foreground">{type.title}</p> : null}
        <p className="text-xs text-muted-foreground sm:hidden">{notificationTypeKind(type)}</p>
        <p className="text-xs text-muted-foreground md:hidden">{channelsLabel(type)}</p>
      </div>
    ),
  },
  {
    id: 'kind',
    width: '11rem',
    from: 'sm',
    header: 'Tercih',
    cell: (type) => <span className="text-xs text-secondary-foreground">{notificationTypeKind(type)}</span>,
  },
  {
    id: 'channels',
    width: '14rem',
    from: 'md',
    header: 'Kanallar',
    cell: (type) => <span className="text-xs text-secondary-foreground">{channelsLabel(type)}</span>,
  },
];

async function fetchRows(api: ApiClient, signal: AbortSignal): Promise<NotificationTypeRow[]> {
  const [types, templates] = await Promise.all([
    fetchNotificationTypes(api, signal),
    // Without them the list stands; the types are called by their inbox titles.
    fetchSendableTemplates(api, signal).catch(() => []),
  ]);
  return notificationTypeRows(types.values(), templates);
}

export function NotificationTypesPage() {
  const state = useApiLoad(fetchRows, 'notification-types');
  const [typed, setTyped] = useState('');
  const rows = state.status === 'success' ? searchNotificationTypes(state.data, typed) : [];

  return (
    <div className="space-y-4">
      <PageHeader title="Bildirim türleri" />
      <SearchInput
        value={typed}
        onValueChange={setTyped}
        placeholder="Anahtar ya da başlık ara"
        aria-label="Bildirim türü ara"
        autoComplete="off"
        className="w-full sm:w-64"
      />
      {state.status === 'error' ? (
        <StateCard {...loadFailureArt(state.error)} tone="danger" title="Bildirim türleri yüklenemedi" description={state.error.message}>
          <Button variant="outline" onClick={() => void state.reload()}>
            Tekrar dene
          </Button>
        </StateCard>
      ) : (
        <div>
          <DataList
            aria-label="Bildirim türleri"
            columns={COLUMNS}
            rows={rows}
            loading={state.status === 'loading'}
            getRowId={(type) => type.key}
            rowHref={(type) => notificationTypeHref.show(type.key)}
            rowLabel={(type) => type.name}
            empty={{ title: typed.trim() ? 'Bu aramaya uyan tür yok.' : 'Henüz bildirim türü yok.' }}
          />
          <DataListFooter>
            <p className="text-xs text-subtle-foreground tabular-nums" aria-live="polite">
              {state.status === 'success' ? `${rows.length} tür` : ''}
            </p>
          </DataListFooter>
        </div>
      )}
    </div>
  );
}
