'use client';

// A management list as a real table, drawn like skylcn-ui's DataList (its
// column labels, row padding and hover wash); a wide table scrolls inside its
// own frame, never the page. Kept a <table> so the rows read as one to every
// screen reader and the pages' columns stay content-sized. With `fill` it takes
// the height left in a flex column (AppShellFill) from md up, as Forms' lists
// do: the rows scroll under a header that stays, the page's paging below.

import { SCROLL_BOX } from './scroll-box';

interface DataTableProps<T> {
  data: T[];
  columns: {
    key: keyof T | string;
    header: string;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- column values are whatever the row holds
    render?: (value: any, row: T) => React.ReactNode;
  }[];
  /** Shown when `data` is empty. */
  emptyText?: string;
  /** Takes the height left in a flex column and scrolls its rows inside it, from md up. */
  fill?: boolean;
  /** A filled table's name: its scroll box is a region the keyboard can reach. */
  label?: string;
}

// Sticky, so a filled table keeps its column names; the shadow is the line under them, which a sticky cell's border would not keep.
const HEADER =
  'text-3xs tracking-label text-subtle-foreground bg-background sticky top-0 z-10 px-3 py-2 text-left font-medium uppercase shadow-[inset_0_-1px_0_var(--color-border-subtle)]';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- rows are plain API objects
export function DataTable<T extends Record<string, any>>({ data, columns, emptyText = 'Veri bulunamadı', fill = false, label }: DataTableProps<T>) {
  return (
    <div
      className={`border-border-subtle relative overflow-x-auto rounded-lg border ${fill ? `scrollbar md:flex-1 md:overflow-y-auto ${SCROLL_BOX}` : ''}`}
      {...(fill ? { tabIndex: 0, role: 'region', 'aria-label': label } : {})}
    >
      <table className="min-w-full">
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={String(column.key)} scope="col" className={HEADER}>
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-border-subtle divide-y">
          {data.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="text-subtle-foreground px-3 py-6 text-center text-sm">
                {emptyText}
              </td>
            </tr>
          ) : (
            data.map((row, index) => (
              <tr key={String(row.id ?? index)} className="hover:bg-card transition-colors duration-(--motion-duration-fast)">
                {columns.map((column) => {
                  const value =
                    typeof column.key === 'string'
                      ? column.key.split('.').reduce((obj, key) => obj?.[key], row)
                      : row[column.key];
                  return (
                    <td key={String(column.key)} className="text-secondary-foreground px-3 py-2 text-sm whitespace-nowrap">
                      {column.render ? column.render(value, row) : String(value ?? '')}
                    </td>
                  );
                })}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
