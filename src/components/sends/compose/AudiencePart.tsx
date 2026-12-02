'use client';

import { FilterPills, Notice } from '@skylab-kulubu/skylcn-ui';
import { FormField } from '@/components/common/FormField';
import type { ListRow } from '@/lib/mailing-lists';
import { formatCount } from '@/lib/sends';
import type { SendAccess } from '@/lib/send-form/access';
import type { PeopleCheck } from '@/lib/send-form/audience';
import { ChoiceList, type Choice } from './ChoiceList';
import { PeopleEditor, type PersonEntry } from './PeopleEditor';
import type { FormSource } from '@/lib/form-mail-source';
import { FormSourceCard } from '../FormSourceCard';
import type { TeamAudience } from '@/lib/send-form/teams';
import { TeamPicker } from './TeamPicker';

export type Audience = 'list' | 'people' | 'form' | 'team';

/**
 * "Haberden gönder" on Kime (Notify yeni gönderim, 2026-12-01): a published
 * News record, by its address. Devam opens the News send form on it
 * (news-send.ts newsSendHref), which has its own steps.
 */
export type NewsChoice = Readonly<{
  picked: boolean;
  onPicked: (picked: boolean) => void;
  slug: string;
  onSlug: (slug: string) => void;
  problem: string | null;
}>;

/** The audiences the form offers, in order: the Leader's Teams (ekip-postasi 05), a list, people. */
function audienceOptions(access: SendAccess, teams: boolean): Array<{ value: Audience; label: string }> {
  return [
    ...(teams ? [{ value: 'team' as const, label: 'Ekibim' }] : []),
    ...(access.list ? [{ value: 'list' as const, label: 'Liste' }] : []),
    ...(access.people ? [{ value: 'people' as const, label: 'Kişiler' }] : []),
  ];
}

/** A mailing list as the picker says it: by its name; a club group says it is one, without its path. */
function listChoice(list: ListRow): Choice {
  return { name: list.name, detail: list.external ? 'Kulüp grubu' : undefined };
}

/** How many a list sends to, said under it: undefined while counting, null when unknown. A group counts its members. */
function sizeText(list: ListRow, size: number | null | undefined): string {
  if (size === undefined) return 'Kişiler sayılıyor…';
  if (size === null) return 'Kişi sayısı alınamadı.';
  return list.external ? `${formatCount(size)} üye` : `${formatCount(size)} kişi`;
}

/** Who it goes to: the Leader's Teams, a mailing list or Keycloak group with its size, or people one by one. */
export function AudiencePart({
  access,
  audience,
  onAudience,
  lists,
  listId,
  onList,
  list,
  size,
  listProblem,
  people,
  onPeople,
  peopleCheck,
  peopleWarnings,
  onSend,
  formSource,
  teams = [],
  pickedTeams,
  onPickedTeams,
  teamsProblem = null,
  news = null,
  disabled = false,
}: {
  access: SendAccess;
  audience: Audience;
  onAudience: (audience: Audience) => void;
  lists: readonly ListRow[];
  listId: string | null;
  onList: (id: string) => void;
  list: ListRow | null;
  size: number | null | undefined;
  listProblem: string | null;
  people: readonly PersonEntry[];
  onPeople: (rows: PersonEntry[]) => void;
  /** Shown once the sender has tried to send, or the API refused a person. */
  peopleCheck: Pick<PeopleCheck, 'rows' | 'none'> | null;
  peopleWarnings: readonly (string | null)[];
  onSend: () => void;
  formSource?: FormSource | null;
  /** The Teams the viewer leads; none: no Ekibim. */
  teams?: readonly TeamAudience[];
  pickedTeams: ReadonlySet<string>;
  onPickedTeams: (picked: Set<string>) => void;
  teamsProblem?: string | null;
  /** Offered to who may prepare a News send; null: no Haber. */
  news?: NewsChoice | null;
  disabled?: boolean;
}) {
  if (audience === 'form') return formSource
    ? <FormSourceCard source={formSource} />
    : <Notice tone="danger">Forms kaynağı kullanılamıyor. Forms'tan yeniden hazırla.</Notice>;
  const options: Array<{ value: Audience | 'news'; label: string }> = [
    ...audienceOptions(access, teams.length > 0),
    ...(news ? [{ value: 'news' as const, label: 'Haber' }] : []),
  ];
  const shown = news?.picked ? 'news' : audience;
  return (
    <>
      {options.length > 1 ? (
        <FilterPills
          aria-label="Kime"
          value={shown}
          onValueChange={(value) => {
            news?.onPicked(value === 'news');
            if (value !== 'news') onAudience(value);
          }}
          options={options}
        />
      ) : null}
      {!access.list && teams.length === 0 && access.listNote && shown !== 'news' ? <Notice tone="info">{access.listNote}</Notice> : null}
      {news && shown === 'news' ? (
        <FormField
          label="Haberin adresi"
          hint="Sitedeki adresin son parçası, örneğin bahar-kayitlari."
          value={news.slug}
          onChange={(event) => news.onSlug(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              onSend();
            }
          }}
          error={news.problem}
          aria-invalid={news.problem ? true : undefined}
          disabled={disabled}
        />
      ) : audience === 'team' ? (
        <TeamPicker teams={teams} picked={pickedTeams} onPicked={onPickedTeams} error={teamsProblem} disabled={disabled} />
      ) : audience === 'list' ? (
        <>
          <ChoiceList
            legend="Liste"
            items={lists}
            value={listId}
            onChange={onList}
            searchLabel="Liste ara"
            searchText={(candidate) => candidate.name}
            choice={listChoice}
            empty="Gönderilebilecek bir liste yok."
            error={listProblem}
          />
          {list ? (
            <p className="text-xs text-muted-foreground" aria-live="polite">
              {sizeText(list, size)}
            </p>
          ) : null}
        </>
      ) : (
        <PeopleEditor rows={people} onChange={onPeople} check={{ shown: peopleCheck, warnings: peopleWarnings }} onSend={onSend} />
      )}
    </>
  );
}
