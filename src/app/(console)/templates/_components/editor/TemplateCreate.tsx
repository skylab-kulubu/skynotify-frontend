'use client';

/**
 * A new template (`/templates/create`): its name, subject and first
 * source, JSX or HTML, with the same live preview as the editor. Creating goes
 * through today's `POST /templates`, which publishes the first version at
 * once; later changes are drafts in the editor.
 *
 * `POST /templates` takes no Visual source. A template started in Visual is
 * created with the plain HTML starter — that is its first published version,
 * and the page says so — and opens in the editor on an empty Visual
 * document; making the Visual source main is the next step there.
 */
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { FormField } from '@/components/common/FormField';
import { PageHeader } from '@/components/layout/PageHeader';
import { PermissionGate } from '@/components/layout/PermissionGate';
import { useApi } from '@/lib/api/react';
import { flashNotice } from '@/lib/notice';
import { useAskBeforeLosing } from '@/lib/ui/use-unsaved-changes';
import { renderOf } from '@/lib/mail-render/save';
import { versionProblem } from '@/lib/template-editor/refusals';
import { HTML_STARTER, JSX_STARTER, planCreate } from '@/lib/template-editor/editor-state';
import { useRenderBridge, useSourceRenders } from '@/lib/template-editor/use-renders';
import { AUTHORING_MODE_LABEL, createTemplate, templateHref } from '@/lib/templates';
import { RefusalNotice, type Refusal } from './EditorParts';
import { PreviewPane, useSample } from './PreviewPane';
import { SourcePanel } from './SourcePane';
import { Button, RadioCard, RadioGroup } from '@skylab-kulubu/skylcn-ui';
import { NavButton } from '@/components/common/NavButton';

/** The modes a template can be created in: the ones `POST /templates` takes. */
type CreateMode = 'jsx' | 'html';

/** How the page starts a template: in a mode it can create, or in Visual by way of the HTML starter. */
type Start = CreateMode | 'visual';

/** The first source's choices, in the editor's tab order: JSX, Görsel, HTML. */
const START_OPTIONS: ReadonlyArray<{ value: Start; label: string; description: string }> = [
  { value: 'jsx', label: AUTHORING_MODE_LABEL.jsx, description: 'Kulübün posta bileşenleriyle.' },
  { value: 'visual', label: AUTHORING_MODE_LABEL.visual, description: 'Kod yazmadan; ilk sürüm sade HTML.' },
  { value: 'html', label: AUTHORING_MODE_LABEL.html, description: 'Elle yazılan HTML.' },
];

const NO_REPO_SAMPLE = {};

export function TemplateCreate() {
  return (
    <PermissionGate permission="template.write">
      <CreateForm />
    </PermissionGate>
  );
}

function CreateForm() {
  const api = useApi();
  const router = useRouter();
  const [name, setName] = useState('');
  const [subject, setSubject] = useState('');
  const [start, setStart] = useState<Start>('jsx');
  // Visual is created as the HTML starter, rendered and previewed as such.
  const mode: CreateMode = start === 'visual' ? 'html' : start;
  // Both starters are kept: switching the first source's mode converts nothing and loses nothing.
  const [sources, setSources] = useState<Record<CreateMode, string>>({ jsx: JSX_STARTER, html: HTML_STARTER });
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [saving, setSaving] = useState(false);
  const leaving = useAskBeforeLosing([name, subject, sources], { sending: saving });

  const bridge = useRenderBridge();
  const source = start === 'visual' ? HTML_STARTER : sources[mode];
  const wanted = useMemo(() => ({ [mode]: source }), [mode, source]);
  const { renders, good } = useSourceRenders(bridge, wanted);
  const current = renderOf(renders[mode], { mode, source });
  const samples = useSample(good[mode]?.variables, null, subject, NO_REPO_SAMPLE);

  async function create() {
    const plan = planCreate({ name, subject, mode, source }, renders[mode] ?? null);
    if (!plan.ok) {
      setRefusal({ title: 'Oluşturulmadı', blockers: plan.blockers });
      return;
    }
    setSaving(true);
    setRefusal(null);
    try {
      const created = await createTemplate(api, plan.body);
      flashNotice(templateHref.edit(created.id), {
        tone: 'success',
        text:
          start === 'visual'
            ? `“${created.name}” oluşturuldu; ilk sürüm sade bir HTML başlangıcı. Görsel sekmesinde yaz, kaydet ve “Gönderilen kaynak yap” de.`
            : `“${created.name}” oluşturuldu ve ilk sürümü yayımlandı. Sonraki değişiklikler taslak olarak kaydedilir.`,
      });
      router.push(start === 'visual' ? templateHref.editStartingVisual(created.id) : templateHref.edit(created.id));
    } catch (error) {
      setRefusal({ title: 'Oluşturulmadı', problem: versionProblem(error) });
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Yeni şablon"
        description="Oluşturunca ilk sürüm hemen yayımlanır."
        actions={
          <div className="flex items-center gap-2">
            <NavButton variant="outline" size="sm" href={templateHref.index} disabled={saving}>
              İptal
            </NavButton>
            <Button variant="primary" size="sm" onClick={() => void create()} disabled={saving}>
              {saving ? 'Oluşturuluyor…' : 'Oluştur ve yayımla'}
            </Button>
          </div>
        }
      />
      {refusal ? <RefusalNotice refusal={refusal} /> : null}
      <div className="grid gap-4 md:grid-cols-2">
        <FormField label="Şablon adı" value={name} onChange={(event) => setName(event.target.value)} autoComplete="off" autoFocus />
        <FormField
          label="Konu"
          value={subject}
          onChange={(event) => setSubject(event.target.value)}
          placeholder="Örn: {{.EventName}} için kaydın alındı"
          autoComplete="off"
        />
      </div>
      <section aria-labelledby="create-start-heading" className="space-y-2">
        <h2 id="create-start-heading" className="text-xs font-medium text-secondary-foreground">
          İlk kaynak
        </h2>
        <RadioGroup
          value={start}
          onValueChange={(value) => setStart(value as Start)}
          aria-labelledby="create-start-heading"
          className="grid gap-2 sm:grid-cols-3"
        >
          {START_OPTIONS.map((option) => (
            <RadioCard key={option.value} value={option.value} label={option.label} description={option.description} />
          ))}
        </RadioGroup>
      </section>
      <div className="grid gap-6 xl:grid-cols-2">
        <section aria-label="Kaynak" className="min-w-0">
          {start === 'visual' ? (
            <p className="rounded-lg border border-dashed border-border-strong px-4 py-8 text-sm text-secondary-foreground">
              İlk sürüm sade bir HTML başlangıcı olarak yayımlanır. Düzenleyici boş bir görsel belgeyle açılır; yazıp
              kaydedince “Gönderilen kaynak yap” de.
            </p>
          ) : (
            <SourcePanel
              idPrefix="create"
              mode={mode}
              source={sources[mode]}
              onChange={(value) => setSources((previous) => ({ ...previous, [mode]: value }))}
              empty={null}
              underTabs={false}
            />
          )}
        </section>
        <PreviewPane
          html={good[mode]?.html ?? null}
          pending={!current}
          failure={current && !current.ok ? current.message : null}
          subject={subject}
          samples={samples}
        />
      </div>
      {leaving}
    </div>
  );
}
