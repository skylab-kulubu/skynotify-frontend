'use client';

// One request for approval (ticket 20), where the approval mails link
// (`/mail-approvals/show/:id`, `#preview` for its preview). Top down: what it
// is about, to whom and who asked; what the viewer can do with it now —
// decide it, as an approver, or answer it, as its requester
// (mail-approvals/actions.ts); the mail as it would go out, rendered by the
// server and shown only in a sandboxed frame, in both mail themes; then the
// details (audience, people, deadline, template, purpose, fields) and what
// happened to it. A request to several people lists them, and once approved
// links each to their own send (ticket 22). An erased person is Silinmiş
// kullanıcı, in their place and with their send (ticket 27).

import Link from 'next/link';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { SearchX } from 'lucide-react';
import { Badge, Button, Notice, StateCard } from '@skylab-kulubu/skylcn-ui';
import { useCan, useConsole } from '@/components/layout/ConsoleContext';
import { PageHeader } from '@/components/layout/PageHeader';
import { MailFrame, SchemeToggle, SubjectLine, SubjectPreview } from '@/components/mail-preview/MailPreview';
import type { MailScheme } from '@/components/mail-preview/preview-document';
import { Audience } from '@/components/sends/Audience';
import { SectionTitle } from '@/components/sends/SectionTitle';
import { VariableFields } from '@/components/sends/compose/VariableFields';
import { asApiError, isBrokenLink } from '@/lib/api/errors';
import { useApi, useApiLoad } from '@/lib/api/react';
import { approvalViewer, viewerActions, type ViewerActions } from '@/lib/mail-approvals/actions';
import { formatClubTime } from '@/lib/format';
import { templateHref } from '@/lib/templates';
import { fetchTrackingMode } from '@/lib/send-form/tracking';
import { approvalPurposeText, categoryTeam, ownEventText, statementText, wordedFor } from '@/lib/send-form/purpose';
import { fetchList, listHref } from '@/lib/mailing-lists';
import { membersLeftOut } from '@/lib/send-form/skips';
import { TEAM_PURPOSE_TEXT, droppedTeamIds, namedTeams } from '@/lib/send-form/teams';
import { fetchTeamNames, readsTeams, teamNamesOf } from '@/lib/mail-approvals/team-names';
import {
  APPROVAL_LIST_PATH,
  answerBy,
  approvalAudience,
  approvalHref,
  approvalResultFacts,
  approvalSubject,
  approvedSchedule,
  copyApprovalHref,
  deadlineHint,
  eventActorName,
  fetchApproval,
  isWaiting,
  approvalTracking,
  notificationNote,
  previewFailureNote,
  previewNote,
  RECIPIENTS_ANCHOR,
  resubmitHref,
  submitterName,
  type ApprovalState,
  type MailApproval,
} from '@/lib/mail-approvals/approvals';
import { approvalsChanged } from '@/lib/mail-approvals/changes';
import { DECISIONS, decisionBody, decisionDone, type Decision, type GoesAt } from '@/lib/mail-approvals/decisions';
import {
  approvalFields,
  approverEdit,
  fetchPinnedSource,
  inputFromVariables,
  valueText,
  valuesBeforeEdit,
  type PinnedSource,
} from '@/lib/mail-approvals/edit';
import {
  approvedScheduleWords,
  channelsOffered,
  deliveryInput,
  inboxTextMissing,
  timePassed,
  type Delivery,
  type DeliveryInput,
  type DeliveryProblems,
} from '@/lib/mail-approvals/plan';
import { approvalRefusal } from '@/lib/mail-approvals/refusals';
import { goesByMail, goesToInbox } from '@/lib/send-channels';
import { timeRefusal } from '@/lib/send-schedule';
import { useFlashNotice, type NoticeData } from '@/lib/notice';
import { recipientLabel } from '@/lib/people';
import { fieldWarnings, type FieldInput, type VariableField } from '@/lib/send-form/fields';
import { formatCount, sendHref } from '@/lib/sends';
import { useAskBeforeLosing } from '@/lib/ui/use-unsaved-changes';
import { ApprovalStateBadge, Deadline, SendsLink, Submitter } from './ApprovalParts';
import { ApprovalHistory } from './ApprovalHistory';
import { DecisionDialog } from './DecisionDialog';
import { DeliveryFields } from './DeliveryFields';
import { EditComparison } from './EditComparison';
import { ScheduledApprovalActions } from './ScheduledApproval';
import { InboxCard, SendPlan, planFacts } from './SendPlan';
import { WithdrawRequest } from './WithdrawRequest';
import { OutcomeNotice } from '@/components/common/OutcomeNotice';
import { Facts } from '@/components/common/Facts';
import { NavButton } from '@/components/common/NavButton';
import { loadFailureArt } from '@/components/common/load-failure';

/** How many of a request's people the header and the facts name before "+N kişi"; all of them are listed below. */
const PEOPLE_NAMED = 3;

export function ApprovalDetail({ id }: { id: string }) {
  const approval = useApiLoad((api, signal) => fetchApproval(api, id, signal), id);
  // The send form leaves one here when it submits.
  const [notice, setNotice] = useFlashNotice(approvalHref(id));

  if (approval.status === 'loading') return <StateCard loading title="İstek yükleniyor" />;
  if (approval.status === 'error') {
    return isBrokenLink(approval.error) || approval.error.status === 404 ? (
      <StateCard icon={SearchX} title="İstek bulunamadı" description={isBrokenLink(approval.error) ? approval.error.message : 'Bu adreste bir istek yok ya da görme yetkin yok.'}>
        <Link href={APPROVAL_LIST_PATH} className="text-skylab-300 text-sm hover:underline">
          Onaylara dön
        </Link>
      </StateCard>
    ) : (
      <StateCard {...loadFailureArt(approval.error)} tone="danger" title="İstek yüklenemedi" description={approval.error.message}>
        <Button variant="outline" onClick={() => void approval.reload()}>
          Tekrar dene
        </Button>
      </StateCard>
    );
  }
  return <ApprovalView approval={approval.data} reload={approval.reload} notice={notice} setNotice={setNotice} />;
}

/** `delivery`: where it goes and what the inbox says; null where only the fields are edited. `revision`: the request's when the edit began. */
type Editing = Readonly<{ revision: number | undefined; initial: FieldInput; current: FieldInput; inexact: string[]; delivery: DeliveryInput | null }>;

function ApprovalView({
  approval,
  reload,
  notice,
  setNotice,
}: {
  approval: MailApproval;
  reload: () => Promise<void>;
  notice: NoticeData | null;
  setNotice: (notice: NoticeData | null) => void;
}) {
  const api = useApi();
  const { access: { can }, user } = useConsole();
  // Those who work with templates; one who reads them only because they read the sends (DK) sees the request without its template.
  const canReadTemplates = can['approval.submit'];
  const viewer = approvalViewer(can, user);
  const now = new Date();
  const actions = viewerActions(approval, viewer, now);

  // The version the request is pinned to: its fields, and the mail side by side.
  const pinned = useApiLoad(
    (client, signal) => (canReadTemplates ? fetchPinnedSource(client, approval.template, signal) : Promise.resolve(null)),
    `${canReadTemplates}:${approval.template.id}:${approval.template.version_id}`,
  );
  const pinnedSource: PinnedSource = !canReadTemplates
    ? { status: 'noRole' }
    : pinned.status === 'loading'
      ? { status: 'loading' }
      : pinned.status === 'success' && pinned.data
        ? { status: 'ready', source: pinned.data }
        : { status: 'unreadable' };
  const source = pinnedSource.status === 'ready' ? pinnedSource.source : null;
  const fields = useMemo(() => approvalFields(source, approval.body_variables, approval.template.key), [source, approval]);
  // While SkyNotify tracks every send, a waiting request is tracked once approved, whatever it asked.
  const canReadSummary = useCan('send.read');
  const trackingMode = useApiLoad(
    (client, signal) => fetchTrackingMode(client, { canReadSummary, signal }),
    `tracking-mode:${canReadSummary}`,
  );

  // A team category names its group by id; the request's own group is named already, any other is read, for one who reads the lists.
  const groupId = approval.audience.source === 'keycloak' ? approval.audience.mail_list_id?.toLowerCase() : null;
  const namesTeams = readsTeams(can);
  const otherTeam = namesTeams ? categoryTeam(approval.category, groupId) : null;
  const team = useApiLoad(
    (client, signal) => (otherTeam ? fetchList(client, otherTeam, signal) : Promise.resolve(null)),
    `team:${otherTeam}`,
  );
  // Unread (no role, gone, an error): the id stays.
  const teamName = team.status === 'success' && team.data ? team.data.name : null;

  // A Team request (ekip-postasi 05): its Teams, and the ones an approval took out, by name.
  const teamIds = useMemo(() => approval.team_ids ?? [], [approval.team_ids]);
  const dropped = useMemo(() => droppedTeamIds(approval.history), [approval.history]);
  const firstTeam = teamIds.length > 0 ? approval.audience.mail_list_id : null;
  const teamNames = useApiLoad(
    (client, signal) =>
      fetchTeamNames(client, [...teamIds, ...dropped], { known: firstTeam ? { [firstTeam]: approval.audience.name } : {}, can }, signal),
    `team-names:${namesTeams}:${teamIds.join(',')}:${dropped.join(',')}:${approval.audience.name ?? ''}`,
  );
  const nameOfTeam = teamNamesOf(teamNames.status === 'success' ? teamNames.data : null);

  // Where it goes is edited for a request with the inbox, or one that could have it.
  const editsChannels = useApiLoad(
    (client, signal) => (actions.actions.includes('edit') ? channelsOffered(client, approval, signal) : Promise.resolve(false)),
    `channels:${approval.id}:${actions.actions.includes('edit')}:${approval.channels?.join() ?? ''}`,
  );

  const [started, setEditing] = useState<Editing | null>(null);
  // An edit shows only while the request can still be edited, and is what it was made from: one that moved on under it (reloaded after a refusal) drops it.
  const canEdit = actions.actions.includes('edit');
  const outdated = started !== null && canEdit && started.revision !== approval.revision;
  const editing = started && canEdit && !outdated ? started : null;
  const [tried, setTried] = useState(false);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [busy, setBusy] = useState(false);

  const recipient = approval.preview_recipient;
  const edit = editing ? approverEdit(approval, fields, editing) : null;
  const unchanged = edit?.ok === true && Object.keys(edit.body).length === 0;

  // The approval mails link to #preview; the page draws it once the request has
  // loaded, then takes the reader — and the focus, for a keyboard or a screen reader — there.
  useEffect(() => {
    const toPreview = () => {
      if (window.location.hash !== '#preview') return;
      const preview = document.getElementById('preview');
      preview?.scrollIntoView();
      preview?.focus({ preventScroll: true });
    };
    toPreview();
    window.addEventListener('hashchange', toPreview);
    return () => window.removeEventListener('hashchange', toPreview);
  }, []);

  function startEditing() {
    const { input, inexact } = inputFromVariables(fields, approval.body_variables);
    const offered = goesToInbox(approval) || (editsChannels.status === 'success' && editsChannels.data);
    setEditing({ revision: approval.revision, initial: input, current: input, inexact, delivery: offered ? deliveryInput(approval) : null });
    setTried(false);
    setNotice(null);
  }

  function ask(next: Decision) {
    setNotice(null);
    if (outdated) setEditing(null);
    if (DECISIONS[next].withEdit) {
      setTried(true);
      if (!edit?.ok || unchanged) return;
    }
    setDecision(next);
  }

  /** What is wrong with the time picked, when the server says so: the confirmation stays open with it. */
  async function decide(chosen: Decision, text: string, goes: GoesAt | null): Promise<string | null> {
    setBusy(true);
    const body = decisionBody(chosen, text, edit?.ok ? edit.body : null, { goes, revision: approval.revision });
    try {
      const answer = await api.post<MailApproval>(`/mail_approvals/${encodeURIComponent(approval.id)}/${DECISIONS[chosen].path}`, body);
      approvalsChanged();
      await reload();
      setEditing(null);
      const problem = notificationNote(answer.notification);
      const done = decisionDone(chosen, answer);
      setNotice({ tone: problem ? 'warning' : 'success', text: problem ? `${done} ${problem}` : done });
    } catch (error) {
      const wrongTime = goes ? timeRefusal(asApiError(error)) : null;
      if (wrongTime) return wrongTime;
      const refusal = approvalRefusal(error, chosen);
      if (refusal.reload) await reload();
      setNotice({ tone: 'error', text: refusal.text });
    } finally {
      setBusy(false);
    }
    setDecision(null);
    return null;
  }

  const audience = approvalAudience(approval, PEOPLE_NAMED);
  const tracking = approvalTracking(approval, {
    always: trackingMode.status === 'success' && trackingMode.data.available && trackingMode.data.always,
  });
  // The approver reads the purpose, category and statement as submitted; a list or group request is a duyuru.
  // A Team request's purpose is fixed: duyuru, each Team with its own category.
  const purpose =
    teamIds.length > 0
      ? TEAM_PURPOSE_TEXT
      : approvalPurposeText(
          { ...approval, audienceKind: approval.audience.kind },
          {
            available: trackingMode.status === 'success' && trackingMode.data.purpose,
            team: (id) => (id.toLowerCase() === groupId ? approval.audience.name : id.toLowerCase() === otherTeam ? teamName : null),
          },
        );
  const statement = statementText(approval);
  // Counted as of now: nothing about a request that has been decided.
  const leftOut = isWaiting(actions.state) ? membersLeftOut(approval.group_skipped) : null;
  const ownEvent = ownEventText(approval);
  const warnings = editing && edit?.ok ? fieldWarnings(fields.filter((field) => edit.changed.includes(field.name)), editing.current) : {};

  return (
    <div className="space-y-6">
      <PageHeader
        title={approval.preview?.subject.trim() || approvalSubject(approval)}
        badge={<ApprovalStateBadge state={actions.state} schedule={approval.schedule} />}
        description={headerLine(approval, audience, actions.state, now)}
      />

      {notice ? <OutcomeNotice notice={notice} onDismiss={() => setNotice(null)} /> : null}

      {/* From lg up two columns: the decision, the details and the history on the left, the preview kept in view on the
          right. Below lg one column in the order a phone reads it: the decision, the preview, the details, the history.
          The second row takes what the preview leaves over, so no gap opens under the decision. */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:grid-rows-[auto_1fr]">
      <div className="min-w-0 space-y-6 lg:col-start-1 lg:row-start-1">
      <section aria-label="Karar" className="space-y-4 rounded-lg border border-border bg-card p-4">
        {outdated ? <Notice tone="warning">Düzenlemen isteğin eski hâli içindi; uygulanmadı.</Notice> : null}
        {editing ? (
          <EditPanel
            fields={fields}
            editing={editing}
            onInput={(current) => setEditing({ ...editing, current })}
            onDelivery={(delivery) => setEditing({ ...editing, delivery })}
            problems={tried && edit && !edit.ok ? edit.problems : null}
            deliveryProblems={tried && edit && !edit.ok ? edit.delivery : null}
            warnings={warnings}
            unchanged={tried && unchanged}
            later={Boolean(approval.schedule)}
            busy={busy}
            onCancel={() => setEditing(null)}
            onReturn={() => ask('return')}
            onSend={() => ask('approveEdited')}
          />
        ) : (
          <DecisionPanel
            approval={approval}
            actions={actions}
            fields={fields}
            pinned={pinnedSource}
            recipient={recipient}
            busy={busy}
            now={now}
            onDecide={ask}
            onEdit={startEditing}
            onNotice={setNotice}
            reload={reload}
          />
        )}
      </section>

      <Result approval={approval} />
      </div>

      <div className="min-w-0 lg:sticky lg:top-4 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-start">
        <PreviewSection
          approval={approval}
          delivery={
            edit?.ok && edit.delivery
              ? edit.delivery
              : approval.channels
                ? { channels: approval.channels, inbox: approval.inbox ?? null }
                : null
          }
          edited={editing ? (source ? (edit?.ok ? { source, variables: edit.variables, recipient } : 'invalid') : 'unread') : null}
        />
      </div>

      <div className="min-w-0 space-y-6 lg:col-start-1 lg:row-start-2">
      <section aria-labelledby="details-title" className="space-y-4">
        <SectionTitle id="details-title">Ayrıntılar</SectionTitle>
        <Facts
          className="rounded-lg border border-border-subtle px-3.5 py-3"
          items={[
            { label: 'Kime', value: <DetailAudience audience={audience} linkLists={can['list.read']} /> },
            ...(teamIds.length > 0
              ? [
                  {
                    label: 'Ekipler',
                    value: (
                      <>
                        <span className="block whitespace-normal">{namedTeams(teamIds, nameOfTeam)}</span>
                        {dropped.length > 0 ? (
                          <span className="text-2xs block whitespace-normal text-subtle-foreground">Onayda çıkarılan: {namedTeams(dropped, nameOfTeam)}</span>
                        ) : null}
                      </>
                    ),
                  },
                ]
              : []),
            {
              label: 'Kişi sayısı',
              value: (
                <>
                  {approval.recipient_count === null ? 'Bilinmiyor' : formatCount(approval.recipient_count)}
                  {leftOut ? <span className="text-2xs block whitespace-normal text-subtle-foreground">{leftOut}</span> : null}
                </>
              ),
            },
            // Said in the decision's box while it waits for a decision or for its time.
            ...(!editing && (isWaiting(actions.state) || approvedSchedule(approval)) ? [] : planFacts(approval, now)),
            { label: 'İsteyen', value: <Submitter submitter={approval.submitter} /> },
            { label: 'Sunuldu', value: formatClubTime(approval.submitted_at) },
            { label: 'Son tarih', value: <Deadline item={approval} now={now} inline /> },
            {
              label: 'Şablon',
              value: (
                <>
                  {can['template.read'] ? (
                    <Link href={templateHref.show(approval.template.id)} className="hover:text-skylab-300 block truncate underline-offset-4 hover:underline">
                      {approval.template.name}
                    </Link>
                  ) : (
                    <span className="block truncate">{approval.template.name}</span>
                  )}
                  {approval.template.republished ? (
                    <span className="text-2xs block whitespace-normal text-warning">Sunulduktan sonra yeni sürümü yayımlandı</span>
                  ) : null}
                </>
              ),
            },
            ...(purpose
              ? [
                  {
                    label: 'Amaç',
                    value: (
                      <>
                        <span className="block whitespace-normal">{purpose}</span>
                        {statement ? <span className="text-2xs block whitespace-normal text-subtle-foreground">Beyan: {wordedFor(statement, { mail: goesByMail(approval) })}</span> : null}
                        {ownEvent ? <span className="text-2xs block whitespace-normal text-subtle-foreground">Beyan: {wordedFor(ownEvent, { mail: goesByMail(approval) })}</span> : null}
                      </>
                    ),
                  },
                ]
              : []),
            ...(tracking ? [{ label: 'Takip', value: tracking }] : []),
          ]}
        />

        <Recipients approval={approval} />

        {/* The fields are the mail's: a request to the inbox alone sends none. */}
        {goesByMail(approval) ? (
          <div className="space-y-2">
            <h3 id="variables-title" className="text-xs font-medium text-muted-foreground">
              Alanlar
            </h3>
            <Variables approval={approval} fields={fields} />
          </div>
        ) : null}
      </section>

      <section aria-labelledby="history-title">
        <SectionTitle id="history-title">Geçmiş</SectionTitle>
        <ApprovalHistory approval={approval} fields={fields} teamName={nameOfTeam} />
      </section>
      </div>
      </div>

      <DecisionDialog
        key={decision ?? 'none'}
        decision={decision}
        approval={approval}
        edited={edit?.ok ? edit : null}
        fields={fields}
        pinned={pinnedSource}
        recipient={recipient}
        busy={busy}
        onCancel={() => setDecision(null)}
        onConfirm={decide}
      />
    </div>
  );
}

/**
 * Kime in the details: the request's audience as the list shows it, with a
 * list or group a link for one who reads the lists (`list.read`, DK too).
 */
function DetailAudience({ audience, linkLists }: { audience: ReturnType<typeof approvalAudience>; linkLists: boolean }) {
  if (!audience.listId || !linkLists) return <Audience audience={audience} />;
  return (
    <span className="flex min-w-0 flex-col">
      <span className="flex min-w-0 items-center gap-1.5">
        <Link href={listHref.show(audience.listId)} className="hover:text-skylab-300 truncate underline-offset-4 hover:underline">
          {audience.name}
        </Link>
        {audience.kind === 'group' ? <Badge tone="warning" size="xs">Harici</Badge> : null}
      </span>
      {audience.detail ? <span className="text-2xs truncate text-subtle-foreground">{audience.detail}</span> : null}
    </span>
  );
}

/** The header's one line: to whom and how many, who asked, and how long is left while it waits. */
function headerLine(approval: MailApproval, audience: ReturnType<typeof approvalAudience>, state: ApprovalState, now: Date): string {
  const more = audience.more ? ` +${formatCount(audience.more)} ${audience.kind === 'team' ? 'ekip' : 'kişi'}` : '';
  const most = approval.channel_counts && isWaiting(state) ? 'en çok ' : '';
  const count = approval.recipient_count === null ? '' : ` (${most}${formatCount(approval.recipient_count)} kişi)`;
  const hint = isWaiting(state) ? deadlineHint(answerBy(approval, now), now) : null;
  const left = hint && !hint.passed ? ` · ${hint.text}` : '';
  return `Kime: ${audience.name}${more}${count} · İsteyen: ${submitterName(approval.submitter)}${left}`;
}

/**
 * How the approved request's sends went, in numbers only: what its submitter
 * sees without the send screens. Nothing when the backend gives no result
 * (not approved, or an older backend).
 */
function Result({ approval }: { approval: MailApproval }) {
  const facts = approvalResultFacts(approval.result, { mail: goesByMail(approval) });
  if (!facts) return null;
  return (
    <section aria-labelledby="result-title">
      <SectionTitle id="result-title">Sonuç</SectionTitle>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {facts.map((fact) => (
          <div key={fact.term} className={`min-w-0 rounded-md border border-border-subtle bg-card px-3.5 py-3 ${fact.wide ? 'sm:col-span-2' : ''}`}>
            <dt className="text-2xs text-subtle-foreground">{fact.term}</dt>
            <dd className="mt-1 text-sm text-secondary-foreground tabular-nums">
              {fact.value}
              {fact.note ? <span className="text-2xs mt-0.5 block text-subtle-foreground">{fact.note}</span> : null}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** The panel's heading and what it says, above its buttons. */
function Lead({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="space-y-1">
      <h2 className="text-sm font-medium text-foreground">{title}</h2>
      {children ? <div className="space-y-1 text-sm text-muted-foreground">{children}</div> : null}
    </div>
  );
}

/** How long is left, and until when: undecided by then, it is not sent. */
function DeadlineLine({ approval }: { approval: MailApproval }) {
  const by = answerBy(approval);
  const hint = deadlineHint(by);
  return (
    <p>
      {hint && !hint.passed ? `${hint.text} · ` : ''}son tarih {formatClubTime(by)}
    </p>
  );
}

/** What the viewer can do with the request now, or where it stands when there is nothing. */
function DecisionPanel({
  approval,
  actions,
  fields,
  pinned,
  recipient,
  busy,
  now,
  onDecide,
  onEdit,
  onNotice,
  reload,
}: {
  approval: MailApproval;
  actions: ViewerActions;
  fields: readonly VariableField[];
  pinned: PinnedSource;
  recipient: Readonly<{ full_name: string; email: string }>;
  busy: boolean;
  now: Date;
  onDecide: (decision: Decision) => void;
  onEdit: () => void;
  onNotice: (notice: NoticeData | null) => void;
  reload: () => Promise<void>;
}) {
  const can = (action: ViewerActions['actions'][number]) => actions.actions.includes(action);
  const decision = [...(approval.history ?? [])].sort((a, b) => a.seq - b.seq).findLast((event) => event.kind === 'rejected' || event.kind === 'declined');
  const republished = (
    <Notice tone="warning">
      “{approval.template.name}” şablonunun yeni sürümü yayımlandı; bu istek olduğu gibi gönderilemez.{' '}
      {can('decline') ? 'Kabul etme ve yeni sürümle yeniden sun.' : 'Reddet; isteyen yeni sürümle yeniden sunabilir.'}
    </Notice>
  );

  // With a time of its own, approving or accepting does not send: it goes at that time.
  const later = Boolean(approval.schedule);
  const passed = timePassed(approval, now);

  if (can('approve') || can('reject')) {
    return (
      <>
        <Lead title={actions.mine ? 'Kararını bekliyor (senin isteğin)' : 'Kararını bekliyor'}>
          <DeadlineLine approval={approval} />
        </Lead>
        <SendPlan approval={approval} now={now} />
        {actions.republished ? republished : null}
        {passed ? <Notice tone="warning">İstenen gidiş zamanı geçti. Onaylarken yeni bir zaman seç ya da hemen gönder.</Notice> : null}
        {inboxTextMissing(approval) ? <Notice tone="warning">Kutu metni silinmiş. Onaylamadan önce Düzenle ile yeniden yaz ya da kutuyu çıkar.</Notice> : null}
        <div className="flex flex-wrap gap-2">
          {can('approve') ? (
            <Button variant="primary" onClick={() => onDecide('approve')} disabled={busy}>
              {later ? 'Onayla…' : 'Onayla ve gönder…'}
            </Button>
          ) : null}
          {can('edit') ? (
            <Button variant="outline" onClick={onEdit} disabled={busy || pinned.status === 'loading'}>
              Düzenle
            </Button>
          ) : null}
          <Button variant="destructive" onClick={() => onDecide('reject')} disabled={busy}>
            Reddet…
          </Button>
          {can('withdraw') ? <WithdrawRequest approval={approval} disabled={busy} onNotice={onNotice} reload={reload} /> : null}
        </div>
      </>
    );
  }

  if (can('accept') || can('decline')) {
    const before = valuesBeforeEdit(approval);
    return (
      <>
        <Lead title={`${before?.editor ? eventActorName({ actor: before.editor }) : 'Onaycı'} düzenleyip sana geri gönderdi`}>
          {before?.note ? <p className="text-secondary-foreground">Onaycının notu: “{before.note}”</p> : null}
          <p>{later ? 'Kabul edersen düzenlenmiş hâli gidiş saatinde gönderilir.' : 'Kabul edersen düzenlenmiş hâli gönderilir.'}</p>
          <DeadlineLine approval={approval} />
        </Lead>
        <SendPlan approval={approval} now={now} />
        {passed ? <Notice tone="warning">İstenen gidiş zamanı geçti; bu hâliyle kabul edilemez. Kabul etme ve yeniden sun.</Notice> : null}
        {inboxTextMissing(approval) ? <Notice tone="warning">Kutu metni silinmiş; bu hâliyle kabul edilemez. Kabul etme ve yeniden sun.</Notice> : null}
        {actions.republished ? republished : null}
        <EditComparison
          before={before?.before ?? approval.body_variables}
          after={approval.body_variables}
          fields={fields}
          pinned={pinned}
          recipient={recipient}
          labels={['Senin sunduğun', 'Onaycının düzenlemesi']}
          delivery={
            before?.delivery && approval.channels
              ? { before: before.delivery, after: { channels: approval.channels, inbox: approval.inbox ?? null } }
              : null
          }
          stacked
        />
        <div className="flex flex-wrap gap-2">
          {can('accept') ? (
            <Button variant="primary" onClick={() => onDecide('accept')} disabled={busy}>
              {later ? 'Kabul et…' : 'Kabul et ve gönder…'}
            </Button>
          ) : null}
          <Button variant="destructive" onClick={() => onDecide('decline')} disabled={busy}>
            Kabul etme…
          </Button>
        </div>
      </>
    );
  }

  // Approved for a time of its own, and not gone out.
  const stands = approvedScheduleWords(approval, { mine: actions.mine, now });
  if (stands) {
    return (
      <>
        {stands.tone === 'plain' ? (
          <Lead title={stands.title}>
            <p>{stands.text}</p>
          </Lead>
        ) : (
          <Notice tone={stands.tone} title={stands.title}>
            {stands.text}
          </Notice>
        )}
        <SendPlan approval={approval} now={now} />
        {can('cancel') ? <ScheduledApprovalActions approval={approval} actions={actions} onNotice={onNotice} reload={reload} /> : null}
        {can('resubmit') ? (
          <div>
            <NavButton variant="primary" href={resubmitHref(approval.id)}>Düzenleyip yeniden sun</NavButton>
          </div>
        ) : null}
      </>
    );
  }

  if (can('resubmit')) {
    return (
      <>
        <Lead
          title={actions.state === 'rejected' ? 'İsteğin reddedildi' : actions.state === 'withdrawn' ? 'İsteğini geri çektin' : 'Onaycının düzenlemesini kabul etmedin'}
        >
          {decision?.kind === 'rejected' ? (
            <p className="text-secondary-foreground">
              {eventActorName(decision)}: “{decision.note}”
            </p>
          ) : null}
          <p>Gönderilmedi. Düzenleyip yeniden sunabilirsin.</p>
        </Lead>
        <div>
          <NavButton variant="primary" href={resubmitHref(approval.id)}>Düzenleyip yeniden sun</NavButton>
        </div>
      </>
    );
  }

  if (can('copy')) {
    return (
      <>
        <Lead title="Süresi doldu">
          <p>7 gün içinde karar verilmedi; gönderilmedi.</p>
        </Lead>
        <div>
          <NavButton variant="outline" href={copyApprovalHref(approval.id)}>
            Aynı değerlerle yeni gönderim
          </NavButton>
        </div>
      </>
    );
  }

  switch (actions.state) {
    case 'pending':
      return (
        <>
          <Lead title="Onaycıların kararı bekleniyor">
            <p>{passed ? 'İstenen gidiş zamanı geçti. Onaycı yeni bir zaman seçebilir ya da hemen gönderebilir.' : later ? 'Onaylanırsa gidiş saatinde gönderilir.' : 'Bir onaycı onaylayınca gönderilir.'}</p>
            <DeadlineLine approval={approval} />
          </Lead>
          <SendPlan approval={approval} now={now} />
          {can('withdraw') ? (
            <div>
              <WithdrawRequest approval={approval} disabled={busy} onNotice={onNotice} reload={reload} />
            </div>
          ) : null}
        </>
      );
    case 'returned':
      return (
        <>
          <Lead title="İsteyenin kararı bekleniyor">
            <p>Düzenleme isteyene geri gönderildi; kabul ederse {later ? 'gidiş saatinde ' : ''}gönderilir.</p>
            <DeadlineLine approval={approval} />
          </Lead>
          <SendPlan approval={approval} now={now} />
        </>
      );
    case 'approved': {
      const sends = approval.task_ids;
      return (
        <>
          <Lead title={approval.channels && (approval.result?.pending ?? 0) > 0 ? 'Onaylandı, gönderiliyor' : 'Onaylandı ve gönderildi'}>
            {sends.length > 1 ? <p>Her kişiye ayrı bir gönderim açıldı: {formatCount(sends.length)} gönderim.</p> : null}
          </Lead>
          <SendsLink item={approval} />
        </>
      );
    }
    case 'rejected':
      return (
        <Lead title="Reddedildi">
          {decision?.note ? (
            <p className="text-secondary-foreground">
              {eventActorName(decision)}: “{decision.note}”
            </p>
          ) : null}
          <p>Gönderilmedi; isteyen düzenleyip yeniden sunabilir.</p>
        </Lead>
      );
    case 'declined':
      return (
        <Lead title="İsteyen düzenlemeyi kabul etmedi">
          <p>Gönderilmedi; isteyen düzenleyip yeniden sunabilir.</p>
        </Lead>
      );
    case 'withdrawn':
      return (
        <Lead title="İsteyen isteği geri çekti">
          <p>Gönderilmedi; isteyen düzenleyip yeniden sunabilir.</p>
        </Lead>
      );
    case 'expired':
      return (
        <Lead title="Süresi doldu">
          <p>7 gün içinde karar verilmedi; gönderilmedi.</p>
        </Lead>
      );
  }
}

/** The approver's edit: the send form's variable fields, then send it or return it. */
function EditPanel({
  fields,
  editing,
  onInput,
  onDelivery,
  problems,
  deliveryProblems,
  warnings,
  unchanged,
  later,
  busy,
  onCancel,
  onReturn,
  onSend,
}: {
  fields: readonly VariableField[];
  editing: Editing;
  onInput: (current: FieldInput) => void;
  onDelivery: (delivery: DeliveryInput) => void;
  problems: Readonly<Record<string, string>> | null;
  deliveryProblems: DeliveryProblems | null;
  warnings: Readonly<Record<string, string>>;
  unchanged: boolean;
  /** The request has a time of its own: approving it does not send it yet. */
  later: boolean;
  busy: boolean;
  onCancel: () => void;
  onReturn: () => void;
  onSend: () => void;
}) {
  const { current, delivery } = editing;
  const leaving = useAskBeforeLosing([current, delivery], { sending: busy });
  // A request to the inbox alone sends no mail: its fields say nothing.
  const mails = !delivery || delivery.email;
  const inexact = fields.filter((field) => editing.inexact.includes(field.name));
  return (
    <>
      <Lead title="Alanları düzenle">
        <p>Değiştirmediğin alan olduğu gibi kalır.</p>
      </Lead>
      {delivery ? <DeliveryFields input={delivery} onChange={onDelivery} problems={deliveryProblems} disabled={busy} /> : null}
      {mails && inexact.length > 0 ? (
        <Notice tone="warning">
          {inexact.map((field) => field.label).join(', ')} görsel düzenleyiciye birebir aktarılamadı: değiştirmezsen olduğu gibi gider.
        </Notice>
      ) : null}
      {!mails ? null : fields.length === 0 ? (
        <p className="text-xs text-subtle-foreground">Bu istekte düzenlenecek alan yok.</p>
      ) : (
        <VariableFields
          fields={fields}
          input={current}
          onValue={(name, value) => onInput({ ...current, values: { ...current.values, [name]: value } })}
          onRich={(name, source) => onInput({ ...current, rich: { ...current.rich, [name]: source } })}
          problems={problems}
          warnings={warnings}
        />
      )}
      {unchanged ? <Notice tone="danger">Hiçbir alanı değiştirmedin: {later ? 'olduğu gibi onaylamak için “Onayla”yı kullan.' : 'olduğu gibi göndermek için “Onayla ve gönder”i kullan.'}</Notice> : null}
      {problems || deliveryProblems ? <Notice tone="danger">Düzenleme gönderilemez: işaretli yerleri düzelt.</Notice> : null}
      <div className="flex flex-wrap justify-between gap-2 border-t border-border-subtle pt-4">
        <Button variant="outline" onClick={onCancel} disabled={busy}>
          Vazgeç
        </Button>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={onReturn} disabled={busy}>
            İsteyene geri gönder…
          </Button>
          <Button variant="primary" onClick={onSend} disabled={busy}>
            {later ? 'Düzenlemeyle onayla…' : 'Düzenlemeyle gönder…'}
          </Button>
        </div>
      </div>
      {leaving}
    </>
  );
}

/**
 * Everyone a request to several people goes to, in the order submitted; once
 * approved, each with a link to their own send for someone who reads sends.
 * One person is named in the facts above, a list by its name.
 */
function Recipients({ approval }: { approval: MailApproval }) {
  const canSeeSends = useCan('send.read');
  const people = approval.recipients;
  if (approval.audience.kind === 'form' || people.length < 2) return null;
  const sends = approval.task_ids;
  return (
    <section id={RECIPIENTS_ANCHOR} aria-labelledby="recipients-title" className="scroll-mt-20 md:scroll-mt-4">
      <SectionTitle id="recipients-title">Kişiler ({formatCount(people.length)})</SectionTitle>
      <ol className="max-h-80 divide-y divide-border-subtle overflow-y-auto rounded-lg border border-border-subtle">
        {people.map((person, index) => {
          const send = sends[index];
          const { name, address } = recipientLabel(person.full_name, person.email);
          return (
            <li key={`${index}:${person.email}`} className="flex items-center gap-3 px-3.5 py-2 text-sm">
              <span className="text-2xs w-6 shrink-0 text-right text-faint-foreground tabular-nums" aria-hidden>
                {index + 1}.
              </span>
              <span className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-baseline sm:gap-3">
                <span className="truncate text-secondary-foreground">{name}</span>
                {address ? <span className="text-2xs truncate text-subtle-foreground">{address}</span> : null}
              </span>
              {send && canSeeSends ? (
                <Link
                  href={sendHref(send)}
                  aria-label={`${name}: gönderimi gör`}
                  className="text-skylab-300 shrink-0 text-xs hover:underline"
                >
                  Gönderimi gör
                </Link>
              ) : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/**
 * The mail as it would go out, rendered by the server, in either mail theme;
 * never in the page itself. While the approver edits, the preview is the edit: the pinned version
 * filled with the fields as they stand (the send form's preview does the
 * same), until a field is not valid, when the request's own preview stays
 * with a line saying so.
 */
type EditedPreview = Readonly<{
  source: Extract<PinnedSource, { status: 'ready' }>['source'];
  variables: Readonly<Record<string, unknown>>;
  recipient: Readonly<{ full_name: string; email: string }>;
}>;

function PreviewSection({
  approval,
  delivery,
  edited,
}: {
  approval: MailApproval;
  /** Where it goes, as edited; null for a backend before the channels. */
  delivery: Delivery | null;
  edited: EditedPreview | 'invalid' | 'unread' | null;
}) {
  const [scheme, setScheme] = useState<MailScheme>('light');
  const preview = approval.preview;
  const inbox = delivery && goesToInbox(delivery) ? <InboxCard message={delivery.inbox} /> : null;
  if (delivery && !goesByMail(delivery)) {
    return (
      <section id="preview" tabIndex={-1} aria-labelledby="preview-title" className="scroll-mt-20 space-y-3 outline-none md:scroll-mt-4">
        <h2 id="preview-title" className="text-sm font-medium text-foreground">
          Önizleme
        </h2>
        {inbox}
      </section>
    );
  }
  if (edited && edited !== 'invalid' && edited !== 'unread') {
    const sample = { ...edited.variables, FullName: edited.recipient.full_name, Email: edited.recipient.email };
    return (
      <section id="preview" tabIndex={-1} aria-labelledby="preview-title" className="scroll-mt-20 space-y-3 outline-none md:scroll-mt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="preview-title" className="text-sm font-medium text-foreground">
            Önizleme
          </h2>
          <SchemeToggle value={scheme} onChange={setScheme} />
        </div>
        {inbox}
        <p className="text-xs text-subtle-foreground">Düzenlemenin önizlemesi, {recipientLabel(edited.recipient.full_name, edited.recipient.email).name} için.</p>
        <SubjectPreview subject={edited.source.subject} sample={sample} labels={edited.source.variable_labels} />
        <MailFrame
          title="Düzenlemenin önizlemesi"
          html={edited.source.html_content}
          sample={sample}
          labels={edited.source.variable_labels}
          scheme={scheme}
          className="h-[60vh] max-h-[640px] min-h-[420px]"
        />
      </section>
    );
  }
  return (
    // Scrolled to from the mail's #preview link: clear of the phone's sticky top bar.
    <section id="preview" tabIndex={-1} aria-labelledby="preview-title" className="scroll-mt-20 space-y-3 outline-none md:scroll-mt-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="preview-title" className="text-sm font-medium text-foreground">
          Önizleme
        </h2>
        <SchemeToggle value={scheme} onChange={setScheme} />
      </div>
      {inbox}
      {preview ? (
        <>
          <p className="text-xs text-subtle-foreground">{previewNote(approval)}</p>
          {edited === 'invalid' ? <p className="text-xs text-warning">Alanlar düzelince önizleme düzenlemeyi gösterir.</p> : null}
          {edited === 'unread' ? <p className="text-xs text-warning">Şablon okunamadığı için önizleme düzenlemeyi göstermiyor.</p> : null}
          <SubjectLine subject={preview.subject} empty={preview.subject_empty} />
          <MailFrame title="İsteğin önizlemesi" html={preview.html} scheme={scheme} className="h-[60vh] max-h-[640px] min-h-[420px]" />
        </>
      ) : goesByMail(approval) ? (
        <Notice tone="warning">{previewFailureNote(approval)}</Notice>
      ) : (
        <p className="text-xs text-subtle-foreground">E-posta önizlemesi, düzenleme kaydedilince görünür.</p>
      )}
    </section>
  );
}

/** The request's values, each by its field's name; a body as its words (the preview shows it as mail). */
function Variables({ approval, fields }: { approval: MailApproval; fields: readonly VariableField[] }) {
  const variables = approval.body_variables ?? {};
  // approvalFields gives a field for every value the request carries.
  if (fields.length === 0) return <p className="text-xs text-subtle-foreground">Bu istekte alan yok.</p>;
  return (
    <dl className="divide-y divide-border-subtle rounded-lg border border-border-subtle">
      {fields.map((field) => {
        const text = valueText(variables[field.name], field.kind);
        return (
          <div key={field.name} className="grid gap-1 px-3.5 py-2.5 sm:grid-cols-[12rem_minmax(0,1fr)] sm:gap-4">
            <dt className="text-xs text-muted-foreground">{field.label}</dt>
            <dd className="max-h-48 overflow-y-auto text-sm break-words whitespace-pre-line text-secondary-foreground">
              {text === null || text === '' ? <span className="text-faint-foreground">boş</span> : text}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
