import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { motion, useReducedMotion } from 'framer-motion'
import {
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  CalendarClock,
  ClipboardCheck,
  Download,
  EyeOff,
  GitCompareArrows,
  ScanLine,
  Share2,
  Stethoscope,
  UploadCloud,
  UserRound,
} from 'lucide-react'
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts'
import { api, downloadHandover } from '../lib/api'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { useComparison, usePatients } from '../lib/hooks'
import { cn, formatDate, formatDateTime } from '../lib/utils'
import { Button, buttonVariants } from '../components/ui/button'
import { CardSkeleton, Skeleton } from '../components/ui/skeleton'
import { CountUp } from '../components/CountUp'
import { PipelineStrip } from '../components/PipelineStrip'
import { FlagBadge, StatusBadge } from '../components/StatusBadge'
import { FlagLegend } from '../components/FlagLegend'
import { PageHeader } from '../components/PageHeader'
import { PatientPicker } from '../components/PatientPicker'

const container = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.055, delayChildren: 0.05 } },
}
const item = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: { duration: 0.4 } },
}

const DONUT_COLOURS = ['#1d4ed8', '#c2410c', '#b91c1c', '#f59e0b', '#15803d']

export default function Dashboard() {
  const { user, isPatient } = useAuth()
  const { toast } = useToast()
  const reduce = useReducedMotion()
  const patients = usePatients()
  const [patientId, setPatientId] = useState<string | null>(null)

  useEffect(() => {
    if (!patientId && patients.data?.length) setPatientId(patients.data[0].patient_id)
  }, [patients.data, patientId])

  const comparison = useComparison(patientId)
  const edits = useQuery({
    queryKey: ['professional-edits', user?.id],
    enabled: Boolean(user && isPatient),
    queryFn: () => api.professionalEdits(),
  })
  const queue = useQuery({
    queryKey: ['review-queue', user?.id],
    enabled: Boolean(user && !isPatient),
    queryFn: () => api.reviewQueue(),
  })

  const data = comparison.data
  const stats = data?.stats
  const donut = useMemo(() => {
    if (!stats) return []
    return [
      { name: 'Conflicts', value: stats.conflicts },
      { name: 'Not listed later', value: stats.omissions },
      { name: 'Outdated course', value: stats.outdated },
      { name: 'Low confidence', value: stats.low_confidence },
      { name: 'Verified', value: stats.verified },
    ].filter((slice) => slice.value > 0)
  }, [stats])

  const openFlags = (data?.flags || []).filter((flag) => flag.status === 'open')

  if (patients.isLoading) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading dashboard">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-[250px] w-full rounded-3xl" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((key) => <CardSkeleton key={key} />)}
        </div>
      </div>
    )
  }

  if (!isPatient && patients.data?.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Professional dashboard"
          title={`Welcome, ${user?.name || 'clinician'}`}
          description="No patient has shared records with you yet. When they do, their documents and assigned flags appear here."
        />
        <div className="surface-card rounded-3xl p-8 text-center">
          <Share2 className="mx-auto h-10 w-10 text-primary" aria-hidden="true" />
          <h2 className="mt-3 text-lg font-bold">Nothing shared yet</h2>
          <p className="mx-auto mt-1.5 max-w-lg text-sm text-muted">
            A patient controls access from their Sharing manager. You only see documents behind an active ShareGrant,
            and access can be revoked at any time.
          </p>
          <Link to="/profile" className={cn(buttonVariants({ variant: 'secondary' }), 'mt-5')}>
            Review your professional profile
          </Link>
        </div>
        <FlagLegend />
      </div>
    )
  }

  if (comparison.isError) {
    return (
      <div className="surface-card mx-auto mt-16 max-w-xl rounded-3xl p-8 text-center">
        <AlertTriangle className="mx-auto h-10 w-10 text-warning" aria-hidden="true" />
        <h1 className="mt-3 text-xl font-bold">Cura can’t reach this record</h1>
        <p className="mt-2 text-sm text-muted">
          {comparison.error instanceof Error ? comparison.error.message : 'The Cura API could not be reached.'}
        </p>
        <p className="mt-2 text-xs text-muted">
          Start the backend with{' '}
          <code className="rounded bg-primary-soft px-1.5 py-0.5">uvicorn app.main:app --reload</code> from{' '}
          <code className="rounded bg-primary-soft px-1.5 py-0.5">cura-backend</code>.
        </p>
        <Button className="mt-5" onClick={() => void comparison.refetch()}>Try again</Button>
      </div>
    )
  }

  return (
    <motion.div variants={container} initial={reduce ? false : 'hidden'} animate="show" className="space-y-5">
      <PageHeader
        eyebrow={isPatient ? 'Patient dashboard' : 'Professional dashboard'}
        title={`Welcome, ${user?.name || 'there'}`}
        description={
          isPatient
            ? 'A source-linked view of your synthetic prescriptions, deterministic flags and the professionals who edited your records.'
            : 'Flags assigned to you and documents your patients have actively shared.'
        }
        actions={
          <>
            {isPatient && (
              <Link to="/upload" className={cn(buttonVariants({ variant: 'primary' }))}>
                <UploadCloud className="h-4 w-4" aria-hidden="true" />
                Upload prescription
              </Link>
            )}
            {!isPatient && (
              <Link to="/review" className={cn(buttonVariants({ variant: 'primary' }))}>
                <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
                Review queue
              </Link>
            )}
            {isPatient && patientId && (
              <Button
                variant="secondary"
                onClick={() =>
                  void downloadHandover(patientId).catch((err: Error) =>
                    toast({ title: 'PDF not generated', description: err.message, variant: 'error' }),
                  )
                }
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Handover PDF
              </Button>
            )}
          </>
        }
      />

      <PatientPicker
        patients={patients.data || []}
        value={patientId}
        onChange={setPatientId}
        className="rounded-xl border border-line bg-surface/70 px-3 py-2"
      />

      <motion.section
        variants={item}
        className="mesh-hero relative overflow-hidden rounded-3xl border border-line p-6 sm:p-8"
        aria-labelledby="hero-heading"
      >
        <div className="relative z-10 grid gap-6 lg:grid-cols-[1.2fr_0.8fr] lg:items-center">
          <div>
            <p className="eyebrow">
              {data?.patient?.name ? `${data.patient.name} / ${data.patient.patient_id}` : 'Medication reconciliation'}
            </p>
            <h2 id="hero-heading" className="mt-2 text-4xl leading-[1.02] sm:text-5xl">
              {stats && stats.total_meds > 0
                ? `${stats.open} open flag${stats.open === 1 ? '' : 's'} across ${data?.documents.length || 0} visit${(data?.documents.length || 0) === 1 ? '' : 's'}.`
                : isPatient
                  ? 'Upload two prescriptions to start.'
                  : 'No records to compare yet.'}
            </h2>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted">
              Every value stays tied to its document and line. Flags are deterministic and never auto-resolved. A
              qualified clinician confirms each discrepancy.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Link to="/comparison" className="inline-flex h-10 items-center gap-2 rounded-2xl border-2 border-[var(--accent)] px-4 text-sm font-bold text-text transition hover:bg-[var(--accent)] hover:text-[#121212]">
                <GitCompareArrows className="h-4 w-4" aria-hidden="true" />
                Open comparison
              </Link>
              <Link to="/faq" className="inline-flex h-10 items-center gap-2 rounded-2xl border border-line bg-transparent px-4 text-sm font-bold text-text transition hover:border-[var(--accent)]">
                What the flags mean
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            {[
              { label: 'Visits', value: data?.documents.length || 0 },
              { label: 'Medicines', value: stats?.total_meds || 0 },
              { label: 'Verified', value: `${stats?.verified_pct || 0}%` },
              { label: 'Open flags', value: stats?.open || 0 },
            ].map((tile) => (
              <div key={tile.label} className="soft-panel rounded-2xl p-3.5">
                <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted">{tile.label}</p>
                <p className="mt-1 text-2xl font-extrabold tabular-nums text-text">{tile.value}</p>
              </div>
            ))}
          </div>
        </div>
      </motion.section>

      <motion.div variants={item} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: 'Conflicts', value: stats?.conflicts || 0, icon: GitCompareArrows, tone: 'text-primary', sub: 'Dose or frequency differs' },
          { label: 'Not listed later', value: stats?.omissions || 0, icon: EyeOff, tone: 'text-warning', sub: 'Clinician to confirm' },
          { label: 'Outdated course', value: stats?.outdated || 0, icon: CalendarClock, tone: 'text-error', sub: 'Course ended before latest visit' },
          { label: 'Verified', value: stats?.verified_pct || 0, suffix: '%', icon: BadgeCheck, tone: 'text-verified', sub: `${stats?.verified || 0} medicine${(stats?.verified || 0) === 1 ? '' : 's'} agree` },
        ].map((card) => {
          const Icon = card.icon
          return (
            <div key={card.label} className="surface-card rounded-2xl p-5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-[0.1em] text-muted">{card.label}</p>
                <span className={cn('flex h-8 w-8 items-center justify-center rounded-xl bg-primary-soft/70', card.tone)}>
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <p className="mt-3 text-3xl font-extrabold">
                <CountUp value={card.value} suffix={card.suffix || ''} />
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-muted">{card.sub}</p>
            </div>
          )
        })}
      </motion.div>

      <motion.div variants={item} className="grid gap-4 lg:grid-cols-12">
        <section className="surface-card rounded-2xl p-5 lg:col-span-4" aria-labelledby="mix-heading">
          <h2 id="mix-heading" className="text-sm font-bold">Flag mix</h2>
          <p className="mt-0.5 text-[11px] text-muted">Deterministic counts for this record.</p>
          <div className="mt-2 h-[220px]">
            {donut.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={donut} dataKey="value" nameKey="name" innerRadius={54} outerRadius={82} paddingAngle={3}>
                    {donut.map((slice, index) => (
                      <Cell key={slice.name} fill={DONUT_COLOURS[index % DONUT_COLOURS.length]} stroke="transparent" />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{ borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 12 }}
                  />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-line text-center text-xs text-muted">
                <ScanLine className="mb-2 h-6 w-6" aria-hidden="true" />
                No flags yet. Upload a prescription to begin.
              </div>
            )}
          </div>
          <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-1.5" aria-label="Chart legend">
            {donut.map((slice, index) => (
              <li key={slice.name} className="flex items-center gap-1.5 text-[10px] font-semibold text-muted">
                <span className="h-2 w-2 rounded-full" style={{ background: DONUT_COLOURS[index % DONUT_COLOURS.length] }} aria-hidden="true" />
                {slice.name} ({slice.value})
              </li>
            ))}
          </ul>
        </section>

        <section className="surface-card rounded-2xl p-5 lg:col-span-8" aria-labelledby="pipeline-heading">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 id="pipeline-heading" className="text-sm font-bold">Nine-stage pipeline</h2>
              <p className="mt-0.5 text-[11px] text-muted">Upload → preprocess → OCR → parse → review → compare → classify → verify → handover.</p>
            </div>
            <Link to="/ocr-lab" className="text-[11px] font-bold text-primary hover:underline">Open OCR lab</Link>
          </div>
          <div className="mt-4">
            <PipelineStrip processing={false} />
          </div>
        </section>
      </motion.div>

      <motion.div variants={item} className="grid gap-4 lg:grid-cols-12">
        <section className="surface-card rounded-2xl p-5 lg:col-span-7" aria-labelledby="open-flags-heading">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 id="open-flags-heading" className="text-sm font-bold">Open review items</h2>
              <p className="mt-0.5 text-[11px] text-muted">Each item keeps both source lines and is never auto-resolved.</p>
            </div>
            <Link to="/comparison" className="text-[11px] font-bold text-primary hover:underline">View all</Link>
          </div>
          <ul className="mt-3 divide-y divide-line">
            {openFlags.slice(0, 5).map((flag) => (
              <li key={flag.id} className="flex flex-wrap items-start gap-2 py-3">
                <FlagBadge type={flag.type} />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold">{flag.drug}</p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-muted">{flag.detail}</p>
                </div>
                <StatusBadge status={flag.status} />
              </li>
            ))}
            {openFlags.length === 0 && (
              <li className="py-8 text-center text-xs text-muted">
                No open flags. Upload another visit to compare, or read the FAQ.
              </li>
            )}
          </ul>
        </section>

        <section className="surface-card rounded-2xl p-5 lg:col-span-5" aria-labelledby="edits-heading">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-soft text-primary">
              <Stethoscope className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 id="edits-heading" className="text-sm font-bold">Professionals who edited my prescriptions</h2>
              <p className="text-[11px] text-muted">From the append-only audit trail.</p>
            </div>
          </div>
          {isPatient ? (
            <div className="mt-3 space-y-2">
              {(edits.data?.items || []).slice(0, 4).map((edit) => (
                <div key={edit.id} className="rounded-xl border border-line bg-bg/50 p-3">
                  <div className="flex items-center gap-2">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary-soft text-[10px] font-bold text-primary">
                      {edit.name.split(/\s+/).map((part) => part[0]).slice(0, 2).join('')}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold">{edit.name}</p>
                      <p className="truncate text-[10px] text-muted">
                        {edit.specialty || 'Specialty not recorded'} · {edit.facility || 'Facility not recorded'}
                      </p>
                    </div>
                  </div>
                  <p className="mt-2 text-[11px] leading-relaxed text-muted">{edit.what}</p>
                  <p className="mt-1 text-[10px] font-semibold text-muted">
                    HPR {edit.hpr_id || 'not recorded'} · {formatDateTime(edit.when)}
                  </p>
                </div>
              ))}
              {!edits.isLoading && (edits.data?.items || []).length === 0 && (
                <p className="rounded-xl border border-dashed border-line px-3 py-6 text-center text-xs text-muted">
                  {edits.data?.empty || 'No professional has edited your prescriptions yet.'}
                </p>
              )}
            </div>
          ) : (
            <div className="mt-3 space-y-2">
              {(queue.data?.shared_patients || []).map((patient) => (
                <div key={patient.patient_id} className="rounded-xl border border-line bg-bg/50 p-3">
                  <p className="text-xs font-bold">{patient.name}</p>
                  <p className="text-[10px] text-muted">{patient.patient_id} · {patient.documents} document(s) · {patient.open_flags} open flag(s)</p>
                </div>
              ))}
              {!queue.isLoading && (queue.data?.shared_patients || []).length === 0 && (
                <p className="rounded-xl border border-dashed border-line px-3 py-6 text-center text-xs text-muted">
                  No shared patients yet.
                </p>
              )}
            </div>
          )}
        </section>
      </motion.div>

      <motion.div variants={item} className="grid gap-4 lg:grid-cols-2">
        <section className="surface-card rounded-2xl p-5">
          <h2 className="text-sm font-bold">Visit timeline</h2>
          <ul className="mt-3 space-y-2">
            {(data?.documents || []).slice(0, 4).map((document) => (
              <li key={document.id} className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2 text-xs">
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{document.filename}</span>
                  <span className="block truncate text-[10px] text-muted">{document.clinic} · {document.medline_count} medicine line(s)</span>
                </span>
                <span className="shrink-0 text-[10px] font-semibold text-muted">{formatDate(document.doc_date)}</span>
              </li>
            ))}
            {(data?.documents || []).length === 0 && (
              <li className="rounded-xl border border-dashed border-line px-3 py-6 text-center text-xs text-muted">
                {isPatient ? 'Your uploaded files will appear here.' : 'No shared documents yet.'}
              </li>
            )}
          </ul>
        </section>
        <section className="surface-card rounded-2xl p-5">
          <h2 className="text-sm font-bold">Legend</h2>
          <div className="mt-3">
            <FlagLegend includeLowConfidence />
          </div>
          {data?.last_updated && <p className="mt-3 text-[10px] text-muted">Last computed {formatDateTime(data.last_updated)}</p>}
        </section>
      </motion.div>

      {isPatient && (
        <motion.div variants={item} className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface/70 p-3">
          <UserRound className="h-4 w-4 text-muted" aria-hidden="true" />
          <span className="text-xs text-muted">Need to share records?</span>
          <Link to="/sharing" className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }))}>
            <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
            Sharing manager
          </Link>
          <Link to="/comparison" className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }))}>
            Send to a professional
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </motion.div>
      )}
    </motion.div>
  )
}
