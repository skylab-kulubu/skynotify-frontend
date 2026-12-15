'use client';

/**
 * A template's version history (`/templates/history/<id>`, ticket 14):
 * every version newest first — who wrote it, when, how it stands and which
 * mode was main — filtered by state and paged; any two compared as rendered
 * mail; and, for a writer, any one restored as a new draft, which the editor
 * then opens. Nothing here changes what is sent. A Template seed refused
 * because of an operator's change is said in full at the top.
 *
 * Which version is sent, and so which drafts are stale, is read from the
 * template: one source for the badges, the comparisons and the restores.
 */
import { useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { AlertTriangle, ArrowLeft, ChevronDown, MoreHorizontal } from 'lucide-react';
import {
  Badge,
  Button,
  DataList,
  DataListFooter,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  FilterPills,
  IconButton,
  MenuItem,
  Pagination,
  StateCard,
  type DataListColumn,
} from '@skylab-kulubu/skylcn-ui';
import { useConsole } from '@/components/layout/ConsoleContext';
import { PageHeader } from '@/components/layout/PageHeader';
import { ROLE, hasRole } from '@/lib/access';
import { useApi, useApiLoad } from '@/lib/api/react';
import { knownPageCount } from '@/lib/list-view';
import { flashNotice, useFlashNotice } from '@/lib/notice';
import { versionProblem } from '@/lib/template-editor/refusals';
import {
  HISTORY_FILTERS,
  HISTORY_PAGE_SIZE,
  defaultComparison,
  historyQuery,
  historyRows,
  historyViewHref,
  readHistoryView,
  requestedSubject,
  restoreOutcome,
  togglePick,
  versionAuthor,
  versionBadge,
  versionName,
  versionWhen,
  type ComparisonRequest,
  type HistoryRow,
  type HistoryState,
  type HistoryView,
  type Standing,
} from '@/lib/template-history/history';
import { fetchTemplate, fetchVersionPage, restoreVersion, templateHref, type MailTemplate, type TemplateVersionSummary } from '@/lib/templates';
import { useLastPage } from '@/lib/ui/use-last-page';
import type { Refusal } from '../editor/EditorParts';
import { TemplateLoadFailure } from '../editor/TemplateLoadFailure';
import { MainSource } from '../TemplateRowParts';
import { RestoreDialog, VersionComparison } from './HistoryDialogs';
import { SeedRefusalNotice, VersionStateBadge } from './HistoryParts';
import { OutcomeNotice } from '@/components/common/OutcomeNotice';
import { NavButton } from '@/components/common/NavButton';

export function TemplateHistory({ id }: { id: string }) {
  // An archived template's history is read too (its versions outlive the archive).
  const state = useApiLoad((api, signal) => fetchTemplate(api, id, signal, { archived: true }), id);
  if (state.status === 'loading') return <StateCard loading title="Sürüm geçmişi yükleniyor" />;
  if (state.status === 'error') return <TemplateLoadFailure error={state.error} onRetry={() => void state.reload()} />;
  return <History template={state.data} />;
}

const EMPTY_TEXT: Readonly<Record<HistoryState, string>> = {
  all: 'Bu şablonun henüz sürümü yok.',
  published: 'Yayımlanmış sürüm yok.',
  draft: 'Taslak yok.',
};

type Restoring = { version: TemplateVersionSummary; refusal: Refusal | null };

/** A version picked to compare, with the number the page says it by. */
type Picked = Readonly<{ id: string; seq: number }>;

function History({ template }: { template: MailTemplate }) {
  const api = useApi();
  const router = useRouter();
  const pathname = usePathname() || templateHref.history(template.id);
  const { roles, user } = useConsole();
  const viewerSub = user.sub ?? null;
  // An archived template is read only: restoring a version is a write, refused until the template is restored.
  const canWrite = hasRole(roles, ROLE.templatesWrite) && template.archived_at === null;
  const view = readHistoryView(useSearchParams());
  const [notice, setNotice] = useFlashNotice(templateHref.history(template.id));

  const page = useApiLoad(
    (client, signal) => fetchVersionPage(client, template.id, historyQuery(view), signal),
    `${template.id}:${view.state}:${view.page}`,
  );
  const lastPage =
    page.status === 'success'
      ? knownPageCount({ total: page.data.total, rows: page.data.versions.length }, view.page, HISTORY_PAGE_SIZE)
      : null;

  // Picks outlive the filter and the page, so any two versions can be compared; the bar above says which.
  const [picked, setPicked] = useState<Picked[]>([]);
  const [comparing, setComparing] = useState<ComparisonRequest | null>(null);
  const [restoring, setRestoring] = useState<Restoring | null>(null);
  // The row whose earlier saves are open.
  const [openRow, setOpenRow] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const sentId = template.published_version_id;
  const standing: Standing = { publishedVersionId: sentId, draftsInProgress: (template.drafts ?? []).map((draft) => draft.id) };

  function show(next: HistoryView) {
    router.push(historyViewHref(pathname, next), { scroll: false });
  }

  // A stale link past the end moves to the last page there is.
  useLastPage(view.page, lastPage, (last) => router.replace(historyViewHref(pathname, { ...view, page: last }), { scroll: false }));

  async function restore(target: Restoring) {
    setBusy(true);
    try {
      const outcome = restoreOutcome(await restoreVersion(api, template.id, target.version.id), target.version);
      if (outcome.openEditor) {
        // The editor opens the viewer's draft in progress: now the restored copy.
        flashNotice(templateHref.edit(template.id), { tone: 'success', text: outcome.text });
        router.push(templateHref.edit(template.id));
        return;
      }
      setRestoring(null);
      setComparing(null);
      setNotice({ tone: 'success', text: outcome.text });
      setBusy(false);
    } catch (error) {
      setRestoring({ ...target, refusal: { title: 'Geri getirilmedi', problem: versionProblem(error) } });
      setBusy(false);
    }
  }

  const item = (version: TemplateVersionSummary): ItemProps => ({
    version,
    templateName: template.name,
    viewerSub,
    standing,
    picked: picked.some((pick) => pick.id === version.id),
    onPick: () => setPicked((current) => togglePick(current, { id: version.id, seq: version.seq })),
    comparison: defaultComparison(version, sentId),
    onCompare: setComparing,
    onRestore: canWrite && version.id !== sentId ? () => setRestoring({ version, refusal: null }) : null,
  });

  const columns: readonly DataListColumn<HistoryRow>[] = [
    { id: 'pick', width: '1.5rem', label: 'Karşılaştırmak için seç', interactive: true, cell: (row) => <PickBox {...item(row.version)} /> },
    {
      id: 'version',
      width: 'minmax(0,1fr)',
      header: 'Sürüm',
      cell: (row) => <VersionCell {...item(row.version)} earlier={row.earlier} open={openRow === row.version.id} />,
    },
    { id: 'state', width: '8.5rem', from: 'sm', header: 'Durum', cell: (row) => <VersionStateBadge badge={versionBadge(row.version, standing)} /> },
    { id: 'author', width: '9rem', from: 'lg', header: 'Yazan', cell: (row) => <AuthorText version={row.version} viewerSub={viewerSub} /> },
    {
      id: 'when',
      width: '11rem',
      from: 'xl',
      header: 'Tarih',
      cell: (row) => <span className="text-xs text-muted-foreground tabular-nums">{versionWhen(row.version)}</span>,
    },
    // A fixed track: every row is its own grid, so an auto track would shift the columns row by row.
    {
      id: 'actions',
      width: { base: '2.5rem', xl: '14rem' },
      label: 'İşlemler',
      align: 'end',
      interactive: true,
      cell: (row) => <VersionActions {...item(row.version)} />,
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Sürüm geçmişi"
        meta={
          <>
            <span className="text-xs text-secondary-foreground">{template.name}</span>
            {template.system ? <Badge tone="brand" size="xs">Sistem</Badge> : null}
            {template.key ? <span className="font-mono text-xs break-all text-muted-foreground">{template.key}</span> : null}
          </>
        }
        actions={
          // On a phone the arrow alone, named, so the title keeps its room.
          <NavButton
            variant="outline"
            size="sm"
            href={canWrite ? templateHref.edit(template.id) : templateHref.show(template.id)}
            aria-label={canWrite ? 'Düzenleyiciye dön' : 'Şablona dön'}
            title={canWrite ? 'Düzenleyiciye dön' : 'Şablona dön'}
          >
            <ArrowLeft aria-hidden />
            <span className="max-sm:hidden">{canWrite ? 'Düzenleyiciye dön' : 'Şablona dön'}</span>
          </NavButton>
        }
      />

      {notice ? <OutcomeNotice notice={notice} onDismiss={() => setNotice(null)} /> : null}
      <SeedRefusalNotice template={template} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <FilterPills
          aria-label="Gösterilen sürümler"
          value={view.state}
          options={HISTORY_FILTERS}
          onValueChange={(next) => show({ state: next, page: 1 })}
        />
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-xs text-subtle-foreground" aria-live="polite">
            {picked.length === 0
              ? 'Yan yana görmek için iki sürüm seç.'
              : `${picked.length} sürüm seçili: ${picked.map((pick) => `#${pick.seq}`).join(' ve ')}${picked.length === 1 ? '; bir tane daha seç.' : '.'}`}
          </p>
          {picked.length > 0 ? (
            <Button variant="ghost" size="sm" onClick={() => setPicked([])}>
              Seçimi temizle
            </Button>
          ) : null}
          <Button
            variant="primary"
            size="sm"
            disabled={picked.length !== 2}
            onClick={() => setComparing({ versionId: picked[0].id, againstId: picked[1].id })}
          >
            Seçilenleri karşılaştır
          </Button>
        </div>
      </div>

      {page.status === 'error' ? (
        <StateCard icon={AlertTriangle} tone="danger" title="Sürümler yüklenemedi" description={page.error.message}>
          <Button variant="outline" onClick={() => void page.reload()}>
            Tekrar dene
          </Button>
        </StateCard>
      ) : (
        <div>
          <DataList
            aria-label="Sürümler"
            columns={columns}
            rows={page.status === 'success' ? historyRows(page.data.versions) : []}
            loading={page.status === 'loading'}
            getRowId={(row) => row.version.id}
            // A row with earlier saves opens them when pressed; its name says what opens.
            rowLabel={(row) => (row.earlier.length > 0 ? earlierLabel(row.earlier) : `Sürüm #${row.version.seq}`)}
            rowClassName={(row) => (picked.some((pick) => pick.id === row.version.id) ? 'bg-skylab-500/5' : undefined)}
            empty={{ title: EMPTY_TEXT[view.state] }}
            renderPanel={(row) => (
              <ul aria-label={`Sürüm #${row.version.seq} öncesi kayıtlar`} className="space-y-3 border-l border-border pl-3 sm:ml-7">
                {row.earlier.map((save) => (
                  <li key={save.id} aria-label={`Sürüm #${save.seq}`}>
                    <EarlierSave {...item(save)} />
                  </li>
                ))}
              </ul>
            )}
            canExpand={(row) => row.earlier.length > 0}
            expandedId={openRow}
            onExpandedChange={setOpenRow}
          />
          <DataListFooter>
            <p className="text-xs text-subtle-foreground tabular-nums" aria-live="polite">
              {page.status === 'success' && page.data.total !== null ? `${page.data.total} sürüm` : ''}
            </p>
            <Pagination
              aria-label="Sürüm sayfaları"
              current={view.page}
              totalPages={lastPage ?? 1}
              onPageChange={(next) => show({ ...view, page: next })}
            />
          </DataListFooter>
        </div>
      )}

      {comparing ? (
        <VersionComparison
          template={template}
          pair={comparing}
          viewerSub={viewerSub}
          standing={standing}
          onRestore={canWrite ? (version) => setRestoring({ version, refusal: null }) : null}
          onClose={() => setComparing(null)}
        />
      ) : null}
      {restoring ? (
        <RestoreDialog
          version={restoring.version}
          viewerSub={viewerSub}
          busy={busy}
          refusal={restoring.refusal}
          onConfirm={() => void restore(restoring)}
          onCancel={() => setRestoring(null)}
        />
      ) : null}
    </div>
  );
}

type ItemProps = Readonly<{
  version: TemplateVersionSummary;
  templateName: string;
  viewerSub: string | null;
  standing: Standing;
  picked: boolean;
  onPick: () => void;
  /** What its compare action shows; null when there is nothing to compare it with. */
  comparison: ComparisonRequest | null;
  onCompare: (pair: ComparisonRequest) => void;
  /** Null when the viewer may not restore it, or it is the version sent. */
  onRestore: (() => void) | null;
}>;

/** The row's pick for a side-by-side comparison; picks outlive the filter and the page. */
function PickBox({ version, picked, onPick }: ItemProps) {
  // A 24px target around the 16px box (WCAG 2.2 target size): the row's own button lies under it.
  return (
    <label className="grid size-6 cursor-pointer place-items-center">
      <input
        type="checkbox"
        checked={picked}
        onChange={onPick}
        aria-label={`Karşılaştırmak için seç: sürüm #${version.seq}`}
        className="accent-skylab-500 h-4 w-4 cursor-pointer"
      />
    </label>
  );
}

/** Who wrote it: a name nobody recorded, or Silinmiş kullanıcı, reads as a stand-in rather than a name. */
function AuthorText({ version, viewerSub }: { version: TemplateVersionSummary; viewerSub: string | null }) {
  const author = versionAuthor(version, viewerSub);
  return (
    <span className={`text-xs ${author.kind === 'unknown' || author.kind === 'erased' ? 'text-subtle-foreground italic' : 'text-secondary-foreground'}`}>
      {author.label}
    </span>
  );
}

/**
 * The version: its number, Main source mode and subject; on a narrow screen
 * also how it stands, who wrote it and when. What only some versions carry
 * (another name, a subject a seed asked for, content from before the history)
 * is one small line each. The earlier saves of the same draft open under it.
 */
function VersionCell({
  earlier,
  open,
  ...props
}: ItemProps & { earlier: readonly TemplateVersionSummary[]; open: boolean }) {
  const { version, templateName, viewerSub, standing } = props;
  const author = versionAuthor(version, viewerSub);
  const name = versionName(version, templateName);
  const asked = requestedSubject(version);
  return (
    <div className="min-w-0 space-y-0.5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-mono text-sm font-medium text-foreground">#{version.seq}</span>
        <span className="sm:hidden">
          <VersionStateBadge badge={versionBadge(version, standing)} />
        </span>
        <MainSource mode={version.main_mode} />
        <span className="min-w-0 truncate text-sm text-secondary-foreground">{version.subject}</span>
      </div>
      {/* What the Yazan (lg) and Tarih (xl) columns say, under the number where they are gone. */}
      <p className="text-xs text-muted-foreground xl:hidden">
        <span className="lg:hidden">
          <AuthorText version={version} viewerSub={viewerSub} />
          {' · '}
        </span>
        <span className="tabular-nums">{versionWhen(version)}</span>
      </p>
      {author.beforeHistory ? <p className="text-2xs text-subtle-foreground">Sürüm geçmişi tutulmadan önceki içerik.</p> : null}
      {name !== null ? <p className="text-xs break-words text-muted-foreground">Bu sürümdeki ad: “{name}”</p> : null}
      {asked !== null ? <p className="text-xs break-words text-subtle-foreground">Depodaki sürüm “{asked}” konusunu istemişti; yukarıdaki korundu.</p> : null}
      {earlier.length > 0 ? (
        <p aria-hidden className="inline-flex items-center gap-1 text-xs text-muted-foreground">
          <ChevronDown className={`h-3 w-3 transition-transform ${open ? 'rotate-180' : ''}`} />
          {earlierLabel(earlier)}
        </p>
      ) : null}
    </div>
  );
}

/** "Aynı taslağın 2 önceki kaydı (#3–#4)": what a row with earlier saves opens to. */
function earlierLabel(earlier: readonly TemplateVersionSummary[]): string {
  const range = earlier.length === 1 ? `#${earlier[0].seq}` : `#${earlier.at(-1)?.seq}–#${earlier[0].seq}`;
  return `Aynı taslağın ${earlier.length} önceki kaydı (${range})`;
}

/**
 * The row's actions: compare it with the version sent (or the one sent with
 * what came before), restore it as a draft. Buttons from xl up; a ⋯ menu
 * below, where the column is narrow.
 */
function VersionActions({ version, standing, comparison, onCompare, onRestore }: ItemProps) {
  const badge = versionBadge(version, standing);
  const compareLabel = badge.state === 'sent' ? 'Öncekiyle karşılaştır' : 'Gönderilenle karşılaştır';
  if (!comparison && !onRestore) return null;
  return (
    <>
      <div className="hidden flex-wrap justify-end gap-1 xl:flex">
        {comparison ? (
          <Button variant="ghost" size="sm" onClick={() => onCompare(comparison)} aria-label={`${compareLabel}: sürüm #${version.seq}`}>
            {compareLabel}
          </Button>
        ) : null}
        {onRestore ? (
          <Button variant="ghost" size="sm" onClick={onRestore} aria-label={`Geri getir: sürüm #${version.seq}`}>
            Geri getir
          </Button>
        ) : null}
      </div>
      <div className="xl:hidden">
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<IconButton icon={MoreHorizontal} label={`Sürüm #${version.seq} işlemleri`} variant="ghost" size="icon-sm" tooltip={false} />}
          />
          <DropdownMenuContent align="end">
            {comparison ? <MenuItem onClick={() => onCompare(comparison)}>{compareLabel}</MenuItem> : null}
            {onRestore ? <MenuItem onClick={onRestore}>Geri getir</MenuItem> : null}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </>
  );
}

/** An earlier save of the same draft, in the row's panel: the same facts and actions as a row, on one line each. */
function EarlierSave(props: ItemProps) {
  const { version, viewerSub, standing } = props;
  return (
    <div className="flex flex-wrap items-start gap-3">
      <span className="pt-0.5">
        <PickBox {...props} />
      </span>
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-mono text-sm font-medium text-foreground">#{version.seq}</span>
          <VersionStateBadge badge={versionBadge(version, standing)} />
          <MainSource mode={version.main_mode} />
          <span className="min-w-0 truncate text-sm text-secondary-foreground">{version.subject}</span>
        </div>
        <p className="text-xs text-muted-foreground">
          <AuthorText version={version} viewerSub={viewerSub} />
          {' · '}
          <span className="tabular-nums">{versionWhen(version)}</span>
        </p>
      </div>
      <VersionActions {...props} />
    </div>
  );
}
