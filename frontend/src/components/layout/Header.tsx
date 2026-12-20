import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  Activity,
  Command,
  LogOut,
  Menu,
  Moon,
  Search,
  Stethoscope,
  Sun,
  UserRound,
} from 'lucide-react'
import { useTheme } from '../../context/ThemeContext'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { Button } from '../ui/button'

const PAGE_TITLES: Record<string, string> = {
  '/': 'Dashboard',
  '/upload': 'Upload prescriptions',
  '/documents': 'Prescription files',
  '/comparison': 'Medication comparison',
  '/review': 'Review queue',
  '/timeline': 'Timeline & handover',
  '/sharing': 'Sharing manager',
  '/quarantine': 'Quarantine',
  '/audit': 'Audit trail',
  '/lab': 'Constraint lab',
  '/ocr-lab': 'OCR lab',
  '/faq': 'FAQ & flag meanings',
  '/profile': 'Profile',
}

export function Header({ onOpenMenu, onOpenSearch }: { onOpenMenu: () => void; onOpenSearch: () => void }) {
  const { theme, toggleTheme } = useTheme()
  const { user, logout } = useAuth()
  const { toast } = useToast()
  const location = useLocation()
  const navigate = useNavigate()
  const title = PAGE_TITLES[location.pathname] || (location.pathname.startsWith('/review/') ? 'Review flag' : 'Cura')
  const initials = (user?.name || 'Cura')
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('')

  async function signOut() {
    await logout()
    toast({ title: 'Signed out', description: 'Your session cookie has been cleared.', variant: 'info' })
    navigate('/login/patient', { replace: true })
  }

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-[var(--bg)]/90 backdrop-blur-xl">
      <div className="mx-auto flex h-16 w-full max-w-[1600px] items-center gap-3 px-4 sm:px-6">
        <button
          type="button"
          onClick={onOpenMenu}
          className="rounded-xl border border-line bg-surface p-2.5 text-text lg:hidden"
          aria-label="Open navigation menu"
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
        </button>

        <Link to="/" className="flex items-center gap-2 lg:hidden" aria-label="Cura dashboard">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface text-primary">
            <Activity className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="font-display text-lg font-medium tracking-tight">Cura</span>
        </Link>

        <p className="hidden text-sm font-semibold text-muted lg:block">{title}</p>
        <span className="hidden h-4 w-px bg-line lg:block" aria-hidden="true" />

        <button
          type="button"
          onClick={onOpenSearch}
          className="group ml-auto flex h-10 min-w-0 flex-1 items-center gap-2 rounded-xl border border-line bg-surface px-3 text-left text-xs text-muted shadow-sm transition hover:border-primary/40 hover:text-text sm:max-w-md lg:ml-0"
          aria-label="Search pages and actions. Keyboard shortcut Control K."
          aria-keyshortcuts="Control+K Meta+K"
        >
          <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="truncate">Search pages and actions…</span>
          <kbd className="ml-auto hidden items-center gap-0.5 rounded-md border border-line bg-bg px-1.5 py-0.5 text-[10px] font-semibold text-muted sm:flex">
            <Command className="h-2.5 w-2.5" aria-hidden="true" />K
          </kbd>
        </button>

        <div className="ml-auto flex items-center gap-1.5">
          {user && (
            <Link
              to="/profile"
              className="hidden items-center gap-2 rounded-xl border border-line bg-surface px-2.5 py-1.5 text-xs font-semibold text-text transition hover:border-primary/40 sm:flex"
              aria-label={`Profile for ${user.name}, ${user.role}`}
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary-soft text-[10px] font-bold text-primary">
                {initials}
              </span>
              <span className="max-w-[120px] truncate">{user.name}</span>
              <span className="status-pill border-primary/30 bg-primary-soft/70 px-1.5 py-0 text-[10px] text-primary">
                {user.role === 'patient' ? (
                  <UserRound className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <Stethoscope className="h-3 w-3" aria-hidden="true" />
                )}
                {user.role}
              </span>
            </Link>
          )}

          <button
            type="button"
            onClick={toggleTheme}
            className="rounded-xl border border-line bg-surface p-2.5 text-text transition hover:bg-primary-soft/60"
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            aria-pressed={theme === 'dark'}
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
          </button>

          <Button variant="outline" size="icon" onClick={() => void signOut()} aria-label="Sign out">
            <LogOut className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </header>
  )
}
