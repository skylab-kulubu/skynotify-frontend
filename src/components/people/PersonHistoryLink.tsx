'use client';

// The way to Kişi geçmişi from an address shown elsewhere (skymail-yeni-tasarim
// 13): an Engellenen adresler row, a send's recipient. Only for a reader of
// the sends (skynotify:mails:read), as the screen itself. The address is kept
// in the tab for the reader (openHistory), never in the link.

import { NavButton } from '@/components/common/NavButton';
import { useCan, useConsole } from '@/components/layout/ConsoleContext';
import { ROLE } from '@/lib/access';
import { RETURN_HREF, addressProblem, openHistory } from '@/lib/recipient-history';

export function PersonHistoryLink({ email, variant = 'outline', size = 'sm' }: { email: string | null | undefined; variant?: 'outline' | 'ghost'; size?: 'sm' | 'xs' }) {
  const reads = useCan(ROLE.mailsRead);
  const sub = useConsole().user.sub ?? null;
  if (!reads || !sub || !email || addressProblem(email) !== null) return null;
  return (
    <NavButton
      variant={variant}
      size={size}
      href={RETURN_HREF}
      aria-label={`${email.trim()}: kişi geçmişi`}
      onClick={(event) => {
        if (!openHistory(sub, email)) event.preventDefault();
      }}
    >
      Kişi geçmişi
    </NavButton>
  );
}
