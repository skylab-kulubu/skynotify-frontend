'use client';

import dynamic from 'next/dynamic';
import type { ReactNode } from 'react';
import { AUTHORING_MODE_LABEL } from '@/lib/templates';
import { EDITABLE_MODES, type EditableMode } from '@/lib/template-editor/editor-state';
import type { VariableLabel } from '@/lib/variable-labels';

const CodeEditor = dynamic(() => import('./CodeEditor'), {
  ssr: false,
  loading: () => <p className="p-4 text-xs text-subtle-foreground">Kod düzenleyici yükleniyor…</p>,
});

/** The Visual editor speaks of the template it is in. */
const TEMPLATE_WORDING = {
  knownVariables: 'Bu şablonun bildiği değişkenler',
  noKnownVariables: 'Bu şablon henüz değişken kullanmıyor; adını yazarak ekleyebilirsin.',
  placeholder: 'Postanın metnini yaz; başlık, buton, görsel ve değişkenleri üstteki çubuktan ekle.',
};

const VisualEditor = dynamic(() => import('@/components/visual-editor/VisualEditor'), {
  ssr: false,
  loading: () => <p className="p-4 text-xs text-subtle-foreground">Görsel düzenleyici yükleniyor…</p>,
});

/** One tab per Authoring mode the editor writes, marking the Main source ("Gönderilen"). */
export function SourceTabs({
  active,
  main,
  present,
  changed,
  onSelect,
  idPrefix,
}: {
  active: EditableMode;
  main: string;
  /** Modes the template has a source in. */
  present: (mode: EditableMode) => boolean;
  /** Modes with unsaved changes. */
  changed?: (mode: EditableMode) => boolean;
  onSelect: (mode: EditableMode) => void;
  idPrefix: string;
}) {
  return (
    <div role="tablist" aria-label="Düzenleme biçimi" className="flex flex-wrap gap-1 border-b border-border">
      {EDITABLE_MODES.map((mode) => {
        const selected = mode === active;
        return (
          <button
            key={mode}
            type="button"
            role="tab"
            id={`${idPrefix}-tab-${mode}`}
            aria-selected={selected}
            aria-controls={`${idPrefix}-panel`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onSelect(mode)}
            onKeyDown={(event) => {
              if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
              const step = event.key === 'ArrowRight' ? 1 : -1;
              const next = EDITABLE_MODES[(EDITABLE_MODES.indexOf(mode) + step + EDITABLE_MODES.length) % EDITABLE_MODES.length];
              onSelect(next);
              document.getElementById(`${idPrefix}-tab-${next}`)?.focus();
            }}
            className={`focus-visible:ring-ring -mb-px inline-flex items-center gap-2 border-b-2 px-3 py-2 text-sm transition-colors focus-visible:ring-2 outline-hidden ${
              selected
                ? 'border-skylab-400 text-foreground'
                : 'border-transparent text-muted-foreground hover:text-secondary-foreground'
            }`}
          >
            <span className="font-medium">{AUTHORING_MODE_LABEL[mode]}</span>
            {mode === main ? (
              <span className="text-2xs border-skylab-400/40 bg-skylab-400/10 text-skylab-300 rounded border px-1.5 py-0.5 font-medium">
                Gönderilen
              </span>
            ) : null}
            {!present(mode) ? <span className="text-2xs text-subtle-foreground">yok</span> : null}
            {/* Not drawn on a phone, where it would push the tabs onto a second line as one types; the
                page's heading says it there */}
            {changed?.(mode) ? (
              <span className="text-2xs rounded border border-warning/40 bg-warning/10 px-1.5 py-0.5 font-medium text-warning max-sm:sr-only">
                Kaydedilmedi
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

/**
 * The panel under the tabs: the source in its editor — the code editor for
 * JSX and HTML, the Visual editor for Visual — or what to do when there is none.
 */
export function SourcePanel({
  mode,
  source,
  onChange,
  idPrefix,
  empty,
  toolbar,
  underTabs = true,
  variables = [],
  labels,
  readOnly = false,
}: {
  mode: EditableMode;
  source: string | undefined;
  onChange: (value: string) => void;
  idPrefix: string;
  empty: ReactNode;
  toolbar?: ReactNode;
  /** Shown under SourceTabs with the same idPrefix; false where a page picks the mode some other way. */
  underTabs?: boolean;
  /** The variables the Visual editor offers to insert. */
  variables?: readonly string[];
  /** The template's variable labels, which the Visual editor shows variables by. */
  labels?: readonly VariableLabel[];
  /** Shown, not edited (the Visual editor; code is shown read-only elsewhere). */
  readOnly?: boolean;
}) {
  return (
    <div
      role={underTabs ? 'tabpanel' : undefined}
      id={`${idPrefix}-panel`}
      aria-labelledby={underTabs ? `${idPrefix}-tab-${mode}` : undefined}
      className="space-y-3 pt-3"
    >
      {source === undefined ? (
        empty
      ) : (
        <>
          {toolbar}
          {/* One editor per mode: switching tabs starts the next one from the text in hand. */}
          {mode === 'visual' ? (
            <VisualEditor
              key={mode}
              value={source}
              onChange={onChange}
              variables={variables}
              labels={labels}
              label={`${AUTHORING_MODE_LABEL.visual} kaynağı`}
              editable={!readOnly}
              wording={TEMPLATE_WORDING}
            />
          ) : (
            <div className="h-[50vh] min-h-[320px] overflow-hidden sm:h-[70vh] sm:min-h-[420px] rounded-lg border border-border">
              <CodeEditor key={mode} mode={mode} value={source} onChange={onChange} label={`${AUTHORING_MODE_LABEL[mode]} kaynağı`} />
            </div>
          )}
        </>
      )}
    </div>
  );
}
