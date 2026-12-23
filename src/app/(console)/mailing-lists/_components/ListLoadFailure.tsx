import Link from 'next/link';
import { SearchX } from 'lucide-react';
import { Button, StateCard } from '@skylab-kulubu/skylcn-ui';
import { isBrokenLink, type ApiError } from '@/lib/api/errors';
import { listHref } from '@/lib/mailing-lists';
import { loadFailureArt } from '@/components/common/load-failure';

/**
 * A list that would not load. A 404 is a missing or archived list — every
 * read of an archived list answers 404 — so it points to where archived lists
 * are; a broken link points to the list alone; anything else can be tried again.
 */
export function ListLoadFailure({ error, onRetry }: { error: ApiError; onRetry: () => void }) {
  const broken = isBrokenLink(error);
  if (broken || error.status === 404) {
    return (
      <StateCard
        icon={SearchX}
        title="Liste bulunamadı"
        description={broken ? error.message : 'Liste yok ya da arşivlenmiş.'}
      >
        <div className="flex flex-wrap justify-center gap-4 text-sm">
          <Link href={listHref.index} className="text-skylab-300 hover:underline">
            Listelere dön
          </Link>
          {broken ? null : (
            <Link href={listHref.archived} className="text-skylab-300 hover:underline">
              Arşivli listeler
            </Link>
          )}
        </div>
      </StateCard>
    );
  }
  return (
    <StateCard {...loadFailureArt(error)} tone="danger" title="Liste yüklenemedi" description={error.message}>
      <Button variant="outline" onClick={onRetry}>
        Tekrar dene
      </Button>
    </StateCard>
  );
}
