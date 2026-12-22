'use client';

import { useMemo, useRef, type ComponentProps } from 'react';
import { Loader2 } from 'lucide-react';
import { fillSampleValues, type FillOptions, type SampleValues } from '@/lib/mail-render/preview';
import { useConsole } from '@/components/layout/ConsoleContext';
import { previewDocument, type MailScheme, type RemoteContent } from './preview-document';
import { FilterPills } from '@skylab-kulubu/skylcn-ui';

const SCHEMES: ReadonlyArray<{ value: MailScheme; label: string }> = [
  { value: 'light', label: 'Açık tema' },
  { value: 'dark', label: 'Koyu tema' },
];

/** Which theme the mail previews are shown in. */
export function SchemeToggle({ value, onChange }: { value: MailScheme; onChange: (scheme: MailScheme) => void }) {
  return <FilterPills value={value} onValueChange={onChange} options={SCHEMES} aria-label="Önizleme teması" />;
}

/**
 * The mail written into a page that is there for it (module/public/mail-frame.html), whose content
 * policy runs that page's one script and none of the mail's. Written once: `key` makes a new frame
 * for a new mail, and a page a link opened in the frame is sent nothing.
 */
function WrittenFrame({ html, ...frame }: { html: string } & ComponentProps<'iframe'>) {
  const written = useRef(false);
  return (
    <iframe
      {...frame}
      sandbox="allow-scripts"
      onLoad={({ currentTarget }) => {
        if (written.current) return;
        written.current = true;
        // A sandboxed frame has no origin to name
        currentTarget.contentWindow?.postMessage(html, '*');
      }}
    />
  );
}

/**
 * A mail as a recipient sees it. The frame is sandboxed with no flags at all:
 * a body is markup someone wrote, and nothing in it — a script, a form, a
 * link that opens a window — runs or reaches the panel. In the admin panel
 * WrittenFrame keeps the same.
 */
export function MailFrame({
  title,
  html,
  sample,
  scheme,
  className = 'h-[65vh] min-h-[420px]',
  emptyText,
  remote,
  labels,
}: {
  title: string;
  /** Null while there is nothing to show yet. */
  html: string | null;
  /** The values filled in; none for a mail the server already rendered, shown as it is. */
  sample?: SampleValues;
  scheme: MailScheme;
  className?: string;
  /** What to say instead of "preparing" when nothing is coming. */
  emptyText?: string;
  /**
   * A mail that went out: shown under a content policy that keeps it off the
   * network (images, fonts, stylesheets) unless `allowed`, so opening it is
   * never counted as its recipient opening it.
   */
  remote?: RemoteContent;
  /** The template's variable labels: a field with no value shows as «its label». */
  labels?: FillOptions['labels'];
}) {
  const { mailFrameUrl } = useConsole();
  const srcDoc = useMemo(
    () => (html === null ? null : previewDocument(html, { scheme, sample, remote, labels })),
    [html, scheme, sample, remote, labels],
  );
  if (srcDoc === null) {
    return (
      <div
        role="status"
        className={`flex items-center justify-center gap-2 rounded-lg border border-border text-xs text-subtle-foreground ${className}`}
      >
        {emptyText ?? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            Önizleme hazırlanıyor…
          </>
        )}
      </div>
    );
  }
  const frame = {
    title,
    referrerPolicy: 'no-referrer',
    style: { colorScheme: scheme },
    // Literal colours: the light theme redefines "white" as its ink.
    className: `block w-full rounded-lg border border-border ${scheme === 'dark' ? 'bg-[#08070b]' : 'bg-[#ffffff]'} ${className}`,
  } as const;
  return mailFrameUrl ? <WrittenFrame key={srcDoc} {...frame} src={mailFrameUrl} html={srcDoc} /> : <iframe {...frame} sandbox="" srcDoc={srcDoc} />;
}

/** The subject as it reaches an inbox: variables filled, as text. */
export function SubjectPreview({
  subject,
  sample,
  labels,
}: {
  subject: string;
  sample: SampleValues;
  labels?: FillOptions['labels'];
}) {
  const filled = fillSampleValues(subject, sample, { as: 'text', labels });
  return (
    <p className="text-sm break-words text-secondary-foreground">
      <span className="text-2xs mr-2 font-medium tracking-[0.14em] text-subtle-foreground uppercase">Konu</span>
      {filled.trim() === '' ? <span className="text-subtle-foreground">—</span> : filled}
    </p>
  );
}
