import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
} from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import newportLogo from '@/assets/newport-logo-light.png'
import newportCompass from '@/assets/newport-compass-light.png'
import {
  LayoutDashboard,
  Briefcase,
  Users,
  CheckSquare,
  Building2,
  Shield,
  FileText,
  BarChart3,
  ShieldCheck,
  UserCheck,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  GripVertical,
  Video,
  Settings,
  Mail,
} from 'lucide-react'
import { NAV_ITEMS, type NavItem } from '@/data/constants'
import { useAuth } from '@/auth/AuthContext'
import { fetchNavOrder, saveNavOrder } from '@/lib/api'
import { isLocalPersistence } from '@/lib/persistenceMode'
import {
  applyNavOrder,
  loadLocalNavOrder,
  mergeNavOrderWithDefaults,
  moveNavId,
  saveLocalNavOrder,
} from '@/lib/navOrder'
import { sessionOwnerKey } from '@/lib/ownerKey'
import { useEditorGuard } from '@/components/shared/EditorGuardContext'
import { DashboardSpreadsheetColumn } from '@/components/dashboard/DashboardSpreadsheetColumn'
import { useSpreadsheetColumns } from '@/components/dashboard/SpreadsheetColumnContext'
import { sidebarOffset } from '@/lib/dashboardSpreadsheets'
import type { LucideIcon } from 'lucide-react'

const ICONS: Record<string, LucideIcon> = {
  dashboard: LayoutDashboard,
  opportunities: Briefcase,
  'deal-leads': UserCheck,
  companies: Building2,
  relationships: Users,
  tasks: CheckSquare,
  sources: Building2,
  carriers: Shield,
  documents: FileText,
  email: Mail,
  reports: BarChart3,
  meetings: Video,
  security: ShieldCheck,
}

interface SidebarProps {
  collapsed: boolean
  onToggle: () => void
}

function visibleNavItems(): NavItem[] {
  return NAV_ITEMS.filter((item) => item.enabled)
}

export function Sidebar({ collapsed, onToggle }: SidebarProps) {
  const { signOut, signingOut, user } = useAuth()
  const { sheets, editCell, editHeader, removeSheet } = useSpreadsheetColumns()
  const onDashboard = useLocation().pathname === '/'
  const showSheets = !collapsed && onDashboard && sheets.length > 0
  const navigate = useNavigate()
  const editorGuard = useEditorGuard()
  const owner = sessionOwnerKey(user)
  const [orderIds, setOrderIds] = useState<string[]>(() =>
    visibleNavItems().map((item) => item.id),
  )
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [overIndex, setOverIndex] = useState<number | null>(null)
  const didDragRef = useRef(false)

  const baseItems = useMemo(() => visibleNavItems(), [])

  // Load this user's saved order (local first, then server when available)
  useEffect(() => {
    if (!user?.id) return
    const defaults = visibleNavItems().map((item) => item.id)
    const local = loadLocalNavOrder(owner)
    const initial = mergeNavOrderWithDefaults(defaults, local)
    setOrderIds(initial)
    if (local && initial.join('|') !== local.join('|')) {
      saveLocalNavOrder(owner, initial)
    }

    if (isLocalPersistence()) return

    void fetchNavOrder()
      .then((data) => {
        if (!data.order?.length) return
        const merged = mergeNavOrderWithDefaults(defaults, data.order)
        saveLocalNavOrder(owner, merged)
        setOrderIds(merged)
        // Persist corrected Dashboard-first order when server had a broken layout
        if (merged.join('|') !== data.order.join('|')) {
          void saveNavOrder(merged).catch(() => undefined)
        }
      })
      .catch(() => {
        // offline / unauthorized — keep local order
      })
  }, [user?.id, owner])

  const items = useMemo(
    () => applyNavOrder(baseItems, orderIds),
    [baseItems, orderIds],
  )

  const persistOrder = (nextIds: string[]) => {
    setOrderIds(nextIds)
    if (!user?.id) return
    saveLocalNavOrder(owner, nextIds)
    if (isLocalPersistence()) return
    void saveNavOrder(nextIds).catch(() => {
      // local already saved
    })
  }

  const onDragStart = (index: number) => (e: DragEvent) => {
    didDragRef.current = false
    setDragIndex(index)
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', String(index))
    // Improve drag ghost in some browsers
    if (e.currentTarget instanceof HTMLElement) {
      e.currentTarget.style.opacity = '0.55'
    }
  }

  const onDragEnd = (e: DragEvent) => {
    if (e.currentTarget instanceof HTMLElement) {
      e.currentTarget.style.opacity = ''
    }
    setDragIndex(null)
    setOverIndex(null)
  }

  const onDragOver = (index: number) => (e: DragEvent) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    if (overIndex !== index) setOverIndex(index)
  }

  const onDrop = (toIndex: number) => (e: DragEvent) => {
    e.preventDefault()
    const fromRaw = e.dataTransfer.getData('text/plain')
    const fromIndex = Number(fromRaw)
    if (!Number.isInteger(fromIndex) || fromIndex === toIndex) {
      setDragIndex(null)
      setOverIndex(null)
      return
    }
    didDragRef.current = true
    const movableIds = items.filter((item) => item.id !== 'dashboard').map((item) => item.id)
    persistOrder(['dashboard', ...moveNavId(movableIds, fromIndex, toIndex)])
    setDragIndex(null)
    setOverIndex(null)
  }

  return (
    <aside
      className="fixed inset-y-0 left-0 z-40 flex border-r border-navy-800 bg-navy-900 text-white transition-[width] duration-200"
      style={{ width: sidebarOffset(collapsed, sheets.length, onDashboard) }}
    >
      <div className={`flex h-full shrink-0 flex-col ${collapsed ? 'w-[72px]' : 'w-60'}`}>
      <div className={`flex items-center justify-center border-b border-navy-800 ${collapsed ? 'px-2 py-4' : 'px-4 py-4'}`}>
        {/* The real Newport artwork, light on the navy sidebar. A light application navigation that resets
            the Dashboard's view state; unsaved edits get the usual prompt and nothing reloads. */}
        <button
          type="button"
          onClick={() => {
            const go = () => void navigate('/', { state: { resetDashboard: Date.now() } })
            if (editorGuard) editorGuard.guardAction(go)
            else go()
          }}
          aria-label="Newport Specialty Partners — go to Dashboard"
          title="Dashboard"
          data-testid="sidebar-logo"
          className={`flex items-center justify-center rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-accent-muted ${collapsed ? 'h-11 w-11' : 'w-full px-1 py-1'}`}
        >
          {collapsed ? (
            <img src={newportCompass} alt="Newport Specialty Partners" className="h-10 w-10 object-contain" data-testid="sidebar-compass" />
          ) : (
            <img src={newportLogo} alt="Newport Specialty Partners" className="h-auto w-full max-w-[192px] object-contain" data-testid="sidebar-wordmark" />
          )}
        </button>
      </div>

      <nav className="custom-scroll flex-1 overflow-y-auto px-2 py-3" aria-label="Main">
        <ul className="space-y-0.5">
          {items.map((item) => {
            const Icon = ICONS[item.id] ?? Briefcase
            const pinned = item.id === 'dashboard'
            const movableIndex = items.filter((entry) => entry.id !== 'dashboard').findIndex((entry) => entry.id === item.id)
            const isDragging = !pinned && dragIndex === movableIndex
            const isOver = !pinned && overIndex === movableIndex && dragIndex !== null && dragIndex !== movableIndex
            return (
              <li
                key={item.id}
                draggable={!pinned}
                onDragStart={pinned ? undefined : onDragStart(movableIndex)}
                onDragEnd={pinned ? undefined : onDragEnd}
                onDragOver={pinned ? undefined : onDragOver(movableIndex)}
                onDrop={pinned ? undefined : onDrop(movableIndex)}
                className={`rounded-lg transition-[box-shadow,transform,opacity] ${
                  isDragging ? 'opacity-50' : ''
                } ${isOver ? 'ring-1 ring-accent/60 ring-offset-1 ring-offset-navy-900' : ''}`}
              >
                <NavLink
                  to={item.path}
                  end={item.path === '/'}
                  title={collapsed ? item.label : undefined}
                  onClick={(e) => {
                    if (didDragRef.current) {
                      e.preventDefault()
                      didDragRef.current = false
                      return
                    }
                    editorGuard?.guardClick(e, item.path)
                  }}
                  className={({ isActive }) =>
                    `group flex items-center gap-2 rounded-lg px-2 py-2.5 text-[13px] transition-colors ${
                      collapsed ? 'justify-center px-2' : ''
                    } ${
                      isActive
                        ? 'bg-accent/20 font-semibold text-white shadow-[inset_3px_0_0_0_#3d7eb8]'
                        : 'text-white/70 hover:bg-white/5 hover:text-white'
                    }`
                  }
                >
                  {!collapsed && !pinned && (
                    <span
                      className="flex h-5 w-4 shrink-0 cursor-grab items-center justify-center text-white/30 active:cursor-grabbing group-hover:text-white/55"
                      aria-hidden
                      title="Drag to reorder"
                    >
                      <GripVertical className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </span>
                  )}
                  {!collapsed && pinned && <span className="w-4 shrink-0" aria-hidden />}
                  <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.75} />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </NavLink>
              </li>
            )
          })}
        </ul>
      </nav>

      <div className="border-t border-navy-800 p-2">
        {!collapsed && user && (
          <p className="mb-1 truncate px-3 text-[11px] text-white/40">{user.name}</p>
        )}
        <NavLink
          to="/settings"
          title={collapsed ? 'Settings' : undefined}
          onClick={(e) => editorGuard?.guardClick(e, '/settings')}
          className={({ isActive }) =>
            `flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] transition-colors ${
              collapsed ? 'justify-center px-2' : ''
            } ${
              isActive
                ? 'bg-accent/20 font-semibold text-white'
                : 'text-white/55 hover:bg-white/5 hover:text-white'
            }`
          }
        >
          <Settings className="h-[18px] w-[18px] shrink-0" strokeWidth={1.75} />
          {!collapsed && <span>Settings</span>}
        </NavLink>
        <button
          type="button"
          disabled={signingOut}
          data-testid="sidebar-sign-out"
          onClick={() => {
            void signOut().finally(() => navigate('/login', { replace: true }))
          }}
          className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] text-white/55 transition-colors hover:bg-white/5 hover:text-white disabled:opacity-50 ${
            collapsed ? 'justify-center px-2' : ''
          }`}
          title={collapsed ? 'Sign out' : undefined}
        >
          <LogOut className="h-[18px] w-[18px] shrink-0" strokeWidth={1.75} />
          {!collapsed && <span>{signingOut ? 'Saving…' : 'Sign out'}</span>}
        </button>
        <button
          type="button"
          onClick={onToggle}
          className={`mt-1 flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] text-white/55 transition-colors hover:bg-white/5 hover:text-white ${
            collapsed ? 'justify-center px-2' : ''
          }`}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? (
            <PanelLeftOpen className="h-[18px] w-[18px]" strokeWidth={1.75} />
          ) : (
            <>
              <PanelLeftClose className="h-[18px] w-[18px]" strokeWidth={1.75} />
              <span>Collapse</span>
            </>
          )}
        </button>
      </div>
      </div>
      {showSheets && (
        <div className="flex h-full min-w-0 flex-1 overflow-x-auto border-l border-white/10 bg-[#07111f]">
          {sheets.map((sheet) => (
            <DashboardSpreadsheetColumn
              key={sheet.id}
              sheet={sheet}
              onCell={(rowIndex, columnIndex, value) => editCell(sheet.id, rowIndex, columnIndex, value)}
              onHeader={(columnIndex, value) => editHeader(sheet.id, columnIndex, value)}
              onRemove={() => removeSheet(sheet.id)}
            />
          ))}
        </div>
      )}
    </aside>
  )
}
