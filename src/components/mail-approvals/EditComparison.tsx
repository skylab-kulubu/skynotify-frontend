'use client';

import { useState } from 'react';
import { MailFrame, SchemeToggle, SubjectPreview } from '@/components/mail-preview/MailPreview';
import type { MailScheme } from '@/components/mail-preview/preview-document';
import { deliveryChanges, type Delivery } from '@/lib/mail-approvals/plan';
import { pinnedSourceNote, valueText, variableChanges, type PinnedSource } from '@/lib/mail-approvals/edit';
import type { VariableField } from '@/lib/send-form/fields';
import { variableLabel } from '@/lib/variable-labels';

type Variables = Readonly<Record<string, unknown>>;

/** A value in a cell: its text, or a dash for none. */
function Value({ value, kind }: { value: unknown; kind: VariableField['kind'] }) {
  const text = valueText(value, kind);
  if (text === null || text === '') return <span className="text-faint-foreground">boş</span>;
  return <span className="block max-h-40 overflow-y-auto break-words whitespace-pre-line text-secondary-foreground">{text}</span>;
}

/**
 * An edit beside what it changed (ticket 20): each variable that differs,
 * before and after, and — where the pinned version can be read — the mail
 * both ways, side by side in the one theme picked above them. Mails are
 * compared as rendered mail, never as markup (ADR-0046); both are filled
 * here from the pinned version, as the send form's preview is, so they
 * differ only by the edit.
 */
export function EditComparison({
  before,
  after,
  fields,
  pinned,
  recipient,
  labels,
  delivery = null,
  stacked = false,
}: {
  before: Variables | null;
  after: Variables | null;
  fields: readonly VariableField[];
  /** The version the request is pinned to, or why it cannot be shown. */
  pinned: PinnedSource;
  /** Whom the mails read as: the one recipient, or the submitter for a list. */
  recipient: Readonly<{ full_name: string; email: string }>;
  labels: readonly [before: string, after: string];
  /** Where it went and goes, and what the inbox says; null when that is not known. */
  delivery?: Readonly<{ before: Delivery; after: Delivery }> | null;
  /** The two mails one under the other: in a half-width column (the request's page from lg up) side by side is too narrow to read. */
  stacked?: boolean;
}) {
  const [scheme, setScheme] = useState<MailScheme>('light');
  const fieldChanges = variableChanges(before, after, fields.map((field) => field.name));
  const moved = delivery ? deliveryChanges(delivery.before, delivery.after) : [];
  const changes: { key: string; label: string; before: unknown; after: unknown; kind: VariableField['kind'] }[] = [
    ...fieldChanges.map((change) => {
      const field = fields.find((candidate) => candidate.name === change.name);
      return { key: change.name, label: field?.label ?? variableLabel(change.name), before: change.before, after: change.after, kind: field?.kind ?? 'text' };
    }),
    ...moved.map((change) => ({ ...change, key: `delivery:${change.key}`, kind: 'text' as const })),
  ];
  // An edit of the channels or the inbox text alone leaves the mail as it was.
  const comparesMail = fieldChanges.length > 0 || moved.length === 0;
  const sample = (values: Variables | null) => ({ ...values, FullName: recipient.full_name, Email: recipient.email });

  return (
    <div className="space-y-4">
      {/* A phone reads each change as a block, before above after; a wider screen as a table. */}
      <ul className="divide-y divide-border-subtle rounded-lg border border-border text-xs sm:hidden" aria-label="Değişen alanlar">
        {changes.length === 0 ? (
          <li className="px-3 py-3 text-subtle-foreground">Hiçbir alan değişmedi.</li>
        ) : (
          changes.map((change) => (
            <li key={change.key} className="space-y-1.5 px-3 py-2.5">
              <p className="font-medium text-secondary-foreground">{change.label}</p>
              <dl className="space-y-1.5">
                <div>
                  <dt className="text-2xs text-subtle-foreground">{labels[0]}</dt>
                  <dd>
                    <Value value={change.before} kind={change.kind} />
                  </dd>
                </div>
                <div>
                  <dt className="text-2xs text-subtle-foreground">{labels[1]}</dt>
                  <dd>
                    <Value value={change.after} kind={change.kind} />
                  </dd>
                </div>
              </dl>
            </li>
          ))
        )}
      </ul>
      <div className="hidden overflow-x-auto rounded-lg border border-border sm:block">
        <table className="w-full table-fixed text-left text-xs">
          <caption className="sr-only">Değişen alanlar</caption>
          <thead className="text-2xs text-subtle-foreground">
            <tr className="border-b border-border">
              <th scope="col" className="w-1/4 px-3 py-2 font-medium">
                Alan
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                {labels[0]}
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                {labels[1]}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-subtle">
            {changes.length === 0 ? (
              <tr>
                <td colSpan={3} className="px-3 py-3 text-subtle-foreground">
                  Hiçbir alan değişmedi.
                </td>
              </tr>
            ) : (
              changes.map((change) => (
                <tr key={change.key} className="align-top">
                  <th scope="row" className="px-3 py-2 font-medium text-secondary-foreground">
                    {change.label}
                  </th>
                  <td className="px-3 py-2">
                    <Value value={change.before} kind={change.kind} />
                  </td>
                  <td className="px-3 py-2">
                    <Value value={change.after} kind={change.kind} />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {!comparesMail ? null : pinned.status === 'ready' ? (
        <>
          <div className="flex justify-end">
            <SchemeToggle value={scheme} onChange={setScheme} />
          </div>
          <div className={stacked ? 'grid gap-4' : 'grid gap-4 md:grid-cols-2'}>
            {([
              [labels[0], before],
              [labels[1], after],
            ] as const).map(([label, values]) => (
              <section key={label} aria-label={label} className="min-w-0 space-y-2">
                <h3 className="text-sm font-medium text-foreground">{label}</h3>
                <SubjectPreview subject={pinned.source.subject} sample={sample(values)} labels={pinned.source.variable_labels} />
                <MailFrame
                  title={label}
                  html={pinned.source.html_content}
                  sample={sample(values)}
                  labels={pinned.source.variable_labels}
                  scheme={scheme}
                  className="h-[50vh] min-h-[320px]"
                />
              </section>
            ))}
          </div>
        </>
      ) : (
        <p className="text-xs text-subtle-foreground" role={pinned.status === 'loading' ? 'status' : undefined}>
          {pinnedSourceNote(pinned)}
        </p>
      )}
    </div>
  );
}
