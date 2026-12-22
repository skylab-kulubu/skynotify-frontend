import './main.css';
import * as React from 'react';
import { useEffect, useMemo, useState } from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import * as ReactDOM from 'react-dom';
import { createRoot } from 'react-dom/client';
import { createInstance } from '@module-federation/runtime';
import * as contract from '@skylab-kulubu/panel-modul';
import type { PanelContext, PanelModuleApp, PanelModuleMenu } from '@skylab-kulubu/panel-modul';
import { createPanelContext, moduleLocation, PanelModuleProvider, useModuleMenu } from '@skylab-kulubu/panel-modul/shell';
import * as skylcn from '@skylab-kulubu/skylcn-ui';
import { ANSWERS } from './api';

type Module = { app: PanelModuleApp; menu: PanelModuleMenu };

/** Takes the registry line the build wrote and loads the files it names, pinned to its digest, as the panel does. */
async function builtModule(): Promise<Module> {
  const { entry, integrity } = await (await fetch('/modul.json')).json();
  const given = (lib: unknown, version: string, singleton: boolean) => ({
    version,
    lib: () => lib,
    shareConfig: { singleton, requiredVersion: false as const },
  });
  const federation = createInstance({
    name: 'panel',
    remotes: [{ name: 'skynotify', entry, type: 'global' }],
    shared: {
      react: given(React, React.version, true),
      'react/jsx-runtime': given(jsxRuntime, React.version, true),
      'react-dom': given(ReactDOM, React.version, true),
      '@skylab-kulubu/skylcn-ui': given(skylcn, '0.3.0', true),
      '@skylab-kulubu/panel-modul': given(contract, '1.0.0', false),
    },
    plugins: [
      {
        name: 'integrity',
        createScript({ url }) {
          const script = document.createElement('script');
          script.src = url;
          script.integrity = integrity;
          script.crossOrigin = 'anonymous';
          return script;
        },
      },
    ],
  });
  const [app, menu] = await Promise.all([
    federation.loadRemote<{ default: PanelModuleApp }>('skynotify/app'),
    federation.loadRemote<{ default: PanelModuleMenu }>('skynotify/menu'),
  ]);
  return { app: app!.default, menu: menu!.default };
}

async function sourceModule(): Promise<Module> {
  const [app, menu] = await Promise.all([import('../../src/app'), import('../../src/menu')]);
  return { app: app.default, menu: menu.default };
}

/** Who the site's browser tests signed in (tests/e2e/fixtures); their API is asked then, not ANSWERS. */
type SignedIn = { user: { id: string; name: string }; token: string };
const { signedIn } = window as unknown as { signedIn?: SignedIn };

const PREFIX = '/notify';
/** As a person who follows the system has it */
const THEME = window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
const API = '/api/bff/skynotify';
const ORIGIN = window.location.origin;

/** The open page. The address bar has the module's own address, as on SkyNotify's site; the panel's, with the prefix, is on the body. */
function readAddress(): string {
  const { pathname, search } = window.location;
  return `${pathname.startsWith(`${PREFIX}/`) ? pathname.slice(PREFIX.length) : pathname}${search}`;
}

const answers = (ANSWERS[new URLSearchParams(window.location.search).get('api') ?? ''] ?? ANSWERS.full)();

/** The panel's server: puts the person's token on the module's call. */
async function send(url: string, init: RequestInit, headers: Record<string, string>): Promise<Response> {
  const path = url.slice(API.length);
  if (signedIn) return fetch(`/e2e-api${path}`, { ...init, headers: { ...headers, Authorization: `Bearer ${signedIn.token}` } });
  const answer = await answers(path, { ...init, headers });
  if (answer instanceof Response) return answer;
  return answer === undefined ? Response.json({ title: `No answer for ${path}`, status: 404 }, { status: 404 }) : Response.json(answer);
}

function TestPanel({ app: App, menu }: Module) {
  const [address, setAddress] = useState(readAddress);
  const ctx = useMemo(
    () =>
      createPanelContext({
        prefix: PREFIX,
        product: 'skynotify',
        user: signedIn?.user ?? { id: '00000000-0000-4000-8000-00000000000a', name: 'Deneme Kişisi' },
        theme: THEME,
        navigate(href, { replace, scroll }) {
          window.history[replace ? 'replaceState' : 'pushState'](null, '', href.slice(PREFIX.length) || '/');
          setAddress(readAddress());
          // From md up the page scrolls inside the frame
          if (scroll) for (const scroller of [window, document.querySelector('main')]) scroller?.scrollTo(0, 0);
        },
        send,
        setTitle: (title) => (document.title = title ?? ''),
        products: { forms: 'https://forms.e2e.invalid' },
        reportError: (error, info) => console.error('panel module error', error, info),
      }),
    [],
  );
  useEffect(() => {
    const moved = () => setAddress(readAddress());
    window.addEventListener('popstate', moved);
    return () => window.removeEventListener('popstate', moved);
  }, []);
  const location = useMemo(() => {
    const { pathname, search } = new URL(address, ORIGIN);
    return moduleLocation(PREFIX, pathname === '/' ? PREFIX : `${PREFIX}${pathname}`, search);
  }, [address]);
  useEffect(() => {
    document.body.dataset.address = `${PREFIX}${address === '/' ? '' : address}`;
  }, [address]);
  if (!location) return <p role="alert">Modülün dışında bir adres</p>;
  return (
    <PanelModuleProvider ctx={ctx} location={location}>
      {/* The panel's frame and what it gives a page (core-frontend AuthenticatedChrome, ModulePlace): its width, its height and larger controls */}
      <skylcn.SkylcnProvider locale="tr">
        <skylcn.AppShell storageKey={null} sidebar={<Menu menu={menu} ctx={ctx} pathname={`/${location.path.join('/')}`} />}>
          <skylcn.ControlSizeProvider size="lg">
            <div tabIndex={-1} className="outline-hidden md:has-data-[slot=app-shell-fill]:h-full">
              <App path={location.path} ctx={ctx} />
            </div>
          </skylcn.ControlSizeProvider>
        </skylcn.AppShell>
      </skylcn.SkylcnProvider>
    </PanelModuleProvider>
  );
}

function Menu({ menu, ctx, pathname }: { menu: PanelModuleMenu; ctx: PanelContext; pathname: string }) {
  const state = useModuleMenu(menu, ctx);
  // The closest one above the open page, as in the panel
  const open = (state.status === 'ready' ? state.links : [])
    .map(({ path }) => path)
    .filter((path) => (path === '/' ? pathname === path : `${pathname}/`.startsWith(`${path}/`)))
    .sort((a, b) => b.length - a.length)[0];
  return (
    <nav aria-label={menu.section.label} aria-busy={state.status === 'loading'}>
      {state.status === 'failed' ? <button onClick={state.retry}>Yeniden dene</button> : null}
      <ul className="grid gap-4 text-sm">
        {state.status === 'ready' &&
          state.links.map(({ path, label, badge }) => (
            <li key={path}>
              <contract.Link to={path} aria-current={path === open ? 'page' : undefined}>
                {label} {badge}
              </contract.Link>
            </li>
          ))}
      </ul>
    </nav>
  );
}

const root = createRoot(document.getElementById('root')!);
document.documentElement.lang = 'tr';
document.documentElement.dataset.theme = THEME;

(import.meta.env.DEV ? sourceModule() : builtModule()).then(
  (module) => root.render(<TestPanel {...module} />),
  (error: unknown) => root.render(<p role="alert">Modül yüklenmedi: {String(error)}</p>),
);
