'use client';

/**
 * The names a person reads for a template's variables: what the send form,
 * the preview and this editor show in place of `{{.EventUrl}}`. The repo's
 * come with the Template seed; an operator writes their own over one here,
 * and removing theirs brings the repo's back. A label is a setting of the
 * template, like a Required variable: saving one writes no version.
 */
import { useState } from 'react';
import { Badge, Button, Notice } from '@skylab-kulubu/skylcn-ui';
import { FormField } from '@/components/common/FormField';
import { apiErrorMessage } from '@/lib/api/errors';
import { useApi } from '@/lib/api/react';
import { removeVariableLabel, setVariableLabel } from '@/lib/templates';
import { useAskBeforeLosing } from '@/lib/ui/use-unsaved-changes';
import { variableNaming, type VariableLabel } from '@/lib/variable-labels';
import { Panel } from './EditorParts';

const LABEL_MAX = 80;
const DESCRIPTION_MAX = 300;

type Draft = Readonly<{ name: string; label: string; description: string }>;

export function VariableLabelsPanel({
  templateId,
  names,
  labels,
  onLabels,
}: {
  templateId: string;
  /** The variables the template uses, in the order the preview lists them. */
  names: readonly string[];
  labels: readonly VariableLabel[];
  /** The labels as the API answered after a change. */
  onLabels: (labels: VariableLabel[]) => void;
}) {
  const api = useApi();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** What a variable's form opens with. */
  function openedWith(name: string): Draft {
    const naming = variableNaming(name, labels);
    return { name, label: naming.from === 'name' ? '' : naming.label, description: naming.description ?? '' };
  }
  const written = draft && JSON.stringify(draft) !== JSON.stringify(openedWith(draft.name)) ? draft : null;
  const leaving = useAskBeforeLosing(written, { sending: working });

  const unnamed = names.filter((name) => variableNaming(name, labels).from === 'name').length;

  async function run(write: () => ReturnType<typeof removeVariableLabel>) {
    setWorking(true);
    setError(null);
    try {
      onLabels((await write()).variable_labels ?? []);
      setDraft(null);
    } catch (failure) {
      setError(apiErrorMessage(failure));
    } finally {
      setWorking(false);
    }
  }

  const label = draft?.label.trim() ?? '';
  const labelProblem =
    draft === null ? null : label === '' ? 'Ad boş olamaz.' : [...label].length > LABEL_MAX ? `En çok ${LABEL_MAX} karakter.` : null;
  const descriptionProblem =
    draft !== null && [...draft.description.trim()].length > DESCRIPTION_MAX ? `En çok ${DESCRIPTION_MAX} karakter.` : null;

  return (
    <section aria-labelledby="variable-labels-heading">
      <Panel
        title="Değişken adları"
        headingId="variable-labels-heading"
        summary={names.length === 0 ? 'Yok' : unnamed > 0 ? `${unnamed} adsız` : `${names.length} değişken`}
      >
        <p className="text-xs text-subtle-foreground">Gönderim formunda ve önizlemede bu adlar görünür.</p>
        {error ? (
          <Notice tone="danger">
            <p>{error}</p>
          </Notice>
        ) : null}
        {names.length === 0 ? (
          <p className="text-xs text-subtle-foreground">Bu şablon değişken kullanmıyor.</p>
        ) : (
          <ul aria-label="Değişken adları" className="divide-y divide-border-subtle">
            {names.map((name) => {
              const naming = variableNaming(name, labels);
              const own = labels.find((entry) => entry.name === name);
              const editingThis = draft?.name === name;
              return (
                <li key={name} className="space-y-2 py-2.5">
                  <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2 text-sm">
                        <span className={naming.from === 'name' ? 'text-muted-foreground' : 'text-foreground'}>{naming.label}</span>
                        {own?.source === 'seed' ? (
                          <Badge tone="neutral" size="xs">
                            Depodan
                          </Badge>
                        ) : null}
                        {naming.from === 'name' ? <span className="text-xs text-subtle-foreground">adsız</span> : null}
                      </p>
                      <code className="text-2xs font-mono break-all text-subtle-foreground">{name}</code>
                      {naming.description ? <p className="text-xs text-muted-foreground">{naming.description}</p> : null}
                    </div>
                    {!editingThis ? (
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="outline"
                          aria-label={`Adı değiştir: ${name}`}
                          disabled={working}
                          onClick={() => {
                            setError(null);
                            setDraft(openedWith(name));
                          }}
                        >
                          Adı değiştir
                        </Button>
                        {own?.source === 'operator' ? (
                          <Button
                            variant="ghost"
                            aria-label={`Sıfırla: ${name}`}
                            disabled={working}
                            onClick={() => run(() => removeVariableLabel(api, templateId, name))}
                          >
                            Sıfırla
                          </Button>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                  {editingThis && draft ? (
                    <form
                      className="space-y-2"
                      onSubmit={(event) => {
                        event.preventDefault();
                        if (labelProblem || descriptionProblem) return;
                        const description = draft.description.trim();
                        run(() => setVariableLabel(api, templateId, name, { label, description: description === '' ? null : description }));
                      }}
                    >
                      <div className="grid gap-2 sm:grid-cols-2">
                        <FormField
                          label="Ad"
                          value={draft.label}
                          onChange={(event) => setDraft({ ...draft, label: event.target.value })}
                          error={draft.label === '' ? null : labelProblem}
                          autoComplete="off"
                          autoFocus
                        />
                        <FormField
                          label="Açıklama (isteğe bağlı)"
                          value={draft.description}
                          onChange={(event) => setDraft({ ...draft, description: event.target.value })}
                          error={descriptionProblem}
                          autoComplete="off"
                        />
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button type="submit" variant="primary" disabled={working || labelProblem !== null || descriptionProblem !== null}>
                          {working ? 'Kaydediliyor…' : 'Kaydet'}
                        </Button>
                        <Button variant="outline" disabled={working} onClick={() => setDraft(null)}>
                          Vazgeç
                        </Button>
                      </div>
                    </form>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
      {leaving}
    </section>
  );
}
