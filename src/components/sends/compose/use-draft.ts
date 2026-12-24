'use client';

// The form kept as a draft on the server while it is written: draft-saver.ts
// for React. Nothing is kept until the form is changed and holds something
// its author typed; opening a draft writes nothing.

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useApi } from '@/lib/api/react';
import { DraftSaver, type DraftState } from '@/lib/send-form/draft-saver';
import { worthKeeping, type FormDraft, type StoredDraft } from '@/lib/send-form/drafts';

export type FormDraftState = Readonly<{
  saver: DraftSaver;
  /** Off too while the form is one that is not kept. */
  state: DraftState;
  /** Why the form cannot be kept as it is now; null when it can, or when it is not kept at all. */
  problem: string | null;
  left: readonly string[];
  /** The server has everything that was typed. */
  kept: boolean;
  /** The form starts over with what it holds now: that alone is not a new draft. */
  restart: () => void;
}>;

const NOT_KEPT: DraftState = { status: { kind: 'off' }, kept: false };

/** `typed`: what the sender changes on the form; `draft`: what of it a draft keeps. */
export function useDraft({ enabled, opened, typed, draft }: { enabled: boolean; opened: StoredDraft | null; typed: unknown; draft: FormDraft }): FormDraftState {
  const api = useApi();
  const [saver] = useState(() => new DraftSaver(api, { opened }));
  const state = useSyncExternalStore(saver.subscribe, saver.snapshot, saver.snapshot);
  /** The form as it opened or started over; null until it is drawn so. */
  const start = useRef<string | null>(null);
  const changed = useRef(false);
  const now = JSON.stringify(typed);
  const content = JSON.stringify(draft.content);
  const { problem } = draft;
  const exists = saver.exists;

  useEffect(() => {
    if (start.current === null) start.current = now;
    if (now !== start.current) changed.current = true;
    if (!enabled || !changed.current || problem) return;
    const kept = JSON.parse(content) as FormDraft['content'];
    // One already kept is emptied too.
    saver.change(exists || worthKeeping(kept) ? kept : null);
  }, [saver, exists, enabled, now, content, problem]);

  // Leaving the page, or turning to another tab, does not wait for the pause.
  useEffect(() => {
    if (!enabled) return;
    const onHidden = () => {
      if (document.visibilityState === 'hidden') void saver.flush();
    };
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      document.removeEventListener('visibilitychange', onHidden);
      void saver.flush();
    };
  }, [saver, enabled]);

  const restart = useCallback(() => {
    saver.restart();
    start.current = null;
    changed.current = false;
  }, [saver]);

  const shown = enabled && state.status.kind !== 'off';
  return { saver, state: shown ? state : NOT_KEPT, problem: shown ? problem : null, left: shown ? draft.left : [], kept: enabled && state.kept && !problem && draft.left.length === 0, restart };
}
