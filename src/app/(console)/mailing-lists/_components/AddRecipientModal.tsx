'use client';

import { useState, type FormEvent } from 'react';
import { ClipboardPaste } from 'lucide-react';
import { FormField } from '@/components/common/FormField';
import { PanelDialog } from '@/components/common/PanelDialog';
import { apiErrorMessage } from '@/lib/api/errors';
import { useApi } from '@/lib/api/react';
import {
  addRecipient,
  validateRecipient,
  type Recipient,
  type RecipientInput,
} from '@/lib/mailing-lists';
import { useAskBeforeLosing } from '@/lib/ui/use-unsaved-changes';
import { Button } from '@skylab-kulubu/skylcn-ui';
import { AddPeopleForm } from './AddPeopleForm';

const EMPTY: RecipientInput = { full_name: '', email: '' };

export function AddRecipientModal({
  isOpen,
  listId,
  onClose,
  onAdded,
  onChanged,
}: {
  isOpen: boolean;
  listId: string;
  onClose: () => void;
  /** Done: what to say of it. */
  onAdded: (text: string) => Promise<void> | void;
  /** The list changed and the dialog stays open. */
  onChanged: () => Promise<void> | void;
}) {
  const [bulk, setBulk] = useState(false);
  const [adding, setAdding] = useState(false);
  const close = () => {
    if (adding) return;
    setBulk(false);
    onClose();
  };
  const done = async (text: string) => {
    await onAdded(text);
    setBulk(false);
  };
  return (
    <PanelDialog isOpen={isOpen} onClose={close} title="Alıcı ekle" size={bulk ? 'rows' : 'md'}>
      {/* Mounted only while open, so every opening starts with an empty form. */}
      {!isOpen ? null : bulk ? (
        <AddPeopleForm listId={listId} onCancel={close} onBusy={setAdding} onChanged={onChanged} onDone={done} />
      ) : (
        <AddRecipientForm
          listId={listId}
          onCancel={close}
          onBulk={() => setBulk(true)}
          onAdded={(recipient) => done(`${recipient.full_name} (${recipient.email}) listede.`)}
        />
      )}
    </PanelDialog>
  );
}

function AddRecipientForm({
  listId,
  onCancel,
  onBulk,
  onAdded,
}: {
  listId: string;
  onCancel: () => void;
  onBulk: () => void;
  onAdded: (recipient: Recipient) => Promise<void> | void;
}) {
  const api = useApi();
  const [input, setInput] = useState<RecipientInput>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<keyof RecipientInput, string>>>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const leaving = useAskBeforeLosing(input, { sending: saving });

  async function submit(event: FormEvent) {
    event.preventDefault();
    const found = validateRecipient(input);
    setErrors(found);
    setApiError(null);
    if (Object.keys(found).length > 0) return;
    setSaving(true);
    try {
      await onAdded(await addRecipient(api, listId, input));
    } catch (error) {
      setApiError(apiErrorMessage(error));
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <FormField
        label="Ad soyad"
        value={input.full_name}
        onChange={(event) => setInput({ ...input, full_name: event.target.value })}
        autoComplete="off"
        error={errors.full_name}
      />
      <FormField
        label="E-posta"
        type="email"
        inputMode="email"
        value={input.email}
        onChange={(event) => setInput({ ...input, email: event.target.value })}
        autoComplete="off"
        error={errors.email}
      />
      <p className="text-xs leading-relaxed text-subtle-foreground">
        Adres başka bir listede de varsa adı orada da güncellenir.
      </p>
      {apiError ? (
        <p role="alert" className="text-sm text-destructive">
          {apiError}
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" onClick={onBulk} disabled={saving} className="mr-auto">
          <ClipboardPaste className="h-4 w-4" aria-hidden />
          Toplu ekle
        </Button>
        <Button variant="outline" onClick={onCancel} disabled={saving}>
          İptal
        </Button>
        <Button variant="primary" type="submit" disabled={saving}>
          {saving ? 'Ekleniyor…' : 'Ekle'}
        </Button>
      </div>
      {leaving}
    </form>
  );
}
