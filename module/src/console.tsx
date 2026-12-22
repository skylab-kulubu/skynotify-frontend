import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { usePanelContext } from '@skylab-kulubu/panel-modul';
import { Button, StateCard } from '@skylab-kulubu/skylcn-ui';
import { ConsoleContextProvider, type Console } from '@/components/layout/ConsoleContext';
import type { Access } from '@/lib/access';
import { ApiProvider } from '@/lib/api/react';
import { fetchAccess, panelApi } from './api';

type State = Readonly<{ status: 'loading' } | { status: 'failed' } | { status: 'ready'; access: Access }>;

/**
 * What surrounds SkyNotify's screens in the panel, as SessionConsole does on its own site: the
 * person and the addresses from the panel, what they may do from SkyNotify, and its API behind the
 * panel's server. No page is drawn before the permissions are known.
 */
export function ModuleConsole({ children }: { children: ReactNode }) {
  const ctx = usePanelContext();
  // The panel makes a new context when the theme changes, with the same functions in it
  const { bff, href, productUrl, refreshMenu, setTitle, user } = ctx;
  const api = useMemo(() => panelApi(bff), [bff]);
  const [state, setState] = useState<State>({ status: 'loading' });
  const [round, setRound] = useState(0);

  useEffect(() => {
    let current = true;
    fetchAccess(bff).then(
      (access) => current && setState({ status: 'ready', access }),
      () => current && setState({ status: 'failed' }),
    );
    return () => {
      current = false;
    };
  }, [bff, round]);

  const confirmAccess = useCallback(async () => {
    const access = await fetchAccess(bff, { again: true }).catch(() => null);
    if (!access) return;
    setState((held) => (held.status === 'ready' && JSON.stringify(held.access) === JSON.stringify(access) ? held : { status: 'ready', access }));
    refreshMenu();
  }, [bff, refreshMenu]);

  const access = state.status === 'ready' ? state.access : null;
  const value = useMemo<Console | null>(
    () =>
      access && {
        user: { name: user.name, sub: user.id },
        access,
        confirmAccess,
        // The panel knows no role names, and neither does the person who reads this
        missing: () => null,
        // The panel leaves the page when its session ends, but does not say whether another person
        // has signed in since. Only the Forms handoff asks, which opens SkyNotify's own site: refused here
        isStillSignedIn: async () => {
          throw new Error('the panel does not tell a module whose session it is now');
        },
        // Read when it is asked for: the panel learns the other products' addresses as it opens
        get formsUrl() {
          return productUrl('forms');
        },
        pageAddress: href,
        setTabTitle: setTitle,
      },
    [access, confirmAccess, href, productUrl, setTitle, user],
  );

  if (state.status === 'failed') {
    return (
      <StateCard tone="danger" title="Notify yanıt vermedi" description="Neleri görebildiğin okunamadı.">
        <Button
          variant="outline"
          onClick={() => {
            setState({ status: 'loading' });
            setRound(round + 1);
          }}
        >
          Tekrar dene
        </Button>
      </StateCard>
    );
  }
  if (!value) return <StateCard loading title="Yükleniyor" />;
  return (
    <ConsoleContextProvider value={value}>
      <ApiProvider api={api}>{children}</ApiProvider>
    </ConsoleContextProvider>
  );
}
