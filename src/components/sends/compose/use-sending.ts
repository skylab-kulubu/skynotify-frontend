'use client';

// What happens once the sender confirms: a send to a list goes to its page,
// or says why it could not open — and when the answer leaves it unknown
// whether the send opened, holds the same send back until a re-send is
// confirmed. People are sent to one by one, and their outcomes kept for the
// summary and for a confirmed retry of those who have not got the mail for
// sure. Scheduling a send (Zamanla) keeps the same state, through functions of
// its own that only ever schedule. The rules are send.ts's and schedule.ts's;
// this is their state.
//
// A send to a list or to people goes through its draft (draft-saver.ts) where
// the server keeps one: written as confirmed, then sent once, so one whose
// answer was lost is simply sent again. Where it keeps none, they go as above;
// so does what a draft cannot hold, once the draft is known not to have gone.

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { asApiError, apiErrorMessage, type ApiError } from '@/lib/api/errors';
import type { DraftSaver, DraftSending } from '@/lib/send-form/draft-saver';
import { APPROVAL_PEOPLE_LIMIT } from '@/lib/mail-approvals/approvals';
import { sendContent } from '@/lib/send-form/drafts';
import { useApi } from '@/lib/api/react';
import { flashNotice } from '@/lib/notice';
import { scheduleWords, timeRefusal, unanswered } from '@/lib/send-schedule';
import { sendHref } from '@/lib/sends';
import { scheduleFailure, scheduleToList, scheduleToPeople } from '@/lib/send-form/schedule';
import {
  categoryRefused,
  mergeOutcomes,
  missingPart,
  sendFailure,
  sendToList,
  sendToPeople,
  sendToFormSource,
  whyNotFound,
  type ChosenList,
  type CreatedSend,
  type ListSendRequest,
  type PersonOutcome,
  type SendFailure,
  type SingleSendRequest,
  type FormSourceSendRequest,
  type UncertainListSend,
} from '@/lib/send-form/send';
import { trackingDropped } from '@/lib/send-form/tracking';

export type Progress = Readonly<{ done: number; total: number }>;

/** How a send to people went, and what it sent; `later`: it was scheduled. */
export type PeopleResult = Readonly<{ what: string; requests: readonly SingleSendRequest[]; outcomes: readonly PersonOutcome[]; later: boolean; note?: string | null }>;

const QUEUED = 'Gönderime alındı';
const SCHEDULED = 'Zamanlandı';

/** Said when the draft of what went without it could not be deleted. */
export const DRAFT_LEFT = 'Taslağı silinemedi; Taslaklar sayfasından sil.';

/** Said when the draft did not reach the server, so nothing was asked. */
export const draftUnsaved = (error: ApiError) => `${unanswered(error) ?? error.message} Tekrar dene.`;

/** Why a send through its draft did not go, or may have. */
function draftFailure({ kind, error }: Extract<DraftSending, { error: ApiError }>, to: 'list' | 'person', { later, canSeeSends }: { later: boolean; canSeeSends: boolean }): SendFailure & { again?: boolean } {
  if (kind === 'unsaved') return { kind: 'notSent', reason: draftUnsaved(error) };
  const cause = unanswered(error);
  if (cause && error.code !== 'mail_task.preference_unavailable') {
    return { kind: 'uncertain', again: true, reason: `${cause} ${later ? 'Yeniden zamanlarsan ikinci kez zamanlanmaz.' : 'Yeniden gönderirsen ikinci kez gitmez.'}` };
  }
  // Each of a draft's sends goes or none does: what is refused is refused for the whole.
  return later ? scheduleFailure(error, 'list', { canSeeSends }) : sendFailure(error, to, { canSeeSends });
}

export function useSending({ canSeeSends, draft }: { canSeeSends: boolean; draft: DraftSaver | null }) {
  const api = useApi();
  const router = useRouter();
  const [progress, setProgress] = useState<Progress | null>(null);
  /** Why the last send to a list or a Forms source did not open, or may not have; a people send's refusal for all of them too. `later`: it was to be scheduled; `again`: asked again it goes once, so nothing is held. */
  const [listFailure, setListFailure] = useState<(SendFailure & { later?: boolean; again?: boolean }) | null>(null);
  /** A send to a list that may be open: the same one waits for a confirmed re-send. */
  const [uncertain, setUncertain] = useState<UncertainListSend | null>(null);
  /** A list send that opened or was scheduled, for a sender who cannot open its page. */
  const [queued, setQueued] = useState<{ title: string; text: string } | null>(null);
  const [people, setPeople] = useState<PeopleResult | null>(null);
  /** The schedule on its way. */
  const underway = useRef<Promise<string | null> | null>(null);

  /** The send through its draft, for `at` or now; null when it goes without one. */
  async function throughDraft(requests: readonly [ListSendRequest] | readonly SingleSendRequest[], at: string | null): Promise<Exclude<DraftSending, { kind: 'without' }> | null> {
    if (!draft) return null;
    const content = sendContent(requests, at);
    const sending = content ? await draft.send(content) : await checked(draft, requests as readonly SingleSendRequest[], at);
    return sending.kind === 'without' ? null : sending;
  }

  /** More people than a draft holds go without it, once it is known to be as it was left; written with those it holds. */
  async function checked(draft: DraftSaver, requests: readonly SingleSendRequest[], at: string | null) {
    const standing = await draft.check(sendContent(requests.slice(0, APPROVAL_PEOPLE_LIMIT), at)!);
    draft.release();
    return standing;
  }

  /** What went without its draft leaves none behind; what to say of one that could not be deleted. */
  const withoutDraft = async () => ((await draft?.discard()) === false ? DRAFT_LEFT : null);

  /** What became of people sent to without the draft. Whoever is left is sent to again from the summary, so the draft goes with the first who got it; one nobody got stays. */
  async function showOutcomes(result: PeopleResult) {
    setPeople(result);
    if (!result.outcomes.some(({ status }) => status === 'sent' || status === 'uncertain')) return;
    const note = await withoutDraft();
    // Not over the summary of a try made meanwhile.
    setPeople((shown) => (shown === result ? { ...result, note } : shown));
  }

  /** A send to a list opened, or was scheduled for `at`: on to its page, or said here for who may not open it. */
  function listOpened({ id, tracking }: CreatedSend, request: ListSendRequest, list: ChosenList, what: string, at: string | null, left: string | null) {
    const notes = [trackingDropped(request.tracking, tracking), left].filter((note): note is string => note !== null);
    const said = at ? `${what}, “${list.name}” listesine ${scheduleWords(at)} gidecek.` : `Gönderime alındı: ${what}, “${list.name}” listesine.`;
    const text = [said, ...notes].join(' ');
    setUncertain(null);
    if (!canSeeSends) {
      setQueued({ title: at ? SCHEDULED : QUEUED, text });
      return;
    }
    flashNotice(sendHref(id), { tone: notes.length > 0 ? 'warning' : 'success', text: at ? `${SCHEDULED}: ${text}` : text });
    router.push(sendHref(id));
  }

  const personOutcomes = (requests: readonly SingleSendRequest[], tasks: readonly CreatedSend[], at?: string): PersonOutcome[] =>
    requests.map((request, index) => ({
      name: request.recipient_full_name,
      email: request.recipient_email,
      status: 'sent',
      sendId: tasks[index].id,
      ...(tasks[index].tracking === undefined ? {} : { tracking: tasks[index].tracking }),
      ...(at ? { at } : {}),
    }));

  async function toList(request: ListSendRequest, list: ChosenList, what: string) {
    setProgress({ done: 0, total: 1 });
    setListFailure(null);
    const drafted = await throughDraft([request], null);
    if (drafted) {
      if (drafted.kind === 'sent') {
        listOpened(drafted.tasks[0], request, list, what, null, null);
        if (canSeeSends) return;
      } else if (drafted.kind !== 'stopped') setListFailure(draftFailure(drafted, 'list', { later: false, canSeeSends }));
      setProgress(null);
      return;
    }
    try {
      const created = await sendToList(api, request);
      listOpened(created, request, list, what, null, await withoutDraft());
      if (canSeeSends) return;
    } catch (error) {
      // A 404 is final either way; asking for the template and the list says which of them is gone.
      const failure: SendFailure =
        asApiError(error).status === 404
          ? { kind: 'final', reason: await whyNotFound(api, { templateId: request.template_id, list }) }
          : sendFailure(error, 'list', { canSeeSends });
      setListFailure(failure);
      // Only a send that opened lifts an earlier doubt; a refused re-send leaves it where it was.
      if (failure.kind === 'uncertain') setUncertain({ templateId: request.template_id, listId: list.id, listName: list.name });
    }
    setProgress(null);
  }

  async function toPeople(requests: readonly SingleSendRequest[], what: string) {
    setProgress({ done: 0, total: requests.length });
    setListFailure(null);
    const drafted = await throughDraft(requests, null);
    if (drafted) {
      setProgress(null);
      if (drafted.kind === 'sent') setPeople({ what, requests, outcomes: personOutcomes(requests, drafted.tasks), later: false });
      else if (drafted.kind !== 'stopped') setListFailure(draftFailure(drafted, 'person', { later: false, canSeeSends }));
      return;
    }
    const outcomes = await sendToPeople(api, requests, {
      canSeeSends,
      onEach: (done) => setProgress({ done, total: requests.length }),
    });
    setProgress(null);
    // A refused category sent to nobody: the form stays, the refusal under the category.
    const refused = categoryRefused(outcomes);
    if (refused) setListFailure(refused);
    else {
      void showOutcomes({ what, requests, outcomes, later: false });
    }
  }

  async function toFormSource(request: FormSourceSendRequest, title: string, what: string) {
    setProgress({ done: 0, total: 1 });
    setListFailure(null);
    try {
      const id = await sendToFormSource(api, request);
      const text = `Gönderime alındı: ${what}, “${title}” formunun sabit alıcılarına.`;
      if (canSeeSends) {
        flashNotice(sendHref(id), { tone: 'success', text });
        router.push(sendHref(id));
        return;
      }
      setQueued({ title: QUEUED, text });
    } catch (error) {
      const refusal = asApiError(error);
      const failure = refusal.code.startsWith('form_source.') || refusal.status === 404
        ? { kind: 'final' as const, reason: refusal.status === 404 ? 'Forms kaynağı ya da şablon bulunamadı. Forms’tan yeniden hazırla.' : apiErrorMessage(refusal) }
        : sendFailure(error, 'form', { canSeeSends });
      setListFailure(failure.kind === 'uncertain'
        ? { kind: 'uncertain', reason: 'Gönderim açılmış olabilir. Aynı içerikle yeniden denersen sunucu aynı gönderimi döndürür; alıcı kaynağı ikinci kez kullanılamaz.' }
        : failure);
    }
    setProgress(null);
  }

  /** Sends again to some of the people sent to; the sender has confirmed who. */
  async function retryPeople(requests: readonly SingleSendRequest[]) {
    if (!people) return;
    setProgress({ done: 0, total: requests.length });
    const again = await sendToPeople(api, requests, {
      canSeeSends,
      onEach: (done) => setProgress({ done, total: requests.length }),
    });
    setProgress(null);
    void showOutcomes({ ...people, outcomes: mergeOutcomes(people.outcomes, again) });
  }

  /** A refused schedule that left nothing behind: what is wrong with the time, for the open window; null for anything else, kept for the form. */
  async function scheduleRefused(refusal: ApiError, parts: { templateId: string; list: ChosenList | null }): Promise<string | null> {
    const time = timeRefusal(refusal);
    if (time) return time;
    // A 404 is a server that cannot schedule, unless the template or the list is gone.
    const missing = refusal.status === 404 ? await missingPart(api, parts) : null;
    setListFailure({ ...(missing ? { kind: 'final' as const, reason: missing } : scheduleFailure(refusal, 'list', { canSeeSends })), later: true });
    return null;
  }

  /** Runs one schedule at a time, a second press being given the first's answer; one that leaves for the send's page (`leave`) stays the last. */
  function once(total: number, run: (leave: () => void) => Promise<string | null>): Promise<string | null> {
    if (underway.current) return underway.current;
    let left = false;
    setProgress({ done: 0, total });
    underway.current = run(() => {
      left = true;
    }).finally(() => {
      if (left) return;
      underway.current = null;
      setProgress(null);
    });
    return underway.current;
  }

  /** Schedules a send to a list for `at`; what is wrong with the time, or null. */
  function scheduleList(request: ListSendRequest, at: string, list: ChosenList, what: string): Promise<string | null> {
    return once(1, async (leave) => {
      setListFailure(null);
      const drafted = await throughDraft([request], at);
      if (drafted?.kind === 'sent') {
        if (canSeeSends) leave();
        listOpened(drafted.tasks[0], request, list, what, at, null);
        return null;
      }
      if (drafted) return draftNotScheduled(drafted);
      try {
        const created = await scheduleToList(api, request, at);
        const left = await withoutDraft();
        if (canSeeSends) leave();
        listOpened(created, request, list, what, at, left);
        return null;
      } catch (error) {
        const refusal = asApiError(error);
        const failure = scheduleFailure(refusal, 'list', { canSeeSends });
        if (failure.kind !== 'uncertain') return scheduleRefused(refusal, { templateId: request.template_id, list });
        setListFailure({ ...failure, later: true });
        setUncertain({ templateId: request.template_id, listId: list.id, listName: list.name, later: true });
        return null;
      }
    });
  }

  /** Schedules a mail to each person for `at`; what is wrong with the time, or null. */
  function schedulePeople(requests: readonly SingleSendRequest[], at: string, what: string): Promise<string | null> {
    return once(requests.length, async () => {
      setListFailure(null);
      const drafted = await throughDraft(requests, at);
      if (drafted?.kind === 'sent') {
        setPeople({ what, requests, outcomes: personOutcomes(requests, drafted.tasks, at), later: true });
        return null;
      }
      if (drafted) return draftNotScheduled(drafted);
      const { outcomes, refused } = await scheduleToPeople(api, requests, at, {
        canSeeSends,
        onEach: (done) => setProgress({ done, total: requests.length }),
      });
      if (refused) return scheduleRefused(refused, { templateId: requests[0].template_id, list: null });
      void showOutcomes({ what, requests, outcomes, later: true });
      return null;
    });
  }

  /** A schedule through its draft that did not go: what is wrong with the time, for the open window; null for anything else, kept for the form. */
  function draftNotScheduled(drafted: Exclude<DraftSending, { kind: 'sent' | 'without' }>): string | null {
    if (drafted.kind === 'stopped') return null;
    const time = timeRefusal(drafted.error);
    if (time) return time;
    setListFailure({ ...draftFailure(drafted, 'list', { later: true, canSeeSends }), later: true });
    return null;
  }

  /** Schedules again for some of the people scheduled for; the sender has confirmed who. What is wrong, or null. */
  function reschedulePeople(requests: readonly SingleSendRequest[], at: string): Promise<string | null> {
    return once(requests.length, async () => {
      if (!people) return null;
      const { outcomes, refused } = await scheduleToPeople(api, requests, at, {
        canSeeSends,
        onEach: (done) => setProgress({ done, total: requests.length }),
      });
      // Refused for the first, it is refused for all of them: what became of them before still stands.
      if (refused) return timeRefusal(refused) ?? scheduleFailure(refused, 'list', { canSeeSends }).reason;
      void showOutcomes({ ...people, outcomes: mergeOutcomes(people.outcomes, outcomes) });
      return null;
    });
  }

  function reset() {
    setPeople(null);
    setQueued(null);
    setListFailure(null);
    setUncertain(null);
  }

  return {
    progress,
    listFailure,
    uncertain,
    queued,
    people,
    toList,
    toPeople,
    toFormSource,
    retryPeople,
    scheduleList,
    schedulePeople,
    reschedulePeople,
    reset,
  };
}
