'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ConfirmDialog } from '@skylab-kulubu/skylcn-ui';
import { useConsole } from '@/components/layout/ConsoleContext';

/**
 * For a form that keeps no draft: the browser asks before the page goes with what was `typed`, or
 * while it is `sending`. Only where the page goes by itself, as the admin panel's does once the
 * session ends (`leavesByItself`). `sent`: nothing of it is left to lose.
 */
export function useAskBeforeLosing(typed: unknown, { sending, sent = false }: { sending: boolean; sent?: boolean }): void {
  const { leavesByItself } = useConsole();
  const now = JSON.stringify(typed);
  const [opened] = useState(now);
  const held = leavesByItself && (sending || (!sent && now !== opened));
  useEffect(() => {
    if (!held) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [held]);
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

/**
 * Keeps unsaved work from going unasked while `dirty`: closing or reloading the tab gets the
 * browser's question, and a link to another page asks first, with the admin panel's own words. The
 * click is caught before any link sees it, the panel's among them. Render what it returns once.
 */
export function useUnsavedChanges(dirty: boolean): ReactNode {
  const [link, setLink] = useState<HTMLAnchorElement | null>(null);
  const agreed = useRef(false);

  useEffect(() => {
    if (!dirty) return;
    agreed.current = false;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!agreed.current) event.preventDefault();
    };
    const onClick = (event: MouseEvent) => {
      const leaving = agreed.current ? null : leavingLink(event);
      if (!leaving) return;
      event.preventDefault();
      event.stopPropagation();
      setLink(leaving);
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('click', onClick, true);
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
      title="Kaydedilmemiş değişiklikler silinsin mi?"
      actionLabel="Değişiklikleri sil"
      cancelLabel="Vazgeç"
      destructive
      onAction={leave}
    />
  );
}
