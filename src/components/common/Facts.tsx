// The rewrite's tight label–value list (hub spec skynotify-frontend-rewrite
// §2.4, §12): in a detail page's narrow right column, the label on the left
// and its value on the right. The panel's own part until Kaan says whether
// skylcn's DescriptionList gets an inline layout (spec §12 K2); then this
// file gives way to it.

import type { ReactNode } from 'react';

export type Fact = Readonly<{ label: string; value: ReactNode }>;

/** Label on the left, value on the right: reads tight in a narrow column. Labels are each a fact's key. */
export function Facts({ items, className = '' }: { items: readonly Fact[]; className?: string }) {
  return (
    <dl className={`grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-xs ${className}`}>
      {items.map((item) => (
        <div key={item.label} className="contents">
          <dt className="text-subtle-foreground">{item.label}</dt>
          <dd className="min-w-0 break-words text-secondary-foreground tabular-nums">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
