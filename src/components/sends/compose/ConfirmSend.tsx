'use client';

import { PanelDialog } from '@/components/common/PanelDialog';
import { PrimaryActions } from '@/components/common/PanelDialog';
import { goesByMail, goesToInbox } from '@/lib/send-channels';
import { channelLines, type ChannelLine, type DeliveryFields } from '@/lib/send-form/delivery';
import { ApprovalTime, type AskedTime } from './ApprovalTime';
import type { ApprovalRequest } from '@/lib/mail-approvals/edit';
import type { ListRow } from '@/lib/mailing-lists';
import { EMPTY_SUBJECT } from '@/lib/mail-render/preview';
import { formatCount } from '@/lib/sends';
import { peopleSentApart, type PersonRow } from '@/lib/send-form/audience';
import { confirmTitle } from '@/lib/send-form/confirm';
import type { FormSourceSendRequest, ListSendRequest, Retry, SendPlan, SingleSendRequest } from '@/lib/send-form/send';
import type { Progress } from './use-sending';
import { Notice } from '@skylab-kulubu/skylcn-ui';

/**
 * What the dialog is asked to confirm: a send; a send to a list again when
 * the last one may already be open; sending again to people, some of whom
 * may already have the mail; or a send submitted — or resubmitted — for
 * approval (ticket 20). Each holds what the form said when the dialog
 * opened — the plan, the list and what goes — so a change made behind the
 * open dialog (another audience, another list) never reaches the send.
 */
export type Confirming =
  | { kind: 'send'; plan: SendPlan; list: ListRow | null; what: string; subjectEmpty?: boolean }
  | { kind: 'resendList'; plan: Extract<SendPlan, { kind: 'list' }>; list: ListRow; what: string; subjectEmpty?: boolean }
  | { kind: 'retryPeople'; retry: Retry }
  | { kind: 'submit'; plan: SendPlan; request: ApprovalRequest; resubmit: boolean; list: ListRow | null; what: string; subjectEmpty?: boolean };

/** What a confirmed send does, from the dialog's own copy of the form: null for a list send that names no list. */
export type ConfirmedSend =
  | { kind: 'list'; request: ListSendRequest; list: ListRow; what: string }
  | { kind: 'form'; request: FormSourceSendRequest; formTitle: string; what: string }
  | { kind: 'people'; requests: readonly SingleSendRequest[]; what: string }
  | { kind: 'retry'; requests: readonly SingleSendRequest[] };

export function confirmedSend(chosen: Exclude<Confirming, { kind: 'submit' }>): ConfirmedSend | null {
  if (chosen.kind === 'retryPeople') return { kind: 'retry', requests: chosen.retry.requests };
  const { plan, what } = chosen;
  if (plan.kind === 'list') return chosen.list ? { kind: 'list', request: plan.request, list: chosen.list, what } : null;
  if (plan.kind === 'form') return { kind: 'form', request: plan.request, formTitle: plan.source.form_title, what };
  if (plan.kind === 'people') return { kind: 'people', requests: plan.requests, what };
  // Teams go only for approval.
  return null;
}

/** What of a send's request says where it goes. */
type SentWhere = Partial<DeliveryFields> & Readonly<{ form_source_id?: string; purpose?: string }>;

export const personText = ({ name, email }: PersonRow) => (name ? `${name} <${email}>` : email);

/** The list and how many it mails; with `size` undefined its name alone, where each channel has a count of its own (ChannelCounts). */
export function audienceText(list: ListRow | null, size: number | null | undefined) {
  if (!list) return '';
  if (size === undefined) return `“${list.name}” listesi`;
  const count = size === null ? 'kişi sayısı bilinmiyor' : `${formatCount(size)} kişi`;
  return `“${list.name}” listesi (${count})`;
}

/** The channels of a send that goes to the inbox, each with how many it reaches once counted; nothing for mail alone. A form's respondents are not counted: it says who gets an item. */
export function ChannelCounts({ goes, counted }: { goes: SentWhere; counted: readonly ChannelLine[] | null }) {
  const lines = channelLines(goes, null);
  if (!lines) return null;
  return (
    <div>
      <dt className="text-xs text-subtle-foreground">Kanallar</dt>
      {lines.map(({ label, notes }) => {
        const count = counted?.find((line) => line.label === label)?.count;
        return (
          <dd key={label} className="text-foreground">
            {count ? `${label}: ${count}` : label}
            {goes.form_source_id
              ? notes.map((note) => (
                  <span key={note} className="block text-xs text-muted-foreground">
                    {note}
                  </span>
                ))
              : null}
          </dd>
        );
      })}
    </div>
  );
}

/**
 * The last word before a send opens: what goes, to whom and how many, and a
 * send that may mail someone twice. The rest — purpose, tracking, what may be
 * a slip — is read back on the form's last step (ReviewPart).
 */
export function ConfirmSend({
  confirming,
  what: formWhat,
  list: formList,
  size: formSize,
  channels = null,
  draftNote,
  progress,
  submitting = false,
  teamsText = null,
  time = null,
  onCancel,
  onConfirm,
}: {
  confirming: Confirming | null;
  what: string;
  list: ListRow | null;
  size: number | null;
  /** The form's channels as counted (delivery.ts channelLines); null for mail alone. */
  channels?: readonly ChannelLine[] | null;
  draftNote: string | null;
  progress: Progress | null;
  /** A submission for approval is on its way. */
  submitting?: boolean;
  /** A Team request (ekip-postasi 05): whom it goes to, in words. */
  teamsText?: string | null;
  /** When a submission goes, where SkyNotify takes a time for one; null leaves it out: it goes as it is approved. */
  time?: Readonly<{ value: AskedTime; onChange: (value: AskedTime) => void; problem: string | null }> | null;
  onCancel: () => void;
  onConfirm: (confirming: Confirming) => void;
}) {
  const title = confirmTitle(confirming?.kind ?? 'send', { resubmit: confirming?.kind === 'submit' && confirming.resubmit });
  // What the dialog opened with, not what the form holds now.
  const opened = confirming && confirming.kind !== 'retryPeople' ? confirming : null;
  const list = opened ? opened.list : formList;
  const what = opened ? opened.what : formWhat;
  const size = list?.id === formList?.id ? formSize : null;
  const people =
    (confirming?.kind === 'send' || confirming?.kind === 'submit') && confirming.plan.kind === 'people'
      ? confirming.plan.requests.map((request) => ({ name: request.recipient_full_name, email: request.recipient_email }))
      : [];
  const busy = progress !== null || submitting;
  const submission = confirming?.kind === 'submit';
  const source = (confirming?.kind === 'send' || confirming?.kind === 'submit') && confirming.plan.kind === 'form' ? confirming.plan.source : null;
  const plan = confirming?.kind === 'send' || confirming?.kind === 'submit' || confirming?.kind === 'resendList' ? confirming.plan : null;
  const toTeams = plan?.kind === 'team';
  const goes: SentWhere = plan && plan.kind !== 'people' ? plan.request : {};
  const published = goesByMail(goes) ? `${draftNote ?? 'Yalnız yayımlanmış sürüm gönderilir.'} ` : '';
  const later = submission && time?.value.later === true;
  return (
    <PanelDialog isOpen={confirming !== null} onClose={busy ? () => {} : onCancel} title={title}>
      {confirming?.kind === 'retryPeople' ? (
        <div className="space-y-3">
          {confirming.retry.uncertain.length > 0 ? (
            <Notice tone="warning">
              <p className="font-medium">Bu kişilere gönderim açılmış olabilir; yeniden göndermek aynı postayı ikinci kez gönderebilir:</p>
              <p className="mt-1 break-words">{confirming.retry.uncertain.map(personText).join(', ')}</p>
            </Notice>
          ) : null}
          {confirming.retry.notSent.length > 0 ? (
            <p className="break-words">
              Gönderimi açılmamış olanlar: {confirming.retry.notSent.map(personText).join(', ')}
            </p>
          ) : null}
        </div>
      ) : (
        <>
          <dl className="space-y-2">
            <div>
              <dt className="text-xs text-subtle-foreground">{submission ? 'Onaya sunulacak' : 'Gönderilecek'}</dt>
              <dd className="break-words text-foreground">{what}</dd>
            </div>
            <div>
              <dt className="text-xs text-subtle-foreground">Kime</dt>
              <dd className="break-words text-foreground">
                {toTeams ? teamsText : source ? `“${source.form_title}” formunun ${formatCount(source.recipient_count)} yanıtlayanı (sabit alıcılar)` : submission && people.length === 1
                  ? personText(people[0])
                  : people.length > 0
                    ? peopleSentApart(people.length)
                    : audienceText(list, goesToInbox(goes) ? undefined : size)}
              </dd>
              {people.length > 0 && !(submission && people.length === 1) ? (
                <dd className="mt-1 max-h-32 overflow-y-auto text-xs text-muted-foreground">{people.map(({ name, email }) => name || email).join(', ')}</dd>
              ) : null}
            </div>
            <ChannelCounts goes={goes} counted={list?.id === formList?.id ? channels : null} />
          </dl>
          {submission && time ? (
            <div className="mt-4">
              <ApprovalTime {...time} disabled={busy} />
            </div>
          ) : null}
          {opened?.subjectEmpty ? <p className="mt-3 text-xs text-warning">{EMPTY_SUBJECT}</p> : null}
          {confirming?.kind === 'resendList' ? (
            <div className="mt-3">
              <Notice tone="warning">
                Bu listeye az önceki gönderim açılmış olabilir. Yeniden göndermek listedeki herkese aynı postayı ikinci kez gönderebilir.
              </Notice>
            </div>
          ) : null}
          {submission ? (
            <p className="mt-3 text-xs text-subtle-foreground">
              {published}
              {later
                ? 'Bir onaycı onaylarsa seçtiğin saatte gönderilir; o saate kadar onaylanmazsa kendiliğinden gitmez. Onaycı alanları ve saati değiştirebilir ya da gerekçesiyle reddedebilir.'
                : 'Bir onaycı onaylayınca gönderilir; onaycı alanları düzenleyebilir ya da gerekçesiyle reddedebilir. 7 gün içinde karar verilmezse süresi dolar ve gönderilmez.'}
            </p>
          ) : (
            <p className="mt-3 text-xs text-subtle-foreground">
              {published}Gönderim açıldıktan sonra geri alınamaz.
            </p>
          )}
        </>
      )}
      {progress && progress.total > 1 ? (
        <p className="mt-3 text-xs text-secondary-foreground" role="status">
          Gönderiliyor: {progress.done}/{progress.total}
        </p>
      ) : null}
      <PrimaryActions
        onCancel={onCancel}
        onConfirm={() => confirming && onConfirm(confirming)}
        confirmLabel={
          confirming?.kind === 'send'
            ? 'Gönder'
            : confirming?.kind === 'submit'
              ? title
              : confirming?.kind === 'retryPeople' && confirming.retry.uncertain.length === 0
                ? 'Yeniden gönder'
                : 'Yine de yeniden gönder'
        }
        pendingLabel={submission ? 'Sunuluyor…' : 'Gönderiliyor…'}
        isPending={busy}
      />
    </PanelDialog>
  );
}
