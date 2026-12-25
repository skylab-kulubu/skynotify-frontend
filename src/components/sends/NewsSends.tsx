'use client';

// "Haberin gönderimleri" in a News send's right column: every send of the
// same record and the extra sends that complete them, newest first, each a
// link to its page. Not shown while this send is the record's only one.

import Link from 'next/link';
import { Badge, Button, Section, StateCard } from '@skylab-kulubu/skylcn-ui';
import { Delivery } from '@/components/common/send-columns';
import { loadFailureArt } from '@/components/common/load-failure';
import { useApiLoad } from '@/lib/api/react';
import { fetchNewsSends, sendAudienceLabel, type NewsSource } from '@/lib/news-source';
import { formatSendTime, sendHref, type Send } from '@/lib/sends';

export function NewsSends({ send, source }: { send: Send; source: NewsSource }) {
  const state = useApiLoad((api, signal) => fetchNewsSends(api, source.ref, signal), `${send.id}:${source.ref}:${send.cancelled_at ?? ''}`);
  if (state.status === 'loading') return null;
  if (state.status === 'success' && !state.data.items.some((item) => item.id !== send.id)) return null;
  return (
    <Section aria-label="Haberin gönderimleri" title="Haberin gönderimleri" level={2}>
      {state.status === 'error' ? (
        <StateCard {...loadFailureArt(state.error)} tone="danger" title="Haberin gönderimleri yüklenemedi" description={state.error.message}>
          <Button variant="outline" onClick={() => void state.reload()}>
            Tekrar dene
          </Button>
        </StateCard>
      ) : (
        <ul className="space-y-2">
          {state.data.items.map((item) => (
            <NewsSendRow key={item.id} send={item} current={item.id === send.id} />
          ))}
        </ul>
      )}
    </Section>
  );
}

function NewsSendRow({ send, current }: { send: Send; current: boolean }) {
  const { name } = sendAudienceLabel(send);
  const facts = [formatSendTime(send.created_at), ...(send.source ? [`v${send.source.version}`] : []), ...(send.cancelled_at ? ['iptal edildi'] : []), ...(current ? ['bu gönderim'] : [])];
  return (
    <li className="flex items-start justify-between gap-3">
      <span className="flex min-w-0 flex-col">
        <span className="flex min-w-0 items-center gap-1.5">
          {current ? (
            <span aria-current="page" className="truncate text-xs font-medium text-foreground">
              {name}
            </span>
          ) : (
            <Link href={sendHref(send.id)} className="inline-flex min-h-6 min-w-0 items-center text-xs text-skylab-300 underline-offset-4 hover:underline">
              <span className="truncate">{name}</span>
            </Link>
          )}
          {send.source?.resend_of ? (
            <Badge tone="info" size="xs" className="shrink-0">
              Ek
            </Badge>
          ) : null}
        </span>
        <span className="text-2xs text-subtle-foreground tabular-nums">{facts.join(' · ')}</span>
      </span>
      <span className="shrink-0 text-right">
        <Delivery send={send} />
      </span>
    </li>
  );
}
