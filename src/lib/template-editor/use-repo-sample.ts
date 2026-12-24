'use client';

import { useEffect, useState } from 'react';
import { useConsole } from '@/components/layout/ConsoleContext';
import type { SampleValues } from '@/lib/mail-render/preview';
import { repoSample, type RepoSamples } from './samples';

/**
 * The sample values the repo's file declares for a Template key, loaded only
 * when a page asks — none until then, and none for a template the repo does
 * not have. The values alone (scripts/build-editor-assets.ts): the templates'
 * own files would bring the mail components with them.
 */
export function useRepoSample(key: string | null): SampleValues {
  const { renderSandboxUrl } = useConsole();
  const [loaded, setLoaded] = useState<{ key: string; sample: SampleValues } | null>(null);
  useEffect(() => {
    if (!key) return;
    let live = true;
    void fetch(`${renderSandboxUrl}samples.json`)
      .then((response) => response.json())
      .then(
        (samples: RepoSamples) => {
          if (live) setLoaded({ key, sample: repoSample(samples, key) });
        },
        () => {
          // Without them the preview shows «Name» for every variable.
        },
      );
    return () => {
      live = false;
    };
  }, [key, renderSandboxUrl]);
  return loaded && loaded.key === key ? loaded.sample : {};
}
