'use client';

import { useRouter } from 'next/navigation';
import { PageHeader } from '@/components/layout/PageHeader';
import { useApi } from '@/lib/api/react';
import { createList, listHref } from '@/lib/mailing-lists';
import { RoleGate } from '@/components/layout/RoleGate';
import { ROLE } from '@/lib/access';
import { flashNotice } from '@/lib/notice';
import { ListNameForm } from './ListNameForm';

export function MailingListCreate() {
  return (
    <RoleGate role={ROLE.listsWrite}>
      <CreateForm />
    </RoleGate>
  );
}

function CreateForm() {
  const api = useApi();
  const router = useRouter();
  return (
    <div className="space-y-6">
      <PageHeader title="Yeni liste" />
      <ListNameForm
        submitLabel="Oluştur"
        pendingLabel="Oluşturuluyor…"
        cancelHref={listHref.index}
        onSubmit={async (name) => {
          const created = await createList(api, name);
          flashNotice(listHref.show(created.id), {
            tone: 'success',
            text: `“${created.name}” oluşturuldu.`,
          });
          router.push(listHref.show(created.id));
        }}
      />
    </div>
  );
}
