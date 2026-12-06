'use client';

import { ArchiveDialog } from '@/components/common/ArchiveDialog';
import type { NoticeData } from '@/lib/notice';
import { isSystemArchiveRefusal } from '@/lib/templates';
import type { ArchivableRecord } from '@/lib/ui/use-archivable-list';

/** What the list says after an archive: the template is kept, and can come back. */
export function archivedNotice(template: ArchivableRecord): NoticeData {
  return {
    tone: 'success',
    text: `“${template.name}” arşivlendi. Sürümleri ve geçmiş gönderimleri korunuyor.`,
    restore: { id: template.id, name: template.name },
  };
}

/**
 * Asks before archiving a template, from its row in the list or from its own
 * page, archives it with `archive`, and hands it to `onArchived`. A System
 * template is refused for good (it became one after the page loaded).
 */
export function ArchiveTemplateDialog({
  template,
  archive,
  onClose,
  onArchived,
}: {
  template: ArchivableRecord | null;
  archive: (template: ArchivableRecord) => Promise<void>;
  onClose: () => void;
  onArchived: (template: ArchivableRecord) => Promise<void> | void;
}) {
  return (
    <ArchiveDialog
      record={template}
      title="Şablonu arşivle"
      archive={archive}
      isFinalRefusal={isSystemArchiveRefusal}
      onClose={onClose}
      onArchived={onArchived}
    >
      {(target) => (
        <p className="leading-relaxed">
          <strong className="font-medium text-foreground">“{target.name}”</strong> arşivlenecek ve onunla gönderim
          yapılamayacak. Sürümleri ve geçmiş gönderimleri silinmez; Arşivli süzgecinden geri alabilirsin.
        </p>
      )}
    </ArchiveDialog>
  );
}
