import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import {
  Accessibility,
  AlertTriangle,
  CheckCircle2,
  Download,
  FileWarning,
  FlaskConical,
  Keyboard,
  Loader2,
  UploadCloud,
} from 'lucide-react'
import { API_URL, api } from '../lib/api'
import type { ImportResult } from '../lib/types'
import { useAuth } from '../context/AuthContext'
import { useA11y } from '../context/A11yContext'
import { useToast } from '../context/ToastContext'
import { PageHeader } from '../components/PageHeader'
import { Button } from '../components/ui/button'
import { Label, Textarea } from '../components/ui/input'
import { Switch } from '../components/ui/switch'
import { Skeleton } from '../components/ui/skeleton'
import { cn } from '../lib/utils'

const SAMPLE = `drug,strength,unit,frequency,duration_days,start_date
Amlodipine,5,mg,OD,30,2026-05-20
Atorvastatin,-50,mg,HS,90,32 Oct 2026
Metformin,not-a-number,mg,BD,30,2026-05-20
,500,mg,BD,30,2026-05-20
Metformin,500,mg,BD,30,2026-05-20
Metformin,500,mg,BD,30,2026-05-20
Amlodipine,5,mg,OD,30,2026-05-20`

export default function Lab() {
  const { isPatient } = useAuth()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const { keyboardHints, contrast, largeText, setKeyboardHints, setContrast, setLargeText, reset } = useA11y()
  const [content, setContent] = useState(SAMPLE)
  const [filename, setFilename] = useState('sample_bad.csv')
  const [format, setFormat] = useState<'csv' | 'json'>('csv')
  const [result, setResult] = useState<ImportResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [injecting, setInjecting] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const stats = useQuery({ queryKey: ['lab-stats'], queryFn: () => api.labStats() })

  async function refresh() {
    setResult(null)
    void queryClient.invalidateQueries({ queryKey: ['lab-stats'] })
    void queryClient.invalidateQueries({ queryKey: ['quarantine'] })
    void queryClient.invalidateQueries({ queryKey: ['audit'] })
    void queryClient.invalidateQueries({ queryKey: ['documents'] })
    void queryClient.invalidateQueries({ queryKey: ['comparison'] })
    void queryClient.invalidateQueries({ queryKey: ['meta'] })
  }

  async function runImport() {
    setBusy(true)
    try {
      const response = await api.importData({ content, filename, format, clinic: 'Constraint lab' })
      setResult(response)
      toast({
        title: response.message,
        description: `${response.total} row(s) processed. Valid rows were saved; invalid rows were quarantined.`,
        variant: response.quarantined ? 'info' : 'success',
      })
      await refresh()
    } catch (error) {
      toast({ title: 'Import could not run', description: error instanceof Error ? error.message : 'Check the file.', variant: 'error' })
    } finally {
      setBusy(false)
    }
  }

  async function injectBad() {
    setInjecting(true)
    try {
      const response = await api.injectBad()
      setResult(response)
      toast({
        title: response.message,
        description: 'The deliberate bad rows went to Quarantine with reasons and audit entries.',
        variant: 'info',
      })
      await refresh()
    } catch (error) {
      toast({ title: 'Could not inject sample', description: error instanceof Error ? error.message : 'Try again.', variant: 'error' })
    } finally {
      setInjecting(false)
    }
  }

  async function loadSample() {
    try {
      const response = await fetch(`${API_URL}/samples/sample_bad.csv`)
      if (!response.ok) throw new Error('sample_bad.csv is not available')
      setContent(await response.text())
      setFilename('sample_bad.csv')
      setFormat('csv')
      toast({ title: 'Sample loaded', description: 'Ready to validate. Nothing has been saved yet.', variant: 'info' })
    } catch (error) {
      toast({ title: 'Sample unavailable', description: error instanceof Error ? error.message : 'Start the backend first.', variant: 'error' })
    }
  }

  async function readFile(file: File) {
    const text = await file.text()
    setContent(text)
    setFilename(file.name)
    setFormat(/\.json$/i.test(file.name) ? 'json' : 'csv')
  }

  if (!isPatient) {
    return (
      <div className="space-y-5">
        <PageHeader
          eyebrow="C04 · C06 verification"
          title="Constraint lab"
          description="The write-side labs are available to patient accounts only, because imports create prescription documents. You can still inspect the accessibility constraints."
        />
        <AccessibilityPanel
          keyboardHints={keyboardHints}
          contrast={contrast}
          largeText={largeText}
          setKeyboardHints={setKeyboardHints}
          setContrast={setContrast}
          setLargeText={setLargeText}
          reset={reset}
        />
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="C04 · C06 verification"
        title="Constraint lab"
        description="Prove the two required constraints end to end: malformed data is quarantined with a reason while valid rows continue, and the workflow remains keyboard-only with AA contrast."
        actions={
          <>
            <a href={`${API_URL}/samples/sample_bad.csv`} download className="inline-flex h-9 items-center gap-2 rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-text hover:border-primary/40">
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Download sample_bad.csv
            </a>
            <Link to="/quarantine" className="inline-flex h-9 items-center gap-2 rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-text hover:border-primary/40">
              <FileWarning className="h-3.5 w-3.5" aria-hidden="true" />
              Open quarantine
            </Link>
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {(stats.isLoading
          ? [
              ['Documents', 'Not yet'],
              ['Medication lines', 'Not yet'],
              ['Flags', 'Not yet'],
              ['Quarantined', 'Not yet'],
            ]
          : [
              ['Documents', String(stats.data?.counts.documents ?? 0)],
              ['Medication lines', String(stats.data?.counts.medlines ?? 0)],
              ['Flags', String(stats.data?.counts.flags ?? 0)],
              ['Quarantined', String(stats.data?.counts.quarantine ?? 0)],
            ]
        ).map(([label, value]) => (
          <div key={label} className="surface-card rounded-2xl p-4">
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted">{label}</p>
            <p className="mt-2 text-2xl font-extrabold tabular-nums">{value}</p>
          </div>
        ))}
      </div>

      <section className="surface-card rounded-2xl p-5" aria-labelledby="c04-heading">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-warning-soft text-warning">
            <FlaskConical className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h2 id="c04-heading" className="text-sm font-bold">C04 · Invalid data is quarantined, valid rows continue</h2>
            <p className="text-[11px] text-muted">Pydantic validates every boundary. Negative strengths are never flipped; bad dates and duplicates are rejected with a reason.</p>
          </div>
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
          <div>
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-[150px]">
                <Label htmlFor="lab-format">Format</Label>
                <select
                  id="lab-format"
                  value={format}
                  onChange={(event) => setFormat(event.target.value as 'csv' | 'json')}
                  className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm"
                >
                  <option value="csv">CSV</option>
                  <option value="json">JSON</option>
                </select>
              </div>
              <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()}>
                <UploadCloud className="h-3.5 w-3.5" aria-hidden="true" />
                Choose a file
              </Button>
              <Button variant="ghost" size="sm" onClick={() => void loadSample()}>
                Load sample
              </Button>
              <input
                ref={fileRef}
                type="file"
                accept=".csv,.json,text/csv,application/json"
                className="sr-only"
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  if (file) void readFile(file)
                  event.target.value = ''
                }}
              />
            </div>
            <div className="mt-3">
              <Label htmlFor="lab-content">Rows to validate ({filename})</Label>
              <Textarea
                id="lab-content"
                value={content}
                onChange={(event) => setContent(event.target.value)}
                className="min-h-[230px] font-mono text-[11px] leading-relaxed"
                spellCheck={false}
              />
              <p className="mt-1 text-[10px] text-muted">
                Deliberately malformed rows are kept exactly as typed. Nothing is coerced, and duplicates are quarantined.
              </p>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button onClick={() => void runImport()} disabled={busy || !content.trim()}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <FlaskConical className="h-4 w-4" aria-hidden="true" />}
                Validate and import
              </Button>
              <Button variant="warning" onClick={() => void injectBad()} disabled={injecting}>
                {injecting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <AlertTriangle className="h-4 w-4" aria-hidden="true" />}
                Inject bad dataset
              </Button>
            </div>
          </div>

          <div className="space-y-3">
            <div className="rounded-2xl border border-line bg-bg/50 p-3">
              <h3 className="text-xs font-bold">Live before / after counts</h3>
              {result ? (
                <div className="mt-2 grid grid-cols-3 gap-2 text-center">
                  {(['documents', 'medlines', 'quarantine'] as const).map((key) => (
                    <div key={key} className="rounded-xl border border-line bg-surface p-2">
                      <p className="text-[9px] font-bold uppercase tracking-[0.1em] text-muted">{key}</p>
                      <p className="mt-1 text-[10px] text-muted">{result.before[key]}</p>
                      <p className="text-lg font-extrabold tabular-nums">{result.after[key]}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-[11px] leading-relaxed text-muted">Run an import to see the before and after counts for documents, medication lines and quarantine.</p>
              )}
              {result && (
                <p className="mt-2 text-[11px] font-semibold">
                  {result.saved} saved · {result.quarantined} quarantined · {result.total} total
                </p>
              )}
            </div>

            <div className="rounded-2xl border border-line bg-bg/50 p-3">
              <h3 className="text-xs font-bold">Validation rules</h3>
              <ul className="mt-2 space-y-1.5">
                {(stats.data?.validation_rules || []).map((rule) => (
                  <li key={rule} className="flex items-start gap-1.5 text-[11px] leading-relaxed text-muted">
                    <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-verified" aria-hidden="true" />
                    {rule}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        {result && (
          <div className="mt-4">
            <h3 className="text-xs font-bold">Quarantined in this run</h3>
            {result.items.length === 0 ? (
              <p className="mt-1.5 rounded-xl border border-dashed border-line px-3 py-4 text-center text-[11px] text-muted">
                Every row was valid. Nothing was quarantined.
              </p>
            ) : (
              <ul className="mt-1.5 space-y-1.5">
                {result.items.map((item) => (
                  <li key={`${item.row_ref}-${item.reason}`} className="rounded-xl border border-warning/25 bg-warning-soft/40 px-3 py-2 text-[11px]">
                    <span className="font-bold text-warning">{item.row_ref}</span>
                    <span className="ml-2 text-muted">{item.reason}</span>
                    <code className="mt-1 block truncate font-mono text-[10px] text-muted">{item.original_value}</code>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      <AccessibilityPanel
        keyboardHints={keyboardHints}
        contrast={contrast}
        largeText={largeText}
        setKeyboardHints={setKeyboardHints}
        setContrast={setContrast}
        setLargeText={setLargeText}
        reset={reset}
      />
    </div>
  )
}

function AccessibilityPanel({
  keyboardHints,
  contrast,
  largeText,
  setKeyboardHints,
  setContrast,
  setLargeText,
  reset,
}: {
  keyboardHints: boolean
  contrast: boolean
  largeText: boolean
  setKeyboardHints: (value: boolean) => void
  setContrast: (value: boolean) => void
  setLargeText: (value: boolean) => void
  reset: () => void
}) {
  return (
    <section className="surface-card rounded-2xl p-5" aria-labelledby="c06-heading">
      <div className="flex items-center gap-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-soft text-primary">
          <Accessibility className="h-4 w-4" aria-hidden="true" />
        </span>
        <div>
          <h2 id="c06-heading" className="text-sm font-bold">C06 · Keyboard-only and WCAG AA</h2>
          <p className="text-[11px] text-muted">These switches apply instantly to the whole app and persist locally.</p>
        </div>
      </div>

      <div className="mt-3 grid gap-4 lg:grid-cols-[0.9fr_1.1fr]">
        <div className="divide-y divide-line rounded-2xl border border-line bg-bg/40 px-3">
          <Switch
            checked={keyboardHints}
            onChange={setKeyboardHints}
            label="Keyboard hint mode"
            description="Reveals shortcut hints in the sidebar and header."
          />
          <Switch
            checked={contrast}
            onChange={setContrast}
            label="High contrast / no colour"
            description="Raises contrast and removes colour as the only status signal."
          />
          <Switch
            checked={largeText}
            onChange={setLargeText}
            label="Larger text"
            description="Raises the root font size for easier reading."
          />
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          {[
            ['Skip link', 'First Tab reaches “Skip to main content” and moves focus to the main landmark.'],
            ['Visible focus', 'Every interactive control shows a 3px focus ring.'],
            ['Modal focus trap', 'Dialogs trap Tab, close on Esc and return focus to the trigger.'],
            ['Semantic tables', 'Comparison and audit tables use th with scope.'],
            ['No hover-only info', 'Title, icon and text carry the same meaning.'],
            ['Reduced motion', 'All non-essential motion is disabled by preference.'],
            ['Labelled password', 'The password field is labelled, masked and accepts paste.'],
            ['Plain errors', 'Boundary errors say what to fix, not stack traces.'],
          ].map(([title, text]) => (
            <div key={title} className={cn('rounded-xl border border-line bg-surface p-2.5')}>
              <p className="flex items-center gap-1.5 text-[11px] font-bold">
                <CheckCircle2 className="h-3 w-3 text-verified" aria-hidden="true" />
                {title}
              </p>
              <p className="mt-0.5 text-[10px] leading-relaxed text-muted">{text}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" onClick={reset}>Reset accessibility settings</Button>
        <Link to="/faq" className="inline-flex h-8 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-muted hover:text-text">
          <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
          Read the keyboard walkthrough in TESTING.md
        </Link>
      </div>
    </section>
  )
}
