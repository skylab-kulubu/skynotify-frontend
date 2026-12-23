'use client';

/**
 * The code editor for a JSX or HTML source: Monaco, as the old panel had. A
 * Visual source has an editor of its own (src/components/visual-editor).
 *
 * Monaco loads from the panel itself — public/monaco/<version>/vs, copied
 * from the monaco-editor package by scripts/build-editor-assets.ts; in the
 * admin panel, the module's own files — not from the CDN @monaco-editor/react
 * defaults to: the editor works without a third party, at the version
 * yarn.lock pins, and the page's policy needs no outside host for it.
 * Imported only through next/dynamic, so it never renders on the server.
 */
import Editor, { type BeforeMount, type OnMount } from '@monaco-editor/react';
import type { EditableMode } from '@/lib/template-editor/editor-state';
import { prepareMonaco } from '@/lib/template-editor/monaco';
import { useDocumentTheme } from '@/lib/ui/use-document-theme';

prepareMonaco();

/** The Authoring modes written as code. */
export type CodeMode = Exclude<EditableMode, 'visual'>;

const LANGUAGE: Readonly<Record<CodeMode, string>> = { jsx: 'typescript', html: 'html' };

/** Each mode's model has a path of its own, by which the browser tests find it. */
const MODEL_PATH: Readonly<Record<CodeMode, string>> = {
  jsx: 'file:///jsx/template.tsx',
  html: 'file:///html/template.html',
};

type TypeScriptDefaults = {
  setCompilerOptions(options: Record<string, unknown>): void;
  setDiagnosticsOptions(options: Record<string, unknown>): void;
};

type TypeScriptApi = {
  typescriptDefaults: TypeScriptDefaults;
  JsxEmit: { ReactJSX: number };
  ScriptTarget: { ES2020: number };
  ModuleKind: { ESNext: number };
};

/**
 * Monaco's own themes with the token colours that miss WCAG AA at the
 * editor's 13 px raised. vs-dark on #1E1E1E: comments (#608B4E, 4.2:1),
 * HTML tag delimiters (#808080, 4.2:1), regular expressions (#B46695,
 * 4.2:1). vs on white: HTML attribute names (#FF0000, 4.0:1) and the
 * doctype (#808080, 3.95:1). The other colours pass already.
 */
const DARK_THEME = 'skynotify-dark';
const LIGHT_THEME = 'skynotify-light';

/**
 * JSX parses as TSX with the automatic runtime, as the render module compiles
 * it. Only syntax errors are marked: the editor has no types for the club's
 * mail components, and the render tells what does not compile.
 */
const configure: BeforeMount = (monaco) => {
  monaco.editor.defineTheme(DARK_THEME, {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '7FB06E' },
      { token: 'delimiter.html', foreground: '9E9E9E' },
      { token: 'delimiter.xml', foreground: '9E9E9E' },
      { token: 'regexp', foreground: 'D08BB5' },
    ],
    colors: {},
  });
  monaco.editor.defineTheme(LIGHT_THEME, {
    base: 'vs',
    inherit: true,
    rules: [
      { token: 'attribute.name', foreground: 'C00000' },
      { token: 'metatag.html', foreground: '6B6B6B' },
      { token: 'metatag.content.html', foreground: 'C00000' },
    ],
    colors: {},
  });
  const withTop = monaco as unknown as { typescript?: TypeScriptApi; languages: { typescript?: TypeScriptApi } };
  const typescript = withTop.typescript?.typescriptDefaults ? withTop.typescript : withTop.languages.typescript;
  if (!typescript?.typescriptDefaults) return;
  typescript.typescriptDefaults.setCompilerOptions({
    jsx: typescript.JsxEmit.ReactJSX,
    target: typescript.ScriptTarget.ES2020,
    module: typescript.ModuleKind.ESNext,
    allowNonTsExtensions: true,
    allowJs: true,
    esModuleInterop: true,
  });
  typescript.typescriptDefaults.setDiagnosticsOptions({ noSemanticValidation: true, noSyntaxValidation: false });
};

/**
 * Sources keep "\n" line endings, as they were written and stored. Monaco
 * takes the platform's default whenever a model's text has no line break to
 * go by, and would hand back "\r\n" text from then on.
 */
const keepLf: OnMount = (editor, monaco) => {
  const lf = () => {
    const model = editor.getModel();
    if (model && model.getEOL() !== '\n') model.setEOL(monaco.editor.EndOfLineSequence.LF);
  };
  lf();
  editor.onDidChangeModel(lf);
  editor.onDidChangeModelContent(lf);
};

export default function CodeEditor({
  mode,
  value,
  onChange,
  label,
}: {
  mode: CodeMode;
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  const theme = useDocumentTheme();
  return (
    <Editor
      path={MODEL_PATH[mode]}
      language={LANGUAGE[mode]}
      value={value}
      onChange={(next) => onChange(next ?? '')}
      theme={theme === 'light' ? LIGHT_THEME : DARK_THEME}
      beforeMount={configure}
      onMount={keepLf}
      loading={<p className="p-4 text-xs text-subtle-foreground">Kod düzenleyici yükleniyor…</p>}
      height="100%"
      options={{
        ariaLabel: label,
        minimap: { enabled: false },
        fontSize: 13,
        tabSize: 2,
        wordWrap: 'on',
        scrollBeyondLastLine: false,
        automaticLayout: true,
        // Turkish text in a mail is not a homoglyph attack.
        unicodeHighlight: { ambiguousCharacters: false, invisibleCharacters: false, nonBasicASCII: false },
        renderControlCharacters: false,
      }}
    />
  );
}
