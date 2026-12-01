'use client';

import { ChevronRight } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { variableAction } from '@/lib/mail-render/go-template';
import type { SampleValues } from '@/lib/mail-render/preview';
import type { Blocker, EditableMode } from '@/lib/template-editor/editor-state';
import type { MissingVariable, VersionProblem } from '@/lib/template-editor/refusals';
import { AUTHORING_MODE_LABEL } from '@/lib/templates';
import { Button, Input, Notice } from '@skylab-kulubu/skylcn-ui';

/**
 * A panel that stays closed until asked for: its title and a few words of
 * where it stands on one line. `attention` opens it — a refusal it explains,
 * a warning in it — and the operator closes it again when done.
 */
export function Disclosure({
  title,
  summary,
  attention = false,
  headingId,
  children,
}: {
  title: string;
  /** Where it stands, beside the title: a count, the setting. */
  summary?: ReactNode;
  attention?: boolean;
  /** The id a surrounding region is labelled by. */
  headingId?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(attention);
  useEffect(() => {
    if (attention) setOpen(true);
  }, [attention]);
  return (
    <details
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
      className="group rounded-lg border border-border bg-card"
    >
      <summary className="focus-visible:ring-ring flex cursor-pointer list-none items-center gap-2 rounded-lg px-4 py-2.5 outline-hidden select-none focus-visible:ring-2 [&::-webkit-details-marker]:hidden">
        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" aria-hidden />
        <h2 id={headingId} className="text-sm font-medium">
          {title}
        </h2>
        {summary ? <span className="min-w-0 truncate text-xs text-subtle-foreground">{summary}</span> : null}
      </summary>
      <div className="space-y-3 border-t border-border-subtle px-4 py-3">{children}</div>
    </details>
  );
}

/**
 * A render's warnings (src/lib/mail-render/warnings.ts): each says what to
 * fix. They stop nothing; a repo template fails emails:render for the same.
 */
export function RenderWarnings({ warnings, when }: { warnings: readonly string[]; when: string }) {
  if (warnings.length === 0) return null;
  return (
    <Notice tone="warning">
      <p className="font-medium">{when}</p>
      <ul className="mt-1 list-disc space-y-1 pl-4">
        {warnings.map((warning) => (
          <li key={warning}>{warning}</li>
        ))}
      </ul>
    </Notice>
  );
}

/** A note beside the editor: a stale draft, someone else's draft, what the preview shows. */
export function EditorNote({ tone = 'info', children }: { tone?: 'info' | 'warning'; children: ReactNode }) {
  return <Notice tone={tone}>{children}</Notice>;
}

export type Refusal = Readonly<{ title: string; problem?: VersionProblem; blockers?: readonly Blocker[] }>;

/** Required variables a body does not reference, each with why the mail needs it and where that comes from. */
export function MissingVariables({ missing }: { missing: readonly MissingVariable[] }) {
  return (
    <ul className="space-y-1.5">
      {missing.map((variable) => (
        <li key={`${variable.source}:${variable.name}`}>
          <code className="rounded bg-destructive/10 px-1 font-mono text-xs">{variableAction(variable.name)}</code>{' '}
          {variable.why} ({variable.source === 'contract' ? 'gönderen servisin sözleşmesi' : 'operatör işaretledi'})
        </li>
      ))}
    </ul>
  );
}

/**
 * Why a save, a Main source change or a publish did not happen: the editor's
 * own reasons (a source with no render), or the API's — by missing Required
 * variable with why the mail needs it, or by the part the mailer cannot parse.
 * A source that blocks a save because of unsaved changes can be set back from
 * here (`onRevert`), so the rest of the work still saves.
 */
export function RefusalNotice({
  refusal,
  onRevert,
}: {
  refusal: Refusal;
  /** Sets one source back as stored; offered for each source that blocks and has unsaved changes. */
  onRevert?: { can: (mode: EditableMode) => boolean; revert: (mode: EditableMode) => void };
}) {
  const { title, problem, blockers } = refusal;
  const revertable = (blockers ?? []).flatMap((blocker) =>
    blocker.mode && onRevert?.can(blocker.mode) ? [blocker.mode] : [],
  );
  return (
    <Notice tone="danger">
      <p className="font-medium">{title}</p>
      <div className="mt-1.5 space-y-2">
        {problem ? <p>{problem.message}</p> : null}
        {problem?.kind === 'missing-variables' && problem.missing.length > 0 ? <MissingVariables missing={problem.missing} /> : null}
        {problem?.kind === 'unparseable' && problem.detail ? (
          <pre className="overflow-x-auto rounded bg-destructive/10 px-2 py-1 font-mono text-xs whitespace-pre-wrap">{problem.detail}</pre>
        ) : null}
        {blockers && blockers.length > 0 ? (
          <ul className="list-disc space-y-1 pl-4">
            {blockers.map((blocker) => (
              <li key={blocker.message}>{blocker.message}</li>
            ))}
          </ul>
        ) : null}
        {revertable.length > 0 ? (
          <div className="flex flex-wrap gap-2 pt-1">
            {[...new Set(revertable)].map((mode) => (
              <Button key={mode} variant="outline" onClick={() => onRevert?.revert(mode)}>
                {AUTHORING_MODE_LABEL[mode]} kaynağındaki değişiklikleri geri al
              </Button>
            ))}
          </div>
        ) : null}
      </div>
    </Notice>
  );
}

/**
 * The values the preview fills the template with: the repo's file's for the
 * template where there is one, a guess for a common name, and whatever the
 * operator types, which their browser keeps for the template. Nothing here
 * is saved or sent.
 */
export function SamplePanel({
  names,
  sample,
  onType,
}: {
  names: readonly string[];
  /** The values in use, by name. */
  sample: SampleValues;
  onType: (name: string, value: string) => void;
}) {
  const shown = (name: string) => {
    const value = sample[name];
    if (value === undefined || value === null) return '';
    return typeof value === 'object' ? JSON.stringify(value) : String(value);
  };
  return (
    <details className="group rounded-lg border border-border bg-card">
      <summary className="cursor-pointer px-4 py-2.5 text-xs font-medium text-secondary-foreground select-none">
        Örnek değerler ({names.length})
      </summary>
      <div className="space-y-3 border-t border-border-subtle px-4 py-3">
        <p className="text-xs text-subtle-foreground">Yalnız önizleme için; kaydedilmez, gönderilmez.</p>
        {names.length === 0 ? (
          <p className="text-xs text-subtle-foreground">Bu şablon değişken kullanmıyor.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {names.map((name) => (
              <label key={name} className="block min-w-0 space-y-1">
                <span className="block truncate font-mono text-xs text-muted-foreground">{name}</span>
                <Input inputSize="sm" value={shown(name)} placeholder={`«${name}»`} onChange={(event) => onType(name, event.target.value)} />
              </label>
            ))}
          </div>
        )}
      </div>
    </details>
  );
}
