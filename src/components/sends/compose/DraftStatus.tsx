'use client';

// Where the draft of the send stands: a line beside the steps, and a notice
// when it was changed, sent or deleted elsewhere.

import Link from 'next/link';
import { Button, Notice } from '@skylab-kulubu/skylcn-ui';
import { formatClubHour } from '@/lib/format';
import { DRAFTS_PATH } from '@/lib/send-form/drafts';
import { sendHref } from '@/lib/sends';
import type { FormDraftState } from './use-draft';

const LINK = 'text-skylab-300 hover:underline';

export function DraftLine({ draft: { saver, state: { status }, problem, left } }: { draft: FormDraftState }) {
  if (problem) return <p className="text-xs text-warning">Taslak kaydedilemedi. {problem}</p>;
  if (status.kind === 'failed') {
    return (
      <p className="flex flex-wrap items-center gap-x-2 text-xs text-warning">
        <span>Taslak kaydedilemedi. {status.reason}</span>
        {status.full ? (
          <Link href={DRAFTS_PATH} className={LINK}>
            Taslaklar
          </Link>
        ) : null}
        <Button variant="link" size="sm" onClick={() => void saver.flush()}>
          Yeniden dene
        </Button>
      </p>
    );
  }
  if (status.kind !== 'saving' && status.kind !== 'saved') return null;
  return (
    <p className="text-xs text-subtle-foreground">
      {status.kind === 'saving' ? 'Taslak kaydediliyor…' : `Taslak kaydedildi · ${formatClubHour(status.at)}`}
      {left.map((line) => (
        <span key={line} className="block text-warning">
          {line}
        </span>
      ))}
    </p>
  );
}

/** Nothing is written or sent over what happened elsewhere until its author chooses. */
export function DraftConflict({ draft: { saver, state: { status } }, canSeeSends, onOpen }: { draft: FormDraftState; canSeeSends: boolean; onOpen: (id: string) => void }) {
  if (status.kind !== 'changed' && status.kind !== 'sent' && status.kind !== 'deleted') return null;
  const [send] = status.kind === 'sent' ? status.taskIds : [];
  return (
    <div role="alert">
      <Notice tone="warning">
        <p className="font-medium">
          {status.kind === 'changed' ? 'Bu taslak başka bir sekmede değişti.' : status.kind === 'sent' ? 'Bu taslak gönderilmiş.' : 'Bu taslak silinmiş.'}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {status.kind === 'changed' ? (
            <>
              <Button variant="outline" size="sm" onClick={() => onOpen(saver.draftId)}>
                Yenisini aç
              </Button>
              {status.revision !== null ? (
                <Button variant="outline" size="sm" onClick={() => void saver.overwrite()}>
                  Benimkini yaz
                </Button>
              ) : null}
            </>
          ) : (
            <>
              {send && canSeeSends ? (
                <Link href={sendHref(send)} className={`${LINK} text-sm`}>
                  Gönderimi aç
                </Link>
              ) : null}
              <Button variant="outline" size="sm" onClick={() => void saver.renew()}>
                Yeni taslak olarak kaydet
              </Button>
            </>
          )}
        </div>
      </Notice>
    </div>
  );
}
