'use client';

/**
 * The template editor (`/templates/edit/<id>`): the operator's draft in
 * progress, or the published version a draft starts from; its name, subject
 * and a source per Authoring mode, with a live preview; and saving a draft,
 * choosing the Main source, publishing and discarding (ADR-0046, ADR-0047); and
 * archiving the template (ADR-0042).
 *
 * Nothing here renders a source itself: renders come from the sandbox
 * (src/lib/template-editor/render-bridge.ts), and what may be sent is decided
 * by src/lib/template-editor/editor-state.ts.
 */
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Archive, FileWarning } from 'lucide-react';
import { FormField } from '@/components/common/FormField';
import { Badge, Button, StateCard, Tab, Tabs, TabsList, TabsPanel } from '@skylab-kulubu/skylcn-ui';
import { useConsole } from '@/components/layout/ConsoleContext';
import { PageHeader } from '@/components/layout/PageHeader';
import { RoleGate } from '@/components/layout/RoleGate';
import { ROLE } from '@/lib/access';
import { useApi, useApiLoad } from '@/lib/api/react';
import { formatClubTime } from '@/lib/format';
import { flashNotice, useFlashNotice, type NoticeData } from '@/lib/notice';
import { renderOf } from '@/lib/mail-render/save';
import {
  EDITABLE_MODES,
  addSource,
  contentOf,
  isDirty,
  isEditableMode,
  planMainChange,
  planSave,
  revertSource,
  storedFromVersion,
  versionToOpen,
  type Content,
  type EditableMode,
  type EditorState,
} from '@/lib/template-editor/editor-state';
import { versionProblem } from '@/lib/template-editor/refusals';
import { authorLabel } from '@/lib/template-history/history';
import { useRepoSample } from '@/lib/template-editor/use-repo-sample';
import { useRenderBridge, useSourceRenders } from '@/lib/template-editor/use-renders';
import { offeredVariables } from '@/lib/template-editor/visual-variables';
import { renderWarnings } from '@/lib/mail-render/warnings';
import {
  AUTHORING_MODE_LABEL,
  archiveTemplate,
  discardDraft,
  fetchTemplate,
  fetchVersion,
  publishDraft,
  saveDraft,
  templateHref,
  writtenBy,
  type MailTemplate,
  type StaleConflict,
  type TemplateVersion,
} from '@/lib/templates';
import { EditorNote, MoreActions, RefusalNotice, type Refusal } from './EditorParts';
import { DiscardDialog, MainSourceDialog, PublishDialog, StaleComparison } from './EditorDialogs';
import { PreviewPane, useSample } from './PreviewPane';
import { RequiredCount, RequiredVariablesPanel, type RequiredStanding } from './RequiredVariablesPanel';
import { inOldFrame } from './old-frame';
import { ContentVisibilityPanel } from './ContentVisibilityPanel';
import { VariableLabelsPanel } from './VariableLabelsPanel';
import { SourcePanel, SourceTabs } from './SourcePane';
import { TemplateLoadFailure } from './TemplateLoadFailure';
import { HistoryLinks } from '../history/HistoryParts';
import { ArchiveTemplateDialog, archivedNotice } from '../ArchiveTemplateDialog';
import { OutcomeNotice } from '@/components/common/OutcomeNotice';

type Loaded = { template: MailTemplate; version: TemplateVersion | null; loadedAt: number };

/**
 * `startVisual` opens the Visual tab on a new, empty Visual source (unsaved),
 * as a template created to be written in Visual lands (TemplateCreate).
 */
export function TemplateEditor({ id, startVisual = false }: { id: string; startVisual?: boolean }) {
  return (
    <RoleGate role={ROLE.templatesWrite}>
      <EditorLoader id={id} startVisual={startVisual} />
    </RoleGate>
  );
}

function EditorLoader({ id, startVisual }: { id: string; startVisual: boolean }) {
  const { user } = useConsole();
  const viewerSub = user.sub ?? null;
  const [notice, setNotice] = useFlashNotice(templateHref.edit(id));
  const state = useApiLoad<Loaded>(async (api, signal) => {
    const template = await fetchTemplate(api, id, signal);
    const versionId = versionToOpen(template, viewerSub);
    const version = versionId ? await fetchVersion(api, id, versionId, signal) : null;
    return { template, version, loadedAt: Date.now() };
  }, id);

  if (state.status === 'loading') return <StateCard loading title="Şablon yükleniyor" />;
  if (state.status === 'error') return <TemplateLoadFailure error={state.error} onRetry={() => void state.reload()} />;
  if (!state.data.version) {
    return (
      <StateCard
        icon={FileWarning}
        tone="warning"
        title="Bu şablonun açılacak bir sürümü yok"
        description="Sürüm geçmişi tutulmadan önce yazılmış ve o günden beri hiç kaydedilmemiş olabilir. Yöneticine haber ver."
      />
    );
  }
  return (
    <Editor
      // A reload (after a publish or a discard) opens the template afresh.
      key={state.data.loadedAt}
      template={state.data.template}
      version={state.data.version}
      viewerSub={viewerSub}
      notice={notice}
      setNotice={setNotice}
      reload={state.reload}
      startVisual={startVisual}
    />
  );
}

/** The editor's tabs: the content, its variables, who opens what it sends. */
type EditorTab = 'content' | 'variables' | 'visibility';

type Busy = 'save' | 'publish' | 'discard' | 'main' | null;

type Dialog =
  | { kind: 'publish' }
  | { kind: 'discard' }
  | { kind: 'main'; mode: EditableMode; refusal: Refusal | null }
  | { kind: 'stale'; draft: TemplateVersion; published: TemplateVersion | null; again: boolean; conflict: StaleConflict };

function Editor({
  template,
  version,
  viewerSub,
  notice,
  setNotice,
  reload,
  startVisual,
}: {
  template: MailTemplate;
  version: TemplateVersion;
  viewerSub: string | null;
  notice: NoticeData | null;
  setNotice: (notice: NoticeData | null) => void;
  reload: () => Promise<void>;
  startVisual: boolean;
}) {
  const api = useApi();
  const router = useRouter();
  const [archiving, setArchiving] = useState(false);
  const [stored, setStored] = useState(() => storedFromVersion(version, template.name));
  const [editing, setEditing] = useState<Content>(() => {
    const opened = contentOf(stored);
    return (startVisual && addSource('visual', { editing: opened, renders: {}, stored })) || opened;
  });
  const [active, setActive] = useState<EditableMode>(() => {
    if (startVisual) return 'visual';
    return isEditableMode(stored.mainMode) ? stored.mainMode : 'jsx';
  });
  const [busy, setBusy] = useState<Busy>(null);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  // The variables' labels, as the API last answered: writing one answers with the template.
  const [labels, setLabels] = useState(() => template.variable_labels ?? []);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [tab, setTab] = useState<EditorTab>('content');
  const [standing, setStanding] = useState<RequiredStanding>({ count: 0, attention: false });
  const [recorded, setRecorded] = useState(false);

  const dirty = isDirty(editing, stored);
  const main = editing.mainMode;
  const changed = (mode: EditableMode) => editing.sources[mode] !== stored.sources[mode];

  // Render what the operator looks at, what will be sent, and anything edited
  // (a save needs a render of every edited source).
  const wanted = useMemo(() => {
    const texts: Partial<Record<EditableMode, string>> = {};
    for (const mode of EDITABLE_MODES) {
      const source = editing.sources[mode];
      if (source !== undefined && (mode === active || mode === main || source !== stored.sources[mode])) texts[mode] = source;
    }
    return texts;
  }, [editing.sources, active, main, stored.sources]);
  const bridge = useRenderBridge();
  const { renders, good } = useSourceRenders(bridge, wanted);
  const state: EditorState = { editing, renders, stored };

  // The preview shows the tab's source, or the Main source while the tab has none.
  const shown: EditableMode | null = editing.sources[active] !== undefined ? active : isEditableMode(main) ? main : null;
  const shownSource = shown ? editing.sources[shown] : undefined;
  const untouchedMain = shown !== null && shown === stored.mainMode && shownSource === stored.sources[shown];
  const lastGood = shown ? good[shown] : undefined;
  const previewHtml = lastGood?.html ?? (untouchedMain || shown === null ? stored.html : null);
  const current = shown && shownSource !== undefined ? renderOf(renders[shown], { mode: shown, source: shownSource }) : null;
  const failure = current && !current.ok ? current.message : null;
  const storedWarnings = useMemo(() => renderWarnings(stored.html, stored.plainText), [stored.html, stored.plainText]);
  const previewWarnings = lastGood?.warnings ?? (previewHtml === stored.html ? storedWarnings : []);

  const variables = useMemo(
    () => offeredVariables(template, { storedHtml: stored.html, renders, subject: editing.subject }),
    [template, stored.html, renders, editing.subject],
  );

  const repo = useRepoSample(template.key);
  const samples = useSample(lastGood?.variables, previewHtml, editing.subject, repo, template.id);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const stale = stored.draftId !== null && stored.baseVersionId !== template.published_version_id;
  const others = (template.drafts ?? []).filter((draft) => !writtenBy(draft.author, viewerSub));
  const canPublish = stored.draftId !== null && !dirty && busy === null;
  const oldFrame = useMemo(() => inOldFrame(stored.html), [stored.html]);

  const setSource = (mode: EditableMode, value: string) =>
    setEditing((previous) => ({ ...previous, sources: { ...previous.sources, [mode]: value } }));
  const revert = (mode: EditableMode) => {
    setEditing((previous) => revertSource(mode, previous, stored));
    setRefusal(null);
  };

  async function save() {
    const plan = planSave(state);
    if (!plan.ok) {
      setRefusal({ title: 'Kaydedilmedi', blockers: plan.blockers });
      return;
    }
    setBusy('save');
    setRefusal(null);
    try {
      const saved = await saveDraft(api, template.id, plan.body);
      setStored(storedFromVersion(saved, template.name));
      setEditing((previous) => ({ ...previous, mainMode: saved.main_mode }));
      setNotice(
        saved.published_at === null
          ? { tone: 'success', text: 'Taslak kaydedildi. Yayımlayana kadar gönderilen posta değişmez.' }
          : { tone: 'success', text: 'Kaydedilecek bir değişiklik yoktu.' },
      );
    } catch (error) {
      setRefusal({ title: 'Kaydedilmedi', problem: versionProblem(error) });
    } finally {
      setBusy(null);
    }
  }

  async function publish(over?: string) {
    if (!stored.draftId) return;
    setBusy('publish');
    setRefusal(null);
    try {
      const outcome = await publishDraft(api, template.id, stored.draftId, over);
      if (outcome.kind === 'published') {
        setDialog(null);
        // Said once the editor shows the published version, not before.
        await reload();
        setNotice({ tone: 'success', text: `Yayımlandı. “${outcome.template.name}” artık bu sürümle gönderiliyor.` });
        return;
      }
      const { draftId, publishedVersionId } = outcome.conflict;
      const [draft, published] = await Promise.all([
        fetchVersion(api, template.id, draftId),
        publishedVersionId ? fetchVersion(api, template.id, publishedVersionId) : Promise.resolve(null),
      ]);
      setDialog({ kind: 'stale', draft, published, again: over !== undefined, conflict: outcome.conflict });
    } catch (error) {
      setDialog(null);
      setRefusal({ title: 'Yayımlanmadı', problem: versionProblem(error) });
    } finally {
      setBusy(null);
    }
  }

  async function discard() {
    if (!stored.draftId) return;
    setBusy('discard');
    try {
      await discardDraft(api, template.id, stored.draftId);
      setDialog(null);
      await reload();
      setNotice({
        tone: 'success',
        text: 'Taslak atıldı; sürüm geçmişinden geri getirilebilir. Şimdi gönderilen sürümü görüyorsun.',
      });
    } catch (error) {
      setDialog(null);
      setRefusal({ title: 'Taslak atılamadı', problem: versionProblem(error) });
    } finally {
      setBusy(null);
    }
  }

  async function makeMain(mode: EditableMode) {
    const plan = planMainChange(mode, state);
    if (!plan.ok) {
      setDialog({ kind: 'main', mode, refusal: { title: 'Gönderilen kaynak değişmedi', blockers: plan.blockers } });
      return;
    }
    setBusy('main');
    try {
      const saved = await saveDraft(api, template.id, plan.body);
      setStored(storedFromVersion(saved, template.name));
      setEditing((previous) => ({ ...previous, mainMode: saved.main_mode }));
      setDialog(null);
      setNotice({
        tone: 'success',
        text: `Gönderilen kaynak artık ${AUTHORING_MODE_LABEL[mode]}. Taslak olarak kaydedildi; yayımlayınca geçerli olur.`,
      });
    } catch (error) {
      setDialog({ kind: 'main', mode, refusal: { title: 'Gönderilen kaynak değişmedi', problem: versionProblem(error) } });
    } finally {
      setBusy(null);
    }
  }

  const added = addSource(active, state);
  const activeLabel = AUTHORING_MODE_LABEL[active];
  const kept = (mode: EditableMode) => EDITABLE_MODES.filter((other) => other !== mode && editing.sources[other] !== undefined);

  const secondary = [
    // On a phone Yayımla leaves the header for the menu, so the name keeps its room.
    ...(canPublish ? [{ key: 'publish', label: 'Yayımla', phoneOnly: true, onSelect: () => setDialog({ kind: 'publish' }) }] : []),
    ...(dirty ? [{ key: 'revert', label: 'Değişiklikleri geri al', onSelect: () => setEditing(contentOf(stored)) }] : []),
    ...(stored.draftId ? [{ key: 'discard', label: 'Taslağı at', destructive: true, onSelect: () => setDialog({ kind: 'discard' }) }] : []),
    // A System template is sent by a service by its key: no one archives it (its Sistem badge says which it is).
    ...(template.system
      ? []
      : [
          {
            key: 'archive',
            label: 'Arşivle',
            icon: Archive,
            disabled: dirty || busy !== null,
            title: dirty ? 'Arşivlemeden önce değişiklikleri kaydet ya da geri al.' : undefined,
            onSelect: () => setArchiving(true),
          },
        ]),
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title={template.name}
        meta={
          <>
            {template.system ? <Badge tone="brand" size="xs">Sistem</Badge> : null}
            {template.key ? <span className="font-mono text-xs break-all text-muted-foreground">{template.key}</span> : null}
            {/* A real navigation: beforeunload is the editor's only guard for unsaved changes. */}
            <HistoryLinks template={template} fullNavigation />
            <span className="text-xs text-muted-foreground">
              {stored.draftId ? `Taslak #${stored.seq} · ${formatClubTime(stored.savedAt)}` : `Gönderilen sürüm #${stored.seq}`}
              {dirty ? <span className="text-warning"> · kaydedilmedi</span> : null}
            </span>
          </>
        }
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="hidden sm:inline-flex"
              onClick={() => setDialog({ kind: 'publish' })}
              disabled={!canPublish}
              title={dirty ? 'Yayımlamadan önce kaydet.' : stored.draftId ? undefined : 'Yayımlanacak bir taslak yok.'}
            >
              Yayımla
            </Button>
            <Button variant="primary" size="sm" onClick={() => void save()} disabled={!dirty || busy !== null}>
              {busy === 'save' ? 'Kaydediliyor…' : 'Taslağı kaydet'}
            </Button>
            <MoreActions label="Şablonun öteki işlemleri" actions={secondary} disabled={busy !== null} />
          </div>
        }
      />

      {notice ? <OutcomeNotice notice={notice} onDismiss={() => setNotice(null)} /> : null}

      {stale ? (
        <EditorNote tone="warning">
          Bu taslağı başlattıktan sonra yeni bir sürüm yayımlandı. Yayımlarken ikisini yan yana görüp seçeceksin.
        </EditorNote>
      ) : null}
      {others.length > 0 ? (
        <EditorNote>
          Yayımlanmamış başka taslak var:{' '}
          {others.map((draft) => `${authorLabel(draft.author, viewerSub)} (${formatClubTime(draft.created_at)})`).join(', ')}.
          Senin kaydettiğin onlarınkini değiştirmez.
        </EditorNote>
      ) : null}
      {oldFrame ? <EditorNote>Bu şablon eski çerçeveyle kaydedildi. Düğme istatistiği için yeniden yayımla.</EditorNote> : null}
      {refusal ? <RefusalNotice refusal={refusal} onRevert={{ can: changed, revert }} labels={labels} /> : null}

      <div className="grid gap-4 md:grid-cols-2">
        <FormField
          label="Şablon adı"
          value={editing.name}
          onChange={(event) => setEditing((previous) => ({ ...previous, name: event.target.value }))}
          autoComplete="off"
        />
        <FormField
          label="Konu"
          value={editing.subject}
          onChange={(event) => setEditing((previous) => ({ ...previous, subject: event.target.value }))}
          autoComplete="off"
        />
      </div>

      <Tabs value={tab} onValueChange={(value) => setTab(value as EditorTab)}>
        <TabsList aria-label="Şablonun bölümleri">
          <Tab value="content">İçerik</Tab>
          <Tab value="variables">
            Değişkenler
            <RequiredCount standing={standing} />
          </Tab>
          <Tab value="visibility">
            Gönderilen içerik
            {recorded ? <Badge tone="brand" size="xs">hassas</Badge> : null}
          </Tab>
        </TabsList>
        {/* Kept mounted: the editor, the panels and what they were told stay as they are while another tab is open. */}
        <TabsPanel value="content" keepMounted>
          <div className="grid gap-6 xl:grid-cols-2">
            <section aria-label="Kaynak" className="min-w-0">
              <SourceTabs
                idPrefix="source"
                active={active}
                main={main}
                present={(mode) => editing.sources[mode] !== undefined}
                changed={changed}
                onSelect={setActive}
              />
              <SourcePanel
                idPrefix="source"
                mode={active}
                source={editing.sources[active]}
                onChange={(value) => setSource(active, value)}
                variables={variables}
                labels={labels}
                toolbar={
                  active !== main || changed(active) ? (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="min-w-0 flex-1 text-xs text-subtle-foreground">
                        {active !== main ? `Bu kaynak gönderilmiyor; gönderilen kaynak ${AUTHORING_MODE_LABEL[main]}.` : null}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {changed(active) ? (
                          <Button variant="outline" size="sm" onClick={() => revert(active)} disabled={busy !== null}>
                            Bu kaynaktaki değişiklikleri geri al
                          </Button>
                        ) : null}
                        {active !== main ? (
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => setDialog({ kind: 'main', mode: active, refusal: null })}
                            disabled={busy !== null}
                          >
                            Gönderilen kaynak yap
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  ) : null
                }
                empty={
                  <div className="rounded-lg border border-dashed border-border-strong px-4 py-8 text-center">
                    <p className="text-sm text-secondary-foreground">Bu şablonun {activeLabel} kaynağı yok.</p>
                    <p className="mx-auto mt-1 max-w-md text-xs text-subtle-foreground">
                      {active === 'html'
                        ? 'Gönderilen kaynağın HTML’inden başlar. Öteki kaynaklar değişmez.'
                        : active === 'visual'
                          ? 'Boş başlar; öteki kaynaklardan dönüştürülmez.'
                          : 'Kulübün posta bileşenleriyle hazır bir başlangıçtan başlar. Öteki kaynaklar değişmez.'}
                    </p>
                    <div className="mt-4 flex justify-center">
                      <Button variant="primary" onClick={() => added && setEditing(added)} disabled={!added || busy !== null}>
                        {activeLabel} kaynağı ekle
                      </Button>
                    </div>
                    {!added ? (
                      <p className="mt-2 text-xs text-warning">Gönderilen kaynağın önizlemesi oluşmadan HTML kaynağı eklenemez.</p>
                    ) : null}
                  </div>
                }
              />
            </section>

            <PreviewPane
              html={previewHtml}
              pending={shown !== null && !current}
              failure={failure}
              failureKept={failure !== null && untouchedMain}
              note={
                shown !== null && shown !== main
                  ? `${AUTHORING_MODE_LABEL[shown]} kaynağının önizlemesi. Gönderilen kaynak ${AUTHORING_MODE_LABEL[main]}.`
                  : undefined
              }
              subject={editing.subject}
              samples={samples}
              labels={labels}
              warnings={previewWarnings}
            />
          </div>
        </TabsPanel>
        <TabsPanel value="variables" keepMounted>
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <RequiredVariablesPanel
              template={template}
              editing={{ state, refusal, writing: busy !== null }}
              labels={labels}
              onStanding={setStanding}
            />
            <VariableLabelsPanel templateId={template.id} names={samples.names} labels={labels} onLabels={setLabels} />
          </div>
        </TabsPanel>
        <TabsPanel value="visibility" keepMounted>
          <div className="max-w-3xl">
            <ContentVisibilityPanel template={template} onRecorded={setRecorded} />
          </div>
        </TabsPanel>
      </Tabs>

      <ArchiveTemplateDialog
        template={archiving ? { id: template.id, name: template.name } : null}
        archive={(target) => archiveTemplate(api, target.id)}
        onClose={() => setArchiving(false)}
        onArchived={(archived) => {
          // The list says it, with Geri al: an archived template no longer opens here.
          flashNotice(templateHref.index, archivedNotice(archived));
          router.push(templateHref.index);
        }}
      />
      {dialog?.kind === 'publish' ? (
        <PublishDialog
          name={editing.name}
          // What is published is the stored draft: a publish waits for a save.
          warnings={storedWarnings}
          busy={busy === 'publish'}
          onConfirm={() => void publish()}
          onCancel={() => setDialog(null)}
        />
      ) : null}
      {dialog?.kind === 'discard' ? (
        <DiscardDialog busy={busy === 'discard'} onConfirm={() => void discard()} onCancel={() => setDialog(null)} />
      ) : null}
      {dialog?.kind === 'main' ? (
        <MainSourceDialog
          candidate={dialog.mode}
          render={renders[dialog.mode]}
          source={editing.sources[dialog.mode] ?? ''}
          kept={kept(dialog.mode)}
          subject={stored.subject}
          sample={samples.sample}
          labels={labels}
          busy={busy === 'main'}
          refusal={dialog.refusal}
          onConfirm={() => void makeMain(dialog.mode)}
          onCancel={() => setDialog(null)}
        />
      ) : null}
      {dialog?.kind === 'stale' ? (
        <StaleComparison
          draft={dialog.draft}
          published={dialog.published}
          again={dialog.again}
          viewerSub={viewerSub}
          sample={samples.sample}
          labels={labels}
          busy={busy === 'publish'}
          onConfirm={() => void publish(dialog.conflict.publishedVersionId ?? undefined)}
          onCancel={() => setDialog(null)}
        />
      ) : null}
    </div>
  );
}
