'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { referencedVariables } from '@/lib/mail-render/go-template';
import type { SampleValues } from '@/lib/mail-render/preview';
import type { MailScheme } from '@/components/mail-preview/preview-document';
import type { VariableLabel } from '@/lib/variable-labels';
import { readTypedSamples, sampleNames, sampleValues, writeTypedSamples } from '@/lib/template-editor/samples';
import { EditorNote, RenderWarnings, SamplePanel } from './EditorParts';
import { MailFrame, SchemeToggle, SubjectPreview } from '@/components/mail-preview/MailPreview';
import { Notice } from '@skylab-kulubu/skylcn-ui';

/** The variables of a stored body, for a preview that has no render of its own yet. */
function storedVariables(html: string | null): string[] {
  if (!html) return [];
  try {
    return referencedVariables(html);
  } catch {
    return [];
  }
}

/** The browser's storage, or null where reaching it throws (blocked site data). */
function localStorageOrNull(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * The sample values a page previews with, for the variables the body and
 * subject reference: what the operator typed, else the repo file's, else a
 * guess for a common name. What the operator types for a template is kept in
 * their browser under `storageKey` (its id), so a reload keeps it.
 */
export function useSample(
  variables: readonly string[] | undefined,
  fallbackHtml: string | null,
  subject: string,
  repo: SampleValues,
  storageKey?: string,
) {
  const [typed, setTyped] = useState<Record<string, string>>({});
  useEffect(() => {
    const storage = localStorageOrNull();
    if (storageKey && storage) setTyped(readTypedSamples(storage, storageKey));
  }, [storageKey]);
  const variablesKey = (variables ?? storedVariables(fallbackHtml)).join('\n');
  const names = useMemo(() => sampleNames(variablesKey === '' ? [] : variablesKey.split('\n'), subject), [variablesKey, subject]);
  const sample = useMemo(() => sampleValues(names, repo, typed), [names, repo, typed]);
  return {
    names,
    sample,
    type: (name: string, value: string) =>
      setTyped((previous) => {
        const next = { ...previous, [name]: value };
        const storage = localStorageOrNull();
        if (storageKey && storage) writeTypedSamples(storage, storageKey, next);
        return next;
      }),
  };
}

/**
 * The live preview: the subject and the mail as a recipient reads them, in
 * the theme picked, with sample values. While a newer text renders, or when
 * it does not render, the last render stays in view and says so.
 */
export function PreviewPane({
  html,
  pending,
  failure,
  failureKept = false,
  note,
  subject,
  samples,
  labels,
  warnings = [],
}: {
  html: string | null;
  pending: boolean;
  failure: string | null;
  /**
   * The failing source is untouched and already main: a save keeps its stored
   * body (a template the panel cannot render keeps its wording editable).
   */
  failureKept?: boolean;
  note?: ReactNode;
  subject: string;
  samples: ReturnType<typeof useSample>;
  /** The template's variable labels: what a field with no value, and the sample fields, are called. */
  labels?: readonly VariableLabel[];
  /** The shown render's warnings: said here, and again before a publish. */
  warnings?: readonly string[];
}) {
  const [scheme, setScheme] = useState<MailScheme>('light');
  return (
    <section aria-labelledby="preview-heading" className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="preview-heading" className="flex items-center gap-2 text-sm font-medium">
          Önizleme
          {pending && html !== null ? (
            <span role="status" className="inline-flex items-center gap-1 text-xs font-normal text-subtle-foreground">
              <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
              güncelleniyor
            </span>
          ) : null}
        </h2>
        <SchemeToggle value={scheme} onChange={setScheme} />
      </div>
      {note ? <EditorNote>{note}</EditorNote> : null}
      {failure ? (
        <Notice tone="danger">
          <p className="font-medium">
            {failureKept
              ? 'Bu kaynağın önizlemesi oluşturulamadı. Ona dokunmazsan kaydetmek kayıtlı gövdeyi korur.'
              : 'Önizleme oluşturulamadı; bu hâliyle kaydedilemez.'}
          </p>
          <p className="mt-1 font-mono text-xs whitespace-pre-wrap">{failure}</p>
          {html !== null ? <p className="mt-1 text-xs">Aşağıda son başarılı önizleme duruyor.</p> : null}
        </Notice>
      ) : null}
      <RenderWarnings warnings={warnings} when="Bu posta gönderilebilir, ama düzeltmen iyi olur:" />
      <SubjectPreview subject={subject} sample={samples.sample} labels={labels} />
      <MailFrame
        title="Posta önizlemesi"
        html={html}
        sample={samples.sample}
        labels={labels}
        scheme={scheme}
        emptyText={failure && html === null ? 'Gösterilecek bir önizleme yok.' : undefined}
      />
      <SamplePanel names={samples.names} sample={samples.sample} onType={samples.type} labels={labels} />
    </section>
  );
}
