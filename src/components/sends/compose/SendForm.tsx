'use client';

// A new send (ticket 16): a Mail template or a free announcement, to a
// mailing list or to people one by one, with the template's variables filled
// in and the mail previewed as it goes out. superadmin links an Event's list
// here as ?mail_list_id=<id>, and the list is preselected. Only a template's
// published version is ever sent; a free announcement's body is written in
// the Visual editor and still goes through the server's allow-list.
//
// What the viewer may not send they submit for approval (ticket 20). The
// same form, filled from a request for approval, resubmits a rejected or
// declined one (`/mail-approvals/edit/:id`) or starts a new one from it
// (`?from_approval=<id>`, after it expired).
//
// A send left unfinished is opened from its draft (`?draft=<id>`), and one
// that was made fills a new form (`?from_send=<id>`, "Çoğalt").
//
// Who may open it: anyone with access (access.ts requiredPermission); a
// template to send needs approval.submit.

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertTriangle, SearchX } from 'lucide-react';
import { PrefillIntro, PrefillNotes } from '@/components/mail-approvals/PrefillIntro';
import { Button, Notice, StateCard } from '@skylab-kulubu/skylcn-ui';
import { useConsole } from '@/components/layout/ConsoleContext';
import { PermissionGate } from '@/components/layout/PermissionGate';
import { useApi, useApiLoad } from '@/lib/api/react';
import { apiErrorMessage, isBrokenLink } from '@/lib/api/errors';
import { approvalViewer, viewerActions } from '@/lib/mail-approvals/actions';
import { APPROVAL_LIST_PATH, APPROVAL_PEOPLE_LIMIT, APPROVAL_STATE_LABEL, approvalHref, fetchApproval } from '@/lib/mail-approvals/approvals';
import { composePrefill, resubmission } from '@/lib/mail-approvals/edit';
import type { ListRow } from '@/lib/mailing-lists';
import { sendAccess } from '@/lib/send-form/access';
import { copyRefusal, sendPrefill } from '@/lib/send-form/copy-send';
import { fetchSend, SEND_LIST_PATH, sendHref, templateLabel } from '@/lib/sends';
import { formatClubTime } from '@/lib/format';
import { DRAFTS_PATH, draftHref, draftPrefill, fetchDraft } from '@/lib/send-form/drafts';
import { fetchSendableLists, fetchSendableTemplates, freeTemplate } from '@/lib/send-form/send';
import { fetchFreeTemplate, fetchTeamAudiences, teamsOf } from '@/lib/send-form/teams';
import { TEAM_SEAT_SEND_LABEL } from '@/lib/chrome-breadcrumbs';
import type { MailTemplate } from '@/lib/templates';
import { formsHandoffMatches, formsRecipients, formsSourceHandoff, parseFormsHandoff, type FormsRecipients } from '@/lib/forms-handoff';
import { audienceFormSource, fetchFormSource, type PreparedFormSource } from '@/lib/form-mail-source';
import { FormAudienceCard } from './FormAudienceCard';
import { Compose } from './Compose';
import { NewsSendForm } from '../news/NewsSendForm';
import { fetchNewsAvailability, newsAccess, readNewsSendQuery } from '@/lib/news-send';
import { loadFailureArt } from '@/components/common/load-failure';

/** A Leader without skynotify:access (ekip-postasi 06): their Teams and a free announcement only. */
function useTeamSeat(): boolean {
  return useConsole().access.entry === 'team_seat';
}

export function SendForm() {
  const params = useSearchParams();
  const approval = params.get('from_approval');
  const draft = params.get('draft');
  const sent = params.get('from_send');
  const from: From | null = approval ? { kind: 'copy', id: approval } : draft ? { kind: 'draft', id: draft } : sent ? { kind: 'send', id: sent } : null;
  const { user, access: { can }, setTabTitle } = useConsole();
  const seat = useTeamSeat();
  // The tab says what the team seat's form is; the page's metadata names the send form for everyone.
  useEffect(() => {
    if (seat) setTabTitle(TEAM_SEAT_SEND_LABEL);
  }, [seat, setTabTitle]);
  if (seat) return <ComposeCatalog from={from} />;
  const handoff = params.has('forms_handoff') || params.get('source') === 'forms';
  // "Haberden gönder" (duyuru-haber 08): ?source=news&slug=<slug>. Without a record, Kime opens on Haber for
  // who may write a new send and prepare a News send while News sends are on (Notify yeni gönderim); anyone
  // else gets the News form, which types the record in or says why it cannot be sent.
  const news = readNewsSendQuery(params);
  if (news) {
    if ('problem' in news) return <NewsSendForm slug="" problem={news.problem} />;
    if (news.slug || !can['approval.submit'] || !newsAccess(can).prepare) return <NewsSendForm slug={news.slug} />;
    return <NewsStart />;
  }
  return (
    <PermissionGate permission="approval.submit">
      {handoff
        ? <FormsCompose key={`${params.toString()}:${user.sub}`} query={params.toString()} />
        : <ComposeCatalog from={from} />}
    </PermissionGate>
  );
}

/** No record in the address: Kime on Haber while News sends are on; else the News form says they are off (or failed to say). */
function NewsStart() {
  const availability = useApiLoad((api, signal) => fetchNewsAvailability(api, signal), 'news-availability');
  if (availability.status === 'loading') return <StateCard loading title="Haberden gönderim hazırlanıyor" />;
  if (availability.status === 'error' || !availability.data.available) return <NewsSendForm slug="" />;
  return (
    <PermissionGate permission="approval.submit">
      <ComposeCatalog from={null} startOnNews />
    </PermissionGate>
  );
}

/** Recipients arrive only after login, from the exact Forms window that opened this one. */
function FormsCompose({ query }: { query: string }) {
  const api = useApi();
  const { formsUrl, isStillSignedIn, user } = useConsole();
  const binding = useMemo(() => parseFormsHandoff(new URLSearchParams(query)), [query]);
  const origin = useMemo(() => {
    try { return formsUrl ? new URL(formsUrl).origin : null; } catch { return null; }
  }, [formsUrl]);
  const [people, setPeople] = useState<FormsRecipients | null>(null);
  const [source, setSource] = useState<PreparedFormSource | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const consumed = useRef(false);

  useEffect(() => {
    if (!binding || !origin || !user.sub) return;
    const opener = window.opener as Window | null;
    let active = true;
    let ready = false;
    const controller = new AbortController();
    const stop = () => {
      active = false;
      window.removeEventListener('message', receive);
      window.removeEventListener('pagehide', stop);
      window.clearTimeout(timer);
      controller.abort();
    };
    const fail = (message: string) => {
      if (!active) return;
      stop();
      setProblem(message);
    };
    const receive = async (event: MessageEvent) => {
      if (!active || !ready || consumed.current || event.origin !== origin || event.source !== opener
          || !formsHandoffMatches(event.data, binding)) return;
      const value = event.data;
      if (value.type === 'skyforms:mail:error') {
        fail(value.code === 'empty' ? 'Bu formda e-posta adresi kullanılabilen yanıtlayan yok.' : 'Aktarım tamamlanamadı. Forms sayfasından yeniden başlat.');
        return;
      }
      const data = formsRecipients(value, binding, user.sub!);
      const candidate = formsSourceHandoff(value, binding, user.sub!);
      if (!data && !candidate) return;
      consumed.current = true;
      const same = await isStillSignedIn().catch(() => false);
      if (!active) return;
      if (Date.now() >= binding.expires || !same) {
        fail('Oturum değişti veya aktarımın süresi doldu. Forms sayfasından yeniden başlat.');
        return;
      }
      let verified: PreparedFormSource | null = null;
      if (candidate) {
        try { verified = await fetchFormSource(api, candidate.sourceId, binding.formId, user.sub!, controller.signal); }
        catch (error) { if (active) fail(`Forms kaynağı doğrulanamadı. ${apiErrorMessage(error)} Forms'tan yeniden hazırla.`); return; }
        if (!active) return;
        const still = await isStillSignedIn().catch(() => false);
        if (!active) return;
        if (Date.now() >= binding.expires || !still) {
          fail('Oturum değişti veya aktarımın süresi doldu. Forms sayfasından yeniden başlat.');
          return;
        }
      }
      opener!.postMessage({ type: 'skyforms:mail:accepted', ...binding, subject: user.sub }, origin);
      stop();
      window.opener = null;
      if (verified) setSource(verified);
      else setPeople(data);
    };
    const timer = window.setTimeout(() => fail('Aktarımın süresi doldu. Forms sayfasından yeniden başlat.'), binding.expires - Date.now());
    window.addEventListener('message', receive);
    window.addEventListener('pagehide', stop);
    void isStillSignedIn().then((same) => {
      if (!active) return;
      if (!opener || opener.closed || !same) {
        fail('Forms sayfasındaki “Yanıtlayanlara mail gönder” düğmesinden, aynı hesapla yeniden başlat.');
        return;
      }
      ready = true;
      opener.postMessage({ type: 'skyforms:mail:ready', ...binding, subject: user.sub }, origin);
    }).catch(() => fail('Oturum doğrulanamadı. Forms sayfasından yeniden başlat.'));
    return stop;
  }, [api, binding, isStillSignedIn, origin, user.sub]);

  if (!binding || !origin || !user.sub || problem) {
    return <StateCard icon={AlertTriangle} tone="warning" title="Alıcılar aktarılamadı" description={problem ?? 'Aktarım adresi geçersiz veya süresi dolmuş. Forms sayfasından yeniden başlat.'} />;
  }
  if (!people && !source) return <StateCard loading title="Forms alıcıları bekleniyor" description="Aktarım tamamlanana kadar Forms sayfasını açık tut." />;
  return <ComposeCatalog from={null} forms={people ?? undefined} formSource={source ?? undefined} />;
}

/** A rejected or declined request, edited and submitted again. */
export function ResubmitForm({ id }: { id: string }) {
  const seat = useTeamSeat();
  if (seat) return <ComposeCatalog from={{ kind: 'resubmit', id }} />;
  return (
    <PermissionGate permission="approval.submit">
      <ComposeCatalog from={{ kind: 'resubmit', id }} />
    </PermissionGate>
  );
}

type From = Readonly<{ kind: 'copy' | 'resubmit' | 'draft' | 'send'; id: string }>;

/** The templates and lists to pick from, and the request, the draft or the send the form is filled from, loaded once. */
function ComposeCatalog({ from, forms, formSource, startOnNews = false }: { from: From | null; forms?: FormsRecipients; formSource?: PreparedFormSource; startOnNews?: boolean }) {
  const router = useRouter();
  const { access: { can }, user } = useConsole();
  const seat = useTeamSeat();
  const access = sendAccess(can);
  // A draft that changed in another tab is read again.
  const [round, setRound] = useState(0);
  const onOpenDraft = (id: string) => {
    router.replace(draftHref(id));
    setRound((previous) => previous + 1);
  };
  // The team seat sends free.basic only.
  const catalog = useApiLoad(
    async (api, signal) => {
      const [templates, lists, approval, draft, sent] = await Promise.all([
        seat
          ? fetchFreeTemplate(api, signal).then((free): MailTemplate[] => (free ? [free] : []))
          : fetchSendableTemplates(api, signal),
        access.list ? fetchSendableLists(api, signal) : Promise.resolve<ListRow[]>([]),
        from?.kind === 'copy' || from?.kind === 'resubmit' ? fetchApproval(api, from.id, signal) : Promise.resolve(null),
        from?.kind === 'draft' ? fetchDraft(api, from.id, signal) : Promise.resolve(null),
        from?.kind === 'send' ? fetchSend(api, from.id, signal) : Promise.resolve(null),
      ]);
      return { templates, lists, approval, draft, sent };
    },
    `${seat ? 'seat' : access.list ? 'templates+lists' : 'templates'}:${from?.kind ?? ''}:${from?.id ?? ''}:${round}`,
  );
  // The Teams the viewer leads (ekip-postasi 05), on their own: the form does not wait for them (core may be slow),
  // except where it has nothing without them — the team seat, and a Team request or send filled in again.
  const teamsLoad = useApiLoad((api, signal) => fetchTeamAudiences(api, signal), `team-audiences:${user.sub ?? ''}`);
  const teamsAnswer = teamsLoad.status === 'success' ? teamsLoad.data : null;
  const teamRequest = catalog.status === 'success' && ((catalog.data.approval?.team_ids?.length ?? 0) > 0 || catalog.data.sent?.team_mail === true);
  if (catalog.status === 'loading' || ((seat || teamRequest) && teamsLoad.status === 'loading')) {
    return <StateCard loading title="Şablonlar ve listeler yükleniyor" />;
  }
  if (catalog.status === 'error') {
    if (from?.kind === 'draft' && (isBrokenLink(catalog.error) || catalog.error.status === 404)) {
      return (
        <StateCard icon={SearchX} title="Taslak bulunamadı" description="Gönderilmiş ya da silinmiş olabilir.">
          <Link href={DRAFTS_PATH} className="text-skylab-300 text-sm hover:underline">
            Taslaklara dön
          </Link>
        </StateCard>
      );
    }
    if (from?.kind === 'send' && (isBrokenLink(catalog.error) || catalog.error.status === 404)) {
      return (
        <StateCard icon={SearchX} title="Gönderim bulunamadı" description={isBrokenLink(catalog.error) ? catalog.error.message : 'Bu adreste bir gönderim yok.'}>
          <Link href={SEND_LIST_PATH} className="text-skylab-300 text-sm hover:underline">
            Gönderimlere dön
          </Link>
        </StateCard>
      );
    }
    if (from && (isBrokenLink(catalog.error) || catalog.error.status === 404)) {
      return (
        <StateCard icon={SearchX} title="İstek bulunamadı" description={isBrokenLink(catalog.error) ? catalog.error.message : 'Bu adreste bir onay isteği yok ya da görme yetkin yok.'}>
          <Link href={APPROVAL_LIST_PATH} className="text-skylab-300 text-sm hover:underline">
            Onaylara dön
          </Link>
        </StateCard>
      );
    }
    return (
      <StateCard {...loadFailureArt(catalog.error)} tone="danger" title="Gönderim formu açılamadı" description={catalog.error.message}>
        <Button variant="outline" onClick={() => void catalog.reload()}>
          Tekrar dene
        </Button>
      </StateCard>
    );
  }

  const { templates, lists, approval, draft, sent } = catalog.data;
  const teams = teamsAnswer ? teamsOf(teamsAnswer) : [];
  const teamsUnavailable = teamsAnswer?.status === 'unavailable' ? teamsAnswer.message : null;
  if (seat && teams.length === 0) {
    return (
      <StateCard
        icon={AlertTriangle}
        tone="warning"
        title={teamsUnavailable ? 'Ekiplerin okunamadı' : 'Gönderebileceğin bir ekip yok'}
        description={teamsUnavailable ?? 'Şu an lideri olduğun bir ekip görünmüyor.'}
      >
        <Button variant="outline" onClick={() => void teamsLoad.reload()}>
          Tekrar dene
        </Button>
      </StateCard>
    );
  }
  const team = {
    onOpenDraft,
    teams,
    teamSeat: seat,
    onTeamsRefused: () => void teamsLoad.reload(),
    // Said only to one who cannot pick a list: a Leader likely; an operator is not told every time core is slow.
    teamsUnavailable: access.list ? null : teamsUnavailable,
  };
  if (formSource) return <Compose access={access} templates={templates} lists={lists} {...team}
    prefill={{ what: freeTemplate(templates) ? 'free' : 'template', templateId: null, audience: 'form', formSource, listId: null, people: [], values: {}, rich: {}, notes: [] }}
    intro={<Notice tone="info">Forms kaynağı doğrulandı. Yeni yanıtlar bu gönderimin alıcılarını değiştirmez.
      {formSource.skipped_count > 0 && ` Kullanılabilir e-postası olmayan ${formSource.skipped_count} yanıt atlandı.`}
      {formSource.duplicate_count > 0 && ` Aynı adrese ait ${formSource.duplicate_count} tekrar çıkarıldı.`}
    </Notice>} />;
  if (forms) {
    return (
      <Compose access={access} templates={templates} lists={lists} legacyForms {...team}
        prefill={{ what: freeTemplate(templates) ? 'free' : 'template', templateId: null, audience: 'people', listId: null, people: forms.recipients, values: {}, rich: {}, notes: [] }}
        intro={<Notice tone="info">
          Eski aktarım: “{forms.formTitle}” formundan {forms.recipients.length} kişi eklendi; bu gönderimde kalıcı Forms bağlantısı tutulmaz. Arşivlenen, geçici ve düzeltme istenen yanıtlar dahil değildir.
          {forms.skippedCount > 0 && ` E-posta adresi alınamayan veya kullanılamayan ${forms.skippedCount} yanıt atlandı.`}
          {forms.duplicateCount > 0 && ` Aynı adrese ait ${forms.duplicateCount} tekrar çıkarıldı.`}
          {forms.recipients.length > APPROVAL_PEOPLE_LIMIT && ` Onaya en çok ${APPROVAL_PEOPLE_LIMIT} kişi sunulabilir; daha kalabalık bir gönderim için bir liste kullan.`}
        </Notice>}
      />
    );
  }
  if (draft) {
    const prefill = draftPrefill(draft, { templates, lists, access });
    return (
      <Compose
        key={`${draft.id}:${round}`}
        access={access}
        templates={templates}
        lists={lists}
        {...team}
        prefill={prefill}
        opened={draft}
        intro={prefill.notes.length > 0 ? <Notice tone="warning">{prefill.notes.join(' ')}</Notice> : undefined}
      />
    );
  }
  if (sent) {
    const refusal = copyRefusal(sent);
    if (refusal) {
      return (
        <StateCard icon={AlertTriangle} tone="warning" title="Bu gönderim çoğaltılamaz" description={refusal}>
          <Link href={sendHref(sent.id)} className="text-skylab-300 text-sm hover:underline">
            Gönderime dön
          </Link>
        </StateCard>
      );
    }
    const prefill = sendPrefill(sent, { templates, lists, access, teams, teamsUnavailable: teamsUnavailable !== null });
    return (
      <Compose
        key={sent.id}
        access={access}
        templates={templates}
        lists={lists}
        {...team}
        prefill={prefill}
        intro={
          <div className="space-y-3">
            <Notice tone="info">
              “{templateLabel(sent)}” gönderiminden dolduruldu ({formatClubTime(sent.schedule?.scheduled_at ?? sent.created_at)}).
            </Notice>
            <PrefillNotes notes={prefill.notes} />
          </div>
        }
      />
    );
  }
  if (!from || !approval || from.kind === 'draft' || from.kind === 'send') return <Compose access={access} templates={templates} lists={lists} {...team} startOnNews={startOnNews} />;
  if (from.kind === 'copy' && approval.audience.kind === 'form') {
    return <StateCard icon={AlertTriangle} tone="warning" title="Forms alıcılarını yeniden hazırla" description="Önceki isteğin kaynağı yeniden kullanılamaz. Formun yanıtlarından yeni bir gönderim hazırla.">
      <FormSourceCopy audience={approval.audience} />
    </StateCard>;
  }

  if (from.kind === 'resubmit') {
    const { state, actions } = viewerActions(approval, approvalViewer(can, user));
    if (!actions.includes('resubmit')) {
      return (
        <StateCard
          icon={AlertTriangle}
          tone="warning"
          title="Bu istek yeniden sunulamaz"
          description={`Yalnız isteği sunan, reddedilen, geri çekilen ya da düzenlemesi kabul edilmeyen bir isteği yeniden sunabilir. Bu istek: ${APPROVAL_STATE_LABEL[state]}.`}
        >
          <Link href={approvalHref(approval.id)} className="text-skylab-300 text-sm hover:underline">
            İsteğe dön
          </Link>
        </StateCard>
      );
    }
  }

  const source = from.kind === 'resubmit' ? resubmission(approval) : approval;
  const prefill = composePrefill(source, { templates, lists, access, teams, teamsUnavailable: teamsUnavailable !== null });
  return (
    <Compose
      access={access}
      templates={templates}
      lists={lists}
      {...team}
      mode={{ kind: from.kind, approval }}
      prefill={prefill}
      legacyForms={approval.from_form === true}
      intro={<PrefillIntro approval={approval} mode={from.kind} notes={prefill.notes} />}
    />
  );
}

function FormSourceCopy({ audience }: { audience: import('@/lib/sends').SendAudience }) {
  const source = audienceFormSource(audience);
  return source ? <FormAudienceCard source={source} /> : null;
}
