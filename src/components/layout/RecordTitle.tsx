'use client';

// The name a record's page shows in its heading, handed to the breadcrumb
// row, so the trail ends in "Kasım bülteni" rather than in the page kind. The
// shell holds it for one address: leaving the page, or another page's
// heading, takes it back.

import { usePathname } from 'next/navigation';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

type Held = Readonly<{ pathname: string; title: string }> | null;

const RecordTitleContext = createContext<{ held: Held; hold: (next: Held | ((current: Held) => Held)) => void } | null>(null);

export function RecordTitleProvider({ children }: { children: ReactNode }) {
  const [held, hold] = useState<Held>(null);
  return <RecordTitleContext.Provider value={{ held, hold }}>{children}</RecordTitleContext.Provider>;
}

/** The heading the page at `pathname` gave, if it gave one. */
export function useRecordTitleFor(pathname: string): string | undefined {
  const held = useContext(RecordTitleContext)?.held;
  return held && held.pathname === pathname ? held.title : undefined;
}

/** Gives the current page's heading to the breadcrumb; outside the shell it does nothing. */
export function useRecordTitle(title: string | undefined): void {
  const pathname = usePathname() || '/';
  const hold = useContext(RecordTitleContext)?.hold;
  useEffect(() => {
    const text = title?.trim();
    if (!hold || !text) return;
    hold({ pathname, title: text });
    return () => hold((current) => (current?.pathname === pathname && current.title === text ? null : current));
  }, [hold, pathname, title]);
}
