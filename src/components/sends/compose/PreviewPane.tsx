'use client';

import { useState, type ReactNode } from 'react';
import { Eye } from 'lucide-react';
import { Button, Drawer, DrawerBody, DrawerContent, DrawerTitle } from '@skylab-kulubu/skylcn-ui';

/**
 * The send form's two columns (hub spec skynotify-frontend-rewrite §8.4): the
 * step's form on the left, the mail's preview held beside it on a wide
 * screen. On a narrower one the preview waits behind "Önizle", in a drawer
 * from the bottom, so the form keeps the whole width.
 */
export function WithPreview({ form, preview }: { form: ReactNode; preview: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-4">
        <div className="flex justify-end xl:hidden">
          <Drawer side="bottom" open={open} onOpenChange={setOpen}>
            <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
              <Eye aria-hidden />
              Önizle
            </Button>
            <DrawerContent>
              {/* The preview carries its own heading; the title only names the drawer. */}
              <DrawerTitle className="sr-only">Önizleme</DrawerTitle>
              <DrawerBody className="overflow-y-auto p-4">{open ? preview : null}</DrawerBody>
            </DrawerContent>
          </Drawer>
        </div>
        {form}
      </div>
      <aside aria-label="Önizleme" className="hidden min-w-0 xl:sticky xl:top-4 xl:block xl:self-start">
        {preview}
      </aside>
    </div>
  );
}
