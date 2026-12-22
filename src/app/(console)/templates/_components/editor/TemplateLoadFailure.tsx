import Link from 'next/link';
import { SearchX } from 'lucide-react';
import { Button, StateCard } from '@skylab-kulubu/skylcn-ui';
import { isBrokenLink, type ApiError } from '@/lib/api/errors';
import { templateHref } from '@/lib/templates';
import { loadFailureArt } from '@/components/common/load-failure';

/**
 * A template that would not load. A 404 is a missing or archived one — every
 * read of an archived template answers 404 — so it points to where archived
 * templates are; a broken link points to the list alone; anything else can be tried again.
 */
export function TemplateLoadFailure({ error, onRetry }: { error: ApiError; onRetry: () => void }) {
  const broken = isBrokenLink(error);
  if (broken || error.status === 404) {
    return (
      <StateCard
        icon={SearchX}
        title="Şablon bulunamadı"
        description={broken ? error.message : 'Bu adreste bir şablon yok ya da arşivlenmiş. Arşivlenenler Şablonlar listesinin Arşivli süzgecinde.'}
      >
        <div className="flex flex-wrap justify-center gap-4 text-sm">
          <Link href={templateHref.index} className="text-skylab-300 hover:underline">
            Şablonlara dön
          </Link>
          {broken ? null : (
            <Link href={templateHref.archived} className="text-skylab-300 hover:underline">
              Arşivli şablonlar
            </Link>
          )}
        </div>
      </StateCard>
    );
  }
  return (
    <StateCard {...loadFailureArt(error)} tone="danger" title="Şablon yüklenemedi" description={error.message}>
      <Button variant="outline" onClick={onRetry}>
        Tekrar dene
      </Button>
    </StateCard>
  );
}
