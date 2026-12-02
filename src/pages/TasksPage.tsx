import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Expand, History, Plus, X } from 'lucide-react'
import { useData } from '@/data/DataContext'
import { TASK_STATUSES } from '@/data/mockModules'
import { isListedTask, isWorkingTask } from '@/lib/taskLifecycle'
import { isOverdueUnfinishedTask, sortVisibleTasks } from '@/lib/taskSort'
import { projectBelongsToCompany, taskCompanyId } from '@/lib/companies'
import { useCompanies } from '@/hooks/useCompanyData'
import { TaskDueCell } from '@/components/tasks/TaskDueCell'
import { taskWarning } from '@/lib/taskWarning'
import { priorityChipClass, PRIORITY_LEGEND } from '@/lib/priorityStyles'
import { NewTaskDrawer } from '@/components/tasks/NewTaskDrawer'
import { TaskHistoryList, useTaskHistoryRows } from '@/components/tasks/TaskHistoryList'
import { ProfileLinkButton } from '@/components/profile/ProfileLinkButton'
import { formatDate } from '@/utils/dashboard'
import { WarningTriangle } from '@/components/shared/WarningTriangle'
import { TaskEditor } from '@/components/tasks/TaskEditor'
import type { OpportunityEditorHandle } from '@/components/shared/EditorGuardContext'
import { DrawerHeader, SideDrawer } from '@/components/shared/Overlay'
import { ContentCard, FieldLabel, FilterPopover, PageShell, PageTitleBar, PageToolbar, PrimaryButton, RecordCount, SearchBox, SegmentButtons } from '@/components/shared/PageChrome'
import { SearchSelect } from '@/components/shared/SearchSelect'
import { PeriodFilterControl } from '@/components/shared/PeriodFilterControl'
import { paginate } from '@/lib/paginate'
import { useFitRows } from '@/hooks/useFitRows'
import { useRestorableScroll, useRestorableSelection, useSessionState } from '@/hooks/useSessionState'
import { Pagination } from '@/components/shared/Pagination'
import { FilterChips, type ActiveFilterChip } from '@/components/shared/FilterChips'
import { isLast30, LAST_30_DAYS, type PeriodFilter } from '@/lib/reports'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'

type TaskListFilter = 'all' | 'overdue'
const PRIORITIES = ['A', 'B', 'C'] as const
const OPEN_STATUSES = ['Open', 'In Progress'] as const
const dayOf = (value: string | null | undefined) => String(value ?? '').slice(0, 10)
const KEY = 'tasks'

const STATUS_STYLE: Record<string, string> = {
  Open: 'border-[#f0d9a8] bg-warning-bg text-warning',
  'In Progress': 'border-accent-muted bg-accent-soft text-navy-800',
  Done: 'border-[#bfe0cf] bg-success-bg text-success',
}

export function TasksPage() {
  const navigate = useNavigate()
  const { tasks, opportunities, users, saveTask, loading } = useData()
  const { items: companies } = useCompanies()
  const [params, setParams] = useSearchParams()
  const [selectedId, setSelectedId] = useRestorableSelection(KEY)
  const [draftOpen, setDraftOpen] = useState(false)
  const [search, setSearch] = useSessionState(`${KEY}:search`, '')
  const [historyOpen, setHistoryOpen] = useSessionState(`${KEY}:historyOpen`, params.get('history') === '1')
  const [historyPeriod, setHistoryPeriod] = useSessionState<PeriodFilter>(`${KEY}:historyPeriod`, LAST_30_DAYS)
  const [doneAsk, setDoneAsk] = useState<{ id: string; action: string } | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const historyScroll = useRef<HTMLDivElement>(null)
  useRestorableScroll(`${KEY}:history`, historyScroll, historyOpen)
  const [listFilter, setListFilter] = useSessionState<TaskListFilter>(`${KEY}:pill`, 'all')
  const [projectFilter, setProjectFilter] = useSessionState(`${KEY}:project`, '')
  const [ownerFilter, setOwnerFilter] = useSessionState(`${KEY}:owner`, '')
  const [companyFilter, setCompanyFilter] = useSessionState(`${KEY}:company`, '')
  const [priorityFilter, setPriorityFilter] = useSessionState(`${KEY}:priority`, '')
  const [statusFilter, setStatusFilter] = useSessionState(`${KEY}:status`, '')
  const [dueFrom, setDueFrom] = useSessionState(`${KEY}:dueFrom`, '')
  const [dueTo, setDueTo] = useSessionState(`${KEY}:dueTo`, '')
  const [pageState, setPageState] = useSessionState(`${KEY}:page`, { key: '', page: 1 })
  const [notice, setNotice] = useState<string | null>(null)
  const editorRef = useRef<OpportunityEditorHandle>(null)
  const tableRef = useRef<HTMLDivElement>(null)
  // A row is 44px of content plus its 1px border, and zoom can add a fraction of a pixel per row.
  // Counting rows at 46px keeps the page from overshooting by a few pixels; rows then stretch to fill.
  const pageSize = useFitRows(tableRef, { rowHeight: 46, min: 4, stretchedRows: true })

  // Links such as the bell's "View all in Tasks" arrive with ?filter=overdue; ?new=1 and ?select=id too.
  useEffect(() => {
    const next = new URLSearchParams(params)
    let changed = false
    const value = params.get('filter')
    if (value === 'overdue' || value === 'on-track' || value === 'all') {
      setListFilter(value === 'overdue' ? 'overdue' : 'all')
      next.delete('filter')
      changed = true
    }
    if (params.get('new') === '1') {
      setDraftOpen(true)
      next.delete('new')
      changed = true
    }
    const select = params.get('select')
    if (select) {
      setSelectedId(select)
      next.delete('select')
      changed = true
    }
    if (params.get('history') === '1') {
      setHistoryOpen(true)
      next.delete('history')
      changed = true
    }
    if (changed) setParams(next, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params])

  // Project filter lists real project names in Deal ID order.
  const projectOptions = useMemo(
    () =>
      [...opportunities]
        .filter((o) => o.projectName.trim())
        .filter((o) => !companyFilter || projectBelongsToCompany(o.id, companyFilter, opportunities))
        .sort((a, b) => (a.projectNumber ?? 0) - (b.projectNumber ?? 0))
        .map((o) => ({ id: o.id, label: o.projectName })),
    [opportunities, companyFilter],
  )
  const companyOptions = useMemo(
    () => [...companies].sort((a, b) => a.name.localeCompare(b.name)).map((c) => ({ id: c.id, label: c.name })),
    [companies],
  )
  const companyName = (id: string | null) => (id ? (companies.find((c) => c.id === id)?.name ?? '') : '')
  const ownerOptions = useMemo(() => {
    const names = new Set<string>()
    users.forEach((u) => names.add(u.name))
    tasks.forEach((t) => {
      if (t.owner?.trim()) names.add(t.owner.trim())
    })
    return [...names].sort().map((n) => ({ id: n, label: n }))
  }, [users, tasks])

  // The working list: unfinished tasks of Active/Pending deals (shared with Dashboard and the bell).
  const working = useMemo(() => tasks.filter((task) => isWorkingTask(task, opportunities)), [tasks, opportunities])
  // The list adds Done tasks that are waiting for the X (or the seven-day auto archive).
  const listed = useMemo(() => tasks.filter((task) => isListedTask(task, opportunities)), [tasks, opportunities])
  const visible = useMemo(() => {
    const q = search.trim().toLowerCase()
    const rows = listed.filter((task) => {
      if (listFilter === 'overdue' && !isOverdueUnfinishedTask(task)) return false
      const companyId = taskCompanyId(task, opportunities)
      if (companyFilter && companyId !== companyFilter) return false
      if (projectFilter && task.opportunityId !== projectFilter) return false
      if (ownerFilter && (task.owner ?? '').trim() !== ownerFilter) return false
      if (priorityFilter && task.priority !== priorityFilter) return false
      if (statusFilter && task.status !== statusFilter) return false
      if (dueFrom && (!task.dueDate || dayOf(task.dueDate) < dueFrom)) return false
      if (dueTo && (!task.dueDate || dayOf(task.dueDate) > dueTo)) return false
      if (!q) return true
      const company = companies.find((c) => c.id === companyId)?.name ?? ''
      return `${task.action} ${task.projectName} ${task.owner} ${company} ${task.notes}`.toLowerCase().includes(q)
    })
    return sortVisibleTasks(rows)
  }, [listed, search, opportunities, companies, listFilter, companyFilter, projectFilter, ownerFilter, priorityFilter, statusFilter, dueFrom, dueTo])

  const filterKey = JSON.stringify([search, listFilter, companyFilter, projectFilter, ownerFilter, priorityFilter, statusFilter, dueFrom, dueTo])
  const page = pageState.key === filterKey ? pageState.page : 1
  const view = paginate(visible, page, pageSize)
  const counts = {
    all: listed.length,
    overdue: working.filter((t) => isOverdueUnfinishedTask(t)).length,
  }

  const projectLabel = projectOptions.find((p) => p.id === projectFilter)?.label ?? ''
  const dueLabel = dueFrom && dueTo ? `${formatDate(dueFrom)} – ${formatDate(dueTo)}` : dueFrom ? `from ${formatDate(dueFrom)}` : `until ${formatDate(dueTo)}`
  const chips: ActiveFilterChip[] = [
    ...(companyFilter ? [{ key: 'company', label: `Company: ${companyName(companyFilter) || 'Unknown'}`, onRemove: () => setCompanyFilter('') }] : []),
    ...(projectFilter ? [{ key: 'project', label: `Project: ${projectLabel || 'Unknown'}`, onRemove: () => setProjectFilter('') }] : []),
    ...(ownerFilter ? [{ key: 'owner', label: `Owner: ${ownerFilter}`, onRemove: () => setOwnerFilter('') }] : []),
    ...(priorityFilter ? [{ key: 'priority', label: `Priority: ${priorityFilter}`, onRemove: () => setPriorityFilter('') }] : []),
    ...(statusFilter ? [{ key: 'status', label: `Status: ${statusFilter}`, onRemove: () => setStatusFilter('') }] : []),
    ...(dueFrom || dueTo ? [{ key: 'due', label: `Due ${dueLabel}`, onRemove: () => { setDueFrom(''); setDueTo('') } }] : []),
  ]
  const clearAll = () => {
    setCompanyFilter('')
    setProjectFilter('')
    setOwnerFilter('')
    setPriorityFilter('')
    setStatusFilter('')
    setDueFrom('')
    setDueTo('')
  }
  const anyFilter = Boolean(companyFilter || projectFilter || ownerFilter || priorityFilter || statusFilter || dueFrom || dueTo)
  const selectClass = 'h-9 w-full rounded-lg border border-border bg-surface px-2 text-sm text-ink outline-none focus:ring-2 focus:ring-accent/30'

  const selected = selectedId ? (tasks.find((t) => t.id === selectedId) ?? null) : null
  const closeEditor = () => setSelectedId(null)
  const requestClose = () => (editorRef.current ? editorRef.current.requestLeave(closeEditor) : closeEditor())
  const onRowKeyDown = (event: KeyboardEvent<HTMLTableRowElement>, id: string) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      setSelectedId(id)
    }
  }

  const history = useTaskHistoryRows(historyPeriod)

  return (
    <PageShell testId="tasks-page">
      <PageTitleBar title="Tasks & Follow-Ups" subtitle={PRIORITY_LEGEND}>
        <button type="button" onClick={() => setHistoryOpen(true)} className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-sm font-semibold text-ink hover:bg-canvas" data-testid="task-history-button">
          <History className="h-4 w-4" /> Task History
        </button>
        <SearchBox value={search} onChange={setSearch} placeholder="Search tasks" testId="task-search" />
        <PrimaryButton onClick={() => setDraftOpen(true)} icon={<Plus className="h-4 w-4" />} testId="new-task">
          New Task
        </PrimaryButton>
      </PageTitleBar>

      <PageToolbar
        left={
          <SegmentButtons
            label="Task list"
            value={listFilter === 'overdue' ? 'overdue' : 'all'}
            onChange={setListFilter}
            options={[
              { id: 'all', label: 'All Tasks', count: counts.all },
              { id: 'overdue', label: 'Overdue', count: counts.overdue },
            ]}
          />
        }
        right={
          <>
            <RecordCount count={visible.length} noun={['task', 'tasks']} />
            <FilterChips chips={chips} onClearAll={clearAll} />
            <FilterPopover active={anyFilter} testId="task-filter">
              <div>
                <FieldLabel>Company</FieldLabel>
                <SearchSelect
                  value={companyFilter || null}
                  options={companyOptions}
                  onChange={(v) => {
                    setCompanyFilter(v ?? '')
                    if (v && projectFilter && !projectBelongsToCompany(projectFilter, v, opportunities)) setProjectFilter('')
                  }}
                  placeholder="All companies"
                  emptyText="No matching company"
                />
              </div>
              <div>
                <FieldLabel>Project</FieldLabel>
                <SearchSelect value={projectFilter || null} options={projectOptions} onChange={(v) => setProjectFilter(v ?? '')} placeholder="All projects" emptyText="No matching project" />
              </div>
              <div>
                <FieldLabel>Due Date</FieldLabel>
                <div className="flex items-center gap-1.5">
                  <input type="date" aria-label="Due from" value={dueFrom} onChange={(e) => setDueFrom(e.target.value)} className={selectClass} data-testid="task-filter-due-from" />
                  <span className="text-xs text-ink-muted">to</span>
                  <input type="date" aria-label="Due to" value={dueTo} onChange={(e) => setDueTo(e.target.value)} className={selectClass} data-testid="task-filter-due-to" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <FieldLabel>Priority</FieldLabel>
                  <select aria-label="Priority" value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)} className={selectClass} data-testid="task-filter-priority">
                    <option value="">All</option>
                    {PRIORITIES.map((p) => (
                      <option key={p}>{p}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <FieldLabel>Status</FieldLabel>
                  <select aria-label="Status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={selectClass} data-testid="task-filter-status">
                    <option value="">All</option>
                    {OPEN_STATUSES.map((st) => (
                      <option key={st}>{st}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <FieldLabel>Owner</FieldLabel>
                <SearchSelect value={ownerFilter || null} options={ownerOptions} onChange={(v) => setOwnerFilter(v ?? '')} placeholder="All owners" emptyText="No matching owner" />
              </div>
              <button type="button" className="inline-flex items-center gap-1 text-xs font-semibold text-ink-muted hover:text-ink" onClick={clearAll}>
                <X className="h-3.5 w-3.5" /> Clear Filters
              </button>
            </FilterPopover>
          </>
        }
      />
      {notice && (
        <p className="mx-6 mb-2 flex items-center justify-between rounded-lg bg-success-bg px-3 py-1.5 text-sm text-success lg:mx-8" role="status">
          {notice}
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss" className="rounded p-0.5 hover:bg-white/60">
            <X className="h-3.5 w-3.5" />
          </button>
        </p>
      )}

      {saveError && (
        <p role="alert" className="mx-6 mb-2 rounded-lg bg-attention-bg px-3 py-1.5 text-sm text-attention lg:mx-8" data-testid="task-save-error">
          {saveError}
        </p>
      )}
      <ContentCard>
        <div ref={tableRef} className="custom-scroll min-h-0 w-full flex-1 overflow-auto">
          {loading && <p className="px-6 py-8 text-sm text-ink-muted">Loading records…</p>}
          <ul className="divide-y divide-border sm:hidden" aria-label="Tasks">
            {view.rows.map((task) => (
              <li key={task.id} data-card-row>
                <button type="button" onClick={() => setSelectedId(task.id)} className="flex w-full items-start gap-3 px-4 py-3 text-left">
                  <span className={priorityChipClass(task.priority)}>{task.priority}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 text-sm font-semibold text-navy-900">
                      <span className="truncate">{task.action}</span>
                      <WarningTriangle warning={taskWarning(task)} />
                    </span>
                    <span className="block truncate text-xs text-ink-muted">
                      {companyName(taskCompanyId(task, opportunities)) || 'No company'} · {task.projectName || '—'} · {task.owner || 'Unassigned'}
                    </span>
                    <span className="block text-xs text-ink-muted">Due {formatDate(task.dueDate)} · {task.status}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <table className={`hidden w-full min-w-[880px] table-fixed text-left text-sm sm:table ${view.rows.length >= pageSize ? 'h-full' : ''}`} data-testid="tasks-table">
            <colgroup>
              <col className="w-[76px]" />
              <col />
              <col className="w-[14%]" />
              <col className="w-[13%]" />
              <col className="w-[14%]" />
              <col className="w-[112px]" />
              <col className="w-[30px]" />
              <col className="w-[164px]" />
            </colgroup>
            <thead className="sticky top-0 z-10 bg-surface text-[11px] tracking-[0.06em] text-ink-subtle uppercase shadow-[inset_0_-1px_0_var(--color-border)]">
              <tr>
                <th className="py-3 pl-5 font-semibold">Priority</th>
                <th className="px-3 py-3 font-semibold">Action</th>
                <th className="px-3 py-3 font-semibold">Company</th>
                <th className="px-3 py-3 font-semibold">Project</th>
                <th className="px-3 py-3 font-semibold">Owner</th>
                <th className="px-3 py-3 font-semibold">Due Date</th>
                <th className="p-0 font-semibold">
                  <span className="sr-only">Warning</span>
                </th>
                <th className="py-3 pr-5 pl-2 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody>
              {view.rows.map((task) => {
                const company = companyName(taskCompanyId(task, opportunities)) || '—'
                const warning = taskWarning(task)
                return (
                  <tr
                    key={task.id}
                    tabIndex={0}
                    data-testid={`task-row-${task.id}`}
                    aria-selected={selected?.id === task.id}
                    onClick={() => setSelectedId(task.id)}
                    onKeyDown={(event) => onRowKeyDown(event, task.id)}
                    className={`cursor-pointer border-b border-border/70 ${selected?.id === task.id ? 'bg-accent-soft/60' : 'hover:bg-accent-soft/30'}`}
                  >
                    <td className="py-2.5 pl-5">
                      <span className={priorityChipClass(task.priority)}>{task.priority}</span>
                    </td>
                    <td className="px-3 py-2.5 font-medium">
                      <span className="block truncate" title={task.action}>
                        {task.action}
                      </span>
                    </td>
                    <td className="truncate px-3 py-2.5 text-ink-muted" title={company}>{company}</td>
                    <td className="truncate px-3 py-2.5 text-ink-muted">{task.opportunityId ? task.projectName || '—' : '—'}</td>
                    <td className="truncate px-3 py-2.5 text-ink-muted">{task.owner || '—'}</td>
                    <td className="px-3 py-1.5 whitespace-nowrap">
                      <TaskDueCell task={task} />
                    </td>
                    {/* Fixed column: every triangle lines up, whatever the length of the date. */}
                    <td className="p-0 text-center" data-testid={`task-warning-${task.id}`}>
                      <WarningTriangle warning={warning} />
                    </td>
                    <td className="py-2 pr-5 pl-2" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center gap-1">
                      <select
                        aria-label={`Status of ${task.action}`}
                        value={task.status}
                        data-testid={`task-status-${task.id}`}
                        onChange={(e) => {
                          if (e.target.value === 'Done') {
                            setDoneAsk({ id: task.id, action: task.action })
                            return
                          }
                          setSaveError(null)
                          void saveTask(task.id, { status: e.target.value }).catch((err: unknown) => setSaveError(err instanceof Error ? err.message : 'Save failed'))
                        }}
                        className={`h-7 min-w-0 flex-1 rounded-md border px-1.5 text-[11px] font-semibold outline-none focus:ring-2 focus:ring-accent/30 ${STATUS_STYLE[task.status] ?? STATUS_STYLE.Open}`}
                      >
                        {TASK_STATUSES.map((s) => (
                          <option key={s}>{s}</option>
                        ))}
                      </select>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {!loading && visible.length === 0 && <p className="px-6 py-8 text-sm text-ink-muted">No tasks match these filters.</p>}
        </div>
        <Pagination {...view} onPage={(next) => setPageState({ key: filterKey, page: next })} noun={visible.length === 1 ? 'task' : 'tasks'} testId="tasks-pagination" />
      </ContentCard>

      <SideDrawer open={Boolean(selected)} onRequestClose={requestClose} label="Edit task" testId="task-drawer">
        {selected && (
          <TaskEditor
            ref={editorRef}
            mode="existing"
            task={selected}
            onClose={closeEditor}
            onDeleted={closeEditor}
            footerExtra={<ProfileLinkButton opportunityId={opportunities.some((o) => o.id === selected.opportunityId) ? selected.opportunityId : null} missingText="This task is not linked to an opportunity." tab="tasks" focus={{ task: selected.id }} />}
          />
        )}
      </SideDrawer>

      <NewTaskDrawer open={draftOpen} onClose={() => setDraftOpen(false)} onCreated={(created) => setNotice(`Task “${created.action}” created.`)} />

      <SideDrawer open={historyOpen} onRequestClose={() => setHistoryOpen(false)} label="Task History" width="max-w-[520px]" testId="task-history-drawer">
        <DrawerHeader
          title="Task History"
          subtitle="Completed, archived and deleted tasks"
          onClose={() => setHistoryOpen(false)}
          closeLabel="Close task history"
          actions={
            <button type="button" onClick={() => navigate('/tasks/history')} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/25 px-2.5 text-xs font-semibold text-white hover:bg-white/10" data-testid="task-history-view-all">
              <Expand className="h-3.5 w-3.5" /> View All
            </button>
          }
        />
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <PeriodFilterControl value={historyPeriod} onChange={setHistoryPeriod} allowLast30 testId="task-history-period" />
            <button type="button" onClick={() => setHistoryPeriod(LAST_30_DAYS)} disabled={isLast30(historyPeriod)} className="inline-flex h-9 items-center gap-1 rounded-lg border border-border bg-surface px-2.5 text-xs font-semibold text-ink-muted hover:text-ink disabled:opacity-40" data-testid="task-history-clear-filter">
              <X className="h-3.5 w-3.5" /> Clear filter
            </button>
          </div>
          <span className="text-xs font-semibold text-ink-muted">{history.length} task{history.length === 1 ? '' : 's'}</span>
        </div>
        <div ref={historyScroll} className="custom-scroll min-h-0 flex-1 overflow-y-auto">
          <TaskHistoryList rows={history} onRestored={(task) => setNotice(`“${task.action}” is open again.`)} />
        </div>
      </SideDrawer>
      <ConfirmDialog
        open={doneAsk != null}
        title="Mark this task as completed and move it to Task History?"
        message={doneAsk?.action ?? ''}
        confirmLabel="Complete Task"
        tone="default"
        onCancel={() => setDoneAsk(null)}
        onConfirm={() => {
          const ask = doneAsk
          setDoneAsk(null)
          if (!ask) return
          setSaveError(null)
          void saveTask(ask.id, { status: 'Done' })
            .then(() => setNotice(`“${ask.action}” moved to Task History.`))
            .catch((err: unknown) => setSaveError(err instanceof Error ? err.message : 'Save failed'))
        }}
      />
    </PageShell>
  )
}
