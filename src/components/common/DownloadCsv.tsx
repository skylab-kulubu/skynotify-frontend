'use client';

import { useState } from 'react';
import { Download } from 'lucide-react';
import { Button } from '@skylab-kulubu/skylcn-ui';
import { useApi } from '@/lib/api/react';
import { csvProblem, downloadCsv, type CsvSource } from '@/lib/csv-download';

/**
 * The list on the page as a CSV file, with the filters `source` has; one that has not the page's says
 * by its `label` what comes. It waits while the file comes, and says under itself what went wrong;
 * other filters take that away. A page left meanwhile does not stop the file.
 */
export function DownloadCsv({ source, label = 'CSV indir', disabled }: { source: CsvSource; label?: string; disabled?: boolean }) {
  const api = useApi();
  const asked = JSON.stringify(source);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ asked: string; text: string } | null>(null);

  async function download() {
    setBusy(true);
    setProblem(null);
    try {
      await downloadCsv(api, source);
    } catch (error) {
      setProblem({ asked, text: csvProblem(error) });
    } finally {
      setBusy(false);
    }
  }

  return (
    // Narrow, so that what went wrong goes under the button: a section's header gives its action all the width it asks for.
    <span className="inline-flex max-w-56 flex-wrap items-center gap-x-2 gap-y-1">
      <Button variant="outline" size="xs" pending={busy} disabled={disabled} onClick={() => void download()}>
        <Download aria-hidden />
        {label}
      </Button>
      {problem?.asked === asked ? (
        <span role="alert" className="text-xs text-destructive">
          {problem.text}
        </span>
      ) : null}
    </span>
  );
}
