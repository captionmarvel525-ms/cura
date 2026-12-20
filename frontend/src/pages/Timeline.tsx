import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { motion, useReducedMotion } from 'framer-motion'
import {
  AlertTriangle,
  BadgeCheck,
  CalendarDays,
  Download,
  FileText,
  GitCompareArrows,
  History,
  Loader2,
  Stethoscope,
} from 'lucide-react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api, downloadHandover } from '../lib/api'
import type { DocumentRecord } from '../lib/types'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { useComparison, usePatients } from '../lib/hooks'
import { PageHeader } from '../components/PageHeader'
import { PatientPicker } from '../components/PatientPicker'
import { EmptyState } from '../components/EmptyState'
import { FlagBadge } from '../components/StatusBadge'
import { Button, buttonVariants } from '../components/ui/button'
import { Skeleton } from '../components/ui/skeleton'
import { cn, formatDate, formatDateTime } from '../lib/utils'

function statusLabel(status: string): string {
  if (status === 'needs_review') return 'Needs review'
  if (status === 'parsed') return 'Parsed'
  if (status === 'failed') return 'OCR failed'
  if (status === 'processing') return 'Processing'
  return status
}

export default function Timeline() {
  const { user, isPatient } = useAuth()
  const { toast } = useToast()
  const reduce = useReducedMotion()
  const patients = usePatients()
  const [patientId, setPatientId] = useState<string | null>(null)
  const [downloading, setDownloading] = useState(false)

  useEffect(() => {
    if (!patientId && patients.data?.length) setPatientId(patients.data[0].patient_id)
  }, [patients.data, patientId])

  const comparison = useComparison(patientId)
  const documents = useMemo(
    () => [...(comparison.data?.documents || [])].sort((a, b) => a.doc_date.localeCompare(b.doc_date)),
    [comparison.data],
  )

  const chart = useMemo(
    () =>
      documents.map((document) => ({
        label: formatDate(document.doc_date).replace(/\s\d{4}$/, ''),
        medicines: document.medline_count,
        clinic: document.clinic,
      })),
    [documents],
  )

  async function download() {
    if (!patientId) return
    setDownloading(true)
    try {
      await downloadHandover(patientId)
      toast({
        title: 'Handover PDF generated',
        description: 'The PDF records source references and every open flag. It is not a prescription.',
        variant: 'success',
      })
    } catch (error) {
      toast({ title: 'PDF not generated', description: error instanceof Error ? error.message : 'Try again.', variant: 'error' })
    } finally {
      setDownloading(false)
    }
  }

  if (patients.isLoading || comparison.isLoading) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading timeline">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-24 w-full rounded-2xl" />
        <Skeleton className="h-72 w-full rounded-2xl" />
      </div>
    )
  }

  if (comparison.isError) {
    return (
      <div className="space-y-4">
        <PageHeader eyebrow="Timeline & handover" title="Visit timeline" />
        <p role="alert" className="rounded-2xl border border-error/40 bg-error-soft/60 p-4 text-sm text-error">
          {comparison.error instanceof Error ? comparison.error.message : 'The timeline could not be loaded.'}
        </p>
      </div>
    )
  }

  const data = comparison.data
  const stats = data?.stats

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={isPatient ? 'Patient · longitudinal record' : 'Professional · shared record'}
        title="Visit timeline & handover"
        description="Visits ordered by date with their source documents, medicine counts and open review items. The printable handover records source references; it never recommends a change."
        actions={
          patientId ? (
            <Button onClick={() => void download()} disabled={downloading || documents.length === 0}>
              {downloading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Download className="h-4 w-4" aria-hidden="true" />}
              Download handover PDF
            </Button>
          ) : undefined
        }
      />

      <PatientPicker patients={patients.data || []} value={patientId} onChange={setPatientId} />

      {documents.length === 0 ? (
        <EmptyState
          icon={History}
          title={isPatient ? 'Your visit timeline starts with an upload.' : 'No shared visits yet.'}
          description={
            isPatient
              ? 'Upload a prescription and Cura files it by year and clinic. Visits appear here in date order with their source document and flags.'
              : 'When a patient shares prescription files, their visits appear here in date order.'
          }
          actionLabel={isPatient ? 'Upload a prescription' : undefined}
          actionTo={isPatient ? '/upload' : undefined}
        />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: 'Visits', value: documents.length, icon: CalendarDays },
              { label: 'Medication lines', value: stats?.total_meds || 0, icon: FileText },
              { label: 'Open review items', value: stats?.open || 0, icon: AlertTriangle },
              { label: 'Verified', value: `${stats?.verified_pct || 0}%`, icon: BadgeCheck },
            ].map((tile) => {
              const Icon = tile.icon
              return (
                <div key={tile.label} className="surface-card rounded-2xl p-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted">{tile.label}</p>
                    <Icon className="h-4 w-4 text-primary" aria-hidden="true" />
                  </div>
                  <p className="mt-2 text-2xl font-extrabold tabular-nums">{tile.value}</p>
                </div>
              )
            })}
          </div>

          <section className="surface-card rounded-2xl p-4" aria-labelledby="timeline-chart-heading">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2 id="timeline-chart-heading" className="text-sm font-bold">Medicines recorded per visit</h2>
                <p className="text-[11px] text-muted">A count of source-linked lines, not a treatment trend.</p>
              </div>
              <Link to="/comparison" className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }))}>
                <GitCompareArrows className="h-3.5 w-3.5" aria-hidden="true" />
                Open comparison
              </Link>
            </div>
            <div className="mt-3 h-[210px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chart} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                  <defs>
                    <linearGradient id="timelineFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="var(--primary)" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="var(--border)" strokeDasharray="3 5" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--muted)' }} stroke="var(--border)" />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'var(--muted)' }} stroke="var(--border)" />
                  <Tooltip
                    contentStyle={{ borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 12 }}
                    formatter={(value: number) => [`${value} line(s)`, 'Medicines']}
                  />
                  <Area type="monotone" dataKey="medicines" stroke="var(--primary)" strokeWidth={2.5} fill="url(#timelineFill)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section aria-labelledby="visits-heading">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2 id="visits-heading" className="text-lg font-extrabold tracking-tight">Visits</h2>
                <p className="text-xs text-muted">Oldest first. Each card keeps its document and source references.</p>
              </div>
              <span className="text-[11px] text-muted">Last computed {formatDateTime(data?.last_updated)}</span>
            </div>

            <ol className="relative mt-4 space-y-3 before:absolute before:bottom-3 before:left-[19px] before:top-3 before:w-px before:bg-line">
              {documents.map((document, index) => (
                <TimelineCard
                  key={document.id}
                  document={document}
                  index={index}
                  flags={(data?.flags || []).filter((flag) => flag.doc_a === document.id || flag.doc_b === document.id)}
                  reduce={Boolean(reduce)}
                />
              ))}
            </ol>
          </section>

          <section className="surface-card rounded-2xl p-5" aria-labelledby="handover-note-heading">
            <div className="flex items-start gap-2">
              <Stethoscope className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <div>
                <h2 id="handover-note-heading" className="text-sm font-bold">What the handover PDF contains</h2>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  A printable summary with the visit timeline, latest recorded values, source references and every open
                  flag. Removed medicines appear as “Not listed in newer prescription. Clinician to confirm.” The PDF is
                  a conversation aid, not a prescription or instruction.
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <FlagBadge type="NOT_LISTED_LATER" />
                  <FlagBadge type="LOW_CONFIDENCE" />
                  <FlagBadge type="VERIFIED" />
                </div>
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  )
}

function TimelineCard({
  document,
  index,
  flags,
  reduce,
}: {
  document: DocumentRecord
  index: number
  flags: { id: number; type: import('../lib/types').FlagType; drug: string; status: import('../lib/types').FlagStatus }[]
  reduce: boolean
}) {
  const open = flags.filter((flag) => flag.status === 'open')
  return (
    <motion.li
      initial={reduce ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: reduce ? 0 : Math.min(index * 0.06, 0.4) }}
      className="relative pl-12"
    >
      <span
        className={cn(
          'absolute left-0 top-4 flex h-10 w-10 items-center justify-center rounded-full border bg-surface text-xs font-extrabold shadow-sm',
          open.length ? 'border-warning/40 text-warning' : 'border-verified/40 text-verified',
        )}
        aria-hidden="true"
      >
        {index + 1}
      </span>
      <article className="surface-card overflow-hidden rounded-2xl">
        <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-bold">{document.clinic}</p>
              <span className="status-pill border-line bg-bg text-muted">{formatDate(document.doc_date)}</span>
              <span
                className={cn(
                  'status-pill',
                  document.ocr_status === 'needs_review'
                    ? 'border-warning/30 bg-warning-soft/60 text-warning'
                    : document.ocr_status === 'failed'
                      ? 'border-error/30 bg-error-soft/60 text-error'
                      : 'border-verified/30 bg-verified-soft/60 text-verified',
                )}
              >
                {document.ocr_status === 'needs_review' && <AlertTriangle className="h-3 w-3" aria-hidden="true" />}
                {statusLabel(document.ocr_status)}
              </span>
            </div>
            <p className="mt-1 truncate text-xs text-muted">
              {document.filename} · Doc{document.id} · {document.medline_count} medicine line(s) · v{document.version}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {document.tags.map((tag) => (
                <span key={tag} className="rounded-full border border-line bg-bg px-2 py-0.5 text-[10px] font-semibold text-muted">
                  {tag}
                </span>
              ))}
              {document.tags.length === 0 && <span className="text-[10px] text-muted">No tags</span>}
            </div>
            {open.length > 0 && (
              <div className="mt-2.5 rounded-xl border border-warning/25 bg-warning-soft/40 px-2.5 py-2">
                <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-warning">
                  {open.length} open review item(s)
                </p>
                <ul className="mt-1 flex flex-wrap gap-1">
                  {open.slice(0, 4).map((flag) => (
                    <li key={flag.id}><FlagBadge type={flag.type} /></li>
                  ))}
                </ul>
              </div>
            )}
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <img
              src={api.previewUrl(document.id)}
              alt={`Preview of ${document.filename}`}
              className="h-24 w-20 rounded-xl border border-line object-cover"
              loading="lazy"
            />
            <div className="flex flex-col justify-center gap-1.5">
              <Link to="/documents" className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }))}>
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                Open source
              </Link>
              <Link to="/comparison" className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }))}>
                <GitCompareArrows className="h-3.5 w-3.5" aria-hidden="true" />
                Compare
              </Link>
            </div>
          </div>
        </div>
      </article>
    </motion.li>
  )
}
