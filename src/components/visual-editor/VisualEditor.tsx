'use client';

/**
 * The Visual editor: a Mail body put together from blocks — headings,
 * paragraphs with bold, italic and links, buttons, images, rules, variables
 * and sections that show only when a variable is (or is not) set — by
 * someone who writes no code. Built on tiptap, as Skyforms' editor is
 * (ADR-0046), with blocks of our own.
 *
 * It edits a Visual source: the document's JSON text
 * (src/lib/mail-render/visual-document.ts), which the render module turns into
 * mail. It knows nothing of Mail templates, drafts or where the document
 * goes. `allow` narrows what the document may use — the send form's free
 * announcement (ticket 16) may use only what the server's allow-list keeps —
 * and the editor then offers nothing else; `wording` says things in the words
 * of where it is mounted.
 *
 * What it hands back may not pass the model yet — an image address half
 * typed — and the render says so. A document from outside that the model
 * does not read is not opened at all: opening it would drop what the editor
 * cannot show.
 */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { NodeSelection, TextSelection } from '@tiptap/pm/state';
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react';
import {
  Bold,
  Braces,
  GitBranch,
  Heading2,
  Heading3,
  Image as ImageIcon,
  Italic,
  List,
  ListOrdered,
  Link2,
  Minus,
  MousePointerClick,
  Pilcrow,
  Quote,
  Redo2,
  Undo2,
  UserRound,
  type LucideIcon,
} from 'lucide-react';
import { FormField } from '@/components/common/FormField';
import {
  DEFAULT_REASON,
  REASON_MAX_LENGTH,
  TEMPLATE_BODY_ALLOWANCE,
  buildVisual,
  isVariableName,
  linkAddressProblem,
  parseVisualSource,
  reasonProblem,
  visualDocumentVariables,
  type VisualAllowance,
} from '@/lib/mail-render/visual-document';
import { RECIPIENT_NAME } from '@/lib/mail-render/recipient-name';
import { createEchoes } from './echoes';
import { visualEditorExtensions } from './extensions';
import { RECIPIENT_NAME_LABEL, RecipientNamePanel } from './RecipientNamePanel';
import { fromEditorContent, toEditorContent } from './tiptap-document';
import {
  GENERIC_WORDING,
  VariableInsertPanel,
  VisualEditorContext,
  type VisualEditorShared,
  type VisualEditorWording,
} from './VariableField';
import { pageNonce } from '@/lib/page-nonce';
import type { VariableLabel } from '@/lib/variable-labels';
import { Button, Notice } from '@skylab-kulubu/skylcn-ui';

export type { VisualEditorWording } from './VariableField';

type Panel = 'link' | 'variable' | 'recipientName' | null;

/**
 * The document in the editor as source text, and the variables it uses —
 * also while something in it does not pass the model yet, such as a section
 * whose variable is still to be chosen. `reason` is the reason field as
 * typed; left empty, the document has none.
 */
function sourceOf(editor: Editor, reason: string) {
  const typed = reason.trim();
  const document = buildVisual.document(fromEditorContent(editor.getJSON()).blocks, typed === '' ? undefined : typed);
  return { text: JSON.stringify(document), variables: visualDocumentVariables(document).filter(isVariableName) };
}

type Tool = {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  /** A toggle's state (aria-pressed), or a choice's (aria-checked) inside a single-choice group. */
  pressed?: boolean;
  disabled?: boolean;
  /** Shown beside the icon where there is room. */
  text?: string;
};

/**
 * A toolbar button: one tab stop for the whole toolbar, arrow keys between
 * its buttons (roving tabindex). A button that cannot act now stays
 * focusable and says so (aria-disabled), so moving through the toolbar never
 * skips one.
 */
function ToolButton({
  tool: { icon: Icon, label, onClick, pressed, disabled, text },
  role,
  tabbable,
  register,
}: {
  tool: Tool;
  role?: 'radio';
  tabbable: boolean;
  register: (element: HTMLButtonElement | null) => void;
}) {
  return (
    <button
      ref={register}
      type="button"
      role={role}
      tabIndex={tabbable ? 0 : -1}
      // Keep the editor's selection: the button acts on it.
      onMouseDown={(event) => event.preventDefault()}
      onClick={disabled ? undefined : onClick}
      title={label}
      aria-label={label}
      aria-pressed={role ? undefined : pressed}
      aria-checked={role ? Boolean(pressed) : undefined}
      aria-disabled={disabled || undefined}
      className={`focus-visible:ring-ring inline-flex h-8 min-w-8 shrink-0 items-center justify-center gap-1.5 rounded-md px-2 text-xs transition-colors focus-visible:ring-2 outline-hidden aria-disabled:cursor-not-allowed aria-disabled:opacity-30 ${
        pressed ? 'bg-accent-strong text-foreground' : 'text-muted-foreground hover:bg-accent hover:text-secondary-foreground'
      }`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
      {text ? <span className="hidden sm:inline">{text}</span> : null}
    </button>
  );
}

const Separator = () => <span aria-hidden className="mx-0.5 h-5 w-px shrink-0 bg-accent-strong" />;

/** What the link panel's switch says: SkyNotify does not count the link's clicks, and sends it as it is. */
export const NO_TRACK_LABEL = 'Bu bağlantıyı sayma';

function LinkPanel({ editor, onClose, noTrack }: { editor: Editor; onClose: () => void; noTrack: boolean }) {
  const current = (editor.getAttributes('link').href as string | undefined) ?? '';
  const [href, setHref] = useState(current || 'https://');
  const [notrack, setNotrack] = useState(editor.getAttributes('link').notrack === true);
  const problem = linkAddressProblem(href);
  const nothingSelected = editor.state.selection.empty && !editor.isActive('link');
  return (
    <form
      className="space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (problem || nothingSelected) return;
        // The link's text is left behind, not selected: what is typed next follows it, and does not replace it.
        editor
          .chain()
          .focus()
          .extendMarkRange('link')
          .setLink(noTrack ? ({ href, notrack } as { href: string }) : { href })
          .command(({ tr }) => {
            tr.setSelection(TextSelection.create(tr.doc, tr.selection.to));
            return true;
          })
          .run();
        onClose();
      }}
    >
      <FormField
        label="Bağlantı adresi"
        value={href}
        onChange={(event) => setHref(event.target.value.trim())}
        type="url"
        inputMode="url"
        autoComplete="off"
        autoFocus
        error={problem ? `${problem}.` : null}
      />
      {nothingSelected ? <p className="text-xs text-warning">Önce bağlantı yapılacak metni seç.</p> : null}
      {noTrack ? (
        <label className="flex w-fit cursor-pointer items-center gap-2 text-sm text-foreground">
          <input
            type="checkbox"
            checked={notrack}
            onChange={(event) => setNotrack(event.target.checked)}
            className="accent-skylab-500 h-4 w-4 shrink-0 cursor-pointer"
          />
          {NO_TRACK_LABEL}
        </label>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" disabled={problem !== null || nothingSelected}>
          Bağlantıyı uygula
        </Button>
        {current ? (
          <Button
            variant="destructive"
            onClick={() => {
              editor.chain().focus().extendMarkRange('link').unsetLink().run();
              onClose();
            }}
          >
            Bağlantıyı kaldır
          </Button>
        ) : null}
        <Button variant="outline" onClick={onClose}>
          Vazgeç
        </Button>
      </div>
    </form>
  );
}

function Toolbar({
  editor,
  allow,
  panel,
  setPanel,
}: {
  editor: Editor;
  allow: VisualAllowance;
  panel: Panel;
  setPanel: (panel: Panel) => void;
}) {
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      heading: allow.subheadings ? current.isActive('heading', { level: 2 }) : current.isActive('heading'),
      subheading: allow.subheadings && current.isActive('heading', { level: 3 }),
      quote: current.isActive('blockquote'),
      bulletList: current.isActive('bulletList'),
      orderedList: current.isActive('orderedList'),
      paragraph: current.isActive('paragraph'),
      bold: current.isActive('bold'),
      italic: current.isActive('italic'),
      link: current.isActive('link'),
      canBold: current.can().toggleBold?.() ?? false,
      canItalic: current.can().toggleItalic?.() ?? false,
      canUndo: current.can().undo(),
      canRedo: current.can().redo(),
    }),
  });
  const chain = () => editor.chain().focus();
  // A new block goes after a selected block, never in its place.
  const insert = (content: Record<string, unknown>) => {
    const { selection } = editor.state;
    return selection instanceof NodeSelection
      ? chain().insertContentAt(selection.to, content).run()
      : chain().insertContent(content).run();
  };
  const blocks = new Set(allow.blocks);
  const marks = new Set(allow.marks);

  const kinds: Tool[] = blocks.has('heading')
    ? [
        { icon: Pilcrow, label: 'Paragraf', pressed: state.paragraph, onClick: () => chain().setNode('paragraph').run() },
        {
          icon: Heading2,
          label: 'Başlık',
          pressed: state.heading,
          onClick: () => chain().setNode('heading', allow.subheadings ? { level: 2 } : {}).run(),
        },
        ...(allow.subheadings
          ? [{ icon: Heading3, label: 'Alt başlık', pressed: state.subheading, onClick: () => chain().setNode('heading', { level: 3 }).run() }]
          : []),
      ]
    : [];
  const styles: Tool[] = [
    ...(marks.has('bold')
      ? [{ icon: Bold, label: 'Kalın', pressed: state.bold, disabled: !state.canBold, onClick: () => chain().toggleBold().run() }]
      : []),
    ...(marks.has('italic')
      ? [{ icon: Italic, label: 'İtalik', pressed: state.italic, disabled: !state.canItalic, onClick: () => chain().toggleItalic().run() }]
      : []),
    ...(marks.has('link')
      ? [
          {
            icon: Link2,
            label: 'Bağlantı',
            pressed: state.link || panel === 'link',
            disabled: state.heading,
            onClick: () => setPanel(panel === 'link' ? null : 'link'),
          },
        ]
      : []),
  ];
  const lists: Tool[] = blocks.has('list')
    ? [
        { icon: List, label: 'Madde listesi', pressed: state.bulletList, onClick: () => chain().toggleBulletList().run() },
        { icon: ListOrdered, label: 'Numaralı liste', pressed: state.orderedList, onClick: () => chain().toggleOrderedList().run() },
      ]
    : [];
  const quotes: Tool[] = blocks.has('quote')
    ? [{ icon: Quote, label: 'Alıntı', pressed: state.quote, onClick: () => chain().toggleWrap('blockquote').run() }]
    : [];
  const inserts: Tool[] = [
    // A body with no other variable may still print the recipient's name (a free announcement).
    ...(!allow.variables && allow.recipientName
      ? [
          {
            icon: UserRound,
            label: 'Alıcının adını ekle',
            text: RECIPIENT_NAME_LABEL,
            pressed: panel === 'recipientName',
            onClick: () => setPanel(panel === 'recipientName' ? null : 'recipientName'),
          },
        ]
      : []),
    ...(allow.variables
      ? [
          {
            icon: Braces,
            label: 'Değişken ekle',
            text: 'Değişken',
            pressed: panel === 'variable',
            onClick: () => setPanel(panel === 'variable' ? null : 'variable'),
          },
        ]
      : []),
    ...(blocks.has('button')
      ? [
          {
            icon: MousePointerClick,
            label: 'Buton ekle',
            text: 'Buton',
            onClick: () =>
              insert({ type: 'button', attrs: { label: 'Devam et', linkKind: 'url', url: 'https://yildizskylab.com', variable: '' } }),
          },
        ]
      : []),
    ...(blocks.has('image')
      ? [{ icon: ImageIcon, label: 'Görsel ekle', text: 'Görsel', onClick: () => insert({ type: 'image', attrs: { src: '', alt: '', width: null } }) }]
      : []),
    ...(blocks.has('divider')
      ? [{ icon: Minus, label: 'Ayraç ekle', text: 'Ayraç', onClick: () => insert({ type: 'divider' }) }]
      : []),
    ...(blocks.has('conditional') && allow.variables
      ? [
          {
            icon: GitBranch,
            label: 'Koşullu bölüm ekle',
            text: 'Koşullu bölüm',
            onClick: () => {
              // The blocks under the cursor go into the section; where they cannot, a new one starts.
              if (!chain().wrapIn('conditional', { variable: '', when: 'set' }).run()) {
                insert({ type: 'conditional', attrs: { variable: '', when: 'set' }, content: [{ type: 'paragraph' }] });
              }
            },
          },
        ]
      : []),
  ];
  const history: Tool[] = [
    { icon: Undo2, label: 'Geri al', disabled: !state.canUndo, onClick: () => chain().undo().run() },
    { icon: Redo2, label: 'İleri al', disabled: !state.canRedo, onClick: () => chain().redo().run() },
  ];

  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const [tabStop, setTabStop] = useState(0);
  const groups = [kinds, styles, [...lists, ...quotes], inserts, history].filter((group) => group.length > 0);
  const count = groups.reduce((total, group) => total + group.length, 0);
  let index = 0;
  const button = (tool: Tool, role?: 'radio') => {
    const at = index++;
    return (
      <ToolButton
        key={tool.label}
        tool={tool}
        role={role}
        tabbable={at === Math.min(tabStop, count - 1)}
        register={(element) => {
          buttons.current[at] = element;
        }}
      />
    );
  };
  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    const at = buttons.current.findIndex((element) => element === document.activeElement);
    if (at === -1) return;
    const to =
      event.key === 'ArrowRight' ? (at + 1) % count
      : event.key === 'ArrowLeft' ? (at - 1 + count) % count
      : event.key === 'Home' ? 0
      : event.key === 'End' ? count - 1
      : null;
    if (to === null) return;
    event.preventDefault();
    setTabStop(to);
    buttons.current[to]?.focus();
  };

  return (
    <div
      role="toolbar"
      aria-label="Görsel düzenleyici araçları"
      onKeyDown={move}
      onFocus={(event) => {
        const at = buttons.current.findIndex((element) => element !== null && element === (event.target as Node));
        if (at !== -1) setTabStop(at);
      }}
      className="flex flex-wrap items-center gap-0.5 rounded-t-lg border-b border-border bg-card p-1"
    >
      {groups.map((group, position) => (
        <div key={position} className="contents">
          {position > 0 ? <Separator /> : null}
          {group === kinds ? (
            <div role="radiogroup" aria-label="Blok türü" className="flex items-center gap-0.5">
              {group.map((tool) => button(tool, 'radio'))}
            </div>
          ) : (
            group.map((tool) => button(tool))
          )}
        </div>
      ))}
    </div>
  );
}

/**
 * Why the reader got the mail: the first line of the mail's footer (ticket 31). Empty,
 * the footer says the neutral sentence, which the field shows as its
 * placeholder.
 */
function ReasonField({ value, onChange, editable }: { value: string; onChange: (value: string) => void; editable: boolean }) {
  const typed = value.trim();
  const problem = typed === '' ? null : reasonProblem(typed);
  return (
    <div className="border-t border-border p-3">
      <FormField
        label="Bu e-postayı neden alıyor?"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={DEFAULT_REASON}
        maxLength={REASON_MAX_LENGTH}
        autoComplete="off"
        readOnly={!editable}
        hint={typed === '' ? `Boş kalırsa postanın en altında “${DEFAULT_REASON}” yazar.` : 'Postanın en altında yazar.'}
        error={problem ? `${problem[0].toLocaleUpperCase('tr')}${problem.slice(1)}.` : null}
      />
    </div>
  );
}

/** The mail's look in the editor, readable in both panel themes; the mail's own look is the preview's. */
const CONTENT_CLASS = [
  'min-h-[320px] px-4 py-3 text-sm leading-relaxed text-secondary-foreground outline-hidden',
  '[&_h2]:mt-4 [&_h2]:mb-2 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-foreground [&_h2:first-child]:mt-1',
  '[&_p]:my-2',
  '[&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-6 [&_li_p]:my-0.5',
  '[&_h3]:mt-3 [&_h3]:mb-1.5 [&_h3]:text-base [&_h3]:font-semibold [&_h3]:text-foreground',
  '[&_blockquote]:my-2 [&_blockquote]:border-l-2 [&_blockquote]:border-border-strong [&_blockquote]:pl-3 [&_blockquote]:text-secondary-foreground',
  '[&_a]:text-skylab-300 [&_a]:underline [&_a]:underline-offset-2',
  '[&_strong]:font-semibold [&_strong]:text-foreground',
  '[&_hr]:my-4 [&_hr]:border-border-strong [&_hr.ProseMirror-selectednode]:border-skylab-400',
  '[&_.is-editor-empty:first-child]:before:pointer-events-none [&_.is-editor-empty:first-child]:before:float-left [&_.is-editor-empty:first-child]:before:h-0 [&_.is-editor-empty:first-child]:before:text-subtle-foreground [&_.is-editor-empty:first-child]:before:content-[attr(data-placeholder)]',
].join(' ');

export function VisualEditor({
  value,
  onChange,
  variables = [],
  labels,
  label,
  editable = true,
  allow = TEMPLATE_BODY_ALLOWANCE,
  wording,
  footer,
  describedBy,
  invalid = false,
}: {
  /** A Visual source: the document's JSON text. A new one from outside replaces what is in the editor. */
  value: string;
  /** The document as the editor holds it, as JSON text. */
  onChange: (value: string) => void;
  /** Variables to offer, beside the ones the document already uses. */
  variables?: readonly string[];
  /** The template's variable labels: a variable shows as its label (variable-labels.ts). */
  labels?: readonly VariableLabel[] | null;
  /** The editor's accessible name. */
  label: string;
  editable?: boolean;
  /** What the document may use; the editor offers nothing else. Fixed for the editor's life. */
  allow?: VisualAllowance;
  /** What it says, in the words of where it is mounted. */
  wording?: Partial<VisualEditorWording>;
  /** Shown under the editing area. */
  footer?: ReactNode;
  /** The id of what describes the text area — its error, say — for a screen reader. */
  describedBy?: string;
  /** What is written does not pass where the editor is mounted (aria-invalid). */
  invalid?: boolean;
}) {
  // Which values coming back are the editor's own (echoes.ts); only another one replaces the content.
  const [echoes] = useState(() => createEchoes(value));
  const handedOut = useRef(value);
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const words = useMemo(() => ({ ...GENERIC_WORDING, ...wording }), [wording]);
  const [opened] = useState(() => parseVisualSource(value, allow));
  const [extensions] = useState(() => visualEditorExtensions(allow, words.placeholder));
  const [problems, setProblems] = useState<string[] | null>(opened.ok ? null : opened.problems);
  const [used, setUsed] = useState<string[]>(opened.ok ? visualDocumentVariables(opened.document) : []);
  // The reason as typed; the document carries it trimmed (sourceOf).
  const [reason, setReason] = useState(() => (opened.ok ? (opened.document.reason ?? '') : ''));
  const reasonRef = useRef(reason);
  const [panel, setPanel] = useState<Panel>(null);

  const attributes = useMemo(
    () => ({
      class: CONTENT_CLASS,
      role: 'textbox',
      'aria-multiline': 'true',
      'aria-label': label,
      ...(describedBy ? { 'aria-describedby': describedBy } : {}),
      ...(invalid ? { 'aria-invalid': 'true' } : {}),
    }),
    [label, describedBy, invalid],
  );

  const [injectNonce] = useState(pageNonce);
  const editor = useEditor({
    immediatelyRender: false,
    injectNonce,
    extensions,
    content: opened.ok ? toEditorContent(opened.document) : undefined,
    editable,
    editorProps: { attributes },
    onUpdate: ({ editor: current }) => handOut(current),
  });

  function handOut(current: Editor) {
    const { text, variables: inDocument } = sourceOf(current, reasonRef.current);
    setUsed(inDocument);
    if (text === handedOut.current) return;
    handedOut.current = text;
    echoes.handedOut(text);
    onChangeRef.current(text);
  }

  const changeReason = (typed: string) => {
    reasonRef.current = typed;
    setReason(typed);
    if (editor) handOut(editor);
  };

  useEffect(() => {
    editor?.setEditable(editable);
  }, [editor, editable]);

  useEffect(() => {
    editor?.setOptions({ editorProps: { attributes } });
  }, [editor, attributes]);

  // A value from outside — a change set back, a reload — replaces the content.
  useEffect(() => {
    if (!editor || !echoes.isOutside(value)) return;
    handedOut.current = value;
    const read = parseVisualSource(value, allow);
    setProblems(read.ok ? null : read.problems);
    if (read.ok) {
      editor.commands.setContent(toEditorContent(read.document), { emitUpdate: false });
      setUsed(visualDocumentVariables(read.document));
      reasonRef.current = read.document.reason ?? '';
      setReason(reasonRef.current);
    }
  }, [editor, value, allow, echoes]);

  const offered = useMemo(
    () => (allow.variables ? [...new Set([...variables, ...used])].sort() : []),
    [allow.variables, variables, used],
  );
  const shared: VisualEditorShared = useMemo(
    () => ({ variables: offered, labels: labels ?? null, allow, wording: words }),
    [offered, labels, allow, words],
  );

  if (problems) {
    return (
      <Notice tone="danger">
        <p className="font-medium">Bu Visual belge açılmadı: burada kullanılamayan bir şey içeriyor ve açmak onu düşürürdü.</p>
        <ul className="mt-2 list-disc space-y-1 pl-4 font-mono text-xs">
          {problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      </Notice>
    );
  }

  return (
    <VisualEditorContext.Provider value={shared}>
      <div className="focus-within:border-skylab-400/40 rounded-lg border border-border">
        {editor && editable ? <Toolbar editor={editor} allow={allow} panel={panel} setPanel={setPanel} /> : null}
        {editor && panel ? (
          <div className="border-b border-border bg-card p-3">
            {panel === 'link' ? (
              <LinkPanel editor={editor} onClose={() => setPanel(null)} noTrack={allow.noTrackLinks === true} />
            ) : panel === 'recipientName' ? (
              <RecipientNamePanel
                onInsert={(fallback) => {
                  editor.chain().focus().insertContent({ type: 'variable', attrs: { name: RECIPIENT_NAME, fallback } }).run();
                  setPanel(null);
                }}
                onClose={() => setPanel(null)}
              />
            ) : (
              <VariableInsertPanel
                onInsert={(name) => {
                  editor.chain().focus().insertContent({ type: 'variable', attrs: { name } }).run();
                  setPanel(null);
                }}
                onClose={() => setPanel(null)}
              />
            )}
          </div>
        ) : null}
        {editor ? (
          <EditorContent editor={editor} />
        ) : (
          <p className="px-4 py-3 text-xs text-subtle-foreground">Görsel düzenleyici yükleniyor…</p>
        )}
        {allow.reason ? <ReasonField value={reason} onChange={changeReason} editable={editable} /> : null}
        {footer}
      </div>
    </VisualEditorContext.Provider>
  );
}

export default VisualEditor;
