'use client';

/**
 * A template for someone who may read it (`/templates/show/<id>`): the
 * published version — what is sent — previewed in both themes, its subject,
 * the Authoring mode of its Main source, and its sources read-only. Nothing
 * here saves or publishes; someone who may write is sent to the editor.
 */
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { FileWarning } from 'lucide-react';
import { Badge, StateCard } from '@skylab-kulubu/skylcn-ui';
import { useCan, useConsole } from '@/components/layout/ConsoleContext';
import { PageHeader } from '@/components/layout/PageHeader';
import { ROLE } from '@/lib/access';
import { useApiLoad } from '@/lib/api/react';
import { isEditableMode, storedFromVersion, type EditableMode } from '@/lib/template-editor/editor-state';
import { useRepoSample } from '@/lib/template-editor/use-repo-sample';
import { versionLine } from '@/lib/template-history/history';
import {
  AUTHORING_MODE_LABEL,
  fetchTemplate,
  fetchVersion,
  templateHref,
  type MailTemplate,
  type TemplateVersion,
} from '@/lib/templates';
import { PreviewPane, useSample } from './PreviewPane';
import { RequiredVariablesPanel } from './RequiredVariablesPanel';
import { ContentVisibilityPanel } from './ContentVisibilityPanel';
import { SourcePanel, SourceTabs } from './SourcePane';
import { TemplateLoadFailure } from './TemplateLoadFailure';
import { HistoryLinks } from '../history/HistoryParts';

export function TemplateShow({ id }: { id: string }) {
  const router = useRouter();
  const canWrite = useCan(ROLE.templatesWrite);
  useEffect(() => {
    if (canWrite) router.replace(templateHref.edit(id));
  }, [canWrite, id, router]);
  if (canWrite) return <StateCard loading title="Düzenleyici açılıyor" />;
  return <ShowLoader id={id} />;
}

function ShowLoader({ id }: { id: string }) {
  const state = useApiLoad(async (api, signal) => {
    const template = await fetchTemplate(api, id, signal);
    const version = template.published_version_id ? await fetchVersion(api, id, template.published_version_id, signal) : null;
    return { template, version };
  }, id);

  if (state.status === 'loading') return <StateCard loading title="Şablon yükleniyor" />;
  if (state.status === 'error') return <TemplateLoadFailure error={state.error} onRetry={() => void state.reload()} />;
  if (!state.data.version) {
    return <StateCard icon={FileWarning} tone="warning" title="Bu şablonun yayımlanmış bir sürümü yok" />;
  }
  return <Show template={state.data.template} version={state.data.version} />;
}

function Show({ template, version }: { template: MailTemplate; version: TemplateVersion }) {
  const { user } = useConsole();
  const stored = storedFromVersion(version, template.name);
  const [active, setActive] = useState<EditableMode>(() => (isEditableMode(stored.mainMode) ? stored.mainMode : 'jsx'));
  const repo = useRepoSample(template.key);
  const samples = useSample(undefined, stored.html, stored.subject, repo, template.id);
  const source = stored.sources[active];

  return (
    <div className="space-y-5">
      <PageHeader
        title={template.name}
        description={`Gönderilen sürüm ${versionLine(version, user.sub ?? null)}`}
        meta={
          <>
            {template.system ? <Badge tone="brand" size="xs">Sistem</Badge> : null}
            {template.key ? <span className="font-mono text-xs break-all text-muted-foreground">{template.key}</span> : null}
            <HistoryLinks template={template} />
          </>
        }
      />
      <div className="space-y-1.5">
        <p className="text-xs font-medium text-secondary-foreground">Konu</p>
        <p className="rounded-md border border-border-subtle bg-card px-3 py-1.5 font-mono text-xs break-words text-secondary-foreground">
          {stored.subject}
        </p>
      </div>
      <div className="grid items-start gap-3 lg:grid-cols-2">
        <RequiredVariablesPanel template={template} />
        <ContentVisibilityPanel template={template} readOnly />
      </div>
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
                className="h-[55vh] min-h-[360px] overflow-auto rounded-lg border border-border bg-card p-4 font-mono text-xs leading-relaxed break-words whitespace-pre-wrap text-secondary-foreground"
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
    </div>
  );
}
