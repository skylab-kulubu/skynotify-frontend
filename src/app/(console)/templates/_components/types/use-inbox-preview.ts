'use client';

import { useEffect, useState } from 'react';
import { useApi } from '@/lib/api/react';
import { previewInboxText, typeProblem, type FieldProblems, type InboxText, type NotificationTypeDetail } from '@/lib/notification-type-edit';

/** How long the typing rests before the server is asked. */
const PREVIEW_DELAY = 300;

export type InboxPreview = Readonly<{
  /** The text as last rendered; kept while a later one does not render. */
  shown: InboxText | null;
  /** Why the text in hand does not render, by field. */
  fields: FieldProblems;
  /** The preview could not be had at all: nothing about the text. */
  failure: string | null;
}>;

const NOTHING: InboxPreview = { shown: null, fields: {}, failure: null };

/** The inbox text in hand as a person would read it, rendered by the server; nothing while `on` is false. */
export function useInboxPreview(type: NotificationTypeDetail, text: InboxText, on: boolean): InboxPreview {
  const api = useApi();
  const [preview, setPreview] = useState<InboxPreview>(NOTHING);
  const { key, sample } = type;
  const { title, summary, link } = text;

  useEffect(() => {
    if (!on) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      previewInboxText(api, { key, sample }, { title, summary, link }, controller.signal).then(
        (shown) => {
          if (!controller.signal.aborted) setPreview({ shown, fields: {}, failure: null });
        },
        (error: unknown) => {
          if (controller.signal.aborted) return;
          const { fields, message } = typeProblem(error);
          setPreview(({ shown }) => ({ shown, fields, failure: Object.keys(fields).length > 0 ? null : message }));
        },
      );
    }, PREVIEW_DELAY);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [api, key, sample, title, summary, link, on]);

  return on ? preview : NOTHING;
}
