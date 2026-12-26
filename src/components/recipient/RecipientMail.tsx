'use client';

// Posta takibi: one recipient's mail of a send. Opened from the send's
// recipient row, from Kişi geçmişi and from a Message-ID searched there.
// Left, what happened to it, oldest first; right, its delivery, its
// tracking, its content and its Message-ID. Data: skynotify-backend B-1,
// GET /mail_tasks/{id}/queue/{itemId}.

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import {
  Ban,
  Bot,
  CheckCircle2,
  Eye,
  ListPlus,
  MailX,
  MousePointerClick,
  SearchX,
  ShieldAlert,
  ShieldOff,
  type LucideIcon,
} from 'lucide-react';
import { Button, CopyButton, OverflowActions, Section, StateCard, Timeline, type TimelineItem } from '@skylab-kulubu/skylcn-ui';
import { Facts } from '@/components/common/Facts';
import { loadFailureArt } from '@/components/common/load-failure';
import { NavButton } from '@/components/common/NavButton';
import type { LinkFacts } from '@/components/common/links';
import { PageHeader } from '@/components/layout/PageHeader';
import { useCan, useConsole } from '@/components/layout/ConsoleContext';
import { StatusSeparator, StatusText } from '@/components/common/StatusText';
import { RecipientStatusBadge } from '@/components/sends/StatusBadge';
import { SentContentDialog } from '@/components/sends/SentContentDialog';
import type { ApiError } from '@/lib/api/errors';
import { useApiLoad } from '@/lib/api/react';
import { formatClubTime } from '@/lib/format';
import { mailRecipientLabel } from '@/lib/people';
import { openHistory } from '@/lib/recipient-history';
import {
  clickedButtons,
  clickNamer,
  contentOpens,
  contentText,
  deliveryFacts,
  fetchRecipientMail,
  hasButtonClicks,
  mailFailure,
  mailReturned,
  mailShownStatus,
  mailSteps,
  opensText,
  sendViewHref,
  type MailStep,
  type RecipientMail as Mail,
} from '@/lib/recipient-mail';
import { sendAudienceLabel, fetchSend, formatSendTime, templateLabel, type Send } from '@/lib/sends';
import { fetchTrackingSummary, neverTrackedText, skipReasonLabel, TRACKING_EXPIRED_TEXT } from '@/lib/tracking-report';

type Loaded = Readonly<{ send: Send; mail: Mail; sendLinks: readonly LinkFacts[] | null }>;

/** Reads the mail, and the send it belongs to; the mail's failure says what the page shows first. */
async function load(api: Parameters<typeof fetchSend>[0], sendId: string, rowId: string, signal: AbortSignal): Promise<Loaded> {
  const [mail, send] = await Promise.allSettled([fetchRecipientMail(api, sendId, rowId, signal), fetchSend(api, sendId, signal)]);
  if (mail.status === 'rejected') throw mail.reason;
  if (send.status === 'rejected') throw send.reason;
  // The send's own button list tells two alike apart ("· üstte"); without it the recipient's clicks name them.
  let sendLinks: readonly LinkFacts[] | null = null;
  if (hasButtonClicks(mail.value)) {
    try {
      sendLinks = (await fetchTrackingSummary(api, sendId, signal)).report?.clicks_by_link ?? null;
    } catch {
      sendLinks = null;
    }
  }
  return { send: send.value, mail: mail.value, sendLinks };
}

export function RecipientMail({ sendId, rowId }: { sendId: string; rowId: string }) {
  const state = useApiLoad((api, signal) => load(api, sendId, rowId, signal), `${sendId}:${rowId}`);
  if (state.status === 'loading') return <StateCard loading title="Posta yükleniyor" />;
  if (state.status === 'error') return <MailFailed error={state.error} sendId={sendId} onRetry={() => void state.reload()} />;
  return <MailView {...state.data} />;
}

function MailFailed({ error, sendId, onRetry }: { error: ApiError; sendId: string; onRetry: () => void }) {
  const back = (
    <NavButton variant="ghost" href={sendViewHref(sendId)}>
      Gönderime dön
    </NavButton>
  );
  switch (mailFailure(error)) {
    case 'not_found':
      return (
        <StateCard icon={SearchX} title="Posta bulunamadı" description="Bu gönderimde böyle bir alıcı yok.">
          {back}
        </StateCard>
      );
    case 'forbidden':
      return <StateCard icon={ShieldOff} title="Bu postayı görme yetkin yok" description={error.message} />;
    case 'no_route':
      // A backend without B-1: no event is made up, the send's page is a press away.
      return (
        <StateCard {...loadFailureArt(error)} tone="danger" title="Postanın olayları okunamadı" description="Sunucu bu postanın olaylarını vermiyor.">
          <Button variant="outline" onClick={onRetry}>
            Tekrar dene
          </Button>
          {back}
        </StateCard>
      );
    default:
      return (
        <StateCard {...loadFailureArt(error)} tone="danger" title="Posta yüklenemedi" description={error.message}>
          <Button variant="outline" onClick={onRetry}>
            Tekrar dene
          </Button>
          {back}
        </StateCard>
      );
  }
}

const STEP_ICON: Readonly<Record<MailStep['kind'], LucideIcon>> = {
  queued: ListPlus,
  sent: CheckCircle2,
  bounced: MailX,
  suppressed: Ban,
  skipped: Ban,
  open: Eye,
  automated_open: Bot,
  click: MousePointerClick,
  content_viewed: ShieldAlert,
};

function timelineItems(steps: readonly MailStep[]): TimelineItem[] {
  return steps.map((step) => ({
    id: step.id,
    title: step.title,
    time: <span className="tabular-nums">{formatClubTime(step.at)}</span>,
    icon: STEP_ICON[step.kind],
    tone: step.tone,
    description: step.description ? <span title={step.url ?? undefined}>{step.description}</span> : undefined,
  }));
}

function MailView({ send, mail, sendLinks }: Loaded) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const readsSends = useCan('send.read');
  const viewer = useConsole().user.sub ?? null;
  const { name, address } = mailRecipientLabel(mail.recipient_full_name, mail.recipient_email);
  const nameOf = clickNamer(mail, sendLinks);
  const steps = mailSteps(mail, nameOf);
  const buttons = clickedButtons(mail, nameOf);
  const historyHref = readsSends ? openHistory(viewer, mail.recipient_email, null) : null;

  const actions = [
    ...(contentOpens(mail) ? [{ key: 'open', label: 'Postayı gör', variant: 'outline' as const, onSelect: () => setOpen(true) }] : []),
    ...(historyHref
      ? [
          {
            key: 'person',
            label: 'Kişi geçmişi',
            variant: 'outline' as const,
            onSelect: () => {
              // The address is kept in the tab for the reader, never put in the link.
              const href = openHistory(viewer, mail.recipient_email);
              if (href) router.push(href);
            },
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title={name}
        badge={
          <span className="flex items-center gap-1.5">
            <RecipientStatusBadge status={mailShownStatus(mail)} />
            {mailReturned(mail) ? (
              // A phone keeps the name its row: the bounce is the first thing the events and the delivery facts say.
              <span className="hidden items-center gap-1.5 sm:inline-flex">
                <StatusSeparator />
                <StatusText label="Geri döndü" trouble />
              </span>
            ) : null}
          </span>
        }
        meta={
          <p className="text-xs text-muted-foreground">
            {address && address !== name ? <span className="break-all">{address} · </span> : null}
            <Link href={sendViewHref(send.id)} className="underline-offset-2 hover:text-skylab-300 hover:underline">
              {templateLabel(send)}
            </Link>
            {' · '}
            {sendAudienceLabel(send).name} · <span className="tabular-nums">{formatSendTime(send.created_at)}</span>
          </p>
        }
        actions={
          actions.length > 0 ? (
            // The header gives its actions no width of their own: a definite one lets the row fold into "⋯". Below lg (a phone, or
            // a tablet beside the sidebar) every action is under "⋯", so the name keeps the row (spec §8.3b); from lg room for both.
            <div className="flex w-9 justify-end lg:w-60">
              <OverflowActions size="sm" aria-label="Postanın işlemleri" actions={actions} />
            </div>
          ) : undefined
        }
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Section title="Olaylar" level={2} aria-label="Olaylar">
          {steps.length > 0 ? <Timeline items={timelineItems(steps)} /> : <p className="text-xs text-muted-foreground">Kayıtlı olay yok.</p>}
          {mail.tracking_expired ? <p className="text-2xs mt-3 text-muted-foreground">{TRACKING_EXPIRED_TEXT}</p> : null}
        </Section>

        <aside aria-label="Postanın ayrıntıları" className="space-y-6">
          <Section title="Teslim" level={3}>
            <Facts items={deliveryFacts(mail).map((fact) => ({ label: fact.label, value: factValue(fact.label, fact.value) }))} />
          </Section>
          <Section title="Takip" level={3}>
            <TrackingFacts send={send} mail={mail} buttons={buttons} />
          </Section>
          <Section title="İçerik" level={3}>
            <p className="text-xs text-secondary-foreground">{contentText(mail)}</p>
          </Section>
          {mail.message_id ? (
            <Section title="İleti kimliği" level={3}>
              <span className="flex items-center gap-2">
                <code className="text-2xs min-w-0 break-all text-muted-foreground">{mail.message_id}</code>
                <CopyButton value={mail.message_id} label="İleti kimliğini kopyala" size="sm" variant="ghost" />
              </span>
            </Section>
          ) : null}
        </aside>
      </div>
      {open ? <SentContentDialog sendId={send.id} rowId={mail.id} recipient={name} onClose={() => setOpen(false)} /> : null}
    </div>
  );
}

/** The relay's reply and an earlier error read as it came, in a code face. */
function factValue(label: string, value: string): ReactNode {
  if (label === 'Sunucu yanıtı' || label === 'Ayrıntı' || label === 'Önceki hata') return <span className="text-2xs font-mono break-all">{value}</span>;
  return value;
}

function TrackingFacts({ send, mail, buttons }: { send: Send; mail: Mail; buttons: readonly string[] }) {
  if (!mail.tracked) {
    return (
      <p className="text-xs text-secondary-foreground">
        {neverTrackedText(send) ?? (mail.tracking_skip_reason ? `Takip edilmedi: ${skipReasonLabel(mail.tracking_skip_reason)}` : 'Bu gönderimde takip kapalı.')}
      </p>
    );
  }
  // Olaylar says why (TRACKING_EXPIRED_TEXT): here only that nothing is left.
  if (mail.tracking_expired) return <Facts items={[{ label: 'Açılma', value: 'Kayıt silindi' }]} />;
  return (
    <Facts
      items={[
        { label: 'Açılma', value: opensText(mail) },
        // Only the mail's own buttons, by name (B-2): a click on anything else is no button.
        ...(buttons.length > 0 ? [{ label: 'Tıkladığı', value: buttons.join(', ') }] : []),
      ]}
    />
  );
}
