import { useModuleTitle, type PanelModuleApp } from '@skylab-kulubu/panel-modul';
import { ControlSizeProvider, ErrorScenePage, SkylcnProvider, TooltipProvider } from '@skylab-kulubu/skylcn-ui';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { PermissionGate } from '@/components/layout/PermissionGate';
import { RecordTitleProvider, useRecordTitleFor } from '@/components/layout/RecordTitle';
import { ModuleConsole } from './console';
import { pageAt } from './pages';
import './styles.css';

/** What src/app/providers.tsx and ConsoleShell put around a page of SkyNotify's own site. */
const App: PanelModuleApp = ({ path }) => (
  // Where the module's styles reach (scripts/own-styles.ts). As high as the place the panel gives it: a list
  // that fills the page (AppShellFill) scrolls inside it
  <div data-panel-modul="notify" style={{ height: '100%' }}>
    {/* `linkComponent`: skylcn-ui's own links must know the module's prefix; the panel's link does not */}
    <SkylcnProvider locale="tr" linkComponent={Link}>
      <TooltipProvider>
        {/* skylcn-ui's own size, which the screens are laid out in; the panel's pages have it larger */}
        <ControlSizeProvider size="md">
          <ModuleConsole>
            <RecordTitleProvider>
              <Page path={path} />
            </RecordTitleProvider>
          </ModuleConsole>
        </ControlSizeProvider>
      </TooltipProvider>
    </SkylcnProvider>
  </div>
);
export default App;

function Page({ path }: { path: string[] }) {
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
