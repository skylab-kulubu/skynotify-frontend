'use client';

// Özet (hub spec skynotify-frontend-rewrite §8.1) answers "what should I
// look at today?": four small figures, each against what it compares with;
// Dikkat isteyenler, one list of what waits (requests for the approver's
// decision, requests returned to the viewer, sends with a problem, sends
// still going); and the last sends in the send list's own table. No big
// chart: the month's trend is a small line beside its number.
// One who may not read the sends but may compose one (a team leader, the
// team seat) goes on to their own requests, Onaya sunduklarım, where their
// menu starts; the lock only one who can do neither, after the token's roles
// are read once more.

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Newspaper } from 'lucide-react';
import { StateCard } from '@skylab-kulubu/skylcn-ui';
import { PageHeader } from '@/components/layout/PageHeader';
import { useConsole } from '@/components/layout/ConsoleContext';
import { HomeLock } from '@/components/sends/HomeLock';
import { hasAccess, hasRole, homeScreen, homeView, ROLE, sectionLabel } from '@/lib/access';
import { APPROVAL_LIST_PATH } from '@/lib/mail-approvals/approvals';
import { newsSendHref } from '@/lib/news-send';
import { HomeSummary } from './HomeSummary';

export function HomeScreen() {
  const { roles, confirmRoles, teamSeat } = useConsole();
  const router = useRouter();
  const [confirmed, setConfirmed] = useState(false);
  // The home screen needs only skynotify:access; its summary needs mails:read.
  const seat = teamSeat !== null && !hasAccess(roles);
  const needsCheck = !seat && homeView(roles) === 'none';

  useEffect(() => {
    if (!needsCheck || confirmed) return;
    let current = true;
    void confirmRoles().then(() => {
      if (current) setConfirmed(true);
    });
    return () => {
      current = false;
    };
  }, [needsCheck, confirmed, confirmRoles]);

  const screen = homeScreen(roles, { confirmed });
  const elsewhere = seat || screen === 'composer';
  useEffect(() => {
    if (elsewhere) router.replace(APPROVAL_LIST_PATH);
  }, [elsewhere, router]);

  if (elsewhere) return <StateCard loading title="Yükleniyor" />;
  return (
    <div className="space-y-6">
      <PageHeader title={sectionLabel('/')} />
      {screen === 'summary' ? (
        <HomeSummary />
      ) : screen === 'checking' ? null : screen === 'locked' && hasRole(roles, ROLE.mailsWrite) ? (
        <NewsOnlyLock />
      ) : (
        <HomeLock approver={screen === 'lockedApprover'} />
      )}
    </div>
  );
}

/**
 * The home screen of one who holds mails:write and nothing to read or
 * compose with (/ROLLER/SKYNOTIFY-MAILS-WRITE alone): what the role does, and
 * the way to it, as the approver's lock leads to Onaylar. They prepare a
 * News send and mail themselves a test; sending it takes mails:write and
 * mails:send together, which only YK and ADMIN hold (12-04).
 */
function NewsOnlyLock() {
  return (
    <StateCard
      icon={Newspaper}
      title="Haber hazırlayabilirsin"
      description="Haberden gönder'de haberi hazırlayıp kendine deneme postası gönderebilirsin. Haberi YK ya da ADMIN gönderir."
    >
      <Link href={newsSendHref('')} className="text-skylab-300 text-sm hover:underline">
        Haberden gönder
      </Link>
    </StateCard>
  );
}
