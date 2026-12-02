'use client';

import dynamic from 'next/dynamic';
import { useId, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { FormField } from '@/components/common/FormField';
import { RecipientNamePanel } from '@/components/visual-editor/RecipientNamePanel';
import { FREE_BODY_ALLOWANCE } from '@/lib/mail-render/free-body';
import { recipientNameTag } from '@/lib/mail-render/recipient-name';
import { EMPTY_VISUAL_SOURCE } from '@/lib/mail-render/visual-document';
import type { FieldInput, VariableField } from '@/lib/send-form/fields';
import { Button } from '@skylab-kulubu/skylcn-ui';
import { enterSends } from './PeopleEditor';

const VisualEditor = dynamic(() => import('@/components/visual-editor/VisualEditor'), {
  ssr: false,
  loading: () => <p className="rounded-lg border border-border p-4 text-xs text-subtle-foreground">Görsel düzenleyici yükleniyor…</p>,
});

/** The Visual editor speaks of the announcement it writes; its toolbar offers only what the server keeps. */
const BODY_WORDING = { placeholder: 'Duyurunun metnini yaz.' };

/** A field's name, and a mark when it is required. The variable it fills is the template's business, not the sender's. */
function FieldLabel({ field }: { field: VariableField }) {
  return (
    <>
      {field.label}
      {field.required ? (
        <span className="text-destructive" aria-hidden>
          {' '}
          *
        </span>
      ) : null}
      {field.required ? <span className="sr-only"> (zorunlu)</span> : null}
    </>
  );
}

/**
 * A free announcement's optional parts, tucked behind a button until wanted
 * (Notify yeni gönderim, 2026-12-01): its heading, and its button's address
 * and text. A part with a value, a problem or a required field shows.
 */
const TUCKED: ReadonlyArray<{ id: string; label: string; names: readonly string[] }> = [
  { id: 'heading', label: 'Başlık ekle', names: ['Heading'] },
  { id: 'button', label: 'Buton ekle', names: ['CtaUrl', 'CtaLabel'] },
];

/** What goes in a field, why it is asked for and what may be a slip in it, under the field. */
function Hint({ about, why, warning }: { about: string | null; why: string | null; warning: string | null }) {
  if (!about && !why && !warning) return null;
  return (
    <span className="flex flex-col gap-0.5">
      {about ? <span>{about}</span> : null}
      {why ? <span>{why}</span> : null}
      {warning ? <span className="text-warning">{warning}</span> : null}
    </span>
  );
}

function RichField({
  field,
  source,
  onChange,
  error,
  warning,
}: {
  field: VariableField;
  source: string | undefined;
  onChange: (source: string) => void;
  error: string | null;
  warning: string | null;
}) {
  const hintId = useId();
  const errorId = useId();
  return (
    <div className="min-w-0 space-y-1.5 md:col-span-2">
      <p className="text-xs font-medium text-secondary-foreground">
        <FieldLabel field={field} />
      </p>
      <VisualEditor
        value={source ?? EMPTY_VISUAL_SOURCE}
        onChange={onChange}
        label={field.label}
        allow={FREE_BODY_ALLOWANCE}
        wording={BODY_WORDING}
        describedBy={`${hintId} ${errorId}`}
        invalid={error !== null}
      />
      <div id={hintId} className="space-y-0.5 text-xs text-subtle-foreground">
        <Hint about={field.about} why={field.why} warning={warning} />
      </div>
      {error ? (
        <p id={errorId} className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/**
 * A single-line field. One the subject prints in a free announcement may
 * take the recipient's name, put where the cursor was (recipient-name.ts:
 * the mailer fills it in the variables the subject prints).
 */
function TextField({
  name,
  field,
  value,
  onChange,
  error,
  warning,
  onSend,
  recipientName,
}: {
  /** Marks the field's wrapper, so a part just added can focus it. */
  name: string;
  field: VariableField;
  value: string;
  onChange: (value: string) => void;
  error: string | null;
  warning: string | null;
  onSend?: () => void;
  recipientName: boolean;
}) {
  const [naming, setNaming] = useState(false);
  // Where the cursor last was: the name goes there, or at the end.
  const caret = useRef<number | null>(null);
  const hint =
    field.about || field.why || warning || recipientName ? (
      <span className="flex flex-col items-start gap-1">
        <Hint about={field.about} why={field.why} warning={warning} />
        {recipientName && !naming ? (
          <Button variant="link" size="sm" className="h-auto p-0" onClick={() => setNaming(true)}>
            Alıcının adını ekle
          </Button>
        ) : null}
      </span>
    ) : null;
  return (
    <div className="min-w-0 space-y-2" data-field={name}>
      <FormField
        label={<FieldLabel field={field} />}
        type={field.kind === 'url' ? 'url' : 'text'}
        inputMode={field.kind === 'url' ? 'url' : undefined}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onSelect={(event) => {
          caret.current = event.currentTarget.selectionStart;
        }}
        onKeyDown={onSend ? enterSends(onSend) : undefined}
        placeholder={field.kind === 'url' ? 'https://' : undefined}
        autoComplete="off"
        hint={hint}
        error={error}
      />
      {naming ? (
        <div className="rounded-lg border border-border bg-card p-3">
          <RecipientNamePanel
            onInsert={(fallback) => {
              const at = Math.min(caret.current ?? value.length, value.length);
              onChange(value.slice(0, at) + recipientNameTag(fallback) + value.slice(at));
              setNaming(false);
            }}
            onClose={() => setNaming(false)}
          />
        </div>
      ) : null}
    </div>
  );
}

/**
 * The fields a send fills in: one per variable of the Mail template it
 * sends, a markup one (free.basic's BodyHtml) in the Visual editor with only
 * what the server's allow-list keeps. Only a Required variable is marked and
 * holds the send back when empty; anything else that may be a slip is said
 * under its field. Enter in a single-line field sends, where `onSend` is given.
 * With `tuck`, a free announcement's heading and button wait behind their
 * own "ekle" buttons, one column.
 */
export function VariableFields({
  fields,
  input,
  onValue,
  onRich,
  problems,
  warnings,
  onSend,
  tuck = false,
}: {
  fields: readonly VariableField[];
  input: FieldInput;
  onValue: (name: string, value: string) => void;
  onRich: (name: string, source: string) => void;
  /** Shown once the sender has tried to send. */
  problems: Readonly<Record<string, string>> | null;
  warnings: Readonly<Record<string, string>>;
  /** What Enter in a single-line field does; nothing when it is not given. */
  onSend?: () => void;
  /** Tuck a free announcement's heading and button away until wanted (the send form). */
  tuck?: boolean;
}) {
  // A free announcement (its body is markup) may greet each recipient by name in its subject too.
  const freeBody = fields.some((field) => field.kind === 'rich');
  const [added, setAdded] = useState<ReadonlySet<string>>(() => new Set());
  const rootRef = useRef<HTMLDivElement>(null);
  const parts = tuck && freeBody ? TUCKED.filter((part) => part.names.some((name) => fields.some((field) => field.name === name))) : [];
  const shown = (part: (typeof TUCKED)[number]) =>
    added.has(part.id) ||
    fields.some(
      (field) =>
        part.names.includes(field.name) &&
        (field.required || (input.values[field.name] ?? '').trim() !== '' || Boolean(problems?.[field.name]) || Boolean(warnings[field.name])),
    );
  const hidden = new Set(parts.filter((part) => !shown(part)).flatMap((part) => part.names));
  const closed = parts.filter((part) => !shown(part));

  function add(part: (typeof TUCKED)[number]) {
    setAdded((previous) => new Set([...previous, part.id]));
    // Once drawn, the part's first field takes the focus.
    requestAnimationFrame(() => rootRef.current?.querySelector<HTMLInputElement>(`[data-field="${part.names[0]}"] input`)?.focus());
  }

  return (
    // One column when tucking: a flex column, so the body's col-span opens no second track.
    <div ref={rootRef} className={parts.length > 0 ? 'flex flex-col gap-4' : 'grid gap-4 md:grid-cols-2'}>
      {fields.filter((field) => !hidden.has(field.name)).map((field) =>
        field.kind === 'rich' ? (
          <RichField
            key={field.name}
            field={field}
            source={input.rich[field.name]}
            onChange={(source) => onRich(field.name, source)}
            error={problems?.[field.name] ?? null}
            warning={warnings[field.name] ?? null}
          />
        ) : (
          <TextField
            key={field.name}
            name={field.name}
            field={field}
            value={input.values[field.name] ?? ''}
            onChange={(value) => onValue(field.name, value)}
            error={problems?.[field.name] ?? null}
            warning={warnings[field.name] ?? null}
            onSend={onSend}
            recipientName={freeBody && field.inSubject && field.kind === 'text'}
          />
        ),
      )}
      {closed.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {closed.map((part) => (
            <Button key={part.id} variant="ghost" size="sm" onClick={() => add(part)}>
              <Plus aria-hidden />
              {part.label}
            </Button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
