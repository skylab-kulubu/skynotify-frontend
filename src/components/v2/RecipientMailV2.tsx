'use client';

// Posta takibi (yeniden yazım prototipi): bir alıcıya giden tek iletinin
// sayfası. Gönderim ayrıntısındaki alıcı satırından, Kişi geçmişi'nden ve
// ileti kimliğiyle aramadan açılır. Solda olaylar sırasıyla (sıraya alındı,
// gönderildi, geri döndü, açılmalar, tıklamalar, yeniden deneme, engel), sağda
// teslim, takip, içerik ve ileti kimliği.
//
// Veri: önerilen arka uç ucu GET /v1/mail_tasks/{id}/queue/{itemId}
// (skynotify-backend bileti B-1). Bağlantı adları B-2'den gelir; gelmezse
// tıklamalar adsız gösterilmez, yalnız sayılır.

import Link from 'next/link';
import { useState } from 'react';
import {
  Ban,
  Bot,
  CheckCircle2,
  Eye,
  ListPlus,
  MailX,
  MousePointerClick,
  RotateCw,
  SearchX,
  ShieldAlert,
  type LucideIcon,
} from 'lucide-react';
import { Button, CopyButton, OverflowActions, Section, StateCard, Timeline, type TimelineItem } from '@skylab-kulubu/skylcn-ui';
import { useRouter } from 'next/navigation';
import { useCan, useConsole } from '@/components/layout/ConsoleContext';
import { openHistory, RETURN_HREF } from '@/lib/recipient-history';
import { ROLE } from '@/lib/access';
import { PageHeader } from '@/components/layout/PageHeader';
import { RecipientStatusBadge } from '@/components/sends/StatusBadge';
import { SentContentDialog } from '@/components/sends/SentContentDialog';
import { loadFailureArt } from '@/components/common/load-failure';
import { useApiLoad } from '@/lib/api/react';
import { formatClubTime } from '@/lib/format';
import { mailRecipientLabel } from '@/lib/people';
import { FAILURE_CLASS_LABEL, type FailureClass } from '@/lib/send-retry';
import { audienceLabel, fetchSend, formatCount, formatSendTime, sendHref, templateLabel, type RecipientStatus, type Send } from '@/lib/sends';
import { skipReasonLabel, TRACKING_EXPIRED_TEXT } from '@/lib/tracking-report';
import { linkFactsServed, linkNames, linkTarget, mailLinks, type LinkFacts } from './links';

/** B-1 (önerilen): one recipient's mail. */
type RecipientEvent = Readonly<{
  kind: 'queued' | 'sent' | 'bounced' | 'open' | 'click' | 'suppressed' | 'skipped' | 'retry_requested' | 'content_viewed';
  at: string;
  source_class?: string;
  automated_likely?: boolean;
  link?: LinkFacts;
  bounce_kind?: 'hard' | 'soft' | 'delay';
  status?: string;
  smtp_code?: number;
  reason?: string;
  actor?: { name?: string | null } | null;
}>;

type RecipientMail = Readonly<{
  id: string;
  task_id: string;
  message_id: string;
  recipient_full_name: string;
  recipient_email: string;
  status: RecipientStatus;
  failure_class: string | null;
  error: string | null;
  attempts: number;
  next_attempt_at: string | null;
  manual_retries: number;
  queued_at: string;
  sent_at: string | null;
  undelivered: boolean;
  tracked: boolean;
  tracking_skip_reason: string | null;
  tracking_expired: boolean;
  content: string;
  content_expires_at: string | null;
  events: readonly RecipientEvent[];
}>;

export const recipientMailHref = (sendId: string, rowId: string) => `${sendHref(sendId)}/recipients/${encodeURIComponent(rowId)}`;

export function RecipientMailV2({ sendId, rowId }: { sendId: string; rowId: string }) {
  const state = useApiLoad(
    async (api, signal) => {
      const [send, mail] = await Promise.all([
        fetchSend(api, sendId, signal),
        api.get<RecipientMail>(`/mail_tasks/${encodeURIComponent(sendId)}/queue/${encodeURIComponent(rowId)}`, { signal }),
      ]);
      return { send, mail };
    },
    `${sendId}:${rowId}`,
  );
  if (state.status === 'loading') return <StateCard loading title="Posta yükleniyor" />;
  if (state.status === 'error') {
    if (state.error.status === 404) return <StateCard icon={SearchX} title="Posta bulunamadı" description="Bu gönderimde böyle bir alıcı yok." />;
    return (
      <StateCard {...loadFailureArt(state.error)} tone="danger" title="Posta yüklenemedi" description={state.error.message}>
        <Button variant="outline" onClick={() => void state.reload()}>
          Tekrar dene
        </Button>
      </StateCard>
    );
  }
  return <MailView send={state.data.send} mail={state.data.mail} />;
}

function MailView({ send, mail }: { send: Send; mail: RecipientMail }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const readsSends = useCan(ROLE.mailsRead);
  const viewer = useConsole().user.sub ?? null;
  const { name, address } = mailRecipientLabel(mail.recipient_full_name, mail.recipient_email);
  const canOpen = mail.content === 'available' || mail.content === 'masked';
  const opens = mail.events.filter((event) => event.kind === 'open');
  const humanOpens = opens.filter((event) => !event.automated_likely);
  const clickLinks = mail.events.flatMap((event) => (event.kind === 'click' && event.link ? [event.link] : []));
  const served = linkFactsServed(clickLinks);
  const clicked = mailLinks(clickLinks);
  const names = linkNames(dedupe(clicked));

  return (
    <div className="space-y-5">
      <PageHeader
        title={name}
        badge={
          <span className="flex items-center gap-1.5">
            <RecipientStatusBadge status={mail.status} />
            {mail.undelivered ? <span className="text-2xs rounded-full border border-destructive/40 px-2 py-0.5 text-destructive">Geri döndü</span> : null}
          </span>
        }
        meta={
          <p className="text-xs text-muted-foreground">
            {address && address !== name ? `${address} · ` : ''}
            <Link href={sendHref(send.id)} className="hover:text-skylab-300 underline-offset-2 hover:underline">
              {templateLabel(send)}
            </Link>
            {' · '}
            {audienceLabel(send.audience).name} · <span className="tabular-nums">{formatSendTime(send.created_at)}</span>
          </p>
        }
        actions={
          <OverflowActions
            size="sm"
            aria-label="Postanın işlemleri"
            actions={[
              ...(canOpen ? [{ key: 'open', label: 'Postayı gör', variant: 'outline' as const, onSelect: () => setOpen(true) }] : []),
              ...(readsSends ? [{ key: 'person', label: 'Kişi geçmişi', variant: 'outline' as const, onSelect: () => { if (viewer && openHistory(viewer, mail.recipient_email)) router.push(RETURN_HREF); } }] : []),
            ]}
          />
        }
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Section title="Olaylar" level={2}>
          <Timeline items={timeline(mail, served)} />
          {mail.tracking_expired ? <p className="text-2xs mt-3 text-muted-foreground">{TRACKING_EXPIRED_TEXT}</p> : null}
        </Section>

        <aside aria-label="Postanın ayrıntıları" className="space-y-6">
          <Section title="Teslim" level={3}>
            <Facts
              items={[
                { label: 'Sıraya alındı', value: formatClubTime(mail.queued_at) },
                { label: 'Gönderildi', value: mail.sent_at ? formatClubTime(mail.sent_at) : '—' },
                { label: 'Deneme', value: `${formatCount(mail.attempts)}${mail.manual_retries ? ` · ${formatCount(mail.manual_retries)} kez elle` : ''}` },
                ...(mail.failure_class ? [{ label: 'Neden', value: FAILURE_CLASS_LABEL[mail.failure_class as FailureClass] ?? mail.failure_class }] : []),
                ...(mail.error ? [{ label: 'Sunucu yanıtı', value: <span className="font-mono text-2xs break-all">{mail.error}</span> }] : []),
              ]}
            />
          </Section>
          <Section title="Takip" level={3}>
            {mail.tracked ? (
              <Facts
                items={[
                  { label: 'Açılma', value: opens.length ? `${formatCount(humanOpens.length)} insan olası · ${formatCount(opens.length - humanOpens.length)} otomatik` : 'Görülmedi' },
                  ...(served && clicked.length > 0
                    ? [{ label: 'Tıkladığı', value: [...names.values()].join(', ') }]
                    : []),
                ]}
              />
            ) : (
              <p className="text-xs text-secondary-foreground">Takip edilmedi: {skipReasonLabel(mail.tracking_skip_reason)}</p>
            )}
          </Section>
          <Section title="İçerik" level={3}>
            <p className="text-xs text-secondary-foreground">{contentText(mail)}</p>
          </Section>
          <Section title="İleti kimliği" level={3}>
            <span className="flex items-center gap-2">
              <code className="text-2xs min-w-0 break-all text-muted-foreground">{mail.message_id}</code>
              <CopyButton value={mail.message_id} label="İleti kimliğini kopyala" size="sm" variant="ghost" />
            </span>
          </Section>
        </aside>
      </div>
      {open ? <SentContentDialog sendId={send.id} rowId={mail.id} recipient={name} onClose={() => setOpen(false)} /> : null}
    </div>
  );
}

function dedupe(links: readonly LinkFacts[]): LinkFacts[] {
  const seen = new Set<number | undefined>();
  return links.filter((link) => {
    const id = link.id ?? link.link_id;
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

function contentText(mail: RecipientMail): string {
  if (mail.content === 'available') return mail.content_expires_at ? `Gönderildiği gibi saklanıyor, ${formatClubTime(mail.content_expires_at)} tarihinde silinir.` : 'Gönderildiği gibi saklanıyor.';
  if (mail.content === 'masked') return 'Eski bir sürümün maskelediği haliyle saklanıyor.';
  if (mail.content === 'expired') return 'İçerik silindi: saklama süresi doldu.';
  return 'İçerik saklanmadı.';
}

const SOURCE: Readonly<Record<string, string>> = {
  apple_proxy_likely: 'Apple Mail gizlilik koruması',
  google_proxy: 'Gmail resim vekili',
  yahoo_proxy: 'Yahoo vekili',
  scanner_likely: 'Güvenlik taraması',
  microsoft: 'Outlook',
  mail_client: 'Posta uygulaması',
  browser: 'Tarayıcı',
  unknown: 'Bilinmeyen istemci',
};

const BOUNCE: Readonly<Record<string, string>> = {
  hard: 'Geri döndü: adres yok',
  soft: 'Yumuşak ret',
  delay: 'Gecikme bildirimi',
};

function timeline(mail: RecipientMail, served: boolean): TimelineItem[] {
  const clickNames = linkNames(dedupe(mailLinks(mail.events.flatMap((e) => (e.kind === 'click' && e.link ? [e.link] : [])))));
  const nameOf = (link: LinkFacts | undefined) => {
    if (!link) return null;
    for (const [known, name] of clickNames) if ((known.id ?? known.link_id) === (link.id ?? link.link_id)) return name;
    return null;
  };
  return mail.events.flatMap((event, index): TimelineItem[] => {
    const id = `${index}:${event.kind}`;
    const time = formatClubTime(event.at);
    const item = (title: React.ReactNode, icon: LucideIcon, tone: TimelineItem['tone'], description?: React.ReactNode): TimelineItem => ({ id, title, time, icon, tone, description });
    switch (event.kind) {
      case 'queued':
        return [item('Sıraya alındı', ListPlus, 'neutral')];
      case 'sent':
        return [item('Gönderildi', CheckCircle2, 'success', 'Alıcının sunucusu postayı aldı.')];
      case 'bounced':
        return [
          item(BOUNCE[event.bounce_kind ?? 'hard'] ?? 'Geri döndü', MailX, event.bounce_kind === 'delay' ? 'warning' : 'danger', [event.status, event.smtp_code ? `SMTP ${event.smtp_code}` : null].filter(Boolean).join(' · ') || undefined),
        ];
      case 'suppressed':
        return [item('Adres engellendi', Ban, 'danger', 'Bu adrese bundan sonra posta gitmez (Engellenen adresler).')];
      case 'skipped':
        return [item('Gönderilmedi', Ban, 'warning', event.reason ?? undefined)];
      case 'retry_requested':
        return [item('Elle yeniden denendi', RotateCw, 'neutral', event.actor?.name ?? undefined)];
      case 'content_viewed':
        return [item(`İçeriği açtı: ${event.actor?.name ?? 'bilinmiyor'}`, ShieldAlert, 'info')];
      case 'open':
        return event.automated_likely
          ? [item('Otomatik açılma', Bot, 'neutral', SOURCE[event.source_class ?? 'unknown'])]
          : [item('Açıldı', Eye, 'brand', SOURCE[event.source_class ?? 'unknown'])];
      case 'click': {
        // A click on a link the backend cannot name (before B-2) or on the frame's own link is not shown as a button.
        const name = served ? nameOf(event.link) : null;
        if (!name) return [];
        return [
          item(`Tıkladı: ${name}`, MousePointerClick, 'brand', <span title={event.link?.url ?? undefined}>{linkTarget(event.link?.url)}</span>),
        ];
      }
      default:
        return [];
    }
  });
}

function Facts({ items }: { items: ReadonlyArray<{ label: string; value: React.ReactNode }> }) {
  return (
    <dl className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-xs">
      {items.map((item) => (
        <div key={item.label} className="contents">
          <dt className="text-subtle-foreground">{item.label}</dt>
          <dd className="min-w-0 break-words text-secondary-foreground tabular-nums">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
