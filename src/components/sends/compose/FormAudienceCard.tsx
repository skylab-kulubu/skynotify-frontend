'use client';

import { ClipboardList } from 'lucide-react';
import { useConsole } from '@/components/layout/ConsoleContext';
import { formResponsesHref, type FormSource } from '@/lib/form-mail-source';
import { formatCount, formatSendTime } from '@/lib/sends';

/**
 * Kime when a Forms button opened the form (hub spec
 * skynotify-frontend-rewrite §8.4): the form's respondents as Forms prepared
 * them, fixed. The form's name, how many, how many gave no name, when it was
 * prepared, and the way back to Forms to prepare it again.
 */
export function FormAudienceCard({ source }: { source: FormSource }) {
  const { config } = useConsole();
  const console = config.consoles.find((item) => item.id === 'forms');
  const href = console ? formResponsesHref(console.href, source.form_id) : null;
  const unnamed = source.unnamed_count ?? 0;
  return (
    <section aria-label="Forms kitlesi" className="space-y-1.5 rounded-lg border border-border-subtle p-3.5">
      <p className="flex items-start gap-2 text-sm font-medium text-foreground">
        <ClipboardList className="h-4 w-4 shrink-0" aria-hidden />
        {source.form_title}
      </p>
      <p className="text-sm text-secondary-foreground">
        {formatCount(source.recipient_count)} yanıtlayan
        {unnamed > 0 ? <span className="text-muted-foreground"> · {formatCount(unnamed)} adsız</span> : null}
      </p>
      <p className="text-xs text-subtle-foreground">Hazırlandı: {formatSendTime(source.prepared_at)}</p>
      <p className="text-xs text-muted-foreground">
        Yeni yanıtlar bu gönderime girmez.{' '}
        {href ? (
          <a href={href} target="_blank" rel="noopener noreferrer" className="text-skylab-300 hover:underline">
            Forms&apos;ta yeniden hazırla
          </a>
        ) : null}
      </p>
    </section>
  );
}
