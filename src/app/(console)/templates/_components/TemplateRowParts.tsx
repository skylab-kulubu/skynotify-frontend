'use client';

import Link from 'next/link';
import { BellRing, Lock } from 'lucide-react';
import { Badge } from '@skylab-kulubu/skylcn-ui';
import { ToneBadge } from '@/components/common/ToneBadge';
import { formatClubTime } from '@/lib/format';
import { notificationTypeLine, type NotificationTypeSummary } from '@/lib/notification-types';
import {
  SYSTEM_TEMPLATE_NOTE,
  mainSourceLabel,
  type AuthoringMode,
  type TemplateActions,
  type TemplateRow,
} from '@/lib/templates';
import { DraftIndicator } from './DraftIndicator';

/**
 * The name, and the Sistem and Arşivli tags beside it; under it, the
 * template's Notification type when it has one. The Template key and the
 * Main source are the template's page's to show.
 */
export function TemplateName({
  row,
  actions,
  notification,
}: {
  row: TemplateRow;
  actions: TemplateActions;
  /** The Notification type of the template's key, when it is one (iletişim-servisi 10, dilim 2). */
  notification?: NotificationTypeSummary;
}) {
  return (
    <div className="min-w-0 whitespace-normal">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {actions.href ? (
          <Link href={actions.href} className="hover:text-skylab-300 font-medium break-words text-foreground hover:underline">
            {row.name}
          </Link>
        ) : (
          <span className="font-medium break-words text-secondary-foreground">{row.name}</span>
        )}
        {row.system ? <Badge tone="brand" size="xs">Sistem</Badge> : null}
        {row.archivedAt ? <Badge tone="neutral" size="xs">Arşivli</Badge> : null}
      </div>
      {notification ? (
        <p className="mt-0.5 flex items-start gap-1.5 text-xs text-secondary-foreground">
          <BellRing className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
          <span>
            <span className="font-medium">Bildirim türü</span>: {notificationTypeLine(notification)}
          </span>
        </p>
      ) : null}
    </div>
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
    <div className="flex min-w-0 flex-col items-start gap-1.5">
      <ToneBadge tone={row.published ? 'good' : 'idle'} label={row.published ? 'Yayında' : 'Yayımlanmamış'} />
      {row.drafts ? <DraftIndicator drafts={row.drafts} /> : null}
    </div>
  );
}

/** Where Arşivle would be on a System template's row: why there is none. */
export function SystemNote() {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-subtle-foreground" title={SYSTEM_TEMPLATE_NOTE}>
      <Lock className="h-3 w-3 shrink-0" aria-hidden />
      Arşivlenemez
      <span className="sr-only">: {SYSTEM_TEMPLATE_NOTE}</span>
    </span>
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
