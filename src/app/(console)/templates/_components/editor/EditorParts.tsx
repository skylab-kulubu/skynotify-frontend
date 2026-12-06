'use client';

import { useSyncExternalStore, type ReactNode } from 'react';
import { variableAction } from '@/lib/mail-render/go-template';
import type { SampleValues } from '@/lib/mail-render/preview';
import type { Blocker, EditableMode } from '@/lib/template-editor/editor-state';
import type { MissingVariable, VersionProblem } from '@/lib/template-editor/refusals';
import { AUTHORING_MODE_LABEL } from '@/lib/templates';
import { variableLabel, type VariableLabel } from '@/lib/variable-labels';
import { MoreHorizontal, type LucideIcon } from 'lucide-react';
import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuTrigger, IconButton, Input, MenuItem, Notice } from '@skylab-kulubu/skylcn-ui';

/**
 * A part of the template under one of the editor's tabs: its title and a few
 * words of where it stands, then what it holds. Always open: the tab is the
 * way to it, so nothing here waits behind another click.
 */
export function Panel({
  title,
  summary,
  headingId,
  children,
}: {
  title: string;
  /** Where it stands, beside the title: a count, the setting. */
  summary?: ReactNode;
  /** The id a surrounding region is labelled by. */
  headingId?: string;
  children: ReactNode;
}) {
  return (
    <div className="rounded-lg border border-border bg-card">
      <div className="flex min-w-0 items-baseline gap-2 border-b border-border-subtle px-4 py-2.5">
        <h2 id={headingId} className="text-sm font-medium">
          {title}
        </h2>
        {summary ? <span className="min-w-0 truncate text-xs text-subtle-foreground">{summary}</span> : null}
      </div>
      <div className="space-y-3 px-4 py-3">{children}</div>
    </div>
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

export type MoreAction = Readonly<{
  key: string;
  label: string;
  icon?: LucideIcon;
  destructive?: boolean;
  disabled?: boolean;
  /** Why it is disabled now. */
  title?: string;
  /** Only on a phone, where the header keeps fewer buttons. */
  phoneOnly?: boolean;
  onSelect: () => void;
}>;

/**
 * The page's secondary actions behind "⋯", always folded (spec §8.10): the
 * header keeps only Yayımla and Taslağı kaydet as buttons. Nothing when there
 * is nothing to offer.
 */
export function MoreActions({ label, actions, disabled = false }: { label: string; actions: readonly MoreAction[]; disabled?: boolean }) {
  // A phone's item is left out on a wider screen, not only hidden: the menu's keyboard focus would land on it.
  const phone = usePhone();
  const shown = actions.filter((action) => phone || !action.phoneOnly);
  if (shown.length === 0) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<IconButton icon={MoreHorizontal} label={label} variant="outline" size="icon-sm" disabled={disabled} />} />
      <DropdownMenuContent align="end">
        {shown.map((action) => (
          <MenuItem
            key={action.key}
            icon={action.icon}
            destructive={action.destructive}
            disabled={action.disabled}
            title={action.title}
            onClick={action.onSelect}
          >
            {action.label}
          </MenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const PHONE = '(max-width: 39.99rem)';

/** Below Tailwind's sm: where the header keeps fewer buttons. */
function usePhone(): boolean {
  return useSyncExternalStore(
    (changed) => {
      const query = window.matchMedia(PHONE);
      query.addEventListener('change', changed);
      return () => query.removeEventListener('change', changed);
    },
    () => window.matchMedia(PHONE).matches,
    () => false,
  );
}

/** A note beside the editor: a stale draft, someone else's draft, what the preview shows. */
export function EditorNote({ tone = 'info', children }: { tone?: 'info' | 'warning'; children: ReactNode }) {
  return <Notice tone={tone}>{children}</Notice>;
}

export type Refusal = Readonly<{ title: string; problem?: VersionProblem; blockers?: readonly Blocker[] }>;

/** A variable as a person reads it: its label, and the name the body reaches it by, smaller. */
export function VariableName({ name, labels }: { name: string; labels?: readonly VariableLabel[] | null }) {
  return (
    <>
      <span className="font-medium">{variableLabel(name, labels)}</span>{' '}
      <code className="text-2xs font-mono break-all opacity-70">{variableAction(name)}</code>
    </>
  );
}

/** Required variables a body does not reference, each with why the mail needs it and where that comes from. */
export function MissingVariables({ missing, labels }: { missing: readonly MissingVariable[]; labels?: readonly VariableLabel[] | null }) {
  return (
    <ul className="space-y-1.5">
      {missing.map((variable) => (
        <li key={`${variable.source}:${variable.name}`}>
          <VariableName name={variable.name} labels={labels} />{' '}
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
  labels,
}: {
  refusal: Refusal;
  /** The template's variable labels, for the variables a refusal names. */
  labels?: readonly VariableLabel[] | null;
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
        {problem?.kind === 'missing-variables' && problem.missing.length > 0 ? <MissingVariables missing={problem.missing} labels={labels} /> : null}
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
  labels,
}: {
  names: readonly string[];
  /** The template's variable labels: each field says its label, and the name the body reaches it by. */
  labels?: readonly VariableLabel[] | null;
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
                <span className="flex min-w-0 items-baseline gap-1.5 text-xs text-muted-foreground">
                  <span className="truncate">{variableLabel(name, labels)}</span>
                  <span className="text-2xs truncate font-mono text-subtle-foreground">{name}</span>
                </span>
                <Input
                  inputSize="sm"
                  value={shown(name)}
                  placeholder={`«${variableLabel(name, labels)}»`}
                  onChange={(event) => onType(name, event.target.value)}
                />
              </label>
            ))}
          </div>
        )}
      </div>
    </details>
  );
}
