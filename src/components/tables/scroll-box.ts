/**
 * A filled list's scroll box (DataList `fill`, DataTable `fill`): never
 * squeezed below a few rows by what stands above it, and reachable from the
 * keyboard, so Safari, which does not focus a scroll box by itself, can
 * scroll it with the arrow keys too. Give the box `tabIndex={0}` with it.
 */
export const SCROLL_BOX = 'md:min-h-48 outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring';
