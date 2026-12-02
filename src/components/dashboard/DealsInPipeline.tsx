import { OpportunityTable } from '@/components/opportunities/OpportunityTable'
import type { OpportunityRowState } from '@/lib/opportunityOrder'

interface DealsInPipelineProps {
  /** Null until a status, stage or Needs Attention filter is chosen. */
  rows: OpportunityRowState[] | null
  total: number
  onOpen: (id: string) => void
  onViewAll: () => void
}

export const DEALS_IN_PIPELINE_LIMIT = 8

/** Dashboard list of matching deals in attention order (overdue, no lead, no next action, due soon). */
export function DealsInPipeline({ rows, total, onOpen, onViewAll }: DealsInPipelineProps) {
  return (
    <section className="rounded-xl border border-border bg-surface shadow-(--shadow-card)" data-testid="deals-in-pipeline">
      <div className="flex items-end justify-between gap-3 border-b border-border px-5 py-4">
        <div>
          <h2 className="font-brand text-lg font-bold text-navy-900">Deals in Pipeline</h2>
          {rows && (
            <p className="mt-0.5 text-sm text-ink-muted">
              {total > rows.length ? `Showing ${rows.length} of ${total} matching deals` : `${total} matching deal${total === 1 ? '' : 's'}`}
            </p>
          )}
        </div>
        {rows && total > rows.length && (
          <button type="button" onClick={onViewAll} className="text-sm font-semibold text-navy-900 hover:underline" data-testid="deals-in-pipeline-view-all">
            View all in Opportunities
          </button>
        )}
      </div>
      {!rows ? (
        <p className="px-5 py-10 text-center text-sm text-ink-muted" data-testid="deals-in-pipeline-empty">
          Select a status or acquisition stage above to view matching opportunities.
        </p>
      ) : rows.length === 0 ? (
        <p className="px-5 py-10 text-center text-sm text-ink-muted">No opportunities match this selection.</p>
      ) : (
        <div className="custom-scroll overflow-x-auto">
          <OpportunityTable rows={rows} showDealId={false} onOpen={onOpen} testId="priority-deals-table" minWidth="min-w-[990px]" />
        </div>
      )}
    </section>
  )
}
