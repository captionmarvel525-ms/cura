import { useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  ClipboardCheck,
  Download,
  FileText,
  FlaskConical,
  GitCompareArrows,
  HelpCircle,
  History,
  LayoutDashboard,
  ScanText,
  Search,
  Share2,
  ShieldAlert,
  UploadCloud,
  UserRound,
  type LucideIcon,
} from 'lucide-react'
import { Modal } from '../ui/modal'
import { Input } from '../ui/input'
import { useAuth } from '../../context/AuthContext'
import { downloadHandover } from '../../lib/api'
import { useToast } from '../../context/ToastContext'
import { cn } from '../../lib/utils'

interface CommandItem {
  id: string
  label: string
  hint: string
  icon: LucideIcon
  run: () => void
}

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const navigate = useNavigate()
  const { user, isPatient } = useAuth()
  const { toast } = useToast()

  const items = useMemo<CommandItem[]>(() => {
    const q = query.trim().toLowerCase()
    const pages: CommandItem[] = [
      { id: 'dashboard', label: 'Dashboard', hint: 'Bento overview and 9-stage pipeline', icon: LayoutDashboard, run: () => navigate('/') },
      ...(isPatient ? [{ id: 'upload', label: 'Upload prescriptions', hint: 'Drag-drop, camera, OCR review', icon: UploadCloud, run: () => navigate('/upload') }] : []),
      { id: 'documents', label: 'Documents', hint: 'Preview grid, files and source lines', icon: FileText, run: () => navigate('/documents') },
      { id: 'comparison', label: 'Medication comparison', hint: 'Medicines by visit with flags', icon: GitCompareArrows, run: () => navigate('/comparison') },
      ...(user?.role === 'professional' ? [{ id: 'review', label: 'Review queue', hint: 'Assigned and shared flags', icon: ClipboardCheck, run: () => navigate('/review') }] : []),
      { id: 'timeline', label: 'Timeline & handover PDF', hint: 'Visits, source refs and printable PDF', icon: History, run: () => navigate('/timeline') },
      { id: 'sharing', label: 'Sharing manager', hint: 'Active grants and revoke access', icon: Share2, run: () => navigate('/sharing') },
      { id: 'quarantine', label: 'Quarantine', hint: 'Rejected rows and plain reasons', icon: ShieldAlert, run: () => navigate('/quarantine') },
      { id: 'ocr-lab', label: 'OCR lab', hint: 'Pick an engine, toggle preprocessing', icon: ScanText, run: () => navigate('/ocr-lab') },
      { id: 'lab', label: 'Constraint lab', hint: 'C04 validation and C06 accessibility', icon: FlaskConical, run: () => navigate('/lab') },
      { id: 'faq', label: 'FAQ & flag meanings', hint: 'What every flag means', icon: HelpCircle, run: () => navigate('/faq') },
      { id: 'profile', label: 'Profile', hint: 'Your details and accessibility settings', icon: UserRound, run: () => navigate('/profile') },
    ]

    const actions: CommandItem[] = []
    if (isPatient && user?.patient_id) {
      actions.push({
        id: 'download-pdf',
        label: 'Download handover PDF',
        hint: 'Printable clinician handover',
        icon: Download,
        run: () => {
          void downloadHandover(user.patient_id as string).catch((error: Error) =>
            toast({ title: 'PDF not generated', description: error.message, variant: 'error' }),
          )
        },
      })
    }

    return [...pages, ...actions].filter((item) => !q || `${item.label} ${item.hint}`.toLowerCase().includes(q))
  }, [query, navigate, isPatient, user, toast])

  function close() {
    setQuery('')
    setActive(0)
    onClose()
  }

  function choose(index: number) {
    const item = items[index]
    if (!item) return
    close()
    item.run()
  }

  return (
    <Modal
      open={open}
      onClose={close}
      title="Search Cura"
      description="Jump to a page or action. Use arrow keys and Enter."
      size="md"
      initialFocusRef={inputRef}
      footer={
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted">
          <span><kbd className="inline-flex rounded border border-line bg-bg px-1 py-0.5">↑↓</kbd> navigate</span>
          <span><kbd className="inline-flex rounded border border-line bg-bg px-1 py-0.5">Enter</kbd> open</span>
          <span><kbd className="inline-flex rounded border border-line bg-bg px-1 py-0.5">Esc</kbd> close</span>
          <span className="ml-auto">Synthetic data · not medical advice</span>
        </div>
      }
    >
      <label htmlFor="command-search" className="sr-only">
        Search pages and actions
      </label>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted" aria-hidden="true" />
        <Input
          ref={inputRef}
          id="command-search"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setActive(0)
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault()
              setActive((index) => Math.min(index + 1, items.length - 1))
            } else if (event.key === 'ArrowUp') {
              event.preventDefault()
              setActive((index) => Math.max(index - 1, 0))
            } else if (event.key === 'Enter') {
              event.preventDefault()
              choose(active)
            }
          }}
          placeholder="Type to search…"
          className="pl-9"
          role="combobox"
          aria-expanded="true"
          aria-controls="command-results"
          aria-autocomplete="list"
          aria-activedescendant={items[active] ? `command-${items[active].id}` : undefined}
        />
      </div>
      <ul id="command-results" role="listbox" aria-label="Search results" className="mt-3 space-y-1">
        {items.map((item, index) => {
          const Icon = item.icon
          return (
            <li
              key={item.id}
              id={`command-${item.id}`}
              role="option"
              aria-selected={index === active}
              onMouseEnter={() => setActive(index)}
              onClick={() => choose(index)}
              className={cn(
                'flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 transition',
                index === active ? 'border-primary/40 bg-primary-soft/70' : 'border-transparent hover:bg-primary-soft/40',
              )}
            >
              <Icon className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-text">{item.label}</span>
                <span className="block truncate text-[11px] text-muted">{item.hint}</span>
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
            </li>
          )
        })}
        {items.length === 0 && (
          <li className="rounded-xl border border-dashed border-line px-4 py-8 text-center text-sm text-muted">
            No matches. Try “timeline”, “handover” or “OCR”.
          </li>
        )}
      </ul>
    </Modal>
  )
}
