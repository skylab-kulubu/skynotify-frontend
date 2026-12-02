import Link from 'next/link';
import { StatusDot } from '@skylab-kulubu/skylcn-ui';
import { SKYLCN_TONE, TONE_TEXT, type Tone } from './ToneBadge';

export type Figure = Readonly<{
  key: string;
  label: string;
  value: string;
  /** What the number counts ("posta"), right after it. */
  unit?: string;
  /** A short note after the number, such as what it is made of. */
  hint?: string;
  /** Colours the number; `dot` also puts a state dot before the label. */
  tone?: Tone;
  dot?: boolean;
  /** Makes the number a link, such as to the list it counts. */
  href?: string;
}>;

/**
 * A page's figures on one line, as Forms writes its counts (the list's foot,
 * the form's overview): a small label, the number, a note. Wraps on a phone.
 */
export function FigureLine({ figures, className = '' }: { figures: readonly Figure[]; className?: string }) {
  return (
    <dl className={`flex flex-wrap items-baseline gap-x-5 gap-y-1.5 text-xs ${className}`}>
      {figures.map((figure) => (
        <FigureItem key={figure.key} figure={figure} />
      ))}
    </dl>
  );
}

function FigureItem({ figure }: { figure: Figure }) {
  const tone = figure.tone ?? 'idle';
  const number = (
    <>
      <span className={`text-sm font-semibold tabular-nums ${TONE_TEXT[tone]}`}>{figure.value}</span>
      {figure.unit ? <span className="text-muted-foreground"> {figure.unit}</span> : null}
    </>
  );
  return (
    <div data-slot="figure" className="flex min-w-0 items-baseline gap-1.5">
      <dt className="flex items-center gap-1.5 self-center text-subtle-foreground">
        {figure.dot ? <StatusDot tone={SKYLCN_TONE[tone]} /> : null}
        {figure.label}
      </dt>
      <dd className="flex min-w-0 items-baseline gap-1.5">
        {figure.href ? (
          <Link
            href={figure.href}
            aria-label={`${figure.label}: ${figure.value}${figure.unit ? ` ${figure.unit}` : ''}`}
            className="focus-visible:ring-ring rounded-sm underline decoration-border-strong underline-offset-2 outline-hidden hover:text-foreground focus-visible:ring-2"
          >
            {number}
          </Link>
        ) : (
          <span>{number}</span>
        )}
        {figure.hint ? <span className="text-2xs text-subtle-foreground">{figure.hint}</span> : null}
      </dd>
    </div>
  );
}
