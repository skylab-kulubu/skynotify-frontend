/** A status in plain words: no pill, no dot, no green. Only one that is trouble is red; the word itself says which it is. */
export function StatusText({ label, trouble = false }: { label: string; trouble?: boolean }) {
  return <span className={`text-xs whitespace-nowrap ${trouble ? 'text-destructive' : 'text-secondary-foreground'}`}>{label}</span>;
}

/** Between two statuses side by side; a screen reader hears the two as before. */
export function StatusSeparator() {
  return (
    <span className="text-xs text-subtle-foreground" aria-hidden>
      ·
    </span>
  );
}
