'use client';

import { useRef } from 'react';
import { flushSync } from 'react-dom';
import { Button } from '@skylab-kulubu/skylcn-ui';
import { FormField, FormTextArea } from '@/components/common/FormField';
import { variableAction } from '@/lib/mail-render/go-template';
import {
  INBOX_FIELD_LABEL,
  INBOX_LIMITS,
  characterCount,
  insertableVariables,
  type FieldProblems,
  type InboxField,
  type InboxText,
  type NotificationTypeDetail,
} from '@/lib/notification-type-edit';
import { variableLabel, type VariableLabel } from '@/lib/variable-labels';
import { Panel } from '../editor/EditorParts';
import type { InboxPreview } from './use-inbox-preview';

/** From here on a count is said as a warning. */
const NEARLY = 0.9;

/** How long the field is: as the person reads it, once it is rendered, and as it is written. */
function Count({ field, text, shown }: { field: InboxField; text: string; shown: string | null }) {
  const { source, rendered } = INBOX_LIMITS[field];
  const written = characterCount(text);
  const read = shown === null || field === 'link' ? null : characterCount(shown);
  const near = written >= source * NEARLY || (read !== null && read >= rendered * NEARLY);
  return (
    <span className={`tabular-nums ${near ? 'text-warning' : ''}`}>
      {read === null ? null : `Görünen ${read}/${rendered} · `}
      {read === null ? 'Yazılan' : 'yazılan'} {written}/{source} karakter
    </span>
  );
}

/**
 * The inbox text's three fields, with the type's variables to put in where
 * the caret last was. Read only without `onChange`.
 */
export function InboxTextPanel({
  text,
  sample,
  labels,
  problems,
  shown,
  open,
  onChange,
}: {
  text: InboxText;
  sample: NotificationTypeDetail['sample'];
  /** The variables' labels, as the type's template has them. */
  labels?: readonly VariableLabel[] | null;
  problems: FieldProblems;
  shown: InboxText | null;
  /** Whether the type goes to the inbox: a text is kept while it does not. */
  open: boolean;
  onChange?: (text: InboxText) => void;
}) {
  const fields = useRef<HTMLDivElement>(null);
  const lastField = useRef<InboxField>('title');
  const variables = onChange ? insertableVariables(sample) : [];

  function insert(name: string) {
    const field = lastField.current;
    const control = fields.current?.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[name="${field}"]`);
    const value = text[field];
    const [from, to] = [control?.selectionStart ?? value.length, control?.selectionEnd ?? value.length];
    const action = variableAction(name);
    flushSync(() => onChange?.({ ...text, [field]: value.slice(0, from) + action + value.slice(to) }));
    control?.focus();
    control?.setSelectionRange(from + action.length, from + action.length);
  }

  const control = (field: InboxField) => ({
    name: field,
    label: INBOX_FIELD_LABEL[field],
    value: text[field],
    error: problems[field],
    hint: <Count field={field} text={text[field]} shown={shown?.[field] ?? null} />,
    autoComplete: 'off',
    readOnly: !onChange,
    onFocus: () => {
      lastField.current = field;
    },
  });
  const write = (field: InboxField, value: string) => onChange?.({ ...text, [field]: value });

  return (
    <section aria-labelledby="inbox-text-heading">
      <Panel title="Kutu metni" headingId="inbox-text-heading" summary={open ? undefined : 'Kutu kapalı; metin saklanır.'}>
        <div ref={fields} className="space-y-3">
          <FormField {...control('title')} onChange={(event) => write('title', event.target.value)} />
          <FormTextArea {...control('summary')} rows={3} onChange={(event) => write('summary', event.target.value)} />
          <FormField {...control('link')} placeholder="/events/{{.EventId}}" onChange={(event) => write('link', event.target.value)} />
        </div>
        {variables.length > 0 ? (
          <div role="group" aria-label="Değişken ekle" className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-subtle-foreground">Değişken ekle:</span>
            {variables.map((name) => (
              <Button key={name} variant="outline" size="sm" title={variableAction(name)} onClick={() => insert(name)}>
                {variableLabel(name, labels)}
              </Button>
            ))}
          </div>
        ) : null}
      </Panel>
    </section>
  );
}

/** What stands in the card's place while there is nothing to show. */
const NO_PREVIEW = {
  untitled: 'Başlık yazınca burada görünür.',
  faulty: 'Metin düzelince burada görünür.',
  fine: 'Önizleme yükleniyor.',
};

/** The item as it stands in the phone's Bildirimlerim, filled with the type's sample values. */
export function InboxPreviewPanel({
  preview,
  text,
  sampled,
}: {
  preview: InboxPreview;
  /** What the text in hand is like: without a title, with a mistake in it, or neither. */
  text: keyof typeof NO_PREVIEW;
  sampled: boolean;
}) {
  const { shown, failure } = preview;
  return (
    <section aria-labelledby="inbox-preview-heading">
      <Panel title="Önizleme" headingId="inbox-preview-heading" summary={sampled ? 'Örnek değerlerle' : undefined}>
        {shown ? (
          <div className="mx-auto w-full max-w-sm rounded-lg border border-border bg-background px-4 py-3" data-testid="inbox-preview">
            <p className="text-sm font-medium break-words text-foreground">{shown.title}</p>
            {shown.summary ? <p className="mt-0.5 text-sm break-words whitespace-pre-line text-secondary-foreground">{shown.summary}</p> : null}
            <p className="mt-1.5 font-mono text-xs break-all text-subtle-foreground">{shown.link || 'Bağlantı yok'}</p>
          </div>
        ) : failure ? null : (
          <p className="text-xs text-subtle-foreground">{NO_PREVIEW[text]}</p>
        )}
        {shown && text === 'faulty' ? <p className="text-xs text-warning">Metin hatalı; son geçerli hâli görünüyor.</p> : null}
        {failure ? <p className="text-xs text-warning">Önizleme alınamadı. {failure}</p> : null}
        {sampled ? null : <p className="text-xs text-subtle-foreground">Bu türün örnek değerleri yok; değişken adları denetlenmez.</p>}
      </Panel>
    </section>
  );
}
