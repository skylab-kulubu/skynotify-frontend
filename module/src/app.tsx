import { useEffect } from 'react';
import type { PanelModuleApp } from '@skylab-kulubu/panel-modul';
import { SkylcnProvider, StateCard } from '@skylab-kulubu/skylcn-ui';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { listHref } from '@/lib/mailing-lists';
import { MailingLists } from './mailing-lists';

/** `linkComponent`: skylcn-ui's own links must know the module's prefix; the panel's link does not. */
const App: PanelModuleApp = ({ path }) => (
  <SkylcnProvider linkComponent={Link}>
    <Page address={`/${path.join('/')}`} />
  </SkylcnProvider>
);
export default App;

function Page({ address }: { address: string }) {
  if (address === '/') return <Home />;
  if (address === listHref.index) return <MailingLists />;
  return <StateCard title="Sayfa bulunamadı" description="Adres değişmiş ya da hatalı olabilir." />;
}

/** The module's only page so far is the lists. */
function Home() {
  const { replace } = useRouter();
  useEffect(() => replace(listHref.index), [replace]);
  return null;
}
