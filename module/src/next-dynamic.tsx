import { useEffect, useState, type ComponentType } from 'react';
import { usePanelContext } from '@skylab-kulubu/panel-modul';
import { Button, StateCard } from '@skylab-kulubu/skylcn-ui';

/**
 * `next/dynamic` in the module's build, as far as the screens use it: a part that is loaded when it is
 * first drawn. One that did not come is told to the panel, said in its own place and asked for again
 * there. React's `lazy` would keep the failure until the browser loads the page anew, and take what is
 * written beside it along.
 */
export default function dynamic<Props extends object>(
  load: () => Promise<{ default: ComponentType<Props> }>,
  { loading: Loading }: { ssr?: false; loading?: ComponentType } = {},
): ComponentType<Props> {
  const held: { Part: ComponentType<Props> | null } = { Part: null };
  return function Dynamic(props: Props) {
    const { reportError } = usePanelContext();
    const [state, setState] = useState<'loading' | 'failed' | 'ready'>(held.Part ? 'ready' : 'loading');
    useEffect(() => {
      if (state !== 'loading') return;
      let current = true;
      load().then(
        ({ default: Part }) => {
          held.Part = Part;
          if (current) setState('ready');
        },
        (error) => {
          reportError(error);
          if (current) setState('failed');
        },
      );
      return () => {
        current = false;
      };
    }, [state, reportError]);

    const { Part } = held;
    if (state === 'failed') {
      return (
        <StateCard tone="danger" title="Bu bölüm yüklenemedi" description="Tekrar dene; olmazsa sayfayı yenile.">
          <Button variant="outline" onClick={() => setState('loading')}>
            Tekrar dene
          </Button>
        </StateCard>
      );
    }
    if (state === 'ready' && Part) return <Part {...props} />;
    return Loading ? <Loading /> : null;
  };
}
