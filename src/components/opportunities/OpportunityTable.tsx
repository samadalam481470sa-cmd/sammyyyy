import type { KeyboardEvent, ReactNode } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { InitialsAvatar } from '@/components/shared/Overlay'
import { WarningTriangle } from '@/components/shared/WarningTriangle'
import { badgeClass, stageBadge, statusBadge } from '@/utils/badges'
import { formatCurrency, formatDate } from '@/utils/dashboard'
import { dealIdFromOpportunity } from '@/lib/dealId'
import { nextSort, type OpportunityRowState, type OpportunitySort, type OpportunitySortKey } from '@/lib/opportunityOrder'
import type { DealWarning } from '@/lib/attention'
import { opportunityCompanyName } from '@/lib/companies'
import { useCompanies } from '@/hooks/useCompanyData'

/** The warning icon from the row's highest attention category (same colors as everywhere else). */
export function rowWarning(row: OpportunityRowState): DealWarning | null {
  if (row.overdue) return { level: 'red', reason: 'Next action overdue', detail: `${row.nextAction || 'Task'} was due ${formatDate(row.nextActionDate)}` }
  if (row.noLead) return { level: 'red', reason: 'No deal owner assigned', detail: 'No deal lead is assigned to this deal' }
  if (row.noNextAction) return { level: 'amber', reason: 'No next action assigned', detail: 'No unfinished follow-up task is linked to this deal' }
  if (row.dueSoon) return { level: 'navy', reason: 'Upcoming deadline within 7 days', detail: `${row.nextAction || 'Task'} is due ${formatDate(row.nextActionDate)}` }
  return null
}

/** Due date cell: red date with "N days overdue" under it; blue-soon and others stay plain. */
export function DueDateCell({ row }: { row: Pick<OpportunityRowState, 'overdue' | 'overdueDays' | 'nextActionDate'> }) {
  if (!row.nextActionDate) return <span className="text-ink-subtle">—</span>
  if (!row.overdue) return <span className="text-ink-muted">{formatDate(row.nextActionDate)}</span>
  return (
    <span className="block leading-tight" data-testid="due-overdue">
      <span className="block font-semibold text-[var(--color-danger)]">{formatDate(row.nextActionDate)}</span>
      <span className="block text-[11px] text-[var(--color-danger)]">{row.overdueDays === 1 ? '1 day overdue' : `${row.overdueDays} days overdue`}</span>
    </span>
  )
}

export function LeadCell({ row }: { row: OpportunityRowState }) {
  const lead = row.opp.dealLead?.trim()
  if (!lead) {
    const urgent = row.noLead
    return (
      <span className="flex min-w-0 items-center gap-1.5" title="No deal lead">
        <InitialsAvatar name={null} size="xs" tone={urgent ? 'danger' : 'navy'} />
        <span className={`truncate ${urgent ? 'font-semibold text-[var(--color-danger)]' : 'text-ink-muted'}`}>No deal lead</span>
      </span>
    )
  }
  return (
    <span className="flex min-w-0 items-center gap-1.5" title={lead}>
      <InitialsAvatar name={lead} size="xs" />
      <span className="truncate text-ink">{lead}</span>
    </span>
  )
}

export function NextActionCell({ row }: { row: OpportunityRowState }) {
  if (row.nextAction) return <span className="block truncate text-ink" title={row.nextAction}>{row.nextAction}</span>
  if (row.noNextAction) return <span className="font-semibold text-[#b7791f]">No next action</span>
  return <span className="text-ink-subtle">—</span>
}

interface Column {
  key: OpportunitySortKey
  label: string
  className: string
  width: string
  align?: 'right'
  render: (row: OpportunityRowState) => ReactNode
}

export interface OpportunityTableProps {
  rows: OpportunityRowState[]
  showDealId?: boolean
  showCompany?: boolean
  sort?: OpportunitySort | null
  /** Omit to make headers plain text. */
  onSort?: (next: OpportunitySort | null) => void
  onOpen: (id: string) => void
  selectedId?: string | null
  testId?: string
  minWidth?: string
  fill?: boolean
}

/** Opportunity table used by the Opportunities page, Company Profile and Dashboard. */
export function OpportunityTable({ rows, showDealId = true, showCompany = true, sort = null, onSort, onOpen, selectedId, testId = 'opportunities-table', minWidth = 'min-w-[1070px]', fill }: OpportunityTableProps) {
  const companies = useCompanies()
  const columns: Column[] = [
    ...(showDealId
      ? [{
          key: 'dealId' as const,
          label: 'Deal ID',
          width: 'w-[120px]',
          className: 'py-2.5 pr-2 pl-5 font-semibold text-navy-900',
          render: (row: OpportunityRowState) => (
            <span className="flex min-w-0 items-center gap-1.5 leading-5">
              <span className="min-w-0 truncate">{dealIdFromOpportunity(row.opp)}</span>
              <WarningTriangle warning={rowWarning(row)} className="self-center" />
            </span>
          ),
        }]
      : []),
    {
      key: 'projectName',
      label: 'Project Name',
      width: showDealId ? 'w-[10%]' : 'w-[16%]',
      // Without a Deal ID column the warning sits beside the name; the cell is a plain flex row (no
      // truncate on the cell itself) so the icon lines up exactly like the Deal ID cell does.
      className: showDealId ? 'truncate px-2 py-2.5 font-medium text-ink' : 'overflow-hidden py-2.5 pr-2 pl-5 font-medium text-ink',
      render: (row) =>
        showDealId ? (
          row.opp.projectName
        ) : (
          // Fixed icon slot at the end of the cell: every warning lines up in one column whatever the
          // name's length, and a long name truncates before the slot instead of pushing the icon.
          <span className="flex min-w-0 items-center gap-1.5 leading-5">
            <span className="min-w-0 flex-1 truncate" title={row.opp.projectName}>{row.opp.projectName}</span>
            <span className="inline-flex h-5 w-4 shrink-0 items-center justify-center" data-testid="pipeline-warning-slot">
              <WarningTriangle warning={rowWarning(row)} />
            </span>
          </span>
        ),
    },
    ...(showCompany ? [{ key: 'company' as const, label: 'Company', width: 'w-[9%]', className: 'truncate px-2 py-2.5 text-ink-muted', render: (row: OpportunityRowState) => opportunityCompanyName(row.opp, companies.items) }] : []),
    { key: 'status', label: 'Status', width: 'w-[96px]', className: 'px-2 py-2.5', render: (row) => <span className={badgeClass(statusBadge(row.opp.status))}>{row.opp.status}</span> },
    { key: 'stage', label: 'Stage', width: 'w-[176px]', className: 'px-2 py-2.5', render: (row) => <span className={`${badgeClass(stageBadge(row.opp.stage))} whitespace-nowrap`} data-testid="opportunity-stage-pill">{row.opp.stage}</span> },
    { key: 'lead', label: 'Deal Lead', width: 'w-[150px]', className: 'px-2 py-2.5', render: (row) => <LeadCell row={row} /> },
    { key: 'nwp', label: 'NWP', width: 'w-[66px]', align: 'right', className: 'px-2 py-2.5 text-right tabular-nums', render: (row) => formatCurrency(row.opp.nwp) },
    { key: 'pfEbitda', label: 'PF EBITDA', width: 'w-[86px]', align: 'right', className: 'px-2 py-2.5 text-right tabular-nums', render: (row) => formatCurrency(row.opp.pfEbitda) },
    { key: 'nextAction', label: 'Next Action', width: '', className: 'min-w-0 px-3 py-2.5', render: (row) => <NextActionCell row={row} /> },
    { key: 'due', label: 'Due Date', width: 'w-[112px]', className: 'py-2.5 pr-5 pl-2 whitespace-nowrap', render: (row) => <DueDateCell row={row} /> },
  ]
  const onKey = (event: KeyboardEvent<HTMLTableRowElement>, id: string) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onOpen(id)
    }
  }
  return (
    <table className={`w-full ${minWidth} table-fixed text-left text-sm ${fill ? 'h-full' : ''}`} data-testid={testId}>
      <colgroup>
        {columns.map((col) => (
          <col key={col.key} className={col.width || undefined} />
        ))}
      </colgroup>
      <thead className="sticky top-0 z-10 bg-surface text-[11px] tracking-[0.06em] text-ink-subtle uppercase shadow-[inset_0_-1px_0_var(--color-border)]">
        <tr>
          {columns.map((col, i) => {
            const active = sort?.key === col.key
            const pad = i === 0 ? 'py-3 pr-2 pl-5' : i === columns.length - 1 ? 'py-3 pr-5 pl-2' : 'px-2 py-3'
            return (
              <th key={col.key} className={`${pad} font-semibold ${col.align === 'right' ? 'text-right' : ''}`} aria-sort={active ? (sort!.dir === 'asc' ? 'ascending' : 'descending') : undefined}>
                {onSort ? (
                  <button
                    type="button"
                    onClick={() => onSort(nextSort(sort, col.key))}
                    className={`inline-flex items-center gap-1 uppercase hover:text-ink ${active ? 'text-navy-900' : ''}`}
                    data-testid={`sort-${col.key}`}
                    title="Sort"
                  >
                    {col.label}
                    {active && (sort!.dir === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
                  </button>
                ) : (
                  col.label
                )}
              </th>
            )
          })}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const active = selectedId === row.opp.id
          return (
            <tr
              key={row.opp.id}
              tabIndex={0}
              data-testid={`opportunity-row-${row.opp.id}`}
              aria-selected={active}
              onClick={() => onOpen(row.opp.id)}
              onKeyDown={(event) => onKey(event, row.opp.id)}
              className={`cursor-pointer border-b border-border/70 ${active ? 'bg-accent-soft/60' : 'hover:bg-accent-soft/30'}`}
            >
              {columns.map((col) => (
                <td key={col.key} className={col.className}>
                  {col.render(row)}
                </td>
              ))}
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
