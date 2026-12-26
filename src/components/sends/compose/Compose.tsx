'use client';

// The send being written, in three steps (send-form/steps.ts): to whom;
// what, with the template's fields and the preview; and the send read back,
// with its purpose and tracking, before it goes. Then the confirmation, and
// what came of it (use-sending.ts). The rules — what keeps a send from
// going, what is only a warning, what may be sent again — are
// src/lib/send-form's. Going back and forth keeps every value.
//
// What the viewer may not send they submit for approval (ticket 20,
// use-submitting.ts): "Onaya sun" is the form's action for an audience they
// cannot send to, and beside "Gönder" for one they can, since anyone may
// submit — a list, or up to 100 people as one request (ticket 22). The same
// form resubmits a rejected or declined request, and starts a new one from
// an expired request, filled from it with every person (mail-approvals/edit.ts).

import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CalendarClock, Check, CheckCircle2, ChevronRight, ClipboardCheck, MailCheck, Send as SendIcon } from 'lucide-react';
import { Button, Notice, StateCard, Stepper } from '@skylab-kulubu/skylcn-ui';
import { PageHeader } from '@/components/layout/PageHeader';
import { FormActions } from '@/components/common/FormActions';
import { useApiLoad } from '@/lib/api/react';
import { useConsole } from '@/components/layout/ConsoleContext';
import { NEWS_SLUG_MAX, fetchNewsAvailability, newsAccess, newsSendHref } from '@/lib/news-send';
import { MAIL_ALONE, channelLines, channelOffer, deliveryFor, inboxAlone } from '@/lib/send-form/delivery';
import { fetchSkipCount, skipCountRequest, skipLine } from '@/lib/send-form/skips';
import { approvalHref, type MailApproval } from '@/lib/mail-approvals/approvals';
import { approvalCrowd, approvalRequest, type ComposePrefill } from '@/lib/mail-approvals/edit';
import { fillSampleValues, isEmptySubject } from '@/lib/mail-render/preview';
import { refusalNow, withRefusedRows } from '@/lib/mail-approvals/refusals';
import type { ListRow } from '@/lib/mailing-lists';
import { SEND_LIST_PATH, formatCount } from '@/lib/sends';
import { approvalNote, directSend, formAudience, pinAudience, type SendAccess } from '@/lib/send-form/access';
import { fieldValues, variableFields } from '@/lib/send-form/fields';
import { scheduleOffered } from '@/lib/send-form/schedule';
import { testMail } from '@/lib/send-form/test-mail';
import { formDraft, type StoredDraft } from '@/lib/send-form/drafts';
import type { InboxMessage } from '@/lib/send-channels';
import { NO_TIME, scheduleInput, scheduleTime, scheduleWords, type ScheduleInput } from '@/lib/send-schedule';
import {
  audienceSize,
  freeTemplate,
  previewValues,
  publishedOnlyNote,
  repeatsUncertainSend,
  retryOf,
  sampleRecipientName,
  sendPlan,
  templateChoices,
} from '@/lib/send-form/send';
import {
  OPENS_ONLY,
  TRACKING_UNKNOWN,
  bulkLaneNote,
  fetchTrackingMode,
  opensOnly,
  peopleTrackingDropped,
  trackingAsked,
  trackingLabel,
  trackingOffered,
} from '@/lib/send-form/tracking';
import {
  CATEGORY_REFUSALS,
  CLUB,
  PURPOSE_START,
  guestsSkippedNote,
  wordedFor,
  purposeFields,
  purposeOf,
  purposeProblem,
  PURPOSE_LABEL,
  categoryText,
  sourceOf,
  teamNames,
  type PurposeAudience,
  type PurposeChoice,
} from '@/lib/send-form/purpose';
import {
  AUDIENCE_STEP,
  CONTENT_STEP,
  REVIEW_STEP,
  SEND_STEPS,
  audienceHeld,
  audienceLine,
  contentHeld,
  openingStep,
  stepToFix,
  type AudienceLine,
  type SendStep,
} from '@/lib/send-form/steps';
import { sentRowIndexes } from '@/lib/send-form/audience';
import { requestTeams, teamsWords, type TeamAudience } from '@/lib/send-form/teams';
import type { MailTemplate } from '@/lib/templates';
import { DeliveryFields } from '@/components/mail-approvals/DeliveryFields';
import { InboxCard } from '@/components/mail-approvals/SendPlan';
import type { DeliveryInput } from '@/lib/mail-approvals/plan';
import { AudiencePart, type Audience } from './AudiencePart';
import { ConfirmSend, confirmedSend, type Confirming } from './ConfirmSend';
import { PeopleSummary } from './PeopleSummary';
import { PurposePart } from './PurposePart';
import { ReviewPart } from './ReviewPart';
import { ScheduleSend, type Scheduling } from './ScheduleSend';
import { DraftConflict, DraftLine } from './DraftStatus';
import { DraftsLink } from '../drafts/DraftsLink';
import { useDraftsKept } from '../drafts/use-drafts-kept';
import { TestMailDialog, type Testing } from './TestMail';
import { personEntry, type PersonEntry } from './PeopleEditor';
import { SendPreview } from './SendPreview';
import { WithPreview } from './PreviewPane';
import { FormAudienceCard } from './FormAudienceCard';
import { useDraft } from './use-draft';
import { DRAFT_LEFT, draftUnsaved, useSending } from './use-sending';
import { useSubmitting } from './use-submitting';
import { VariableFields } from './VariableFields';
import { WhatPart, type What } from './WhatPart';
import { NavButton } from '@/components/common/NavButton';
import { TeamPurpose } from './TeamPicker';
import { TEAM_SEAT_SEND_LABEL } from '@/lib/chrome-breadcrumbs';
import { useAskBeforeLosing } from '@/lib/ui/use-unsaved-changes';

export const SEND_FORM_TITLE = 'Yeni gönderim';


const NO_TEAMS: readonly TeamAudience[] = [];

/**
 * What the form is for: a new send; a new one filled from a request for
 * approval (after it expired); or that request resubmitted, which only goes
 * for approval.
 */
export type ComposeMode =
  | { kind: 'new' }
  | { kind: 'copy'; approval: MailApproval }
  | { kind: 'resubmit'; approval: MailApproval };

const NEW: ComposeMode = { kind: 'new' };

/** Someone who may be sent to again is named only on this page. */
const TO_SEND_AGAIN = {
  title: 'Sayfadan çıkılsın mı?',
  description: 'Yeniden gönderebileceğin kişiler yalnız bu sayfada yazıyor.',
  actionLabel: 'Çık',
};

/** Who the send goes to, on İçerik: the audience Kime settled, and the way back to it. */
function AudienceRow({ line, onChange, disabled }: { line: AudienceLine | null; onChange: (() => void) | null; disabled: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-md border border-border-subtle bg-card px-3.5 py-2.5">
      <p className="flex min-w-0 items-center gap-2 text-sm">
        <Check className="h-4 w-4 shrink-0 text-success" aria-hidden />
        <span className="sr-only">Kime: </span>
        <span className="truncate text-foreground">{line?.name ?? '—'}</span>
        {line?.count ? <span className="shrink-0 text-xs text-muted-foreground">{line.count}</span> : null}
      </p>
      {onChange ? (
        <Button variant="ghost" size="sm" onClick={onChange} disabled={disabled}>
          Değiştir
        </Button>
      ) : null}
    </div>
  );
}

export function Compose({
  access,
  templates,
  lists,
  mode = NEW,
  prefill = null,
  intro,
  legacyForms: fromLegacyForms = false,
  teams = NO_TEAMS,
  teamSeat = false,
  onTeamsRefused,
  teamsUnavailable = null,
  startOnNews = false,
  opened = null,
  onOpenDraft,
}: {
  access: SendAccess;
  templates: MailTemplate[];
  lists: ListRow[];
  mode?: ComposeMode;
  /** The form as a request for approval fills it. */
  prefill?: ComposePrefill | null;
  /** Said under the header: what the form was filled from, and why. */
  intro?: ReactNode;
  /** The people came from a legacy Forms transfer (Eski aktarım), now or in the request the form was filled from: sent at once only as a Forms source is (directSend). */
  legacyForms?: boolean;
  /** The Teams the viewer leads (ekip-postasi 05): Ekibim is offered while there are any. */
  teams?: readonly TeamAudience[];
  /** A Leader without skynotify:access: Ekibim only, a free announcement only (ekip-postasi 06). */
  teamSeat?: boolean;
  /** The API said the viewer no longer leads some Teams picked: read the Teams again. */
  onTeamsRefused?: () => void;
  /** Why the Teams could not be read (core did not answer): said under the audience. */
  teamsUnavailable?: string | null;
  /** Kime opens on Haber: the News send's own address without a record (`?source=news`). */
  startOnNews?: boolean;
  /** The draft the form was filled from; what is changed is written over it. */
  opened?: StoredDraft | null;
  /** Opens the draft again as the server has it now, in place of what is on the form. */
  onOpenDraft: (id: string) => void;
}) {
  const router = useRouter();
  const { access: { can }, pageAddress, user } = useConsole();
  const presetListId = useSearchParams().get('mail_list_id');
  const preset = presetListId ? (lists.find((list) => list.id === presetListId) ?? null) : null;
  const free = freeTemplate(templates);
  const choices = useMemo(() => templateChoices(templates), [templates]);

  const [what, setWhat] = useState<What>(teamSeat ? 'free' : (prefill?.what ?? (free ? 'free' : 'template')));
  const [templateId, setTemplateId] = useState<string | null>(prefill?.templateId ?? null);
  const [values, setValues] = useState<Record<string, string>>(prefill?.values ?? {});
  const [rich, setRich] = useState<Record<string, string>>(prefill?.rich ?? {});
  // The audience the sender (or the request) chose; until then, and for Teams with none to pick, where the form starts.
  // The Teams load beside the form: Ekibim becomes the start once they come, unless the sender chose already.
  const [chosenAudience, setAudience] = useState<Audience | null>(prefill?.audience ?? null);
  const audience: Audience = formAudience(chosenAudience, { access, presetList: presetListId !== null, teams: teams.length, teamSeat });
  // The Teams picked as the sender picked them; a Sub-team under a picked Team is dropped when the request is made.
  // Until the sender picks, one Team is picked for a Leader of one.
  const [picked, setPickedTeams] = useState<Set<string> | null>(() => (prefill?.teamIds ? new Set(prefill.teamIds) : null));
  const pickedTeams = useMemo(() => picked ?? new Set(teams.length === 1 ? [teams[0].id] : []), [picked, teams]);
  const [listId, setListId] = useState<string | null>(prefill ? prefill.listId : (preset?.id ?? null));
  const [people, setPeople] = useState<PersonEntry[]>(() =>
    prefill && prefill.people.length > 0 ? prefill.people.map((person) => personEntry(person)) : [personEntry()],
  );
  /** The tracking box; it counts only while the form offers it. */
  const [trackingTicked, setTrackingTicked] = useState(prefill?.tracking ?? false);
  /** The purpose, category and statements; sent only while the backend takes a purpose. */
  const [purposeChoice, setPurposeChoice] = useState<PurposeChoice>(prefill?.purpose ?? PURPOSE_START);
  const [attempts, setAttempts] = useState(0);
  /** Whether the sender last asked to send, or to submit for approval. */
  const [intent, setIntent] = useState<'send' | 'submit'>('send');
  const [confirming, setConfirming] = useState<Confirming | null>(null);
  /** "Zamanla…": its own window, and the time picked in it, kept when it closes. */
  const [scheduling, setScheduling] = useState<Scheduling | null>(null);
  const [when, setWhen] = useState<ScheduleInput>(() => {
    const at = prefill?.scheduledAt;
    // A draft's time is the sender's own, and what is wrong with it is said where it is asked; a request's that passed is asked anew.
    return at && (opened || Date.parse(at) > Date.now()) ? scheduleInput(at) : NO_TIME;
  });
  /** A request for approval goes at `when` instead of as it is approved. */
  const [later, setLater] = useState(prefill?.scheduledAt !== undefined);
  const [timeProblem, setTimeProblem] = useState<string | null>(null);
  /** The channels and the inbox text as picked; what of them goes is `delivery`. */
  const [pickedDelivery, setDelivery] = useState<DeliveryInput>(prefill?.delivery ?? MAIL_ALONE);
  /** "Test postası…": its own window, and the addresses written in it, kept when it closes; the sender's own to start with, where it is known. */
  const [testing, setTesting] = useState<Testing | null>(null);
  const [testTo, setTestTo] = useState(user.email ?? '');
  const submitting = useSubmitting();
  /** Until the form starts over: what is written then is no transfer's. */
  const [legacyForms, setLegacyForms] = useState(fromLegacyForms);
  const rootRef = useRef<HTMLDivElement>(null);
  const resubmit = mode.kind === 'resubmit' ? mode.approval : null;
  // Haber on Kime: a new send only, to who may prepare a News send; Devam opens its own form.
  const newsAllowed = newsAccess(can).prepare && mode.kind === 'new' && !teamSeat && !prefill && !legacyForms;
  const newsState = useApiLoad((loader, signal) => (newsAllowed ? fetchNewsAvailability(loader, signal) : Promise.resolve(null)), `news-availability:${newsAllowed}`);
  // Offered only while News sends are on (SKYNOTIFY_NEWS_SEND); not known yet or not answered, it is not offered.
  const newsOffered = newsAllowed && newsState.status === 'success' && newsState.data?.available === true;
  const [newsPicked, setNewsPicked] = useState(startOnNews);
  const [newsSlug, setNewsSlug] = useState('');
  const [newsProblem, setNewsProblem] = useState<string | null>(null);
  const toNews = newsOffered && newsPicked;

  const list = audience === 'list' ? (lists.find((candidate) => candidate.id === listId) ?? null) : null;
  const team = audience === 'team';
  const chosenTeams = useMemo(() => requestTeams(pickedTeams, teams), [pickedTeams, teams]);
  const input = { values, rich };
  const formSource = prefill?.formSource ?? null;
  // While the mode loads or fails, the box stays hidden. While SkyNotify tracks every send
  // (tracking_always) there is no box: every list and people send asks, and the confirmation says so.
  const trackingState = useApiLoad(
    (loader, signal) => fetchTrackingMode(loader, { canReadSummary: access.detail, signal }),
    `tracking-mode:${access.detail}`,
  );
  const trackingMode = trackingState.status === 'success' ? trackingState.data : TRACKING_UNKNOWN;
  // A form filled in with the inbox or a time keeps them, and sends nothing, until it is known whether SkyNotify still takes them.
  const modeRead = trackingState.status === 'success';
  const inboxWaits = prefill?.delivery?.inbox === true && (!modeRead || trackingMode.inbox === null);
  const timeWaits = prefill?.scheduledAt !== undefined && (!modeRead || trackingMode.approvalSchedule === null);
  const legacyPeople = legacyForms && audience === 'people';
  const offer = channelOffer({ available: trackingMode.inbox === true || inboxWaits, audience, list, legacyPeople });
  const delivery = deliveryFor(pickedDelivery, offer);
  // The inbox alone sends no mail: no fields, no subject, no tracking, no test. The request still names a template.
  const noMail = inboxAlone(delivery);
  const chosenTemplate = what === 'free' ? free : (choices.find((choice) => choice.id === templateId) ?? null);
  const template = noMail ? (chosenTemplate ?? free) : chosenTemplate;
  const fields = useMemo(() => (template && !noMail ? variableFields(template) : []), [template, noMail]);
  const trackingShown = !noMail && trackingOffered({ ...trackingMode, audience, template });
  const tracking = !noMail && trackingAsked({ mode: trackingMode, audience, template, ticked: trackingTicked });
  const countsOpensOnly = template !== null && opensOnly(template, audience, { always: trackingMode.always });
  // With an older backend, or SKYNOTIFY_MAIL_PURPOSE off, the form says and sends nothing of it.
  // Team mail's purpose is the server's, always shown fixed; only its statement is the sender's.
  // The people of a legacy Forms transfer get no duyuru, and a send that names no purpose is one: theirs is
  // always named, the mode known or not. A backend that takes no purpose ignores it.
  const purposeShown = (trackingMode.purpose || legacyPeople) && !team;
  // Team mail is asked nothing below.
  const purposeAudience: PurposeAudience = audience === 'team' ? 'list' : legacyPeople ? 'formPeople' : audience;
  const purpose = purposeShown ? purposeFields(purposeChoice, purposeAudience, list, trackingMode.listConsent) : null;
  const purposeBlock = team
    ? purposeChoice.commercialAbsent
      ? null
      : 'Tanıtım beyanını işaretle.'
    : purposeShown
      ? purposeProblem(purposeChoice, purposeAudience, list)
      : null;
  // The send is kept as a draft while it is written, but for a request sent in again and people from Forms: each has a record of its own.
  const keepsDrafts = useDraftsKept() && !teamSeat && !resubmit && !legacyForms;
  /** The time as picked, though it passed since. */
  const pickedTime = scheduleTime(when, new Date(0));
  const direct = !resubmit && directSend(access, audience, { legacyForms });
  const schedules = scheduleOffered({ can, direct, audience, legacyForms, serverSchedules: trackingMode.schedules, templates });
  // A Forms source is used at once: its request takes no time.
  const timeOffered = (trackingMode.approvalSchedule === true || timeWaits) && audience !== 'form';
  const goesLater = timeOffered && later;
  const drafting = keepsDrafts && audience !== 'form' && !toNews;
  const formDrafted = formDraft({
    template,
    fields: input,
    audience,
    listId: list?.id ?? null,
    people,
    tracking: tracking || trackingTicked,
    purpose,
    statements: purposeChoice,
    scheduledAt: pickedTime.ok && (schedules || later) ? pickedTime.at : null,
    delivery,
    inboxOff: modeRead && trackingMode.inbox === false,
  });
  const saved = useDraft({
    enabled: drafting,
    opened,
    typed: [what, templateId, values, rich, chosenAudience, listId, people.map(({ name, email }) => [name, email]), trackingTicked, purposeChoice, when, later, pickedDelivery],
    draft: formDrafted,
  });
  const { saver } = saved;
  const sending = useSending({ canSeeSends: access.detail, draft: keepsDrafts ? saver : null });
  const retry = sending.people ? retryOf(sending.people.requests, sending.people.outcomes) : null;
  const leaving = useAskBeforeLosing([values, rich, people, newsSlug, pickedDelivery], {
    sending: sending.progress !== null || submitting.busy,
    sent: retry ? retry.requests.length === 0 : sending.queued !== null || (saved.kept && newsSlug === ''),
    asks: retry ? TO_SEND_AGAIN : undefined,
  });
  /** Changed, sent or deleted in another tab: which one stays is chosen first. */
  const conflict = ['changed', 'sent', 'deleted'].includes(saved.state.status.kind);

  const draft = { what, template, fields: input, audience, list, people, formSource, tracking, purpose, teams: chosenTeams, delivery };
  const check = sendPlan(draft);
  const failing = check.ok ? null : check.problems;
  const held = repeatsUncertainSend(draft, sending.uncertain);
  // A test goes at once to whoever may send to people at once, for a send that goes for approval too; not for Teams, whose purpose is the server's.
  const tests = can['send.to_people'] && !team && !noMail;
  // More people than a request for approval takes are held on Kime when the send can only go for approval.
  const crowd = audience === 'people' && !direct ? approvalCrowd(sentRowIndexes(people).length, { lists: access.list }) : null;

  // The step on screen. The form opens on İçerik when the audience came with it (a list's link, a
  // request, a Forms source) and may be sent to; a crowd too large for approval opens on Kime, said at once.
  const [step, setStep] = useState<SendStep>(() =>
    openingStep({ audienceGiven: prefill !== null || preset !== null, problems: failing, crowded: crowd !== null }),
  );
  // The last step the sender tried to leave, or to send from: its problems, and those before it, are shown.
  const [tried, setTried] = useState(() => (crowd !== null ? AUDIENCE_STEP : -1));
  const audienceProblems = tried >= AUDIENCE_STEP ? failing : null;
  const contentProblems = tried >= CONTENT_STEP ? failing : null;
  // What to focus once the step is drawn: the first thing to fix, or the step itself.
  const [focusing, setFocusing] = useState<{ count: number; on: 'invalid' | 'step' }>({ count: 0, on: 'step' });
  const stepRef = useRef<HTMLHeadingElement>(null);

  const size = useApiLoad((loader, signal) => (list ? audienceSize(loader, list, signal) : Promise.resolve(null)), list?.id ?? '');
  const sizeKnown = size.status === 'success' ? size.data : size.status === 'error' ? null : undefined;
  // Who it would not reach, counted on Gözden geçir for the send as it stands (skips.ts); any error leaves the line out.
  const skipRequest = step === REVIEW_STEP && check.ok ? skipCountRequest(check.plan, { people: access.send.people }) : null;
  const skipKey = skipRequest ? JSON.stringify(skipRequest) : '';
  const skipCount = useApiLoad(
    (loader, signal) => (skipRequest ? fetchSkipCount(loader, skipRequest, signal) : Promise.resolve(null)),
    skipKey,
  );
  const skips = !skipRequest ? null : skipCount.status === 'loading' ? ('counting' as const) : skipCount.status === 'success' && skipCount.data ? skipLine(skipCount.data) : null;
  const goes = check.ok && check.plan.kind !== 'people' ? check.plan.request : null;
  const channels = goes && channelLines(goes, skipRequest && skipCount.status === 'success' ? skipCount.data : null);

  useEffect(() => {
    if (focusing.count === 0) return;
    // The first field marked invalid, or a step's own problem (the crowd on Kime), whichever comes first.
    const invalid = focusing.on === 'invalid' ? rootRef.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-step-problem]') : null;
    if (invalid) {
      invalid.focus();
      invalid.scrollIntoView({ block: 'center' });
      return;
    }
    rootRef.current?.scrollIntoView({ block: 'start' });
    stepRef.current?.focus({ preventScroll: true });
  }, [focusing]);

  const current = fieldValues(fields, input);
  const firstPerson = audience === 'people' ? (people.find((person) => person.email.trim() !== '') ?? null) : null;
  const previewRecipient = firstPerson && { name: firstPerson.name.trim(), email: firstPerson.email.trim() };
  const sample = previewValues(current, previewRecipient, fields);
  const inboxText: InboxMessage | null = delivery.inbox ? { title: delivery.title.trim(), summary: delivery.summary.trim(), link: delivery.link.trim() || null } : null;
  const whatLabel =
    noMail ? `Kutu bildirimi “${inboxText?.title}”` : what === 'free' ? `Serbest duyuru${current.Subject ? ` “${current.Subject}”` : ''}` : template ? `“${template.name}”` : '';
  const subject = template ? fillSampleValues(template.subject, sample, { as: 'text', labels: template.variable_labels }) : '';
  /** What a window that confirms the send says of it, kept as it was when the window opened. */
  const said = { what: whatLabel, subjectEmpty: !noMail && isEmptySubject(subject) };
  const draftNote = template ? publishedOnlyNote(template) : null;
  const busy = sending.progress !== null || submitting.busy;
  const forApproval = check.ok ? approvalRequest(check.plan, { lists: access.list, fromForm: legacyPeople }) : null;
  const approvalProblem = intent === 'submit' && attempts > 0 && forApproval && !forApproval.ok ? forApproval.problem : null;
  const audienceNote = approvalNote(access, audience, { resubmit: resubmit !== null, legacyForms });
  const refusal = submitting.failure ? refusalNow(submitting.failure, people) : null;
  // A refusal that marks people or drops Teams takes the sender back to Kime, to the first mark.
  const refused = submitting.failure;
  useEffect(() => {
    if (!refused || (refused.addresses === null && (refused.teamIds?.length ?? 0) === 0)) return;
    setStep(AUDIENCE_STEP);
    setFocusing((previous) => ({ count: previous.count + 1, on: 'invalid' }));
  }, [refused]);
  // Teams the API says the viewer does not lead now leave the picker, and the Teams are read again.
  const refusedTeams = submitting.failure?.teamIds;
  const teamsRefused = useRef(onTeamsRefused);
  const pickedNow = useRef(pickedTeams);
  useEffect(() => {
    teamsRefused.current = onTeamsRefused;
    pickedNow.current = pickedTeams;
  });
  useEffect(() => {
    if (!refusedTeams || refusedTeams.length === 0) return;
    const gone = new Set(refusedTeams.map((id) => id.toLowerCase()));
    setPickedTeams(new Set([...pickedNow.current].filter((id) => !gone.has(id.toLowerCase()))));
    teamsRefused.current?.();
  }, [refusedTeams]);
  // A refused category is said under the picker, whichever action it came from.
  const categoryRefusal = (code: string | undefined, text: string) => (code && CATEGORY_REFUSALS.has(code) ? text : null);
  const categoryProblem =
    (sending.listFailure && categoryRefusal(sending.listFailure.code, sending.listFailure.reason)) ??
    (submitting.failure && categoryRefusal(submitting.failure.code, submitting.failure.text)) ??
    null;
  // "Diğer seçenekler" starts closed, and opens itself for a problem inside it: a refused category, a team asked for and not picked.
  // A request filled in again with the own event statement ticked opens it too: that statement lifts the guests' consent.
  const [moreOpen, setMoreOpen] = useState(() => purposeChoice.ownEvent);
  const teamMissing = purposeShown && purposeOf(purposeChoice, purposeAudience) === 'duyuru' && purposeChoice.team && sourceOf(purposeChoice, list) === CLUB;
  const moreProblem = categoryProblem !== null || teamMissing;
  useEffect(() => {
    if (moreProblem) setMoreOpen(true);
  }, [moreProblem]);
  // Why the actions do not go, beside them as well as on hover.
  const conflictBlock = conflict ? 'Önce taslağın hangi hâlinin kalacağını seç.' : null;
  const waiting = trackingState.status === 'loading' ? 'yükleniyor' : 'okunamadı';
  const inboxBlock = inboxWaits ? `Kanallar ${waiting}.` : null;
  const submitBlock = conflictBlock ?? inboxBlock ?? (timeWaits ? `Gidiş zamanı ${waiting}.` : null) ?? purposeBlock;
  const sendBlock = conflictBlock ?? inboxBlock ?? (held ? (sending.uncertain?.later ? 'Önce yeniden zamanlamayı onayla.' : 'Önce yeniden göndermeyi onayla.') : purposeBlock);

  /** To another step; what was written stays. */
  function goTo(to: SendStep) {
    setStep(to);
    setFocusing((previous) => ({ count: previous.count + 1, on: 'step' }));
  }

  /** Devam: on to the next step, unless this one holds something to fix. */
  function next() {
    if (busy || step === REVIEW_STEP) return;
    if (step === AUDIENCE_STEP && toNews) {
      const slug = newsSlug.trim();
      const problem = slug === '' ? 'Haberin adresini yaz.' : slug.length > NEWS_SLUG_MAX ? `En çok ${NEWS_SLUG_MAX} karakter.` : null;
      setNewsProblem(problem);
      if (problem) setFocusing((previous) => ({ count: previous.count + 1, on: 'invalid' }));
      else router.push(newsSendHref(slug));
      return;
    }
    setTried((previous) => Math.max(previous, step));
    const stuck = step === AUDIENCE_STEP ? audienceHeld(failing) || crowd !== null : contentHeld(failing);
    if (stuck) {
      setFocusing((previous) => ({ count: previous.count + 1, on: 'invalid' }));
      return;
    }
    goTo((step + 1) as SendStep);
  }

  /** Whether the send may go from the last step; if not, the sender is taken to what holds it. */
  function ready(): boolean {
    setTried(REVIEW_STEP);
    const fix = stepToFix(check.ok ? null : check.problems, { crowded: crowd !== null });
    if (fix === null) return true;
    setStep(fix);
    setFocusing((previous) => ({ count: previous.count + 1, on: 'invalid' }));
    return false;
  }

  function send() {
    if (busy || held || conflict || inboxBlock) return;
    setIntent('send');
    setAttempts((count) => count + 1);
    if (!ready()) return;
    if (check.ok && !purposeBlock) setConfirming({ kind: 'send', plan: check.plan, list, ...said });
  }

  /** "Zamanla…": the same checks, and a window that only schedules. */
  function schedule() {
    if (busy || held || conflict || inboxBlock) return;
    setIntent('send');
    setAttempts((count) => count + 1);
    if (!ready() || !check.ok || purposeBlock) return;
    if (check.plan.kind === 'list' && list) setScheduling({ kind: 'list', request: check.plan.request, list, ...said, again: false });
    if (check.plan.kind === 'people') setScheduling({ kind: 'people', requests: check.plan.requests, ...said });
  }

  /** "Test postası…": the mail as it would go, to a few addresses; nothing of the send itself goes. */
  function test() {
    if (busy || purposeBlock) return;
    setAttempts((count) => count + 1);
    if (!ready() || !check.ok) return;
    const mail = testMail(check.plan);
    if (mail) setTesting({ mail, what: whatLabel, labels: template?.variable_labels });
  }

  async function confirmSchedule(chosen: Scheduling, at: string): Promise<string | null> {
    const problem =
      chosen.kind === 'list'
        ? await sending.scheduleList(chosen.request, at, chosen.list, chosen.what)
        : chosen.kind === 'people'
          ? await sending.schedulePeople(chosen.requests, at, chosen.what)
          : await sending.reschedulePeople(chosen.retry.requests, at);
    if (!problem) setScheduling(null);
    return problem;
  }

  function submitForApproval() {
    if (busy || conflict || inboxBlock || timeWaits) return;
    setIntent('submit');
    setAttempts((count) => count + 1);
    if (!ready()) return;
    if (!check.ok || !forApproval?.ok || purposeBlock) return;
    // The API's last refusal, and the rows it marked, stand until another submission is on its way.
    submitting.clear();
    setTimeProblem(null);
    setConfirming({ kind: 'submit', plan: check.plan, request: forApproval.request, resubmit: resubmit !== null, list, ...said });
  }


  /** Who it goes to, as the request's page says it. */
  function audienceWords(chosen: Extract<Confirming, { kind: 'submit' }>) {
    if (chosen.plan.kind === 'list') return `“${chosen.list?.name ?? ''}” listesine`;
    if (chosen.plan.kind === 'team') return teamsWords(chosen.plan.teams);
    if (chosen.plan.kind === 'form') return `“${chosen.plan.source.form_title}” formunun ${formatCount(chosen.plan.source.recipient_count)} yanıtlayanına`;
    const { requests } = chosen.plan;
    return requests.length === 1 ? `${requests[0].recipient_email} adresine` : `${formatCount(requests.length)} kişiye`;
  }

  function resendList() {
    setAttempts((count) => count + 1);
    if (!check.ok || check.plan.kind !== 'list' || !list) return;
    if (sending.uncertain?.later) setScheduling({ kind: 'list', request: check.plan.request, list, ...said, again: true });
    else setConfirming({ kind: 'resendList', plan: check.plan, list, ...said });
  }

  async function confirm(chosen: Confirming) {
    if (chosen.kind === 'submit') {
      const at = goesLater ? scheduleTime(when) : null;
      setTimeProblem(at && !at.ok ? at.problem : null);
      if (at && !at.ok) return;
      const said = [
        `${resubmit ? 'Yeniden onaya sunuldu' : 'Onaya sunuldu'}: ${chosen.what}, ${audienceWords(chosen)}.`,
        at ? `Onaylanırsa ${scheduleWords(at.at)} gönderilir.` : resubmit ? '7 günlük süre yeniden başladı.' : 'Bir onaycı onaylayınca gönderilir.',
      ].join(' ');
      // One changed, sent or submitted elsewhere stops it, and the form says so; submitted here, it is not submitted again from its draft.
      const before = async () => {
        const standing = await saver.check(formDrafted.content);
        if (standing.kind === 'without') return null;
        return standing.kind === 'stopped' ? '' : draftUnsaved(standing.error);
      };
      const forget = async () => ((await saver.discard()) ? null : DRAFT_LEFT);
      const request = at ? { ...chosen.request, scheduled_at: at.at } : chosen.request;
      const outcome = await submitting.submit(request, { resubmitId: resubmit?.id ?? null, said, people, ...(drafting ? { before, went: forget } : {}) });
      if (outcome && !outcome.went) {
        saver.release();
        // A refused time keeps the window open, said under it.
        setTimeProblem(outcome.time ?? null);
        if (!outcome.time) setConfirming(null);
      }
      return;
    }
    // The send the dialog opened with: a list or audience changed behind it does not reach it.
    const action = confirmedSend(chosen);
    if (action?.kind === 'retry') await sending.retryPeople(action.requests);
    else if (action?.kind === 'list') await sending.toList(action.request, action.list, action.what);
    else if (action?.kind === 'form') await sending.toFormSource(action.request, action.formTitle, action.what);
    else if (action?.kind === 'people') await sending.toPeople(action.requests, action.what);
    setConfirming(null);
  }

  function startOver() {
    if (audience === 'form') {
      window.location.assign(pageAddress(access.detail ? SEND_LIST_PATH : '/'));
      return;
    }
    sending.reset();
    saved.restart();
    setLegacyForms(false);
    // Each statement is about the send that has gone; the next one asks for its own.
    setPurposeChoice((chosen) => ({ ...chosen, transactional: false, commercialAbsent: false, ownEvent: false }));
    setPeople([personEntry()]);
    setAttempts(0);
    setTried(-1);
    setStep(AUDIENCE_STEP);
  }

  const dialog = (
    <>
      <ConfirmSend
        confirming={confirming}
        what={whatLabel}
        list={list}
        size={size.status === 'success' ? size.data : null}
        channels={channels}
        draftNote={draftNote}
        progress={sending.progress}
        submitting={submitting.busy}
        teamsText={confirming && 'plan' in confirming && confirming.plan.kind === 'team' ? teamsWords(confirming.plan.teams) : null}
        time={timeOffered ? { value: { later, when }, onChange: ({ later, when }) => { setLater(later); setWhen(when); setTimeProblem(null); }, problem: timeProblem } : null}
        onCancel={() => setConfirming(null)}
        onConfirm={(chosen) => void confirm(chosen)}
      />
      {scheduling ? (
        <ScheduleSend
          scheduling={scheduling}
          when={when}
          onWhen={setWhen}
          size={scheduling.kind === 'list' && scheduling.list.id === list?.id && size.status === 'success' ? size.data : null}
          channels={channels}
          draftNote={draftNote}
          progress={sending.progress}
          onCancel={() => setScheduling(null)}
          onSchedule={confirmSchedule}
        />
      ) : null}
      {testing ? <TestMailDialog testing={testing} to={testTo} onTo={setTestTo} onClose={() => setTesting(null)} /> : null}
    </>
  );

  if (sending.people && retry) {
    return (
      <div className="space-y-6">
        <PageHeader title={SEND_FORM_TITLE} />
        <PeopleSummary
          what={sending.people.what}
          later={sending.people.later}
          outcomes={sending.people.outcomes}
          canOpen={access.detail}
          canRetry={retry.requests.length > 0}
          busy={busy}
          note={[peopleTrackingDropped(sending.people.requests, sending.people.outcomes), sending.people.note].filter(Boolean).join(' ') || null}
          onRetry={() => (sending.people?.later ? setScheduling({ kind: 'retry', retry, what: sending.people.what }) : setConfirming({ kind: 'retryPeople', retry }))}
          onNew={startOver}
        />
        {dialog}
        {leaving}
      </div>
    );
  }

  if (sending.queued) {
    return (
      <div className="space-y-6">
        <PageHeader title={SEND_FORM_TITLE} />
        <StateCard icon={CheckCircle2} tone="brand" title={sending.queued.title} description={sending.queued.text}>
          <Button variant="outline" onClick={startOver}>
            Yeni gönderim
          </Button>
        </StateCard>
      </div>
    );
  }

  const failure = sending.listFailure;
  const line = audienceLine({ audience, list, size: sizeKnown, rows: people, formSource, teams: chosenTeams });
  const tracked =
    check.ok &&
    (check.plan.kind === 'list'
      ? check.plan.request.tracking === true
      : check.plan.kind === 'people'
        ? check.plan.requests.some((request) => request.tracking === true)
        : trackingMode.available && trackingMode.always);
  const trackingNotes = tracked
    ? [
        countsOpensOnly ? OPENS_ONLY : null,
        bulkLaneNote({ mode: trackingMode, audience, purpose: purpose?.purpose ?? null, direct }),
      ].filter((note) => note !== null)
    : [];
  const guestsSkipped = purpose ? guestsSkippedNote(purpose, purposeAudience, list, trackingMode.listConsent) : null;
  const guestsNote = guestsSkipped && wordedFor(guestsSkipped, { mail: !noMail });
  // What is rarely changed waits under "Diğer seçenekler": the category and the own event statement, and tracking.
  const categoryOffered = purposeShown && purposeOf(purposeChoice, purposeAudience) === 'duyuru';
  const moreOffered = categoryOffered || trackingShown;
  const purposeProps = {
    mail: !noMail,
    choice: purposeChoice,
    onChoice: setPurposeChoice,
    audience: purposeAudience,
    list,
    lists,
    categoryProblem,
    listConsent: trackingMode.listConsent,
    problem: attempts > 0 ? purposeBlock : null,
    disabled: busy,
  };
  const enterGoesOn = next;

  const refusalNotice = refusal ? (
    <Notice tone="danger">
      <p className="font-medium">{resubmit ? 'İstek yeniden onaya sunulamadı.' : 'Gönderim onaya sunulamadı.'}</p>
      <p className="mt-1">{refusal.text}</p>
    </Notice>
  ) : null;
  const stepHeading = (
    <h2 ref={stepRef} tabIndex={-1} className="sr-only outline-none">
      {SEND_STEPS[step].label}
    </h2>
  );
  // The mail as it goes out, beside İçerik and Gözden geçir (behind "Önizle" on a phone).
  const preview = (
    <div className="space-y-6">
      {inboxText ? <InboxCard message={inboxText} /> : null}
      {noMail ? null : <SendPreview template={template} sample={sample} sampleName={sampleRecipientName(previewRecipient)} />}
    </div>
  );
  const offersNotice =
    (inboxWaits || timeWaits) && trackingState.status !== 'loading' ? (
      <Notice tone="warning">
        Kanallar ve gidiş zamanı okunamadı.{' '}
        <Button variant="outline" size="sm" onClick={() => void trackingState.reload()}>
          Tekrar dene
        </Button>
      </Notice>
    ) : prefill?.delivery?.inbox && !inboxWaits && !offer ? (
      <Notice tone="warning">Uygulama içi kutuya gönderim şu an kapalı. Bu gönderim yalnız e-postayla gider.</Notice>
    ) : prefill?.scheduledAt && !timeOffered && !schedules && audience !== 'form' ? (
      <Notice tone="warning">Gidiş zamanı şu an seçilemiyor. Gönderim onaylanınca hemen gider.</Notice>
    ) : null;
  const goOn = (
    <Button variant="primary" onClick={next} disabled={busy}>
      Devam
    </Button>
  );
  const goBack = (
    <Button variant="outline" onClick={() => goTo((step - 1) as SendStep)} disabled={busy}>
      Geri
    </Button>
  );

  return (
    <div ref={rootRef} className="space-y-6">
      <PageHeader title={resubmit ? 'İsteği yeniden sun' : teamSeat ? TEAM_SEAT_SEND_LABEL : SEND_FORM_TITLE} actions={keepsDrafts ? <DraftsLink /> : undefined} />

      {fromLegacyForms && !legacyForms ? null : intro}

      <div className="flex flex-wrap items-center gap-x-8 gap-y-2">
        <Stepper steps={SEND_STEPS} current={step} className="max-w-xl min-w-0 flex-1 basis-80" />
        <DraftLine draft={saved} />
      </div>
      {offersNotice}
      <DraftConflict draft={saved} canSeeSends={access.detail} onOpen={onOpenDraft} />

      {step === AUDIENCE_STEP ? (
        <section aria-label="Kime" className="max-w-3xl min-w-0 space-y-4">
          {stepHeading}
          {!teamSeat && !prefill && presetListId && !preset ? (
            <Notice tone="warning">
              {access.list
                ? 'Bağlantıdaki liste bulunamadı: arşivlenmiş ya da artık yok. Aşağıdan bir liste seç.'
                : 'Bu bağlantı bir listeye gönderim için; listeleri göremediğin için kişileri aşağıya ekle.'}
            </Notice>
          ) : null}
          <AudiencePart
            access={access}
            audience={audience}
            onAudience={setAudience}
            lists={lists}
            listId={listId}
            onList={(id) => {
              // The sender chose: Teams arriving later no longer move the audience.
              setAudience(pinAudience(chosenAudience, audience));
              setListId(id);
            }}
            list={list}
            size={sizeKnown}
            listProblem={audienceProblems?.list ?? null}
            people={people}
            onPeople={(rows) => {
              setAudience(pinAudience(chosenAudience, audience));
              setPeople(rows);
            }}
            peopleCheck={withRefusedRows(audienceProblems?.people ?? null, refusal?.rows ?? null)}
            peopleWarnings={check.warnings.people}
            onSend={enterGoesOn}
            formSource={formSource}
            teams={teams}
            pickedTeams={pickedTeams}
            onPickedTeams={setPickedTeams}
            teamsProblem={audienceProblems?.teams ?? null}
            news={
              newsOffered
                ? {
                    picked: newsPicked,
                    onPicked: (picked) => {
                      setNewsPicked(picked);
                      setNewsProblem(null);
                    },
                    slug: newsSlug,
                    onSlug: (slug) => {
                      setNewsSlug(slug);
                      setNewsProblem(null);
                    },
                    problem: newsProblem,
                  }
                : null
            }
            disabled={busy}
          />
          {audienceNote && !toNews ? <Notice tone="info">{audienceNote}</Notice> : null}
          {teamsUnavailable && teams.length === 0 && !toNews ? <Notice tone="warning">{teamsUnavailable}</Notice> : null}
          {crowd && tried >= AUDIENCE_STEP && !toNews ? (
            <p role="alert" tabIndex={-1} data-step-problem className="text-xs text-destructive outline-none">
              {crowd}
            </p>
          ) : null}
          {refusalNotice}
          <FormActions
            cancel={
              <NavButton
                variant="outline"
                href={mode.kind === 'new' ? (access.detail && !teamSeat ? SEND_LIST_PATH : '/') : approvalHref(mode.approval.id)}
                disabled={busy}
              >
                İptal
              </NavButton>
            }
            submit={goOn}
          />
        </section>
      ) : step === CONTENT_STEP ? (
        <WithPreview
          preview={preview}
          form={
            /* Not a <form>: the Visual editor holds forms of its own (a link's address), and forms do not nest. */
            <section aria-label="İçerik" className="min-w-0 space-y-6">
              {stepHeading}
              {/* A Forms audience is fixed: its card stands where Kime's line would, with no way to change it (spec §8.4). */}
              {audience === 'form' && formSource ? (
                <FormAudienceCard source={formSource} />
              ) : (
                <AudienceRow line={line} onChange={audience === 'form' ? null : () => goTo(AUDIENCE_STEP)} disabled={busy} />
              )}
              {offer ? (
                <section aria-label="Kanallar" className="space-y-2">
                  <h3 className="text-sm font-medium text-foreground">Kanallar</h3>
                  <DeliveryFields
                    input={offer.closed ? delivery : pickedDelivery}
                    onChange={setDelivery}
                    problems={contentProblems?.delivery ?? null}
                    closed={offer.closed}
                    disabled={busy}
                  />
                </section>
              ) : null}
              {noMail && template ? null : teamSeat ? (
                free ? null : <Notice tone="warning">{contentProblems?.template ?? 'Serbest duyuru şu an hazırlanamıyor: çerçevesi Notify\'da yok.'}</Notice>
              ) : (
                <div className="space-y-3">
                  <WhatPart
                    what={what}
                    onWhat={setWhat}
                    free={free}
                    choices={choices}
                    templateId={templateId}
                    onTemplate={setTemplateId}
                    problem={contentProblems?.template ?? null}
                    draftNote={draftNote}
                  />
                </div>
              )}
              {template && !noMail ? (
                fields.length === 0 ? (
                  <p className="text-xs text-subtle-foreground">Bu şablonda doldurulacak alan yok.</p>
                ) : (
                  <VariableFields
                    fields={fields}
                    input={input}
                    onValue={(name, value) => setValues((previous) => ({ ...previous, [name]: value }))}
                    onRich={(name, source) => setRich((previous) => ({ ...previous, [name]: source }))}
                    problems={contentProblems?.fields ?? null}
                    warnings={check.warnings.fields}
                    onSend={enterGoesOn}
                    tuck
                  />
                )
              ) : null}
              {refusalNotice}
              <FormActions cancel={goBack} submit={goOn} />
            </section>
          }
        />
      ) : (
        <WithPreview
          preview={preview}
          form={
            <section aria-label="Gözden geçir" className="min-w-0 space-y-6">
              {stepHeading}
              <ReviewPart
                line={line}
                skips={skips}
                channels={channels}
                inbox={inboxText}
                what={noMail ? null : what === 'free' ? 'Serbest duyuru' : template ? template.name : '—'}
                subject={noMail ? null : subject}
                purpose={purpose ? PURPOSE_LABEL[purpose.purpose] : null}
                category={purpose ? categoryText(purpose, teamNames(lists)) : null}
                ownEvent={purpose?.own_event_statement === true}
                tracking={tracked ? 'on' : trackingShown ? 'off' : null}
                trackingNotes={trackingNotes}
                warnings={check.warnings.lines}
                guestsNote={guestsNote}
              />
              {team ? (
                <TeamPurpose
                  commercialAbsent={purposeChoice.commercialAbsent}
                  onCommercialAbsent={(checked) => setPurposeChoice((previous) => ({ ...previous, commercialAbsent: checked }))}
                  problem={attempts > 0 ? purposeBlock : null}
                  disabled={busy}
                  addressesNote={!access.list}
                  mail={!noMail}
                />
              ) : purposeShown ? (
                <PurposePart part="main" {...purposeProps} />
              ) : null}
              {moreOffered ? (
                <details
                  open={moreOpen}
                  onToggle={(event) => setMoreOpen(event.currentTarget.open)}
                  className="group rounded-md border border-border-subtle"
                >
                  <summary className="flex cursor-pointer list-none items-center gap-1.5 px-3.5 py-2.5 text-sm text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
                    <ChevronRight className="h-4 w-4 shrink-0 transition-transform group-open:rotate-90" aria-hidden />
                    Diğer seçenekler
                  </summary>
                  <div className="space-y-4 border-t border-border-subtle px-3.5 py-3">
                    {categoryOffered ? <PurposePart part="more" {...purposeProps} /> : null}
                    {trackingShown ? (
                      <label className="flex w-fit cursor-pointer items-center gap-2 text-sm text-foreground">
                        <input
                          type="checkbox"
                          checked={trackingTicked}
                          onChange={(event) => setTrackingTicked(event.target.checked)}
                          disabled={busy}
                          className="accent-skylab-500 h-4 w-4 shrink-0 cursor-pointer"
                        />
                        {trackingLabel(countsOpensOnly)}
                      </label>
                    ) : null}
                  </div>
                </details>
              ) : null}
              {tests ? (
                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    variant="outline"
                    onClick={test}
                    disabled={busy || purposeBlock !== null}
                    title={purposeBlock ?? undefined}
                    aria-describedby={purposeBlock ? 'send-blocked' : undefined}
                  >
                    <MailCheck className="h-4 w-4" aria-hidden />
                    Test postası…
                  </Button>
                  <span className="text-xs text-subtle-foreground">Yazdığın adreslere gider, gönderime sayılmaz.</span>
                </div>
              ) : null}
              {audienceNote ? <Notice tone="info">{audienceNote}</Notice> : null}

              {approvalProblem ? <Notice tone="danger">{approvalProblem}</Notice> : null}
              {refusalNotice}
              {failure && held ? (
                <Notice tone="warning">
                  <p className="font-medium">{failure.later ? 'Bu listeye gönderim zamanlanmış olabilir.' : 'Bu listeye gönderim açılmış olabilir.'}</p>
                  <p className="mt-1">{failure.reason}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-3">
                    <Button variant="outline" onClick={resendList} disabled={busy}>
                      {sending.uncertain?.later ? 'Yine de yeniden zamanla…' : 'Yine de yeniden gönder…'}
                    </Button>
                    {access.detail ? (
                      <a href={pageAddress(SEND_LIST_PATH)} target="_blank" rel="noopener" className="text-skylab-300 text-xs hover:underline">
                        Gönderimleri yeni sekmede aç
                      </a>
                    ) : null}
                  </div>
                </Notice>
              ) : failure && failure.kind === 'uncertain' && (audience === 'form' || failure.again) ? (
                <Notice tone="warning"><p className="font-medium">Gönderimin sonucu henüz bilinmiyor.</p><p className="mt-1">{failure.reason}</p></Notice>
              ) : failure && failure.kind !== 'uncertain' ? (
                <Notice tone={failure.kind === 'final' ? 'danger' : 'warning'}>
                  <p className="font-medium">{failure.later ? 'Gönderim zamanlanmadı.' : 'Gönderim açılmadı.'}</p>
                  <p className="mt-1">{failure.reason}</p>
                </Notice>
              ) : null}

              <FormActions
                cancel={goBack}
                submit={
                  <div className="flex flex-wrap items-center gap-2">
                    {submitBlock || (direct && sendBlock) ? (
                      <p id="send-blocked" className="text-xs text-subtle-foreground">
                        {(direct ? sendBlock : null) ?? submitBlock}
                      </p>
                    ) : null}
                    <Button
                      variant={direct ? 'outline' : 'primary'}
                      onClick={submitForApproval}
                      disabled={busy || submitBlock !== null}
                      title={submitBlock ?? undefined}
                      aria-describedby={submitBlock ? 'send-blocked' : undefined}
                    >
                      <ClipboardCheck className="h-4 w-4" aria-hidden />
                      {resubmit ? 'Yeniden onaya sun…' : 'Onaya sun…'}
                    </Button>
                    {schedules ? (
                      <Button
                        variant="outline"
                        onClick={schedule}
                        disabled={busy || sendBlock !== null}
                        title={sendBlock ?? undefined}
                        aria-describedby={sendBlock ? 'send-blocked' : undefined}
                      >
                        <CalendarClock className="h-4 w-4" aria-hidden />
                        Zamanla…
                      </Button>
                    ) : null}
                    {direct ? (
                      <Button
                        variant="primary"
                        onClick={send}
                        disabled={busy || sendBlock !== null}
                        title={sendBlock ?? undefined}
                        aria-describedby={sendBlock ? 'send-blocked' : undefined}
                      >
                        <SendIcon className="h-4 w-4" aria-hidden />
                        Gönder…
                      </Button>
                    ) : null}
                  </div>
                }
              />
            </section>
          }
        />
      )}

      {dialog}
      {leaving}
    </div>
  );
}
