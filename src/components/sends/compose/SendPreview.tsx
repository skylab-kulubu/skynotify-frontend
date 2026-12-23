'use client';

import { useId, useState } from 'react';
import { Badge } from '@skylab-kulubu/skylcn-ui';
import { MailFrame, SchemeToggle, SubjectPreview } from '@/components/mail-preview/MailPreview';
import type { SampleValues } from '@/lib/mail-render/preview';
import type { MailScheme } from '@/components/mail-preview/preview-document';
import type { MailTemplate } from '@/lib/templates';

/**
 * The mail as it goes out: the template's published body and subject — what
 * is sent — filled with this send's values, in either mail theme. The frame
 * is sandboxed with no flags (MailFrame): nothing in a body runs. With no
 * person named it reads as a sample recipient (`sampleName`), labelled as one.
 */
export function SendPreview({ template, sample, sampleName = null }: { template: Pick<MailTemplate, 'subject' | 'html_content' | 'variable_labels'> | null; sample: SampleValues; sampleName?: string | null }) {
  const [scheme, setScheme] = useState<MailScheme>('light');
  // Drawn beside the form and, on a phone, again in the drawer: each heading its own id.
  const heading = useId();
  return (
    <section aria-labelledby={heading} className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={heading} className="text-sm font-medium text-foreground">
          Önizleme
        </h2>
        <SchemeToggle value={scheme} onChange={setScheme} />
      </div>
      {template ? (
        <>
          {sampleName ? (
            <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              {sampleName}
              <Badge tone="neutral" size="xs">
                örnek alıcı
              </Badge>
            </p>
          ) : null}
          <SubjectPreview subject={template.subject} sample={sample} labels={template.variable_labels} />
          <MailFrame
            title="Gönderim önizlemesi"
            html={template.html_content}
            sample={sample}
            labels={template.variable_labels}
            scheme={scheme}
            className="h-[70vh] min-h-[420px]"
          />
        </>
      ) : (
        <MailFrame
          title="Gönderim önizlemesi"
          html={null}
          sample={sample}
          scheme={scheme}
          className="h-40"
          emptyText="Şablon seçince önizleme burada görünür."
        />
      )}
    </section>
  );
}
