'use client';

// Test postaları: who sent a test mail, of which template and to how many
// addresses, to the holder of test_mail.read alone (DK). No address is kept.

import { useConsole } from '@/components/layout/ConsoleContext';
import { formatCount } from '@/lib/sends';
import { fetchTestMails, readsTestMails, testMailNote, type TestMailRecord } from '@/lib/test-mail-records';
import { AuditRecords } from './AuditRecords';

export function TestMailsSection() {
  const { can } = useConsole().access;
  if (!readsTestMails(can)) return null;
  return (
    <AuditRecords<TestMailRecord>
      title="Test postaları"
      records="Test postaları"
      pages="Test postası sayfaları"
      emptyText="Henüz test postası gönderilmedi."
      fetchPage={fetchTestMails}
      columns={[
        {
          key: 'template_name',
          header: 'Şablon',
          render: (value: string | null, record) => (
            <span className="flex flex-col">
              {value ?? '—'}
              {testMailNote(record) ? <span className="text-2xs text-subtle-foreground">{testMailNote(record)}</span> : null}
            </span>
          ),
        },
        { key: 'recipients', header: 'Adres', render: (value: number) => <span className="tabular-nums">{formatCount(value)}</span> },
        { key: 'queued', header: 'Giden', render: (value: number) => <span className="tabular-nums">{formatCount(value)}</span> },
      ]}
    />
  );
}
