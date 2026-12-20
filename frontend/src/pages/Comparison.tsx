import { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  FileText,
  GitCompareArrows,
  ImageIcon,
  Loader2,
  Send,
  Share2,
  X,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { api } from '../lib/api'
import type { DocumentRecord, DrugGroup, Entry, Flag } from '../lib/types'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { useComparison, useComparisonFor, usePatients } from '../lib/hooks'
import { PageHeader } from '../components/PageHeader'
import { PatientPicker } from '../components/PatientPicker'
import { EmptyState } from '../components/EmptyState'
import { FlagBadge, StatusBadge } from '../components/StatusBadge'
import { CopyButton } from '../components/FlagLegend'
import { ConfidenceMeter } from '../components/ConfidenceMeter'
import { Button, buttonVariants } from '../components/ui/button'
import { Input, Label, Textarea } from '../components/ui/input'
import { Modal } from '../components/ui/modal'
import { Skeleton } from '../components/ui/skeleton'
import { cn, formatDate, formatDateTime } from '../lib/utils'

interface ActiveCell {
  group: DrugGroup
  entry: Entry
  doc: DocumentRecord
}

export default function Comparison() {
  const { user, isPatient } = useAuth()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const patients = usePatients()
  const [patientId, setPatientId] = useState<string | null>(null)
  const [selectedDocs, setSelectedDocs] = useState<number[]>([])
  const [activeDocs, setActiveDocs] = useState<number[] | null>(null)

  useEffect(() => {
    if (!patientId && patients.data?.length) setPatientId(patients.data[0].patient_id)
  }, [patients.data, patientId])

  useEffect(() => {
    setSelectedDocs([])
    setActiveDocs(null)
  }, [patientId])

  const full = useComparison(patientId)
  const comparison = useComparisonFor(patientId, activeDocs)
  const data = activeDocs ? comparison.data : full.data
  const allDocs = full.data?.documents || []
  const columns = data?.documents || []
  const [cell, setCell] = useState<ActiveCell | null>(null)

  const professionals = useQuery({
    queryKey: ['professionals', user?.id],
    enabled: Boolean(user && isPatient),
    queryFn: () => api.professionals(),
  })

  const [shareOpen, setShareOpen] = useState(false)
  const [professionalId, setProfessionalId] = useState<number | null>(null)
  const [shareDocs, setShareDocs] = useState<number[]>([])
  const [shareFlags, setShareFlags] = useState<number[]>([])
  const [note, setNote] = useState('')
  const [sharing, setSharing] = useState(false)

  const openFlags = useMemo(() => (data?.flags || []).filter((flag) => flag.status === 'open'), [data])

  useEffect(() => {
    if (!shareOpen || professionalId) return
    const first = professionals.data?.items[0]?.id
    if (first) setProfessionalId(first)
  }, [shareOpen, professionalId, professionals.data])

  function toggleDoc(id: number) {
    setActiveDocs(null)
    setSelectedDocs((current) => {
      if (current.includes(id)) return current.filter((value) => value !== id)
      if (current.length >= 2) {
        toast({ title: 'Two files only', description: 'Deselect one file before choosing another comparison.', variant: 'info' })
        return current
      }
      return [...current, id]
    })
  }

  function startCompare() {
    if (selectedDocs.length !== 2) return
    setActiveDocs(selectedDocs)
  }

  function openShare() {
    const docIds = selectedDocs.length ? selectedDocs : allDocs.map((document) => document.id)
    setShareDocs(docIds)
    setShareFlags(openFlags.map((flag) => flag.id))
    setProfessionalId(professionals.data?.items[0]?.id || null)
    setShareOpen(true)
  }

  async function submitShare() {
    if (!professionalId) {
      toast({ title: 'Choose a professional', description: 'Select who should receive these records.', variant: 'info' })
      return
    }
    if (!shareDocs.length) {
      toast({ title: 'Choose at least one document', description: 'A ShareGrant needs at least one file.', variant: 'info' })
      return
    }
    setSharing(true)
    try {
      const result = await api.share(professionalId, shareDocs, shareFlags, note)
      toast({
        title: 'Sent for professional review',
        description: `${result.message} ${result.flags_assigned} flag(s) assigned. Access can be revoked at any time.`,
        variant: 'success',
      })
      setShareOpen(false)
      setNote('')
      void queryClient.invalidateQueries({ queryKey: ['sharing'] })
      void queryClient.invalidateQueries({ queryKey: ['review-queue'] })
      void queryClient.invalidateQueries({ queryKey: ['patients'] })
    } catch (error) {
      toast({ title: 'Could not share', description: error instanceof Error ? error.message : 'Try again.', variant: 'error' })
    } finally {
      setSharing(false)
    }
  }

  if (patients.isLoading || full.isLoading) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading comparison">
        <Skeleton className="h-8 w-72" />
        <Skeleton className="h-32 w-full rounded-2xl" />
        <Skeleton className="h-[360px] w-full rounded-2xl" />
      </div>
    )
  }

  if (!isPatient && (patients.data?.length || 0) === 0) {
    return (
      <div className="space-y-5">
        <PageHeader eyebrow="Professional · medication comparison" title="Medication comparison" />
        <EmptyState
          icon={Share2}
          title="Nothing has been shared with you yet"
          description="A patient must create an active ShareGrant before their prescription documents appear in this comparison."
          actionLabel="Review your profile"
          actionTo="/profile"
        />
      </div>
    )
  }

  if (full.isError) {
    return (
      <div className="space-y-4">
        <PageHeader eyebrow="Medication comparison" title="Medication comparison" />
        <p role="alert" className="rounded-2xl border border-error/40 bg-error-soft/60 p-4 text-sm text-error">
          {full.error instanceof Error ? full.error.message : 'The comparison could not be loaded.'}
        </p>
      </div>
    )
  }

  const latestDoc = columns[columns.length - 1]

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={isPatient ? 'Patient · compare visits' : 'Professional · shared records'}
        title="Medication comparison"
        description="Select exactly two prescription files to compare, or keep the full visit table. Every cell links to its source line; nothing is auto-resolved."
        actions={
          isPatient ? (
            <Button onClick={openShare} disabled={!allDocs.length}>
              <Send className="h-4 w-4" aria-hidden="true" />
              Send to a medical professional
            </Button>
          ) : (
            <Link to="/review" className={cn(buttonVariants({ variant: 'secondary' }))}>
              <Check className="h-4 w-4" aria-hidden="true" />
              Review queue
            </Link>
          )
        }
      />

      <PatientPicker patients={patients.data || []} value={patientId} onChange={setPatientId} />

      {allDocs.length === 0 ? (
        <EmptyState
          icon={FileText}
          title={isPatient ? 'Upload two prescriptions to start.' : 'No shared documents to compare.'}
          description={
            isPatient
              ? 'Cura needs at least two visits before it can compare medicines, strengths and frequencies. Upload another prescription, or load a synthetic sample.'
              : 'The patient has not shared any documents with you yet.'
          }
          actionLabel={isPatient ? 'Upload a prescription' : undefined}
          actionTo={isPatient ? '/upload' : undefined}
        />
      ) : (
        <>
          <section className="surface-card rounded-2xl p-4" aria-labelledby="select-heading">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 id="select-heading" className="text-sm font-bold">1. Select two files</h2>
                <p className="text-[11px] text-muted">Ordered by visit date. The comparison button stays disabled until exactly two are selected.</p>
              </div>
              <span className="status-pill border-line bg-bg text-muted" aria-live="polite">
                {selectedDocs.length} of 2 selected
              </span>
            </div>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {allDocs.map((document) => {
                const checked = selectedDocs.includes(document.id)
                return (
                  <li key={document.id}>
                    <button
                      type="button"
                      aria-pressed={checked}
                      onClick={() => toggleDoc(document.id)}
                      className={cn(
                        'flex w-full items-center gap-3 rounded-xl border p-2.5 text-left transition',
                        checked ? 'border-primary/60 bg-primary-soft/50' : 'border-line bg-bg/40 hover:border-primary/40',
                      )}
                    >
                      <span
                        className={cn(
                          'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border',
                          checked ? 'border-primary bg-primary text-[var(--primary-contrast)]' : 'border-line bg-surface text-muted',
                        )}
                        aria-hidden="true"
                      >
                        {checked ? <Check className="h-4 w-4" /> : <ImageIcon className="h-4 w-4" />}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-xs font-bold">{document.filename}</span>
                        <span className="block truncate text-[10px] text-muted">
                          {document.clinic} · {formatDate(document.doc_date)} · {document.medline_count} line(s)
                        </span>
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button onClick={startCompare} disabled={selectedDocs.length !== 2}>
                {comparison.isFetching ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <GitCompareArrows className="h-4 w-4" aria-hidden="true" />
                )}
                {selectedDocs.length === 2 ? 'Compare selected files' : 'Select 2 files'}
              </Button>
              {activeDocs && (
                <Button
                  variant="ghost"
                  onClick={() => {
                    setActiveDocs(null)
                    setSelectedDocs([])
                  }}
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                  Show all visits
                </Button>
              )}
              <span className="text-[11px] text-muted">
                {activeDocs ? `Comparing ${columns.length} selected visits.` : `Showing all ${columns.length} visit(s).`}
              </span>
            </div>
          </section>

          <section className="surface-card overflow-hidden rounded-2xl" aria-labelledby="table-heading">
            <div className="flex flex-wrap items-end justify-between gap-2 border-b border-line px-4 py-3">
              <div>
                <h2 id="table-heading" className="text-sm font-bold">2. Medicines × visits</h2>
                <p className="text-[11px] text-muted">Click any medicine cell to open its source line and image crop.</p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <FlagBadge type="VERIFIED" />
                <FlagBadge type="NOT_LISTED_LATER" />
                <FlagBadge type="DOSE_INCREASED" />
              </div>
            </div>

            {comparison.isFetching && activeDocs ? (
              <div className="p-4" aria-busy="true"><Skeleton className="h-56 w-full" /></div>
            ) : (data?.drugs || []).length === 0 ? (
              <p className="px-4 py-10 text-center text-sm text-muted">No medication lines were found in these visits.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] border-collapse text-left text-xs">
                  <caption className="sr-only">Medication comparison table by visit</caption>
                  <thead>
                    <tr className="bg-bg/60">
                      <th scope="col" className="sticky left-0 z-10 border-b border-line bg-bg px-3 py-2.5 text-[11px] font-bold uppercase tracking-[0.12em] text-muted">
                        Medicine
                      </th>
                      {columns.map((document) => (
                        <th key={document.id} scope="col" className="border-b border-line px-3 py-2.5 text-[11px] font-bold">
                          <span className="block max-w-[170px] truncate">{document.clinic}</span>
                          <span className="block font-medium text-muted">{formatDate(document.doc_date)} · Doc{document.id}</span>
                        </th>
                      ))}
                      <th scope="col" className="border-b border-line px-3 py-2.5 text-[11px] font-bold uppercase tracking-[0.12em] text-muted">
                        Flags
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data?.drugs || []).map((group) => (
                      <tr key={group.drug} className="align-top">
                        <th scope="row" className="sticky left-0 z-10 border-b border-line bg-surface px-3 py-3 text-left">
                          <span className="block text-xs font-bold">{group.drug}</span>
                          <span className="mt-1 inline-flex">
                            <FlagBadge type={group.status} />
                          </span>
                        </th>
                        {columns.map((document) => {
                          const entry = group.cells[String(document.id)]
                          const missingLater = !entry && group.not_listed && document.id === latestDoc?.id
                          return (
                            <td key={document.id} className="border-b border-line px-3 py-3">
                              {entry ? (
                                <button
                                  type="button"
                                  onClick={() => setCell({ group, entry, doc: document })}
                                  className="w-full rounded-xl border border-line bg-bg/40 px-2.5 py-2 text-left transition hover:border-primary/50 hover:bg-primary-soft/40 focus-visible:border-primary"
                                  aria-label={`Open source for ${group.drug} at ${document.clinic}, ${formatDate(document.doc_date)}`}
                                >
                                  <span className="block font-semibold">{entry.strength} {entry.unit} · {entry.frequency}</span>
                                  <span className="mt-0.5 block font-mono text-[10px] text-muted">{entry.source_ref}</span>
                                  <span className="mt-1 block">
                                    <ConfidenceMeter value={entry.confidence} showLabel={false} compact />
                                  </span>
                                </button>
                              ) : missingLater ? (
                                <p className="rounded-xl border border-warning/30 bg-warning-soft/60 px-2.5 py-2 text-[11px] font-medium leading-relaxed text-warning">
                                  Not listed in newer prescription. Clinician to confirm.
                                </p>
                              ) : (
                                <p className="rounded-xl border border-dashed border-line px-2.5 py-2 text-[11px] text-muted">
                                  Not listed in this visit
                                </p>
                              )}
                            </td>
                          )
                        })}
                        <td className="border-b border-line px-3 py-3">
                          <ul className="flex max-w-[180px] flex-wrap gap-1">
                            {[...new Set(group.flags)].map((type) => <li key={type}><FlagBadge type={type} /></li>)}
                          </ul>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="surface-card rounded-2xl p-4" aria-labelledby="flags-heading">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2 id="flags-heading" className="text-sm font-bold">3. Review flags</h2>
                <p className="text-[11px] text-muted">
                  {openFlags.length} open · deterministic and never auto-resolved. Both source lines are recorded.
                </p>
              </div>
              <span className="text-[11px] text-muted">Updated {formatDateTime(data?.last_updated)}</span>
            </div>
            {openFlags.length === 0 ? (
              <p className="mt-3 rounded-xl border border-dashed border-line px-4 py-8 text-center text-xs text-muted">
                No open flags for this view. Review the table or open a source line to confirm a value.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-line">
                {openFlags.map((flag) => (
                  <FlagRow key={flag.id} flag={flag} canReview={!isPatient} />
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      <Modal
        open={Boolean(cell)}
        onClose={() => setCell(null)}
        title={cell ? `${cell.group.drug} · ${cell.doc.clinic}` : 'Source line'}
        description={cell ? `${formatDate(cell.entry.doc_date)} · ${cell.entry.source_ref} · OCR confidence ${Math.round(cell.entry.confidence * 100)}%` : undefined}
        size="lg"
        placement="right"
        footer={
          cell ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CopyButton value={cell.entry.source_ref} label="Copy source ref" />
              <span className="text-[11px] text-muted">Source is read-only evidence, not a recommendation.</span>
            </div>
          ) : undefined
        }
      >
        {cell && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-line bg-bg/50 p-3">
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted">Highlighted source line</p>
              <p className="mt-1 rounded-lg border border-warning/30 bg-warning-soft/70 px-2.5 py-2 font-mono text-xs leading-relaxed text-warning">
                {cell.entry.source_text || 'No source text recorded.'}
              </p>
              <p className="mt-1.5 font-mono text-[10px] text-muted">{cell.entry.source_ref}</p>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              {[
                ['Drug', cell.entry.drug],
                ['Strength', `${cell.entry.strength} ${cell.entry.unit}`],
                ['Frequency', cell.entry.frequency],
                ['Duration', cell.entry.duration_days == null ? 'Not recorded' : `${cell.entry.duration_days} days`],
                ['Start date', cell.entry.start_date ? formatDate(cell.entry.start_date) : 'Not recorded'],
                ['Instructions', cell.entry.instructions || 'None recorded'],
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl border border-line bg-surface p-2.5">
                  <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-muted">{label}</p>
                  <p className="mt-0.5 font-semibold">{value}</p>
                </div>
              ))}
            </div>

            <ConfidenceMeter value={cell.entry.confidence} />

            <figure>
              <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-muted">Image crop</p>
              <img
                src={cell.entry.bbox ? api.cropUrl(cell.entry.document_id, cell.entry.bbox) : api.previewUrl(cell.entry.document_id)}
                alt={`Source crop for ${cell.entry.drug}, line ${cell.entry.line_no}`}
                className="max-h-[300px] w-full rounded-xl border border-line bg-surface object-contain p-1"
              />
            </figure>

            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted">Flags for this medicine</p>
              <ul className="mt-1.5 space-y-2">
                {(data?.flags || [])
                  .filter((flag) => flag.drug.toLowerCase() === cell.group.drug.toLowerCase())
                  .map((flag) => (
                    <li key={flag.id} className="rounded-xl border border-line bg-bg/40 p-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <FlagBadge type={flag.type} />
                        <StatusBadge status={flag.status} />
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-muted">{flag.detail}</p>
                    </li>
                  ))}
                {(data?.flags || []).filter((flag) => flag.drug.toLowerCase() === cell.group.drug.toLowerCase()).length === 0 && (
                  <li className="text-[11px] text-muted">No separate flag row for this medicine.</li>
                )}
              </ul>
            </div>

            {!isPatient && (
              <Link to={`/review`} className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }))}>
                <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
                Open review queue
              </Link>
            )}
          </div>
        )}
      </Modal>

      <Modal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        title="Send to a medical professional"
        description="This creates a ShareGrant for the selected documents and assigns the selected flags. The patient can revoke access later."
        size="lg"
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link to="/sharing" className="text-xs font-semibold text-primary hover:underline">Manage sharing</Link>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => setShareOpen(false)}>Cancel</Button>
              <Button onClick={() => void submitShare()} disabled={sharing}>
                {sharing ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}
                Create ShareGrant
              </Button>
            </div>
          </div>
        }
      >
        <div className="space-y-4">
          <div>
            <Label htmlFor="share-professional">Medical professional</Label>
            <select
              id="share-professional"
              value={professionalId || ''}
              onChange={(event) => setProfessionalId(Number(event.target.value) || null)}
              className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm"
            >
              <option value="">Choose a professional</option>
              {(professionals.data?.items || []).map((professional) => (
                <option key={professional.id} value={professional.id}>
                  {professional.name} · {professional.specialty || 'Specialty not recorded'} · {professional.facility || 'Facility not recorded'}
                </option>
              ))}
            </select>
            {professionals.data?.items.length === 0 && (
              <p className="mt-1.5 text-[11px] text-muted">No professional accounts are available yet.</p>
            )}
          </div>

          <fieldset>
            <legend className="mb-1.5 text-xs font-semibold">Documents to share</legend>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {allDocs.map((document) => {
                const checked = shareDocs.includes(document.id)
                return (
                  <label key={document.id} className="flex cursor-pointer items-start gap-2 rounded-xl border border-line bg-bg/40 p-2.5 text-xs">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setShareDocs((current) =>
                          current.includes(document.id) ? current.filter((id) => id !== document.id) : [...current, document.id],
                        )
                      }
                      className="mt-0.5 h-4 w-4"
                    />
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{document.filename}</span>
                      <span className="block text-[10px] text-muted">{document.clinic} · {formatDate(document.doc_date)}</span>
                    </span>
                  </label>
                )
              })}
            </div>
          </fieldset>

          <fieldset>
            <legend className="mb-1.5 text-xs font-semibold">Flags to assign (optional)</legend>
            <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
              {openFlags.map((flag) => (
                <label key={flag.id} className="flex cursor-pointer items-start gap-2 rounded-xl border border-line bg-bg/40 p-2.5 text-xs">
                  <input
                    type="checkbox"
                    checked={shareFlags.includes(flag.id)}
                    onChange={() =>
                      setShareFlags((current) =>
                        current.includes(flag.id) ? current.filter((id) => id !== flag.id) : [...current, flag.id],
                      )
                    }
                    className="mt-0.5 h-4 w-4"
                  />
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <FlagBadge type={flag.type} />
                      <span className="font-semibold">{flag.drug}</span>
                    </span>
                    <span className="mt-0.5 block text-[10px] leading-relaxed text-muted">{flag.detail}</span>
                  </span>
                </label>
              ))}
              {openFlags.length === 0 && <p className="text-[11px] text-muted">No open flags to assign.</p>}
            </div>
          </fieldset>

          <div>
            <Label htmlFor="share-note">Note (optional)</Label>
            <Textarea id="share-note" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Context for the reviewer. Cura generates no clinical instruction." />
          </div>

          <p className="rounded-xl border border-warning/25 bg-warning-soft/50 px-3 py-2 text-[11px] leading-relaxed text-warning">
            Synthetic demo data. Cura never prescribes, substitutes medicines, recommends dose changes or says to stop a medicine.
          </p>
        </div>
      </Modal>
    </div>
  )
}

function FlagRow({ flag, canReview }: { flag: Flag; canReview: boolean }) {
  return (
    <li className="flex flex-wrap items-start gap-2 py-3">
      <FlagBadge type={flag.type} />
      <div className="min-w-0 flex-1">
        <p className="text-xs font-bold">{flag.drug}</p>
        <p className="mt-0.5 text-[11px] leading-relaxed text-muted">{flag.detail}</p>
      </div>
      <StatusBadge status={flag.status} />
      {canReview && (
        <Link to={`/review/${flag.id}`} className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }))}>
          Review
        </Link>
      )}
    </li>
  )
}
