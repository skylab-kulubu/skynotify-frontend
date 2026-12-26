'use client';

// A send's right column: Teslim (one thin bar: reached, waiting, not
// reached, not sent, and what the counts leave unsaid), Ayrıntılar (tight label–value
// rows), the other sends of a News send's record, Geçmiş and, to the holder
// of audit:read, İçeriği açanlar. On a phone Teslim comes before the
// recipients and the rest after them, so the page gives the two halves.

import Link from 'next/link';
import { ProportionBar, Section, type ProportionSegment } from '@skylab-kulubu/skylcn-ui';
import { Facts, type Fact } from '@/components/common/Facts';
import { useConsole } from '@/components/layout/ConsoleContext';
import { useApiLoad, type Query } from '@/lib/api/react';
import { formResponsesHref } from '@/lib/form-mail-source';
import { fetchList, listHref } from '@/lib/mailing-lists';
import { newsTitle, newsVersionText } from '@/lib/news-source';
import { actorName, fetchSendEvents, type SendEvent } from '@/lib/send-events';
import { categoryTeam, purposeText, type StoredPurpose } from '@/lib/send-form/purpose';
import { failuresText, uncertainCount } from '@/lib/send-retry';
import { neverWentOut } from '@/lib/send-schedule';
import { contentNote, formatCount, formatSendTime, returnedText, sendAudienceLabel, sendFigures, sendHref, templateLabel, type Send } from '@/lib/sends';
import { sendTracked } from '@/lib/tracking-report';
import { channelsText, goesByMail } from '@/lib/send-channels';
import { ContentViewsSection } from './ContentViews';
import { InboxDelivery } from './InboxDelivery';
import { NewsSends } from './NewsSends';
import { SendHistory } from './SendHistory';
import { SECTION_ID } from './send-detail';

/** Teslim, the mail's, and the inbox's under it; a send to the inbox alone has no mail to tell of. */
export function DeliveryBlock({ send }: { send: Send }) {
  return (
    <>
      {goesByMail(send) ? <MailDelivery send={send} /> : null}
      <InboxDelivery send={send} />
    </>
  );
}

/** Teslim: reached, waiting, not reached and not sent along one thin bar with its legend, then what the bar does not say. */
function MailDelivery({ send }: { send: Send }) {
  const figures = sendFigures(send);
  const counts = send.recipient_counts;
  const waiting = counts.pending + counts.processing;
  const uncertain = uncertainCount(send);
  const segments: ProportionSegment[] = [
    { key: 'reached', label: 'Ulaştı', value: figures.reached, color: 'var(--color-success)' },
    { key: 'waiting', label: 'Sırada', value: waiting, color: 'var(--color-warning)' },
    { key: 'failed', label: 'Ulaşmadı', value: figures.notReached, color: 'var(--color-destructive)' },
    ...(figures.skipped > 0 ? [{ key: 'skipped', label: 'Gönderilmedi', value: figures.skipped, color: 'var(--color-muted-foreground)' }] : []),
  ];
  const notes = [
    // By class where the backend tells them; one before it gives fewer.
    ...(send.failures ? [returnedText(counts), failuresText(send.failures)] : [figures.notReachedHint, uncertain > 0 ? `${formatCount(uncertain)} gitmiş olabilir` : undefined]),
    counts.suppressed_but_sent ? `${formatCount(counts.suppressed_but_sent)} engellenen adrese gitti` : undefined,
  ].filter(Boolean);
  return (
    <Section aria-label="Teslim" title="Teslim" level={2} action={<span className="text-2xs text-subtle-foreground tabular-nums">{formatCount(figures.total)} alıcı</span>}>
      {figures.total === 0 ? (
        <p className="text-xs text-muted-foreground">Alıcı yok.</p>
      ) : (
        <div className="space-y-2">
          <ProportionBar segments={segments} />
          {notes.length > 0 ? <p className="text-2xs text-muted-foreground tabular-nums">{notes.join(' · ')}</p> : null}
        </div>
      )}
    </Section>
  );
}

/** Who made the send: the person who created it, from its history; none while it loads or when the history is not theirs to read. */
function sender(events: Query<SendEvent[]>): string | null {
  if (events.status !== 'success') return null;
  const created = events.data.find((event) => event.kind === 'created' && event.actor && event.actor.kind !== 'system');
  return created ? actorName(created.actor) : null;
}

/** Ayrıntılar: the template and its key, who it went to, a News send's record and version, who made it and when, tracking, purpose, and whether the content opens. */
function FactsBlock({ send, events }: { send: Send; events: Query<SendEvent[]> }) {
  const { access: { can }, formsUrl } = useConsole();
  const audience = sendAudienceLabel(send);
  // A Forms form's respondents: the way to its answers in the Forms console, as the send list had it.
  const formHref = audience.formId && formsUrl ? formResponsesHref(formsUrl, audience.formId) : null;
  // What a send that never went out would have held is not kept as sent: nothing opens.
  const note = neverWentOut(send) ? null : contentNote(send);
  const by = sender(events);
  // The purpose and category the API gives with the send (absent from a backend before them). A team
  // category names its group by id: the send's own group is named already, any other is read (lists).
  const stored = send as Send & StoredPurpose;
  const otherTeam = can['list.read'] ? categoryTeam(stored.category, send.mail_list_id) : null;
  const team = useApiLoad((api, signal) => (otherTeam ? fetchList(api, otherTeam, signal) : Promise.resolve(null)), `team:${otherTeam}`);
  const teamName = team.status === 'success' && team.data ? team.data.name : null;
  const purpose = purposeText(stored, (id) =>
    id.toLowerCase() === send.mail_list_id?.toLowerCase() ? send.audience.name : id.toLowerCase() === otherTeam ? teamName : null,
  );
  const source = send.source ?? null;
  const title = source ? newsTitle(send) : null;
  const channels = channelsText(send.channels);
  const items: Fact[] = [
    {
      label: 'Şablon',
      value: (
        <span className="flex min-w-0 flex-col">
          <span>{templateLabel(send)}</span>
          {send.template_key ? <span className="text-2xs font-mono text-subtle-foreground">{send.template_key}</span> : null}
        </span>
      ),
    },
    {
      label: 'Kime',
      value:
        audience.listId && can['list.read'] ? (
          <Link href={listHref.show(audience.listId)} className="hover:text-skylab-300 underline-offset-4 hover:underline">
            {audience.name}
          </Link>
        ) : (
          <span>
            {audience.name}
            {audience.kind === 'person' && audience.detail && audience.detail !== audience.name ? (
              <span className="block text-subtle-foreground">{audience.detail}</span>
            ) : null}
            {audience.kind === 'form' ? (
              <span className="block text-subtle-foreground">
                Forms · {audience.detail}
                {audience.preparedAt ? ` · hazırlandı ${formatSendTime(audience.preparedAt)}` : ''}
              </span>
            ) : null}
            {formHref ? (
              <a href={formHref} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-6 items-center text-skylab-300 underline-offset-4 hover:underline">
                Forma git
              </a>
            ) : null}
          </span>
        ),
    },
    ...(source
      ? [
          {
            label: 'Haber',
            value: (
              <span className="flex min-w-0 flex-col">
                {title ? <span>{title}</span> : null}
                <span className="text-2xs font-mono break-all text-subtle-foreground">{source.slug}</span>
                <span>{newsVersionText(source)}</span>
              </span>
            ),
          },
        ]
      : []),
    ...(source?.resend_of
      ? [
          {
            label: 'Ek gönderim',
            value: (
              <Link href={sendHref(source.resend_of)} className="inline-flex min-h-6 items-center text-skylab-300 underline-offset-4 hover:underline">
                İlk gönderime git
              </Link>
            ),
          },
        ]
      : []),
    ...(by ? [{ label: 'Gönderen', value: by }] : []),
    { label: 'Oluşturuldu', value: formatSendTime(send.created_at) },
    ...(channels ? [{ label: 'Kanal', value: channels }] : []),
    ...(send.schedule ? [{ label: 'Gidiş', value: `${formatSendTime(send.schedule.scheduled_at)} (İstanbul)` }] : []),
    { label: 'Takip', value: sendTracked(send) ? 'Açık' : 'Kapalı' },
    ...(purpose ? [{ label: 'Amaç', value: purpose }] : []),
    ...(note ? [{ label: 'İçerik', value: note.text }] : []),
  ];
  return (
    <Section id={SECTION_ID.content} aria-label="Ayrıntılar" title="Ayrıntılar" level={2}>
      <Facts items={items} />
    </Section>
  );
}

/** The column's part under the recipients on a phone: Ayrıntılar, Haberin gönderimleri, Geçmiş, İçeriği açanlar. */
export function SendAsideRest({ send }: { send: Send }) {
  // One read of the history for Gönderen and the Geçmiş; a pause, a resume, a cancel, a retry or a new time reads it again.
  const { schedule } = send;
  const events = useApiLoad(
    (api, signal) => fetchSendEvents(api, send.id, signal),
    `${send.id}:events:${send.paused_at ?? ''}:${send.cancelled_at ?? ''}:${send.retry_rounds ?? 0}:${schedule?.state ?? ''}:${schedule?.scheduled_at ?? ''}`,
  );
  return (
    <div className="space-y-6">
      <FactsBlock send={send} events={events} />
      {send.source ? <NewsSends send={send} source={send.source} /> : null}
      <Section id={SECTION_ID.history} aria-label="Geçmiş" title="Geçmiş" level={2}>
        <SendHistory events={events} />
      </Section>
      {neverWentOut(send) ? null : <ContentViewsSection send={send} />}
    </div>
  );
}
