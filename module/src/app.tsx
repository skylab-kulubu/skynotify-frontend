import { useEffect } from 'react';
import { useModuleTitle, type PanelModuleApp } from '@skylab-kulubu/panel-modul';
import { ErrorScenePage, SkylcnProvider, TooltipProvider } from '@skylab-kulubu/skylcn-ui';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { PermissionGate } from '@/components/layout/PermissionGate';
import { RecordTitleProvider, useRecordTitleFor } from '@/components/layout/RecordTitle';
import { listHref } from '@/lib/mailing-lists';
import { ModuleConsole } from './console';
import { hasPage, pageAt } from './pages';
import './styles.css';

/** What src/app/providers.tsx and ConsoleShell put around a page of SkyNotify's own site. */
const App: PanelModuleApp = ({ path }) => (
  // Where the module's styles reach (scripts/own-styles.ts)
  <div data-panel-modul="notify">
    {/* `linkComponent`: skylcn-ui's own links must know the module's prefix; the panel's link does not */}
    <SkylcnProvider locale="tr" linkComponent={Link}>
      <TooltipProvider>
        <ModuleConsole>
          <RecordTitleProvider>
            <Page path={path} />
          </RecordTitleProvider>
        </ModuleConsole>
      </TooltipProvider>
    </SkylcnProvider>
  </div>
);
export default App;

function Page({ path }: { path: string[] }) {
  if (path.length === 0 && !hasPage('/')) return <Home />;
  const page = pageAt(path);
  if (!page) return <ErrorScenePage kind="notFound" href="/" as="div" />;
  return (
    // A page of its own for each address, as Next.js draws them: nothing typed on one record stays for the next
    <PermissionGate key={path.join('/')}>
      <Title of={page.title} />
      {page.content}
    </PermissionGate>
  );
}

/** Before the page, so that a name the page gives itself (setTabTitle) comes after this one. */
function Title({ of: title }: { of: string }) {
  const heading = useRecordTitleFor(usePathname());
  useModuleTitle(heading ?? title);
  return null;
}

/** Until the module has the home screen, it opens on the lists. */
function Home() {
  const { replace } = useRouter();
  useEffect(() => replace(listHref.index), [replace]);
  return null;
}
