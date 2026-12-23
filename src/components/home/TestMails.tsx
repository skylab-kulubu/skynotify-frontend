'use client';

// Test postaları: who sent a test mail, of which template and to how many
// addresses, to the holder of test_mail.read alone (DK). No address is kept.

import { useConsole } from '@/components/layout/ConsoleContext';
import { fetchTestMails, readsTestMails, testMailNote, type TestMailRecord } from '@/lib/test-mail-records';
import { AuditRecords, countColumn, RECORD_WIDTH, RecordCell } from './AuditRecords';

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
          id: 'template_name',
          width: RECORD_WIDTH,
          header: 'Şablon',
          cell: (record) => <RecordCell note={testMailNote(record)}>{record.template_name ?? '—'}</RecordCell>,
        },
        countColumn('recipients', 'Adres', (record) => record.recipients),
        countColumn('queued', 'Giden', (record) => record.queued),
      ]}
    />
  );
}
