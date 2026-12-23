import './main.css';
import * as React from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import * as ReactDOM from 'react-dom';
import { createRoot } from 'react-dom/client';
import { createInstance } from '@module-federation/runtime';
import * as contract from '@skylab-kulubu/panel-modul';
import type { PanelModuleApp, PanelModuleMenu } from '@skylab-kulubu/panel-modul';
import { PanelTestShell } from '@skylab-kulubu/panel-modul/test';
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

const query = new URLSearchParams(window.location.search);
const root = createRoot(document.getElementById('root')!);
document.documentElement.classList.add('dark');

(import.meta.env.DEV ? sourceModule() : builtModule()).then(
  ({ app, menu }) =>
    root.render(
      <PanelTestShell
        app={app}
        menu={menu}
        prefix="/notify"
        at={query.get('at') ?? '/'}
        api={(ANSWERS[query.get('api') ?? ''] ?? ANSWERS.full)()}
        // What the panel would show in its address bar and in the tab
        onNavigate={(href) => (document.body.dataset.address = href)}
        onTitle={(title) => (document.title = title ?? '')}
      />,
    ),
  (error: unknown) => root.render(<p role="alert">Modül yüklenmedi: {String(error)}</p>),
);
