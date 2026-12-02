import { useMemo } from 'react'
import { DocumentEntriesPanel } from '@/components/documents/DocumentEntriesPanel'
import type { DocumentScope } from '@/lib/documentEntries'
import type { CompanyRecord } from '@/types/companies'

/** Company documents only. Opportunity documents stay on their opportunity and are not copied here. */
export function CompanyDocumentsTab({ company, focusId = null }: { company: CompanyRecord; focusId?: string | null }) {
  const scope = useMemo<DocumentScope>(() => ({ kind: 'company', id: company.id }), [company.id])
  return <DocumentEntriesPanel scope={scope} scopeLabel={company.name} folder={company.name} focusId={focusId} testId="company-documents" />
}
