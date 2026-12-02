import { describe, expect, it } from 'vitest'
import { applyNavOrder, mergeNavOrderWithDefaults, moveNavId } from './navOrder'
import type { NavItem } from '@/data/constants'

const sample: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', path: '/', enabled: true },
  { id: 'opportunities', label: 'Opportunities', path: '/opportunities', enabled: true },
  { id: 'projects', label: 'Projects', path: '/projects', enabled: true },
  { id: 'reports', label: 'Reports', path: '/reports', enabled: true },
  { id: 'meetings', label: 'Meetings', path: '/meetings', enabled: true },
  { id: 'security', label: 'Security', path: '/security', enabled: true },
]

describe('navOrder', () => {
  it('uses defaults when saved order does not start with dashboard', () => {
    const defaults = sample.map((i) => i.id)
    const saved = ['meetings', 'security', 'dashboard', 'opportunities']
    expect(mergeNavOrderWithDefaults(defaults, saved)).toEqual(defaults)
  })

  it('keeps dashboard first when applying a valid saved order', () => {
    const ordered = applyNavOrder(sample, [
      'dashboard',
      'reports',
      'opportunities',
      'projects',
      'security',
    ])
    expect(ordered.map((i) => i.id)[0]).toBe('dashboard')
    expect(ordered.map((i) => i.id)).toContain('meetings')
  })

  it('moves an id within the list but pins dashboard at top', () => {
    const ids = sample.map((i) => i.id)
    const moved = moveNavId(ids, 0, 2)
    expect(moved[0]).toBe('dashboard')
  })

  it('inserts newly added ids before the next known default neighbor', () => {
    const defaults = ['dashboard', 'reports', 'meetings', 'security']
    const saved = ['dashboard', 'reports', 'security']
    expect(mergeNavOrderWithDefaults(defaults, saved)).toEqual([
      'dashboard',
      'reports',
      'meetings',
      'security',
    ])
  })
})

import { isLegacyDefaultOrder } from './navOrder'

describe('Dec 2026 default sidebar order', () => {
  const next = ['dashboard', 'companies', 'opportunities', 'tasks', 'email', 'meetings', 'relationships', 'reports', 'deal-leads', 'security']
  it('an untouched old default moves to the new default', () => {
    const old = ['dashboard', 'opportunities', 'deal-leads', 'companies', 'relationships', 'tasks', 'email', 'reports', 'meetings', 'security']
    expect(isLegacyDefaultOrder(old)).toBe(true)
    expect(mergeNavOrderWithDefaults(next, old)).toEqual(next)
    expect(mergeNavOrderWithDefaults(next, ['dashboard', 'opportunities', 'relationships', 'tasks', 'documents', 'email', 'reports', 'meetings', 'security'])).toEqual(next)
  })
  it('a customized order is kept', () => {
    const custom = ['dashboard', 'email', 'opportunities', 'deal-leads', 'companies', 'relationships', 'tasks', 'reports', 'meetings', 'security']
    expect(isLegacyDefaultOrder(custom)).toBe(false)
    expect(mergeNavOrderWithDefaults(next, custom)).toEqual(custom)
  })
})
