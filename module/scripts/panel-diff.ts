// Says when the panel gives other versions than the module is checked against. It never fails: the
// panel moves on its own, and the module's next change takes the new ones over.
import { readFileSync } from 'node:fs';

const PANEL = 'https://raw.githubusercontent.com/skylab-kulubu/core-frontend/main';
const own = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).devDependencies;

async function versions(file: string) {
  const answer = await fetch(`${PANEL}/${file}`, { signal: AbortSignal.timeout(20_000) });
  if (!answer.ok) throw new Error(`${file}: ${answer.status}`);
  return answer.json();
}

try {
  const [panel, contract] = await Promise.all([versions('package.json'), versions('packages/panel-modul/package.json')]);
  const pairs = [
    ...['react', 'react-dom', '@skylab-kulubu/skylcn-ui'].map((name) => [name, own[name], panel.dependencies[name]]),
    ['@skylab-kulubu/panel-modul', /-(\d+\.\d+\.\d+)-[0-9a-f]{7}\.tgz$/.exec(own['@skylab-kulubu/panel-modul'])?.[1], contract.version],
  ];
  for (const [name, here, there] of pairs) {
    console.log(here === there ? `${name}: ${here}` : `::warning::${name}: the module is checked against ${here}, the panel has ${there}`);
  }
} catch (error) {
  console.log(`::warning::the panel's versions could not be read: ${error}`);
}
