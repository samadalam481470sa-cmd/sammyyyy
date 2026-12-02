export const COMPANY_STATUS_CHIP: Record<string, string> = {
  Active: 'bg-[#e6f4ec] text-[#1f6b4a]',
  Inactive: 'bg-[#eef0f3] text-[#5a6577]',
  'Do Not Contact': 'bg-[#fbe9e7] text-[#a8321f]',
}
export const companyStatusChip = (status: string) => COMPANY_STATUS_CHIP[status] ?? 'bg-canvas text-ink-muted'
