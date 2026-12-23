import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { usePanelContext } from '@skylab-kulubu/panel-modul';
import { Button, StateCard } from '@skylab-kulubu/skylcn-ui';
import { ConsoleContextProvider, type Console } from '@/components/layout/ConsoleContext';
import { useLive } from '@/components/layout/use-live';
import type { Access } from '@/lib/access';
import { onApprovalsChanged } from '@/lib/mail-approvals/changes';
import { ApiProvider } from '@/lib/api/react';
import { fetchAccess, fetchAccessAgain, panelApi, type Known } from './api';

/** Where the build's files are served (rsbuild.config.ts, `assetPrefix`). */
declare const __webpack_public_path__: string;

/** module/public and the render sandbox (scripts/build.ts), beside the module's own files. */
const MAIL_FRAME = `${__webpack_public_path__}mail-frame.html`;
const RENDER_SANDBOX = `${__webpack_public_path__}render-sandbox/`;

type State = Readonly<{ status: 'loading' } | { status: 'failed' } | { status: 'ready'; known: Known }>;

/** Asks what the person may do; no page is drawn before that is known. */
export function ModuleConsole({ children }: { children: ReactNode }) {
  const { bff } = usePanelContext();
  const [state, setState] = useState<State>({ status: 'loading' });
  const [round, setRound] = useState(0);

  useEffect(() => {
    let current = true;
    fetchAccess(bff).then(
      (known) => current && setState({ status: 'ready', known }),
      () => current && setState({ status: 'failed' }),
    );
    return () => {
      current = false;
    };
  }, [bff, round]);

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
  if (state.status === 'loading') return <StateCard loading title="Yükleniyor" />;
  return <KnownConsole known={state.known}>{children}</KnownConsole>;
}

const sameAccess = (a: Access, b: Access) => JSON.stringify(a) === JSON.stringify(b);

/**
 * What surrounds SkyNotify's screens in the panel, as SessionConsole does on its own site: the
 * person and the addresses from the panel, what they may do from SkyNotify, and its API behind the
 * panel's server. A permission given or taken while the page is open shows as on the site
 * (useLive), and in the panel's menu.
 */
function KnownConsole({ known, children }: { known: Known; children: ReactNode }) {
  // The panel makes a new context when the theme changes, with the same functions in it
  const { bff, href, productUrl, refreshMenu, setTitle, user } = usePanelContext();
  const api = useMemo(() => panelApi(bff), [bff]);
  const read = () => fetchAccessAgain(bff);
  // `refresh` is the same question: the panel's server renews the token by itself
  const [access, { confirm }] = useLive({ given: known.access, readAt: known.readAt, same: sameAccess, read, refresh: read, changed: refreshMenu });

  // The menu's badge counts the requests that wait
  useEffect(() => onApprovalsChanged(refreshMenu), [refreshMenu]);

  const value = useMemo<Console>(
    () => ({
      user: { name: user.name, sub: user.id },
      access,
      confirmAccess: confirm,
      // The panel knows no role names, and neither does the person who reads this
      missing: () => null,
      // The panel leaves the page when its session ends, but does not say whether another person
      // has signed in since. Only the Forms handoff asks, which opens SkyNotify's own site: refused here
      isStillSignedIn: async () => {
        throw new Error('the panel does not tell a module whose session it is now');
      },
      // On the first answer its server gives without a session (core-frontend session-ended.ts)
      leavesByItself: true,
      // Read when it is asked for: the panel learns the other products' addresses as it opens
      get formsUrl() {
        return productUrl('forms');
      },
      pageAddress: href,
      mailFrameUrl: MAIL_FRAME,
      renderSandboxUrl: RENDER_SANDBOX,
      setTabTitle: setTitle,
    }),
    [access, confirm, href, productUrl, setTitle, user],
  );

  return (
    <ConsoleContextProvider value={value}>
      <ApiProvider api={api}>{children}</ApiProvider>
    </ConsoleContextProvider>
  );
}
