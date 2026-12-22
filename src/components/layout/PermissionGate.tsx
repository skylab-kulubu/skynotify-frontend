'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { ForbiddenScenePage } from '@skylab-kulubu/skylcn-ui';
import { useConsole } from '@/components/layout/ConsoleContext';
import { mayOpen, requiredPermission, teamSeatAllows, type Permission } from '@/lib/access';

/**
 * A page opened by its address — a bookmark, a link from superadmin — that
 * this person may not use. Say so instead of letting the page's first request,
 * or its save, come back 403.
 *
 * Without `permission` it guards a page by what its address needs (access.ts
 * requiredPermission; the shell wraps every page in one). A page that changes
 * things wraps itself in another with its write permission, e.g.
 * `<PermissionGate permission="list.write">`.
 *
 * Before saying no it has the permissions read again once (ConsoleContext
 * confirmAccess): a role may have been granted since they were read.
 * Nothing shows meanwhile; the answer then opens the page or says no, with
 * the 403 scene every console draws and a way back to the home screen.
 */
export function PermissionGate({ permission, children }: { permission?: Permission; children: ReactNode }) {
  const pathname = usePathname() || '/';
  const { access, confirmAccess, missing } = useConsole();
  const required = permission ?? requiredPermission(pathname);
  // A Leader without skynotify:access opens only Team mail's pages; a page's own gate is not theirs to pass.
  const seat = access.entry === 'team_seat';
  const allowed = seat ? permission === undefined && teamSeatAllows(pathname) : mayOpen(access, required);
  // The page and permission a fresh reading has already said no to.
  const asked = `${pathname} ${required}`;
  const [confirmed, setConfirmed] = useState<string | null>(null);

  useEffect(() => {
    if (allowed || confirmed === asked) return;
    let current = true;
    void confirmAccess().then(() => {
      if (current) setConfirmed(asked);
    });
    return () => {
      current = false;
    };
  }, [allowed, asked, confirmed, confirmAccess]);

  if (!allowed) {
    if (confirmed !== asked) return null;
    return (
      <ForbiddenScenePage
        as="div"
        variant="B"
        code={null}
        href="/"
        title="Bu sayfayı görme yetkin yok"
        description={
          seat
            ? 'Buradan yalnız ekiplerine duyuru hazırlayabilir ve onaya sunduklarını izleyebilirsin.'
            : [missing(required), 'Erişime ihtiyacın varsa kulüp yönetimine başvur.'].filter(Boolean).join(' ')
        }
      />
    );
  }
  return <>{children}</>;
}
