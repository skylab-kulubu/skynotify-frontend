'use client';

import { Badge, Notice, RadioCard, RadioGroup } from '@skylab-kulubu/skylcn-ui';
import { NO_FREE_TEMPLATE } from '@/lib/send-form/send';
import type { MailTemplate } from '@/lib/templates';
import { ChoiceList, type Choice } from './ChoiceList';

export type What = 'template' | 'free';

/** A template as the picker says it: by its name, a System template tagged as one. Its key is the template screens'. */
function templateChoice(template: MailTemplate): Choice {
  return { name: template.name, tag: template.system ? <Badge tone="brand" size="xs">Sistem</Badge> : undefined };
}

/** What is sent: a free announcement in free.basic's frame, or a template picked by its name. */
export function WhatPart({
  what,
  onWhat,
  free,
  choices,
  templateId,
  onTemplate,
  problem,
  draftNote,
}: {
  what: What;
  onWhat: (what: What) => void;
  free: MailTemplate | null;
  choices: readonly MailTemplate[];
  templateId: string | null;
  onTemplate: (id: string) => void;
  problem: string | null;
  /** Said when the template has a draft open: the published version is what goes. */
  draftNote: string | null;
}) {
  return (
    <>
      <RadioGroup
        aria-label="Ne gönderilecek"
        value={what}
        onValueChange={(value) => onWhat(value as What)}
        className="grid grid-cols-1 gap-2 sm:grid-cols-2"
      >
        <RadioCard value="free" label="Serbest duyuru" description="Konuyu ve metni sen yazarsın" />
        <RadioCard value="template" label="Şablondan" description="Hazır bir şablonu doldurursun" />
      </RadioGroup>
      {what === 'free' ? (
        free ? null : <Notice tone="warning">{NO_FREE_TEMPLATE} Bir şablon seçebilirsin.</Notice>
      ) : (
        <ChoiceList
          legend="Şablon"
          items={choices}
          value={templateId}
          onChange={onTemplate}
          searchLabel="Şablon ara"
          searchText={(template) => template.name}
          choice={templateChoice}
          empty="Gönderilebilecek bir şablon yok."
          error={problem}
        />
      )}
      {draftNote ? <Notice tone="info">{draftNote}</Notice> : null}
    </>
  );
}
