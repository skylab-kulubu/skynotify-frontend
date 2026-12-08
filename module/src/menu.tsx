import { useState, useSyncExternalStore } from 'react';
import * as React from 'react';
import { SidebarItem, SidebarSection } from '@skylab-kulubu/skylcn-ui';

/**
 * SkyNotify's section of the panel's sidebar, built in SkyNotify's repository and loaded by the
 * panel at runtime (ADR 0108). React and skylcn-ui are the panel's own copies.
 */
export default function NotifyMenu() {
  const [count, setCount] = useState(0);
  // A hook that reads React's own dispatcher: it throws "Invalid hook call" with a second React.
  const online = useSyncExternalStore(
    (notify) => {
      window.addEventListener('online', notify);
      window.addEventListener('offline', notify);
      return () => {
        window.removeEventListener('online', notify);
        window.removeEventListener('offline', notify);
      };
    },
    () => navigator.onLine,
    () => true,
  );
  return (
    <div data-testid="mf-notify-menu" data-online={online ? 'evet' : 'hayir'}>
      <SidebarSection label="Notify (modül)">
        <SidebarItem href="/notify" label="Özet" />
        <SidebarItem href="/notify/gonderimler" label="Gönderimler" />
      </SidebarSection>
      <button
        type="button"
        data-testid="mf-notify-sayac"
        onClick={() => setCount((value) => value + 1)}
        style={{ marginInline: 12, fontSize: 12 }}
      >
        Modül sayacı: {count}
      </button>
    </div>
  );
}

/** The functions this module got for `react`: the panel compares them with its own. */
export const reactOfModule = {
  useState: React.useState,
  version: React.version,
};
