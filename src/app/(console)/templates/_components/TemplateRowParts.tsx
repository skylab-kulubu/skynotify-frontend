'use client';

import Link from 'next/link';
import { Archive, BellRing, History, Lock, MoreHorizontal, PenLine, RotateCcw } from 'lucide-react';
import { Badge, DropdownMenu, DropdownMenuContent, DropdownMenuTrigger, IconButton, MenuItem, MenuLinkItem } from '@skylab-kulubu/skylcn-ui';
import { ToneBadge } from '@/components/common/ToneBadge';
import { formatClubTime } from '@/lib/format';
import { notificationTypeHref, notificationTypeLine, type NotificationTypeSummary } from '@/lib/notification-types';
import {
  SYSTEM_TEMPLATE_NOTE,
  mainSourceLabel,
  templateHref,
  type AuthoringMode,
  type TemplateActions,
  type TemplateRow,
} from '@/lib/templates';
import { DraftIndicator } from './DraftIndicator';

/**
 * The name, and the Sistem and Arşivli tags beside it; under it the Template
 * key, and the template's Notification type when it has one. Where the
 * Konu, Güncellendi and Durum columns are gone, what they say comes under it.
 */
export function TemplateName({
  row,
  notification,
}: {
  row: TemplateRow;
  /** The Notification type of the template's key, when it is one (iletişim-servisi 10, dilim 2). */
  notification?: NotificationTypeSummary;
}) {
  return (
    <div className="min-w-0 space-y-0.5">
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <span className="min-w-0 truncate text-sm font-medium text-foreground">{row.name}</span>
        {row.system ? <Badge tone="brand" size="xs">Sistem</Badge> : null}
        {row.archivedAt ? <Badge tone="neutral" size="xs">Arşivli</Badge> : null}
      </div>
      {row.key ? <p className="text-2xs truncate font-mono text-subtle-foreground">{row.key}</p> : null}
      {notification ? (
        <p className="flex items-start gap-1.5 text-xs text-secondary-foreground">
          <BellRing className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
          <span>
            <span className="font-medium">Bildirim türü</span>: {notificationTypeLine(notification)}
          </span>
        </p>
      ) : null}
      {/* Below md the Konu column is gone, below lg Güncellendi, below sm Durum: what they say comes under the name. */}
      <p className="truncate text-xs text-secondary-foreground md:hidden">{row.subject}</p>
      <p className="text-2xs truncate text-subtle-foreground lg:hidden">
        <span className="sm:hidden">
          {row.archivedAt ? `Arşivlendi: ${formatClubTime(row.archivedAt)}` : row.published ? 'Yayında' : 'Yayımlanmamış'}
          {row.drafts ? ` · ${draftLine(row.drafts)}` : ''}
          {' · '}
        </span>
        güncellendi {formatClubTime(row.updatedAt)}
      </p>
    </div>
  );
}

/** A row's drafts in a few words: "taslak: sen", or "2 taslak · biri senin". */
function draftLine(drafts: NonNullable<TemplateRow['drafts']>): string {
  if (drafts.authors.length === 1) return `taslak: ${drafts.authors[0].mine ? 'sen' : drafts.authors[0].name}`;
  return `${drafts.summary}${drafts.mine ? ' · biri senin' : ''}`;
}

/**
 * The row's ⋯: Düzenle and Arşivle for a writer, Geri al on an archived one,
 * Sürüm geçmişi and the template's Notification type for everyone. A System template has no Arşivle; the item
 * says why instead.
 */
export function TemplateRowMenu({
  row,
  notification,
  actions,
  onArchive,
  onRestore,
  restoring,
}: {
  row: TemplateRow;
  notification?: NotificationTypeSummary;
  actions: TemplateActions;
  onArchive: () => void;
  onRestore: () => void;
  restoring: boolean;
}) {
  const editable = actions.href === templateHref.edit(row.id);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<IconButton icon={MoreHorizontal} label={`“${row.name}” şablonunun işlemleri`} variant="ghost" size="icon-sm" tooltip={false} />}
      />
      <DropdownMenuContent align="end">
        {editable ? (
          <MenuLinkItem icon={PenLine} render={<Link href={templateHref.edit(row.id)} />}>
            Düzenle
          </MenuLinkItem>
        ) : null}
        <MenuLinkItem icon={History} render={<Link href={templateHref.history(row.id)} />}>
          Sürüm geçmişi
        </MenuLinkItem>
        {notification ? (
          <MenuLinkItem icon={BellRing} render={<Link href={notificationTypeHref.show(notification.key)} />}>
            Bildirim türü
          </MenuLinkItem>
        ) : null}
        {actions.archive ? (
          <MenuItem icon={Archive} destructive onClick={onArchive}>
            Arşivle
          </MenuItem>
        ) : null}
        {actions.systemNote && editable ? (
          <MenuItem icon={Lock} disabled title={SYSTEM_TEMPLATE_NOTE}>
            Arşivlenemez: sistem şablonu
          </MenuItem>
        ) : null}
        {actions.restore ? (
          <MenuItem icon={RotateCcw} disabled={restoring} onClick={onRestore}>
            {restoring ? 'Geri alınıyor…' : 'Geri al'}
          </MenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * How the template stands: Yayında, with whoever has a draft in progress
 * under it; Arşivli with when; or Yayımlanmamış when nothing is sent.
 */
export function TemplateStatus({ row }: { row: TemplateRow }) {
  if (row.archivedAt) {
    return <span className="text-xs text-subtle-foreground">Arşivlendi: {formatClubTime(row.archivedAt)}</span>;
  }
  return (
    <div className="flex min-w-0 flex-col items-start gap-1">
      <ToneBadge tone={row.published ? 'good' : 'idle'} label={row.published ? 'Yayında' : 'Yayımlanmamış'} />
      {row.drafts ? <DraftIndicator drafts={row.drafts} /> : null}
    </div>
  );
}

/** The Authoring mode of the source a version sends. */
export function MainSource({ mode }: { mode: AuthoringMode | null }) {
  if (!mode) return <span className="text-subtle-foreground">{mainSourceLabel(null)}</span>;
  return (
    <span className="text-2xs inline-flex rounded border border-border bg-card px-1.5 py-0.5 font-mono text-secondary-foreground">
      <span className="sr-only">Gönderilen kaynak: </span>
      {mainSourceLabel(mode)}
    </span>
  );
}
