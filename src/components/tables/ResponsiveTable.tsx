'use client';

import { Fragment, type ComponentProps, type ReactNode } from 'react';
import { DataTable } from './DataTable';

/**
 * A list a phone can read without scrolling sideways: stacked rows below the
 * `md` breakpoint (`renderItem` returns each one's `<li>`), the table from it
 * up. Both say `emptyText` when there are no rows. With `fill` the table takes
 * the height left in a flex column and scrolls inside it (DataTable).
 */
export function ResponsiveTable<T extends { id: string }>({
  rows,
  columns,
  emptyText,
  renderItem,
  fill = false,
  label,
}: {
  rows: T[];
  columns: ComponentProps<typeof DataTable<T>>['columns'];
  emptyText: string;
  renderItem: (row: T) => ReactNode;
  fill?: boolean;
  /** The filled table's name (DataTable `label`). */
  label?: string;
}) {
  return (
    <>
      {rows.length > 0 ? (
        <ul className="divide-y divide-border-subtle rounded-lg border border-border-subtle md:hidden">
          {rows.map((row) => (
            <Fragment key={row.id}>{renderItem(row)}</Fragment>
          ))}
        </ul>
      ) : (
        <p className="rounded-lg border border-border-subtle px-4 py-6 text-center text-sm text-subtle-foreground md:hidden">
          {emptyText}
        </p>
      )}
      <div className={fill ? 'hidden md:flex md:min-h-48 md:flex-1 md:flex-col' : 'hidden md:block'}>
        <DataTable<T> data={rows} columns={columns} emptyText={emptyText} fill={fill} label={label} />
      </div>
    </>
  );
}
