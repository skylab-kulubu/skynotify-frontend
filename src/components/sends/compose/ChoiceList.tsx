'use client';

import { useId, useState, type ReactNode } from 'react';
import { FormField } from '@/components/common/FormField';

/**
 * How a choice reads. Its name is the radio's accessible name; its tag and
 * detail are the radio's description, said after the name.
 */
export type Choice = {
  name: string;
  /** Beside the name: Sistem. */
  tag?: ReactNode;
  /** Under the name: what kind of list it is. */
  detail?: ReactNode;
};

/**
 * One of many, picked from a list that can be searched: a Mail template, a
 * mailing list. Native radios in a fieldset, so the arrow keys move between
 * them and a screen reader hears the group; the chosen one stays in view
 * whatever the search. With an error, the radios are marked invalid, so the
 * form can take the sender to the first of them.
 */
export function ChoiceList<T extends { id: string }>({
  legend,
  items,
  value,
  onChange,
  searchLabel,
  searchText,
  choice,
  empty,
  error,
}: {
  legend: string;
  items: readonly T[];
  value: string | null;
  onChange: (id: string) => void;
  searchLabel: string;
  /** What a search matches in an item. */
  searchText: (item: T) => string;
  choice: (item: T) => Choice;
  /** Said when there is nothing to pick at all. */
  empty: string;
  error?: string | null;
}) {
  const name = useId();
  const errorId = useId();
  const [query, setQuery] = useState('');
  const needle = query.trim().toLocaleLowerCase('tr-TR');
  const shown = needle
    ? items.filter((item) => item.id === value || searchText(item).toLocaleLowerCase('tr-TR').includes(needle))
    : items;

  return (
    <fieldset className="min-w-0 space-y-2" aria-describedby={error ? errorId : undefined}>
      <legend className="mb-1.5 text-xs font-medium text-secondary-foreground">{legend}</legend>
      {items.length === 0 ? (
        <p className="rounded-lg border border-border px-3 py-4 text-xs text-subtle-foreground">{empty}</p>
      ) : (
        <>
          {items.length > 6 ? (
            <FormField
              label={searchLabel}
              labelHidden
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={searchLabel}
              autoComplete="off"
            />
          ) : null}
          <div className={`max-h-72 space-y-1 overflow-y-auto rounded-lg border p-1 ${error ? 'border-destructive/50' : 'border-border'}`}>
            {shown.map((item) => (
              <ChoiceRow
                key={item.id}
                group={name}
                value={item.id}
                choice={choice(item)}
                checked={item.id === value}
                onPick={() => onChange(item.id)}
                invalid={Boolean(error)}
              />
            ))}
            {shown.length === 0 ? <p className="px-3 py-3 text-xs text-subtle-foreground">Aramaya uyan yok.</p> : null}
          </div>
        </>
      )}
      {error ? (
        <p id={errorId} className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

/**
 * One radio, the whole row its label. The radio is named by the choice's name
 * alone and described by its tag and detail, so a screen reader says
 * "Sandbox testi, radio" and then the key, not the whole row as one name.
 * The name is an aria-label, not an aria-labelledby: the app's browser pane
 * reads only the former, and without it shows the radio's value, a UUID
 * (ticket 25).
 */
function ChoiceRow({
  group,
  value,
  choice,
  checked,
  onPick,
  invalid,
}: {
  group: string;
  value: string;
  choice: Choice;
  checked: boolean;
  onPick: () => void;
  invalid: boolean;
}) {
  const tagId = useId();
  const detailId = useId();
  const describedBy = [choice.tag ? tagId : null, choice.detail ? detailId : null].filter(Boolean).join(' ') || undefined;
  return (
    <label className="has-[:checked]:border-skylab-400/50 has-[:checked]:bg-skylab-500/10 has-[:focus-visible]:ring-skylab-400/40 flex cursor-pointer items-start gap-3 rounded-md border border-transparent px-3 py-2 hover:bg-accent has-[:focus-visible]:ring-2">
      <input
        type="radio"
        name={group}
        value={value}
        checked={checked}
        onChange={onPick}
        aria-label={choice.name}
        aria-describedby={describedBy}
        aria-invalid={invalid ? true : undefined}
        className="accent-skylab-400 mt-0.5 shrink-0 outline-hidden"
      />
      <span className="block min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-sm break-words text-foreground">{choice.name}</span>
          {choice.tag ? <span id={tagId}>{choice.tag}</span> : null}
        </span>
        {choice.detail ? (
          <span id={detailId} className="text-2xs mt-0.5 block break-all text-subtle-foreground">
            {choice.detail}
          </span>
        ) : null}
      </span>
    </label>
  );
}
