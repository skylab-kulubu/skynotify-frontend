'use client';

import { useEffect, useRef, useState } from 'react';
import { PasteField, PeopleEditor, personEntry, type PersonEntry } from '@/components/sends/compose/PeopleEditor';
import { apiErrorMessage } from '@/lib/api/errors';
import { useApi } from '@/lib/api/react';
import { addPeople, addedText, addressKey, addressesOf, fetchListAddresses, newPeople, onceEach } from '@/lib/mailing-list-people';
import { parsePeople, peopleProblems, peopleReady } from '@/lib/send-form/audience';
import { formatCount } from '@/lib/sends';
import { useAskBeforeLosing } from '@/lib/ui/use-unsaved-changes';
import { Button } from '@skylab-kulubu/skylcn-ui';

/**
 * Many people put on a list at once: pasted, then looked over in the send
 * form's rows, then added. Whoever is on the list already is left out and
 * counted. The ones that could not be added stay in the rows with why.
 */
export function AddPeopleForm({
  listId,
  onCancel,
  onBusy,
  onChanged,
  onDone,
}: {
  listId: string;
  onCancel: () => void;
  /** Adding goes on: the dialog stays open. */
  onBusy: (busy: boolean) => void;
  /** Some were added, and the dialog stays for the rest. */
  onChanged: () => Promise<void> | void;
  onDone: (text: string) => Promise<void> | void;
}) {
  const api = useApi();
  const formRef = useRef<HTMLDivElement>(null);
  const [text, setText] = useState('');
  /** Null until the pasted text is read. */
  const [rows, setRows] = useState<PersonEntry[] | null>(null);
  const [onList, setOnList] = useState<ReadonlySet<string>>(new Set());
  const [skipped, setSkipped] = useState(0);
  const [added, setAdded] = useState(0);
  /** Why the API refused an address, by the address: typing another clears it. */
  const [refusals, setRefusals] = useState<ReadonlyMap<string, string>>(new Map());
  const [tried, setTried] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const leaving = useAskBeforeLosing({ text, rows: (rows ?? []).map(({ name, email }) => ({ name, email })) }, { sending: busy !== null });

  // A step starts, and a request ends, on the first field with a problem, however
  // far down the rows it is, or else on the first field. While a request goes on
  // the fields are closed: the focus waits on the form.
  const reading = rows === null;
  const idle = busy === null;
  useEffect(() => {
    const form = formRef.current;
    const field = idle ? (form?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? form?.querySelector<HTMLElement>('textarea, input')) : form;
    field?.focus();
  }, [reading, idle, tried]);

  /** The dialog closes: its fields and buttons stay closed while it does. */
  const done = useRef(false);
  const work = (doing: string | null) => {
    if (!done.current) setBusy(doing);
    onBusy(doing !== null);
  };

  async function read() {
    work('Okunuyor…');
    setError(null);
    try {
      const addresses = await fetchListAddresses(api, listId);
      const fresh = newPeople(onceEach(parsePeople(text)), addresses);
      if (fresh.rows.length === 0 && fresh.skipped > 0) {
        done.current = true;
        await onDone(addedText(0, fresh.skipped));
        return;
      }
      setOnList(addresses);
      setSkipped(fresh.skipped);
      setRows(fresh.rows.length > 0 ? fresh.rows.map((person) => personEntry(person)) : [personEntry()]);
    } catch (reason) {
      setError(apiErrorMessage(reason));
    } finally {
      work(null);
    }
  }

  async function add() {
    if (rows === null || busy !== null) return;
    // A row typed over to someone on the list already is left out too.
    const fresh = newPeople(rows, onList);
    const already = skipped + fresh.skipped;
    const check = peopleProblems(fresh.rows, { forList: true });
    setError(null);
    if (!(check.none && fresh.skipped > 0) && !peopleReady(check)) {
      setTried(tried + 1);
      return;
    }
    const progress = (done: number) => work(`Ekleniyor… ${formatCount(done)} / ${formatCount(check.people.length)}`);
    progress(0);
    try {
      const outcome = await addPeople(api, listId, check.people, progress);
      const total = added + outcome.added.length;
      const remaining = [...outcome.refused.map(({ person }) => person), ...outcome.left];
      if (remaining.length === 0) {
        done.current = true;
        await onDone(addedText(total, already));
        return;
      }
      setAdded(total);
      setSkipped(already);
      setOnList(new Set([...onList, ...addressesOf(outcome.added)]));
      setRows(remaining.map((person) => personEntry(person)));
      setRefusals(new Map(outcome.refused.map(({ person, reason }) => [addressKey(person.email), reason])));
      setError(outcome.stopped);
      setTried(tried + 1);
      if (outcome.added.length > 0) await onChanged();
    } finally {
      work(null);
    }
  }

  const failure = error ? (
    <p role="alert" className="text-sm text-destructive">
      {error}
    </p>
  ) : null;

  if (rows === null) {
    return (
      <div ref={formRef} tabIndex={-1} className="space-y-3 outline-none">
        <fieldset disabled={!idle} className="min-w-0">
          <PasteField value={text} onChange={setText} />
        </fieldset>
        {failure}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={onCancel} disabled={busy !== null}>
            İptal
          </Button>
          <Button variant="primary" onClick={() => void read()} disabled={busy !== null || text.trim() === ''}>
            {busy ?? 'Devam'}
          </Button>
        </div>
        {leaving}
      </div>
    );
  }

  const check = peopleProblems(rows, { forList: true });
  const shown = {
    none: check.none,
    rows: rows.map((row, index) => ({ ...check.rows[index], email: check.rows[index].email ?? refusals.get(addressKey(row.email)) })),
  };
  return (
    <div ref={formRef} tabIndex={-1} className="space-y-4 outline-none">
      {added > 0 || skipped > 0 || failure ? (
        <div className="space-y-1">
          {added > 0 || skipped > 0 ? (
            <p role="status" className="text-sm text-muted-foreground">
              {added > 0 ? addedText(added, skipped) : `${formatCount(skipped)} kişi zaten listede; atlandı.`}
            </p>
          ) : null}
          {failure}
        </div>
      ) : null}
      <fieldset disabled={!idle} className="min-w-0">
        <PeopleEditor rows={rows} onChange={setRows} check={{ shown: tried > 0 ? shown : null, warnings: [] }} onSend={() => void add()} paste={false} />
      </fieldset>
      <p className="text-xs leading-relaxed text-subtle-foreground">Adres başka bir listede de varsa adı orada da güncellenir.</p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" onClick={onCancel} disabled={busy !== null}>
          {added > 0 ? 'Kapat' : 'İptal'}
        </Button>
        <Button variant="primary" onClick={() => void add()} disabled={busy !== null}>
          {busy ?? 'Ekle'}
        </Button>
      </div>
      {leaving}
    </div>
  );
}
