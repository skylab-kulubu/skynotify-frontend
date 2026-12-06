'use client';

import { Notice, RadioCard, RadioGroup } from '@skylab-kulubu/skylcn-ui';
import { FormField } from '@/components/common/FormField';
import type { ListRow } from '@/lib/mailing-lists';
import { formatCount } from '@/lib/sends';
import type { SendAccess } from '@/lib/send-form/access';
import type { PeopleCheck } from '@/lib/send-form/audience';
import { ChoiceList, type Choice } from './ChoiceList';
import { PeopleEditor, type PersonEntry } from './PeopleEditor';
import type { FormSource } from '@/lib/form-mail-source';
import { FormAudienceCard } from './FormAudienceCard';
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

/** The cards on one row on a wide screen, however many there are (spec §8.4: "tek satırda"). */
const ONE_ROW: Record<number, string> = { 3: 'lg:grid-cols-3', 4: 'lg:grid-cols-4' };

type AudienceOption = Readonly<{ value: Audience | 'news'; label: string; description: string }>;

/**
 * The audiences the form offers, in order, each a card with one line on what
 * it sends to (hub spec skynotify-frontend-rewrite §8.4): the Leader's Teams
 * (ekip-postasi 05), a list, people, a News record.
 */
function audienceOptions(access: SendAccess, teams: boolean, news: boolean): AudienceOption[] {
  return [
    ...(teams ? [{ value: 'team' as const, label: 'Ekiplerim', description: 'Lideri olduğun ekipler' }] : []),
    ...(access.list ? [{ value: 'list' as const, label: 'Liste', description: 'Bir liste ya da kulüp grubu' }] : []),
    ...(access.people ? [{ value: 'people' as const, label: 'Kişiler', description: 'Ad ve e-posta, en çok 100' }] : []),
    ...(news ? [{ value: 'news' as const, label: 'Haber', description: 'Sitedeki bir haber' }] : []),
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
    ? <FormAudienceCard source={formSource} />
    : <Notice tone="danger">Forms kaynağı kullanılamıyor. Forms'tan yeniden hazırla.</Notice>;
  const options = audienceOptions(access, teams.length > 0, news !== null);
  const shown = news?.picked ? 'news' : audience;
  return (
    <>
      {options.length > 1 ? (
        <RadioGroup
          aria-label="Kime gidecek"
          value={shown}
          onValueChange={(value) => {
            const picked = value as Audience | 'news';
            news?.onPicked(picked === 'news');
            if (picked !== 'news') onAudience(picked);
          }}
          disabled={disabled}
          className={`grid grid-cols-1 gap-2 sm:grid-cols-2 ${ONE_ROW[options.length] ?? ''}`}
        >
          {options.map((option) => (
            <RadioCard key={option.value} value={option.value} label={option.label} description={option.description} />
          ))}
        </RadioGroup>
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
