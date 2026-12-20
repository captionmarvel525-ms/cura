import { Link, NavLink } from 'react-router-dom'
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  FileText,
  FlaskConical,
  GitCompareArrows,
  HelpCircle,
  History,
  LayoutDashboard,
  ScanText,
  ScrollText,
  ShieldAlert,
  Share2,
  UploadCloud,
  UserRound,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { cn } from '../../lib/utils'

interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  roles: ('patient' | 'professional')[]
  shortcut: string
}

const NAV: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, roles: ['patient', 'professional'], shortcut: 'Alt+1' },
  { to: '/upload', label: 'Upload', icon: UploadCloud, roles: ['patient'], shortcut: 'Alt+2' },
  { to: '/documents', label: 'Documents', icon: FileText, roles: ['patient', 'professional'], shortcut: 'Alt+3' },
  { to: '/comparison', label: 'Compare', icon: GitCompareArrows, roles: ['patient', 'professional'], shortcut: 'Alt+4' },
  { to: '/review', label: 'Review queue', icon: ClipboardCheck, roles: ['professional'], shortcut: 'Alt+5' },
  { to: '/timeline', label: 'Timeline & PDF', icon: History, roles: ['patient', 'professional'], shortcut: 'Alt+6' },
  { to: '/sharing', label: 'Sharing', icon: Share2, roles: ['patient', 'professional'], shortcut: 'Alt+7' },
  { to: '/quarantine', label: 'Quarantine', icon: ShieldAlert, roles: ['patient', 'professional'], shortcut: 'Alt+8' },
  { to: '/audit', label: 'Audit trail', icon: ScrollText, roles: ['patient', 'professional'], shortcut: 'Alt+9' },
  { to: '/ocr-lab', label: 'OCR lab', icon: ScanText, roles: ['patient', 'professional'], shortcut: '' },
  { to: '/lab', label: 'Constraint lab', icon: FlaskConical, roles: ['patient', 'professional'], shortcut: '' },
  { to: '/faq', label: 'FAQ', icon: HelpCircle, roles: ['patient', 'professional'], shortcut: '' },
  { to: '/profile', label: 'Profile', icon: UserRound, roles: ['patient', 'professional'], shortcut: '' },
]

export function Sidebar() {
  const [collapsed, setCollapsed] = useState(false)
  const { user } = useAuth()

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem('cura-sidebar') === 'collapsed')
    } catch {
      /* storage unavailable */
    }
  }, [])

  function toggle() {
    setCollapsed((value) => {
      const next = !value
      try {
        localStorage.setItem('cura-sidebar', next ? 'collapsed' : 'open')
      } catch {
        /* storage unavailable */
      }
      return next
    })
  }

  const items = NAV.filter((item) => user && item.roles.includes(user.role))

  return (
    <aside
      className={cn(
        'sticky top-[6.25rem] hidden h-[calc(100vh-6.75rem)] shrink-0 flex-col pb-4 pl-4 pt-6 lg:flex',
        collapsed ? 'w-[92px]' : 'w-[264px]',
      )}
      aria-label="Primary sidebar"
    >
      <div className="flex min-h-0 flex-1 flex-col rounded-3xl border border-line bg-surface/75 p-3 shadow-soft backdrop-blur-xl">
        <Link
          to="/"
          className={cn('flex items-center gap-2.5 rounded-2xl px-2 py-2.5 transition hover:bg-primary-soft/50', collapsed && 'justify-center')}
          aria-label="Cura dashboard"
        >
          <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line bg-surface text-primary shadow-soft">
            <Activity className="h-5 w-5" aria-hidden="true" />
          </span>
          {!collapsed && (
            <span className="min-w-0">
              <span className="block font-display text-lg font-medium leading-tight tracking-tight">Cura</span>
              <span className="block truncate text-[10px] font-medium text-muted">Medication reconciliation</span>
            </span>
          )}
        </Link>

        <nav className="mt-4 min-h-0 flex-1 space-y-1 overflow-y-auto" aria-label="Main navigation">
          {items.map((item) => {
            const Icon = item.icon
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                data-shortcut={item.shortcut}
                title={collapsed ? item.label : undefined}
                className={({ isActive }) =>
                  cn(
                    'group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition',
                    collapsed && 'justify-center px-0',
                    isActive
                      ? 'bg-primary text-[var(--primary-contrast)] shadow-[0_10px_20px_-14px_var(--primary)]'
                      : 'text-muted hover:bg-primary-soft/60 hover:text-text',
                  )
                }
              >
                <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </NavLink>
            )
          })}
        </nav>

        <div className="mt-3 space-y-2">
          {!collapsed && (
            <div className="rounded-xl border border-warning/25 bg-warning-soft/50 px-3 py-2 text-[10px] leading-relaxed text-warning">
              <strong className="block text-[11px]">Synthetic demo</strong>
              No real patient data. No medical advice.
            </div>
          )}
          <button
            type="button"
            onClick={toggle}
            aria-expanded={!collapsed}
            aria-controls="main-content"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className={cn(
              'flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-muted transition hover:bg-primary-soft/60 hover:text-text',
              collapsed && 'justify-center px-0',
            )}
          >
            {collapsed ? <ChevronRight className="h-4 w-4" aria-hidden="true" /> : <ChevronLeft className="h-4 w-4" aria-hidden="true" />}
            {!collapsed && 'Collapse'}
          </button>
        </div>
      </div>
    </aside>
  )
}

export function MobileNav({ onNavigate }: { onNavigate?: () => void }) {
  const { user } = useAuth()
  const items = NAV.filter((item) => user && item.roles.includes(user.role))
  return (
    <nav aria-label="Mobile navigation" className="space-y-1">
      {items.map((item) => {
        const Icon = item.icon
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-semibold transition',
                isActive ? 'bg-primary text-[var(--primary-contrast)]' : 'text-muted hover:bg-primary-soft/60 hover:text-text',
              )
            }
          >
            <Icon className="h-5 w-5" aria-hidden="true" />
            {item.label}
          </NavLink>
        )
      })}
    </nav>
  )
}
