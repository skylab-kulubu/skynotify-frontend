'use client';

import { useEffect, useState } from 'react';

/** value, once it has stopped changing for a moment: typing asks the server once, not per key. */
function useSettled<T>(value: T, ms = 400): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), ms);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

/**
 * A list's search box whose search lives in the address (`?q=`), as the send
 * list's does: the box keeps what is typed, and once typing stops `onSearch`
 * moves the address (back to the first page). A search the address changed
 * from outside — the back button, a link — shows in the box.
 */
export function useAddressSearch(q: string, onSearch: (q: string) => void): [string, (typed: string) => void] {
  const [typed, setTyped] = useState(q);
  const settled = useSettled(typed);
  const [addressQ, setAddressQ] = useState(q);
  if (q !== addressQ) {
    setAddressQ(q);
    if (typed.trim() !== q) setTyped(q);
  }
  useEffect(() => {
    if (settled.trim() !== q) onSearch(settled.trim());
    // Only a new settled search moves the address; the view's own changes do not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settled]);
  return [typed, setTyped];
}
