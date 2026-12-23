'use client';

import { useConsole } from '@/components/layout/ConsoleContext';
import { useApiLoad } from '@/lib/api/react';
import { fetchDrafts } from '@/lib/send-form/drafts';

/** Whether the viewer may keep drafts on this server; false until it has answered, and from one that keeps none. */
export function useDraftsKept(): boolean {
  const allowed = useConsole().access.can['send.draft'];
  const drafts = useApiLoad((api, signal) => (allowed ? fetchDrafts(api, signal) : Promise.resolve(null)), `drafts:${allowed}`);
  // A list that failed to load is still a server with drafts.
  return allowed && (drafts.status === 'error' || (drafts.status === 'success' && drafts.data !== null));
}
