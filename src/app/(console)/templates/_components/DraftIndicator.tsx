'use client';

import { useId, useState } from 'react';
import { ChevronDown, PenLine } from 'lucide-react';
import { formatClubTime } from '@/lib/format';
import type { DraftAuthor, DraftsInProgress } from '@/lib/templates';

/** Marks the viewer's own draft. */
function MineMark() {
  return (
    <span className="bg-skylab-500/15 text-skylab-300 text-3xs shrink-0 rounded px-1 py-px font-medium tracking-wider uppercase">
      Sen
    </span>
  );
}

function describe(author: DraftAuthor): string {
  return `${author.name}${author.mine ? ' (sen)' : ''}, ${formatClubTime(author.writtenAt)}`;
}

/**
 * Who has an unpublished draft of the template. One author is named on the
 * row, with when they wrote it. Several are counted ("2 taslak"), and their
 * names and times open on a click or Enter, in the row itself; a pointer also
 * gets them on hover. A phone, where the Durum column is gone, reads the count
 * under the name.
 */
export function DraftIndicator({ drafts }: { drafts: DraftsInProgress }) {
  const [open, setOpen] = useState(false);
  const listId = useId();

  if (drafts.authors.length === 1) {
    const [author] = drafts.authors;
    // One line: "taslak: sen · 23 Eyl 2026 09:23", the full line in the tooltip.
    return (
      <span title={`Yayımlanmamış taslak: ${describe(author)}`} className="flex min-w-0 items-center gap-1.5 text-xs text-warning">
        <PenLine className="h-3 w-3 shrink-0" aria-hidden />
        <span className="truncate">
          taslak: {author.mine ? 'sen' : author.name} · {formatClubTime(author.writtenAt)}
        </span>
      </span>
    );
  }

  return (
    <div className="min-w-0">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((current) => !current)}
        title={`Yayımlanmamış taslaklar:\n${drafts.authors.map(describe).join('\n')}`}
        className="focus-visible:ring-ring inline-flex cursor-pointer items-center gap-1.5 rounded text-xs text-warning hover:underline focus-visible:ring-2 outline-hidden"
      >
        <PenLine className="h-3 w-3 shrink-0" aria-hidden />
        <span>
          {drafts.summary}
          {drafts.mine ? ' · biri senin' : ''}
        </span>
        <ChevronDown className={`h-3 w-3 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
      </button>
      <ul
        id={listId}
        hidden={!open}
        aria-label="Taslağı olanlar"
        className="mt-1.5 space-y-1 border-l border-warning/30 pl-2.5"
      >
        {drafts.authors.map((author) => (
          <li key={author.versionId} className="flex flex-wrap items-center gap-x-1.5 text-xs text-secondary-foreground">
            <span>{author.name}</span>
            {author.mine ? <MineMark /> : null}
            <span className="text-2xs text-subtle-foreground">{formatClubTime(author.writtenAt)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
