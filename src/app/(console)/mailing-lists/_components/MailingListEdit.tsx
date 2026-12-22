'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Lock } from 'lucide-react';
import { StateCard } from '@skylab-kulubu/skylcn-ui';
import { useConsole } from '@/components/layout/ConsoleContext';
import { PageHeader } from '@/components/layout/PageHeader';
import { PermissionGate } from '@/components/layout/PermissionGate';
import { useApi, useApiLoad } from '@/lib/api/react';
import {
  GROUP_READ_ONLY_REASON,
  fetchList,
  listActions,
  listHref,
  renameList,
  toListRow,
  type MailingList,
} from '@/lib/mailing-lists';
import { flashNotice } from '@/lib/notice';
import { ListLoadFailure } from './ListLoadFailure';
import { ListNameForm } from './ListNameForm';

export function MailingListEdit({ id }: { id: string }) {
  return (
    <PermissionGate permission="list.write">
      <EditLoader id={id} />
    </PermissionGate>
  );
}

function EditLoader({ id }: { id: string }) {
  const { can } = useConsole().access;
  const state = useApiLoad((api, signal) => fetchList(api, id, signal), id);

  if (state.status === 'loading') return <StateCard loading title="Liste yükleniyor" />;
  if (state.status === 'error') return <ListLoadFailure error={state.error} onRetry={() => void state.reload()} />;
  if (!listActions(toListRow(state.data), can).change) {
    return (
      <StateCard icon={Lock} tone="warning" title="Bu liste düzenlenemez" description={GROUP_READ_ONLY_REASON}>
        <Link href={listHref.show(state.data.id)} className="text-skylab-300 text-sm hover:underline">
          Listeye dön
        </Link>
      </StateCard>
    );
  }
  return <EditForm list={state.data} />;
}

function EditForm({ list }: { list: MailingList }) {
  const api = useApi();
  const router = useRouter();
  return (
    <div className="space-y-6">
      <PageHeader title="Listeyi düzenle" />
      <ListNameForm
        initialName={list.name}
        submitLabel="Kaydet"
        pendingLabel="Kaydediliyor…"
        cancelHref={listHref.show(list.id)}
        onSubmit={async (name) => {
          const saved = await renameList(api, list.id, name);
          flashNotice(listHref.show(list.id), {
            tone: 'success',
            text: `Liste adı “${saved.name}” olarak kaydedildi.`,
          });
          router.push(listHref.show(list.id));
        }}
      />
    </div>
  );
}
