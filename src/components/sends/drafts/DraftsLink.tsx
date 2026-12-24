import Link from 'next/link';
import { buttonVariants, cn } from '@skylab-kulubu/skylcn-ui';
import { DRAFTS_PATH } from '@/lib/send-form/drafts';

/** To the viewer's drafts. A link, so a form that would lose something asks first. */
export function DraftsLink() {
  return (
    <Link href={DRAFTS_PATH} className={cn(buttonVariants({ variant: 'outline' }), 'shrink-0')}>
      Taslaklar
    </Link>
  );
}
