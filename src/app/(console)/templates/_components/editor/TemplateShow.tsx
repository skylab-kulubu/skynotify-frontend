'use client';

/**
 * A template for someone who may read it (`/templates/show/<id>`): the
 * published version — what is sent — previewed in both themes, its subject,
 * the Authoring mode of its Main source, and its sources read-only. Nothing
 * here saves or publishes; someone who may write is sent to the editor.
 *
 * An archived template opens here for everyone, read as it was (the API's
 * `lifecycle=all`): nothing is sent with it and nothing on it is written
 * until it is restored, which a writer does from here.
 */
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Archive, FileWarning, RotateCcw } from 'lucide-react';
import { Badge, Button, Notice, StateCard, Tab, Tabs, TabsList, TabsPanel } from '@skylab-kulubu/skylcn-ui';
import { useCan, useConsole } from '@/components/layout/ConsoleContext';
import { PageHeader } from '@/components/layout/PageHeader';
import { ROLE } from '@/lib/access';
import { apiErrorMessage } from '@/lib/api/errors';
import { useApi, useApiLoad } from '@/lib/api/react';
import { formatClubTime } from '@/lib/format';
import { flashNotice } from '@/lib/notice';
import { isEditableMode, storedFromVersion, type EditableMode } from '@/lib/template-editor/editor-state';
import { useRepoSample } from '@/lib/template-editor/use-repo-sample';
import { versionLine } from '@/lib/template-history/history';
import {
  AUTHORING_MODE_LABEL,
  contentVisibility,
  fetchTemplate,
  fetchVersion,
  restoreTemplate,
  templateHref,
  type MailTemplate,
  type TemplateVersion,
} from '@/lib/templates';
import { PreviewPane, useSample } from './PreviewPane';
import { RequiredCount, RequiredVariablesPanel, type RequiredStanding } from './RequiredVariablesPanel';
import { ContentVisibilityPanel } from './ContentVisibilityPanel';
import { SourcePanel, SourceTabs } from './SourcePane';
import { TemplateLoadFailure } from './TemplateLoadFailure';
import { HistoryLinks } from '../history/HistoryParts';

export function TemplateShow({ id }: { id: string }) {
  const router = useRouter();
  const canWrite = useCan(ROLE.templatesWrite);
  const state = useApiLoad(async (api, signal) => {
    const template = await fetchTemplate(api, id, signal, { archived: true });
    const version = template.published_version_id ? await fetchVersion(api, id, template.published_version_id, signal) : null;
    return { template, version };
  }, id);
  // A writer edits a current template; an archived one is read here by everyone.
  const toEditor = canWrite && state.status === 'success' && state.data.template.archived_at === null;
  useEffect(() => {
    if (toEditor) router.replace(templateHref.edit(id));
  }, [toEditor, id, router]);

  if (toEditor) return <StateCard loading title="Düzenleyici açılıyor" />;
  if (state.status === 'loading') return <StateCard loading title="Şablon yükleniyor" />;
  if (state.status === 'error') return <TemplateLoadFailure error={state.error} onRetry={() => void state.reload()} />;
  const { template, version } = state.data;
  const restorable = canWrite && template.archived_at !== null;
  return version ? (
    <Show template={template} version={version} restorable={restorable} />
  ) : (
    <div className="space-y-5">
      <PageHeader title={template.name} actions={restorable ? <RestoreButton template={template} /> : undefined} />
      {template.archived_at ? <ArchivedNotice template={template} /> : null}
      <StateCard icon={FileWarning} tone="warning" title="Bu şablonun yayımlanmış bir sürümü yok" />
    </div>
  );
}

/** Says the template is archived: nothing is sent with it and nothing on it changes until it is restored. */
function ArchivedNotice({ template }: { template: MailTemplate }) {
  return (
    <Notice tone="warning" icon={Archive} title={`Bu şablon arşivlendi · ${formatClubTime(template.archived_at!)}`}>
      Onunla gönderim yapılamaz; geri alınana kadar değiştirilemez.
    </Notice>
  );
}

/** A writer brings an archived template back; once restored it opens in the editor. */
function RestoreButton({ template }: { template: MailTemplate }) {
  const api = useApi();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function restore() {
    setBusy(true);
    setError(null);
    try {
      await restoreTemplate(api, template.id);
      flashNotice(templateHref.edit(template.id), { tone: 'success', text: `“${template.name}” geri alındı; yeniden aktif.` });
      router.replace(templateHref.edit(template.id));
    } catch (reason) {
      setError(`Geri alınamadı. ${apiErrorMessage(reason)}`);
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <Button variant="primary" size="sm" onClick={() => void restore()} disabled={busy}>
        <RotateCcw className="h-4 w-4" aria-hidden />
        {busy ? 'Geri alınıyor…' : 'Geri al'}
      </Button>
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

type ShowTab = 'content' | 'variables' | 'visibility';

function Show({ template, version, restorable }: { template: MailTemplate; version: TemplateVersion; restorable: boolean }) {
  const { user } = useConsole();
  const stored = storedFromVersion(version, template.name);
  const [active, setActive] = useState<EditableMode>(() => (isEditableMode(stored.mainMode) ? stored.mainMode : 'jsx'));
  const [tab, setTab] = useState<ShowTab>('content');
  const repo = useRepoSample(template.key);
  const samples = useSample(undefined, stored.html, stored.subject, repo, template.id);
  const source = stored.sources[active];
  const [standing, setStanding] = useState<RequiredStanding>({ count: 0, attention: false });
  const recorded = contentVisibility(template)?.recorded ?? false;

  return (
    <div className="space-y-5">
      <PageHeader
        title={template.name}
        meta={
          <>
            {template.system ? <Badge tone="brand" size="xs">Sistem</Badge> : null}
            {template.key ? <span className="font-mono text-xs break-all text-muted-foreground">{template.key}</span> : null}
            <HistoryLinks template={template} />
            <span className="text-xs text-muted-foreground">Gönderilen sürüm {versionLine(version, user.sub ?? null)}</span>
          </>
        }
        actions={restorable ? <RestoreButton template={template} /> : undefined}
      />
      {template.archived_at ? <ArchivedNotice template={template} /> : null}

      <dl className="grid gap-4 md:grid-cols-2">
        <ReadField label="Şablon adı" value={template.name} />
        <ReadField label="Konu" value={stored.subject} mono />
      </dl>

      <Tabs value={tab} onValueChange={(value) => setTab(value as ShowTab)}>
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
        <TabsPanel value="content" keepMounted>
          <div className="grid gap-6 xl:grid-cols-2">
            <section aria-label="Kaynak" className="min-w-0">
              <SourceTabs
                idPrefix="show"
                active={active}
                main={stored.mainMode}
                present={(mode) => stored.sources[mode] !== undefined}
                onSelect={setActive}
              />
              <div role="tabpanel" id="show-panel" aria-labelledby={`show-tab-${active}`} className="pt-3">
                {source === undefined ? (
                  <p className="rounded-lg border border-dashed border-border-strong px-4 py-8 text-center text-sm text-muted-foreground">
                    Bu şablonun {AUTHORING_MODE_LABEL[active]} kaynağı yok.
                  </p>
                ) : active === 'visual' ? (
                  <SourcePanel
                    idPrefix="show-visual"
                    mode="visual"
                    source={source}
                    onChange={() => {}}
                    empty={null}
                    underTabs={false}
                    labels={template.variable_labels}
                    readOnly
                  />
                ) : (
                  <pre
                    tabIndex={0}
                    aria-label={`${AUTHORING_MODE_LABEL[active]} kaynağı`}
                    className="h-[70vh] min-h-[420px] overflow-auto rounded-lg border border-border bg-card p-4 font-mono text-xs leading-relaxed break-words whitespace-pre-wrap text-secondary-foreground"
                  >
                    {source}
                  </pre>
                )}
              </div>
            </section>
            <PreviewPane
              html={stored.html}
              pending={false}
              failure={null}
              subject={stored.subject}
              samples={samples}
              labels={template.variable_labels}
            />
          </div>
        </TabsPanel>
        <TabsPanel value="variables" keepMounted>
          <div className="max-w-3xl">
            <RequiredVariablesPanel template={template} onStanding={setStanding} />
          </div>
        </TabsPanel>
        <TabsPanel value="visibility" keepMounted>
          <div className="max-w-3xl">
            <ContentVisibilityPanel template={template} readOnly />
          </div>
        </TabsPanel>
      </Tabs>
    </div>
  );
}

/** A value the reader cannot change, where the editor has its field. */
function ReadField({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="min-w-0 space-y-1.5">
      <dt className="text-xs font-medium text-secondary-foreground">{label}</dt>
      <dd
        className={`rounded-md border border-border-subtle bg-card px-3 py-1.5 text-sm break-words text-secondary-foreground ${mono ? 'font-mono text-xs' : ''}`}
      >
        {value}
      </dd>
    </div>
  );
}
