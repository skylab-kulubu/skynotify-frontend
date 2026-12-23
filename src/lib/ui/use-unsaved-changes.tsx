'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { ConfirmDialog } from '@skylab-kulubu/skylcn-ui';
import { useConsole } from '@/components/layout/ConsoleContext';

type Question = Readonly<{ title: string; description?: string; actionLabel: string }>;

/** The admin panel's own words. */
const UNSAVED: Question = { title: 'Kaydedilmemiş değişiklikler silinsin mi?', actionLabel: 'Değişiklikleri sil' };
const SENDING: Question = { title: 'İşlem sürüyor. Sayfadan çıkılsın mı?', description: 'Sonucu bu sayfada görünecek.', actionLabel: 'Çık' };

/**
 * For a form that keeps no draft: asks before what was `typed` goes, or the page while it is
 * `sending`, as useUnsavedChanges does. Only in the admin panel, whose page also goes by itself once
 * the session ends (`leavesByItself`). `sent`: nothing of it is left to lose. `asks`: the question,
 * when what would go is not what was typed. Render what it returns once.
 */
export function useAskBeforeLosing(
  typed: unknown,
  { sending, sent = false, asks = UNSAVED }: { sending: boolean; sent?: boolean; asks?: Question },
): ReactNode {
  const { leavesByItself } = useConsole();
  const now = JSON.stringify(typed);
  const [opened] = useState(now);
  return useUnsavedChanges(leavesByItself && (sending || (!sent && now !== opened)), sending ? SENDING : asks);
}

/**
 * The link a click leaves this page by, in this tab; null for any other click: a new tab, a
 * download, a place on this page, another site (the browser's own question covers that one).
 */
function leavingLink(event: MouseEvent): HTMLAnchorElement | null {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;
  const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
  if (!link || (link.target && link.target !== '_self') || link.hasAttribute('download')) return null;
  const { origin, pathname, search } = window.location;
  if (link.origin !== origin || (link.pathname === pathname && link.search === search)) return null;
  return link;
}

/** Someone agreed to leave: the page's other forms do not ask again. */
const agreed = { current: false };

/**
 * Keeps unsaved work from going unasked while `dirty`: closing or reloading the tab gets the
 * browser's question, and a link to another page asks first. The browser's Back within the panel does
 * not ask: the panel's router tells no one before it goes. Render what it returns once, on every
 * screen the form has.
 */
export function useUnsavedChanges(dirty: boolean, question: Question = UNSAVED): ReactNode {
  useEffect(() => {
    if (!dirty) return;
    agreed.current = false;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!agreed.current) event.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  return <LeavingQuestion dirty={dirty} question={question} />;
}

/**
 * Catches the click on a link before any link sees it, the panel's among them, and asks. Catching and
 * asking are one component on purpose: a screen that does not render the question holds no link back.
 */
function LeavingQuestion({ dirty, question }: { dirty: boolean; question: Question }) {
  const [link, setLink] = useState<HTMLAnchorElement | null>(null);

  useEffect(() => {
    if (!dirty) return;
    const onClick = (event: MouseEvent) => {
      const leaving = agreed.current ? null : leavingLink(event);
      if (!leaving) return;
      event.preventDefault();
      event.stopPropagation();
      setLink(leaving);
    };
    document.addEventListener('click', onClick, true);
    return () => {
      document.removeEventListener('click', onClick, true);
      // Saved or sent meanwhile: nothing is left to ask about
      setLink(null);
    };
  }, [dirty]);

  function leave() {
    if (!link) return;
    agreed.current = true;
    setLink(null);
    // By the link itself: only it knows its router. One in a menu that closed meanwhile is gone
    if (link.isConnected) link.click();
    else window.location.assign(link.href);
  }

  return (
    <ConfirmDialog
      open={link !== null}
      onOpenChange={(open) => {
        if (!open) setLink(null);
      }}
      {...question}
      cancelLabel="Vazgeç"
      destructive
      onAction={leave}
    />
  );
}
