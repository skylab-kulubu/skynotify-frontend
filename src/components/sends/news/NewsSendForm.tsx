'use client';

// "Haberden gönder": a published News record mailed to everyone registered,
// to the members of the membership year or to some teams. The panel and the site open it as
// /mail-tasks/create?source=news&slug=<slug>; SkyNotify opens it with no slug,
// to type one in. Every step reads skynotify-backend: the preview is the
// server's own rendering of club.news, the count is core's, a test mail goes
// to the viewer's own address only, and the send is queued by the server. Only
// a direct sender (ADMIN, YK) sends; a Mail onayı
// path for news sends comes with a later backend version.
//
// In the send form's language: one step at a time (Haber, Kitle, Biçim ve
// konu, Gözden geçir), Devam and Geri, the mail's preview beside the form
// (behind "Önizle" on a phone). Going back and forth keeps every value.

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, CalendarClock, SearchX, Send as SendIcon } from 'lucide-react';
import { Button, MultiSelect, Notice, RadioCard, RadioGroup, SegmentedControl, StateCard, Stepper } from '@skylab-kulubu/skylcn-ui';
import { Facts } from '@/components/common/Facts';
import { FormActions } from '@/components/common/FormActions';
import { FormField } from '@/components/common/FormField';
import { NavButton } from '@/components/common/NavButton';
import { useCan, useConsole } from '@/components/layout/ConsoleContext';
import { PageHeader } from '@/components/layout/PageHeader';
import { MailFrame, SchemeToggle, SubjectText } from '@/components/mail-preview/MailPreview';
import type { MailScheme } from '@/components/mail-preview/preview-document';
import { WithPreview } from '@/components/sends/compose/PreviewPane';
import { apiErrorMessage, asApiError } from '@/lib/api/errors';
import { useApi, useApiLoad } from '@/lib/api/react';
import {
  countFor,
  countParts,
  audiencePicked,
  fetchNewsYear,
  noAccountNote,
  withoutAccountText,
  PICK_AUDIENCE,
  yearGone,
  mailReach,
  newsDeliveryProblems,
  newsFailure,
  newsSentText,
  scheduleNews,
  emptyNewsDraft,
  fetchNewsAvailability,
  fetchNewsCount,
  mailLinks,
  newsAccess,
  newsCountRequest,
  newsSendHref,
  NEWS_PREHEADER_MAX,
  NEWS_SUBJECT_MAX,
  previewNewsMail,
  sendNews,
  sendProblems,
  teamOptions,
  testNewsMail,
  type NewsDraft,
  type NewsFormat,
  type NewsSendCount,
  type RenderedNewsMail,
} from '@/lib/news-send';
import { EVERYONE, yearMembersName, type NewsAudienceType } from '@/lib/news-audience';
import { DeliveryFields } from '@/components/mail-approvals/DeliveryFields';
import { InboxCard } from '@/components/mail-approvals/SendPlan';
import { channelsText, type InboxMessage } from '@/lib/send-channels';
import { deliveryFields, inboxAlone } from '@/lib/send-form/delivery';
import { scheduleWords, timeRefusal } from '@/lib/send-schedule';
import { ScheduleNews } from './ScheduleNews';
import { flashNotice } from '@/lib/notice';
import { COMMERCIAL_STATEMENT } from '@/lib/send-form/purpose';
import { fetchSendableLists } from '@/lib/send-form/send';
import { sendAccess } from '@/lib/send-form/access';
import { formatCount, sendHref, SEND_LIST_PATH } from '@/lib/sends';
import { useAskBeforeLosing } from '@/lib/ui/use-unsaved-changes';
import { loadFailureArt } from '@/components/common/load-failure';

const TITLE = 'Haberden gönder';

const NEWS_STEP = 0;
const AUDIENCE_STEP = 1;
const FORMAT_STEP = 2;
const REVIEW_STEP = 3;
type NewsStep = typeof NEWS_STEP | typeof AUDIENCE_STEP | typeof FORMAT_STEP | typeof REVIEW_STEP;

const STEPS = [
  { id: 'news', label: 'Haber' },
  { id: 'audience', label: 'Kitle' },
  { id: 'format', label: 'Biçim ve konu' },
  { id: 'review', label: 'Gözden geçir' },
] as const;

const WIDTH_OPTIONS = [
  { value: 'desktop', label: 'Masaüstü' },
  { value: 'mobile', label: 'Mobil' },
];

/** value, once it has stopped changing for a moment: typing a subject asks the server once, not per key. */
function useSettled<T>(value: T, ms = 400): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), ms);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

/** Where İptal leads: the send list for one who reads it, the home screen for anyone else. */
function useCancelHref(): string {
  return useCan('send.read') ? SEND_LIST_PATH : '/';
}

export function NewsSendForm({ slug, problem }: { slug: string; problem?: string }) {
  const { can } = useConsole().access;
  const access = newsAccess(can);
  const availability = useApiLoad((api, signal) => fetchNewsAvailability(api, signal), 'news-availability');

  if (!access.prepare) {
    return <StateCard icon={AlertTriangle} tone="warning" title="Haberden gönderim için yetkin yok" description="Haberi göndermek ya da hazırlamak için Notify'da gönderim yetkisi gerekiyor." />;
  }
  if (availability.status === 'loading') return <StateCard loading title="Haberden gönderim hazırlanıyor" />;
  if (availability.status === 'error') {
    return (
      <StateCard {...loadFailureArt(availability.error)} tone="danger" title="Haberden gönderim açılamadı" description={availability.error.message}>
        <Button variant="outline" onClick={() => void availability.reload()}>
          Tekrar dene
        </Button>
      </StateCard>
    );
  }
  if (!availability.data.available) {
    return <StateCard icon={AlertTriangle} tone="warning" title="Haberden gönderim kapalı" description="Notify'da haberden gönderim henüz açılmadı." />;
  }
  if (problem) return <StateCard icon={SearchX} title="Haber adresi geçersiz" description={problem} />;
  if (!slug) return <SlugPicker />;
  return (
    <NewsCompose
      key={slug}
      slug={slug}
      canSend={access.send}
      offersInbox={availability.data.inbox_available === true}
      // Whoever schedules may change and cancel it (skynotify:mails:write).
      schedules={availability.data.schedule_available === true && access.send && can['send.to_list']}
    />
  );
}

/** The step's name for screen readers, focused when the step changes. */
function StepHeading({ step, focus }: { step: NewsStep; focus: boolean }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focus) ref.current?.focus();
  }, [step, focus]);
  return (
    <h2 ref={ref} tabIndex={-1} className="sr-only outline-none">
      {STEPS[step].label}
    </h2>
  );
}

/** Haber with no record in the address: its slug, typed in; Devam opens the form on it. */
function SlugPicker() {
  const router = useRouter();
  const cancel = useCancelHref();
  const [value, setValue] = useState('');
  return (
    <div className="space-y-6">
      <PageHeader title={TITLE} />
      <Stepper steps={STEPS} current={NEWS_STEP} className="max-w-xl" />
      <form
        aria-label="Haber"
        className="max-w-2xl space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (value.trim()) router.push(newsSendHref(value.trim()));
        }}
      >
        <FormField
          label="Haberin adresi (slug)"
          hint="Sitedeki adresin son parçası: yildizskylab.com/haberler/bahar-kayitlari için bahar-kayitlari."
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
        <FormActions
          cancel={
            <NavButton variant="outline" href={cancel}>
              İptal
            </NavButton>
          }
          submit={
            <Button type="submit" variant="primary" disabled={!value.trim()}>
              Devam
            </Button>
          }
        />
      </form>
    </div>
  );
}

/** What an inbox field left empty says. */
const INBOX_HINTS = { title: 'Boş bırakılırsa haberin başlığı.', summary: 'Boş bırakılırsa haberin özeti.', link: 'Boş bırakılırsa haberin adresi.' };

function NewsCompose({ slug, canSend, offersInbox, schedules }: { slug: string; canSend: boolean; offersInbox: boolean; schedules: boolean }) {
  const api = useApi();
  const router = useRouter();
  const { can } = useConsole().access;
  const cancel = useCancelHref();
  const [step, setStep] = useState<NewsStep>(NEWS_STEP);
  // Focus moves to a step's heading only once the sender has moved between steps.
  const [moved, setMoved] = useState(false);
  const [tried, setTried] = useState(false);
  const [draft, setDraft] = useState<NewsDraft>(() => emptyNewsDraft(slug));
  const settled = useSettled(draft);
  const set = (patch: Partial<NewsDraft>) => setDraft((current) => ({ ...current, ...patch }));

  const previewKey = JSON.stringify({ ...settled, statement: null, delivery: null });
  const preview = useApiLoad((client, signal) => previewNewsMail(client, settled, signal), previewKey);
  // The year whose members may be picked; the option is not there without one, and the form says so when it could not be read.
  const openYear = useApiLoad((client, signal) => fetchNewsYear(client, slug, signal), `news-year:${slug}`);
  const year = openYear.status === 'success' ? openYear.data : null;
  const [askingYear, setAskingYear] = useState(false);
  const askYear = async () => {
    setAskingYear(true);
    await openYear.reload();
    setAskingYear(false);
  };
  const [yearProblem, setYearProblem] = useState<string | null>(null);
  /** The year picked is over: nothing goes to another year's members, so the audience is picked again. */
  const dropYear = (why: string) => {
    setYearProblem(`${why} Kitleyi yeniden seç.`);
    set({ audience: { type: null, teams: draft.audience.teams } });
    void openYear.reload();
  };
  const count = useApiLoad(async (client, signal) => {
    try {
      return await fetchNewsCount(client, settled, signal);
    } catch (error) {
      const failure = asApiError(error);
      if (!signal?.aborted && yearGone(failure)) dropYear(failure.message);
      throw error;
    }
  }, JSON.stringify(newsCountRequest(settled)));
  const listsAllowed = sendAccess(can).list;
  const lists = useApiLoad(
    (client, signal) => (draft.audience.type === 'teams' && listsAllowed ? fetchSendableLists(client, signal) : Promise.resolve([])),
    `news-teams:${draft.audience.type}:${listsAllowed}`,
  );
  const teams = useMemo(() => (lists.status === 'success' ? teamOptions(lists.data) : []), [lists]);

  const [testing, setTesting] = useState(false);
  const [testNote, setTestNote] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [sending, setSending] = useState(false);
  /** One send or schedule at a time, whatever is pressed. */
  const underway = useRef(false);
  const [scheduling, setScheduling] = useState(false);
  const [sendProblem, setSendProblem] = useState<ReactNode>(null);
  const leaving = useAskBeforeLosing(draft, { sending });

  if (preview.status === 'error' && preview.error.status === 404) {
    return (
      <StateCard icon={SearchX} title="Haber bulunamadı" description={preview.error.message}>
        <Link href={newsSendHref('')} className="text-skylab-300 text-sm hover:underline">
          Başka bir haber aç
        </Link>
        {leaving}
      </StateCard>
    );
  }

  // The count is the settled draft's: for a moment after the audience changes it is the old one's.
  const currentCount = count.status === 'success' ? countFor(draft, settled, count.data) : null;
  const problems = sendProblems(draft, currentCount, { schedules });
  const noMail = inboxAlone(draft.delivery);
  const wrongDelivery = newsDeliveryProblems(draft.delivery);
  const picked = audiencePicked(draft);
  const pick = (type: NewsAudienceType) => {
    setYearProblem(null);
    set({ audience: { type, teams: draft.audience.teams, ...(type === 'year_members' && year ? { year } : {}) } });
  };

  const goTo = (next: NewsStep) => {
    setMoved(true);
    setTried(false);
    setStep(next);
  };
  const next = () => {
    if (step === AUDIENCE_STEP && !picked) {
      setTried(true);
      return;
    }
    if (step === FORMAT_STEP && wrongDelivery) {
      setTried(true);
      return;
    }
    goTo((step + 1) as NewsStep);
  };

  async function sendTest() {
    setTesting(true);
    setTestNote(null);
    try {
      await testNewsMail(api, draft);
      setTestNote({ tone: 'success', text: 'Deneme postası sıraya alındı. Konusu “[Deneme]” ile başlar.' });
    } catch (error) {
      setTestNote({ tone: 'danger', text: apiErrorMessage(error) });
    } finally {
      setTesting(false);
    }
  }

  /** Why it did not go, with the send there is already when the answer names one. */
  function failed(error: unknown) {
    const failure = asApiError(error);
    if (yearGone(failure)) return dropYear(failure.message);
    const existing = typeof failure.params?.task_id === 'string' ? failure.params.task_id : null;
    setSendProblem(
      existing ? (
        <>
          {failure.message}{' '}
          <Link href={sendHref(existing)} className="text-skylab-300 hover:underline">
            Gönderime git
          </Link>
        </>
      ) : (
        newsFailure(failure)
      ),
    );
  }

  /** Schedules it for `at`; what is wrong with the time, or null. */
  async function schedule(at: string): Promise<string | null> {
    setSendProblem(null);
    try {
      const { id } = await scheduleNews(api, draft, at);
      setSending(true);
      flashNotice(sendHref(id), { tone: 'success', text: `Zamanlandı: haber ${scheduleWords(at)} gidecek.` });
      router.push(sendHref(id));
    } catch (error) {
      const time = timeRefusal(asApiError(error));
      if (time) return time;
      failed(error);
    }
    setScheduling(false);
    return null;
  }

  async function send() {
    if (underway.current) return;
    underway.current = true;
    setSending(true);
    setSendProblem(null);
    try {
      const result = await sendNews(api, draft);
      flashNotice(sendHref(result.id), {
        tone: 'success',
        text: newsSentText(result, draft.delivery),
      });
      router.push(sendHref(result.id));
    } catch (error) {
      failed(error);
      underway.current = false;
      setSending(false);
    }
  }

  const back = (
    <Button variant="outline" onClick={() => goTo((step - 1) as NewsStep)} disabled={sending}>
      Geri
    </Button>
  );
  const goOn = (
    <Button
      variant="primary"
      onClick={next}
      disabled={step === NEWS_STEP && preview.status !== 'success'}
      title={step === NEWS_STEP && preview.status === 'loading' ? 'Haber okunuyor' : undefined}
    >
      Devam
    </Button>
  );
  const heading = <StepHeading step={step} focus={moved} />;
  // One who may compose came here from Kime's Haber: back there (Kime opens on Haber without a record); anyone else leaves.
  const composes = can['approval.submit'];
  const subject = preview.status === 'success' ? preview.data.subject : null;
  const { channels } = deliveryFields(draft.delivery);
  // What is left empty is the record's, said as that: its own words are the server's to fill.
  const inboxText = {
    title: draft.delivery.title.trim() || 'Haberin başlığı',
    summary: draft.delivery.summary.trim() || 'Haberin özeti',
    link: draft.delivery.link.trim() || 'Haberin adresi',
  };

  const form =
    step === NEWS_STEP ? (
      <section aria-label="Haber" className="min-w-0 space-y-4">
        {heading}
        <Facts
          className="text-sm"
          items={[
            { label: 'Haber', value: subject ?? (preview.status === 'loading' ? 'Okunuyor…' : '—') },
            { label: 'Adres', value: <span className="font-mono text-xs">{slug}</span> },
          ]}
        />
        {preview.status === 'error' ? (
          <Notice tone="danger">
            {preview.error.message}{' '}
            <Button variant="outline" size="sm" onClick={() => void preview.reload()}>
              Tekrar dene
            </Button>
          </Notice>
        ) : null}
        <Link href={newsSendHref('')} className="text-skylab-300 inline-block text-xs hover:underline">
          Başka bir haber aç
        </Link>
        <FormActions
          cancel={
            <NavButton variant="outline" href={composes ? newsSendHref('') : cancel}>
              {composes ? 'Geri' : 'İptal'}
            </NavButton>
          }
          submit={goOn}
        />
      </section>
    ) : step === AUDIENCE_STEP ? (
      <section aria-label="Kitle" className="min-w-0 space-y-4">
        {heading}
        <RadioGroup
          aria-label="Kitle"
          value={draft.audience.type ?? ''}
          onValueChange={(type) => pick(type as NewsAudienceType)}
          className={year ? 'grid grid-cols-1 gap-2' : 'grid grid-cols-1 gap-2 sm:grid-cols-2'}
        >
          <RadioCard value="members" label={EVERYONE} description={year ? 'SKY LAB hesabı olanlar ve bu yılın üyeleri' : 'SKY LAB hesabı olan herkes'} />
          {year ? <RadioCard value="year_members" label={yearMembersName(year)} description="Bu yılın ücretini ödeyenler" /> : null}
          <RadioCard value="teams" label="Ekipler" description="Alt ekipleri ve takipçileriyle" />
        </RadioGroup>
        {openYear.status === 'error' ? (
          <p className="flex flex-wrap items-center gap-x-2 text-xs text-warning">
            <span>Üyelik yılı okunamadı; yılın üyeleri şu an seçilemez.</span>
            <Button variant="link" size="sm" onClick={() => void askYear()} disabled={askingYear}>
              Yeniden dene
            </Button>
          </p>
        ) : null}
        {draft.audience.type === 'teams' ? (
          listsAllowed ? (
            <MultiSelect
              aria-label="Ekipler"
              items={teams}
              value={draft.audience.teams}
              onValueChange={(chosen) => set({ audience: { type: 'teams', teams: chosen } })}
              placeholder={lists.status === 'loading' ? 'Ekipler yükleniyor…' : 'Ekip seç'}
              emptyText="Bu adla bir ekip yok."
            />
          ) : (
            <Notice tone="warning">Ekip listesini görmek için liste okuma yetkisi gerekiyor.</Notice>
          )
        ) : null}
        {yearProblem || (tried && !picked) ? (
          <p role="alert" className="text-xs text-destructive">
            {yearProblem ?? (draft.audience.type === 'teams' ? 'En az bir ekip seç.' : PICK_AUDIENCE)}
          </p>
        ) : null}
        <LiveCount state={count} draft={draft} />
        <FormActions cancel={back} submit={goOn} />
      </section>
    ) : step === FORMAT_STEP ? (
      <section aria-label="Biçim ve konu" className="min-w-0 space-y-4">
        {heading}
        {offersInbox ? (
          <section aria-label="Kanallar" className="space-y-2">
            <h3 className="text-sm font-medium text-foreground">Kanallar</h3>
            <DeliveryFields input={draft.delivery} onChange={(delivery) => set({ delivery })} problems={tried ? wrongDelivery : null} hints={INBOX_HINTS} disabled={sending} />
          </section>
        ) : null}
        {noMail ? null : (
          <>
            <RadioGroup
              aria-label="Biçim"
              value={draft.format}
              onValueChange={(format) => set({ format: format as NewsFormat })}
              className="grid grid-cols-1 gap-2 sm:grid-cols-2"
            >
              <RadioCard value="full" label="Tam metin" description="Haberin tamamı postada" />
              <RadioCard value="summary" label="Özet + bağlantı" description="Özet ve sitedeki habere bağlantı" />
            </RadioGroup>
            <FormField
              label="Konu"
              hint="Boş bırakılırsa haberin başlığı; duyuruda başına “Duyuru: ” gelir."
              value={draft.subject}
              maxLength={NEWS_SUBJECT_MAX}
              onChange={(event) => set({ subject: event.target.value })}
            />
            <FormField
              label="Önizleme metni"
              hint="Posta kutusunda konunun yanında görünür. Boş bırakılırsa haberin özeti."
              value={draft.preheader}
              maxLength={NEWS_PREHEADER_MAX}
              onChange={(event) => set({ preheader: event.target.value })}
            />
          </>
        )}
        <FormActions cancel={back} submit={goOn} />
      </section>
    ) : step === REVIEW_STEP ? (
      <section aria-label="Gözden geçir" className="min-w-0 space-y-5">
        {heading}
        <Review inboxText={inboxText} draft={draft} subject={subject} subjectEmpty={preview.status === 'success' && preview.data.subject_empty === true} count={currentCount} links={preview.status === 'success' ? mailLinks(preview.data.html) : []} />
        {noMail ? null : (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="outline" pending={testing} disabled={!picked} onClick={() => void sendTest()}>
                Kendime deneme gönder
              </Button>
              <span className="text-xs text-subtle-foreground">Yalnız kendi adresine gider, gönderime sayılmaz.</span>
            </div>
            {testNote ? <Notice tone={testNote.tone}>{testNote.text}</Notice> : null}
          </div>
        )}
        <label className="flex cursor-pointer items-start gap-2 text-sm text-foreground">
          <input
            type="checkbox"
            checked={draft.statement}
            onChange={(event) => set({ statement: event.target.checked })}
            className="accent-skylab-500 mt-0.5 h-4 w-4 shrink-0 cursor-pointer"
          />
          <span>{COMMERCIAL_STATEMENT}</span>
        </label>
        {problems.length > 0 ? (
          <ul aria-label="Olası yanlışlar" className="list-disc space-y-1 pl-5 text-xs text-subtle-foreground">
            {problems.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        ) : null}
        {canSend ? null : (
          <Notice tone="info">Haberi gönderme yetkin yok; haberden gönderimi onaya sunma yolu henüz yok.</Notice>
        )}
        {(yearProblem ?? sendProblem) ? (
          <p role="alert" className="text-sm text-destructive">
            {yearProblem ?? sendProblem}
          </p>
        ) : null}
        <FormActions
          cancel={back}
          submit={
            canSend ? (
              <div className="flex flex-wrap items-center gap-2">
                {schedules ? (
                  <Button variant="outline" disabled={problems.length > 0 || sending} onClick={() => setScheduling(true)}>
                    <CalendarClock className="h-4 w-4" aria-hidden />
                    Zamanla…
                  </Button>
                ) : null}
                <Button variant="primary" pending={sending} disabled={problems.length > 0 || sending} onClick={() => void send()}>
                  <SendIcon aria-hidden />
                  {TITLE}
                </Button>
              </div>
            ) : (
              <span />
            )
          }
        />
      </section>
    ) : null;

  return (
    <div className="space-y-6">
      <PageHeader title={TITLE} />
      <Stepper steps={STEPS} current={step} className="max-w-xl" />
      <WithPreview
        form={form}
        preview={
          <div className="space-y-6">
            {draft.delivery.inbox ? <InboxCard message={inboxText} /> : null}
            {noMail ? null : <NewsPreview state={preview} showError={step !== NEWS_STEP} />}
          </div>
        }
      />
      {scheduling ? (
        <ScheduleNews
          facts={[
            { label: 'Haber', value: subject ?? slug },
            { label: 'Kitle', value: audienceWords(draft) },
            ...(channels ? [{ label: 'Kanallar', value: channelsText(channels) }] : []),
          ]}
          onCancel={() => setScheduling(false)}
          onSchedule={schedule}
        />
      ) : null}
      {leaving}
    </div>
  );
}

/** The mail as the server renders it. Its error is the Haber step's to say, with Tekrar dene; past that step, here. */
function NewsPreview({ state, showError }: { state: ReturnType<typeof useApiLoad<RenderedNewsMail>>; showError: boolean }) {
  const [scheme, setScheme] = useState<MailScheme>('light');
  const [width, setWidth] = useState('desktop');
  return (
    <section aria-label="Haber postasının önizlemesi" className="min-w-0 space-y-2">
      {showError && state.status === 'error' ? (
        <Notice tone="danger">
          {state.error.message}{' '}
          <Button variant="outline" size="sm" onClick={() => void state.reload()}>
            Tekrar dene
          </Button>
        </Notice>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl aria-label="Önizleme genişliği" options={WIDTH_OPTIONS} value={width} onValueChange={setWidth} />
        <SchemeToggle value={scheme} onChange={setScheme} />
      </div>
      {state.status === 'success' ? (
        <p className="text-sm text-secondary-foreground">
          <span className="text-subtle-foreground">Konu: </span>
          <SubjectText subject={state.data.subject} empty={state.data.subject_empty} />
        </p>
      ) : null}
      <div className={width === 'mobile' ? 'mx-auto max-w-[375px]' : ''}>
        <MailFrame title="Haber postası önizlemesi" html={state.status === 'success' ? state.data.html : null} scheme={scheme} className="h-[60vh] min-h-[420px]" />
      </div>
      <p className="text-xs text-subtle-foreground">Seni alıcı sayarak sunucuda hazırlandı; ad ve çıkış bağlantısı her alıcıya ayrı dolar.</p>
    </section>
  );
}

function LiveCount({ state, draft }: { state: ReturnType<typeof useApiLoad<NewsSendCount | null>>; draft: NewsDraft }) {
  const { audience, delivery } = draft;
  if (!audiencePicked(draft)) return audience.type === 'teams' ? <p className="text-xs text-subtle-foreground">Sayı için en az bir ekip seç.</p> : null;
  if (state.status === 'loading') return <p className="text-xs text-subtle-foreground">Alıcılar sayılıyor…</p>;
  if (state.status === 'error') return <Notice tone="danger">{state.error.message}</Notice>;
  if (!state.data) return null;
  const split = withoutAccountText(state.data);
  return (
    <div className="space-y-2" aria-live="polite">
      {delivery.inbox && inboxReach(state.data) ? <p className="text-sm text-foreground">Kutu: {inboxReach(state.data)}</p> : null}
      {inboxAlone(delivery) ? null : (
        <>
          <p className="text-sm text-foreground">
            {delivery.inbox ? 'E-posta: ' : ''}
            {split?.lead ?? (
              <>
                <span className="font-medium tabular-nums">{formatCount(mailReach(state.data))}</span> {delivery.inbox ? 'kişi' : 'kişiye gider'}
              </>
            )}
            {receivedText(state.data)}.{split?.audience ? ` ${split.audience}.` : ''}
          </p>
          <CountBreakdown count={state.data} audience={audience.type} />
        </>
      )}
      <NoAccount count={state.data} />
    </div>
  );
}

/** Who got it already and is left out, after how many it goes to. */
const receivedText = ({ counts }: NewsSendCount) => (counts.already_received > 0 ? ` (${formatCount(counts.already_received)} kişi zaten aldı, atlanacak)` : '');

/** The year's members an older core leaves out: they paid and have no account yet. */
function NoAccount({ count }: { count: NewsSendCount }) {
  const note = noAccountNote(count);
  return note ? <p className="text-xs text-warning">{note}</p> : null;
}

/** Who the count reaches and whom it leaves out (countParts), in one line. */
function CountBreakdown({ count, audience }: { count: NewsSendCount; audience: NewsAudienceType | null }) {
  return (
    <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-subtle-foreground">
      {countParts(count, audience).map((part) => (
        <div key={part.key} className="flex gap-1">
          <dt>{part.label}:</dt>
          <dd className="tabular-nums text-secondary-foreground">{formatCount(part.value)}</dd>
        </div>
      ))}
    </dl>
  );
}

function audienceWords({ audience }: NewsDraft): string {
  if (audience.type === null) return 'Seçilmedi';
  if (audience.type === 'teams') return `${formatCount(audience.teams.length)} ekip`;
  return audience.type === 'members' ? EVERYONE : yearMembersName(audience.year);
}

/** The send read back: to whom and how many, how, with what subject, and the links the mail carries. */
function Review({
  draft,
  subject,
  subjectEmpty,
  count,
  links,
  inboxText,
}: {
  draft: NewsDraft;
  subject: string | null;
  subjectEmpty: boolean;
  count: NewsSendCount | null;
  links: string[];
  inboxText: InboxMessage;
}) {
  const { email, inbox } = draft.delivery;
  const split = count ? withoutAccountText(count) : null;
  const mailCount = {
    label: inbox ? 'E-posta' : 'Alıcı',
    value: count ? (
      <div className="space-y-1">
        <p>
          {split?.lead ?? `${formatCount(mailReach(count))} kişi`}
          {receivedText(count)}
          {split?.audience ? `. ${split.audience}` : ''}
        </p>
        <CountBreakdown count={count} audience={draft.audience.type} />
      </div>
    ) : (
      '—'
    ),
  };
  const mailFacts = [
    { label: 'Konu', value: subjectEmpty ? <SubjectText subject="" /> : draft.subject.trim() || subject || 'Haberin başlığı' },
    { label: 'Önizleme metni', value: draft.preheader.trim() || 'Haberin özeti' },
    { label: 'Biçim', value: draft.format === 'full' ? 'Tam metin' : 'Özet + bağlantı' },
    {
      label: 'Postadaki bağlantılar',
      value:
        links.length === 0 ? (
          '—'
        ) : (
          <ul className="space-y-0.5">
            {links.map((link) => (
              <li key={link} title={link} className="truncate font-mono text-2xs">
                {link}
              </li>
            ))}
          </ul>
        ),
    },
  ];
  const inboxFacts = [
    { label: 'Kutu', value: inboxReach(count) ?? '—' },
    { label: 'Kutu metni', value: <InboxText text={inboxText} /> },
  ];
  const audience = (
    <>
      <p>{audienceWords(draft)}</p>
      {count ? <NoAccount count={count} /> : null}
    </>
  );
  return (
    <Facts
      className="text-sm"
      items={[{ label: 'Kitle', value: audience }, ...(email ? [mailCount] : []), ...(inbox ? inboxFacts : []), ...(email ? mailFacts : [])]}
    />
  );
}

/** How many inbox items it writes; null while nothing counted them. */
const inboxReach = (count: NewsSendCount | null) => (typeof count?.inbox === 'number' ? `${formatCount(count.inbox)} kişi` : null);

const InboxText = ({ text }: { text: InboxMessage }) => (
  <>
    <span className="block">{text.title}</span>
    <span className="block text-xs whitespace-pre-line text-muted-foreground">{text.summary}</span>
    <span className="block text-xs break-all text-muted-foreground">{text.link}</span>
  </>
);
