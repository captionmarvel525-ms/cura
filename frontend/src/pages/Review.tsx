import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  MessageCircleQuestion,
  ShieldCheck,
  XCircle,
} from 'lucide-react'
import { api } from '../lib/api'
import type { Decision, FlagStatus, MedLine } from '../lib/types'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { PageHeader } from '../components/PageHeader'
import { EmptyState } from '../components/EmptyState'
import { FlagBadge, StatusBadge } from '../components/StatusBadge'
import { CopyButton } from '../components/FlagLegend'
import { ConfidenceMeter } from '../components/ConfidenceMeter'
import { MedlineEditor } from '../components/MedlineEditor'
import { Button, buttonVariants } from '../components/ui/button'
import { Label, Textarea } from '../components/ui/input'
import { Modal } from '../components/ui/modal'
import { Skeleton } from '../components/ui/skeleton'
import { cn, formatDate, formatDateTime, STATUS_LABEL } from '../lib/utils'

const FILTERS: { id: FlagStatus | 'all'; label: string }[] = [
  { id: 'open', label: 'Needs review' },
  { id: 'approved', label: 'Approved' },
  { id: 'needs_info', label: 'Needs info' },
  { id: 'rejected', label: 'Rejected' },
  { id: 'all', label: 'All' },
]

const DECISION_META: Record<Decision, { label: string; icon: typeof Check; variant: 'success' | 'danger' | 'secondary'; hint: string }> = {
  approved: { label: 'Approve', icon: CheckCircle2, variant: 'success', hint: 'Confirm this flag was reviewed. No medicine is changed.' },
  rejected: { label: 'Reject', icon: XCircle, variant: 'danger', hint: 'Record that this flag does not apply. A comment is required.' },
  needs_info: { label: 'Needs info', icon: MessageCircleQuestion, variant: 'secondary', hint: 'Ask for more information. A comment is required.' },
}

export default function Review() {
  const { user } = useAuth()
  const [filter, setFilter] = useState<FlagStatus | 'all'>('open')
  const queue = useQuery({
    queryKey: ['review-queue', user?.id],
    queryFn: () => api.reviewQueue(),
  })

  if (queue.isLoading) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading review queue">
        <Skeleton className="h-8 w-56" />
        <div className="grid gap-3 sm:grid-cols-4">
          {[0, 1, 2, 3].map((key) => <Skeleton key={key} className="h-24 rounded-2xl" />)}
        </div>
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    )
  }

  if (queue.isError) {
    return (
      <div className="space-y-4">
        <PageHeader eyebrow="Professional" title="Review queue" />
        <p role="alert" className="rounded-2xl border border-error/40 bg-error-soft/60 p-4 text-sm text-error">
          {queue.error instanceof Error ? queue.error.message : 'The review queue could not be loaded.'}
        </p>
      </div>
    )
  }

  const data = queue.data
  const flags = (data?.flags || []).filter((flag) => filter === 'all' || flag.status === filter)

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Professional · assigned work"
        title="Review queue"
        description="Approve, reject or request information on deterministic flags. Each decision is recorded with your name and a comment; Cura never changes a medicine."
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {(['open', 'approved', 'needs_info', 'rejected'] as FlagStatus[]).map((status) => (
          <button
            key={status}
            type="button"
            onClick={() => setFilter(status)}
            aria-pressed={filter === status}
            className={cn(
              'surface-card rounded-2xl p-4 text-left transition hover:-translate-y-0.5',
              filter === status && 'border-primary/50 ring-1 ring-primary/20',
            )}
          >
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted">{STATUS_LABEL[status]}</p>
            <p className="mt-2 text-3xl font-extrabold tabular-nums">{data?.counts?.[status] ?? 0}</p>
            <span className="mt-1 inline-flex"><StatusBadge status={status} /></span>
          </button>
        ))}
      </div>

      <section className="surface-card rounded-2xl p-4" aria-labelledby="shared-patients-heading">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="shared-patients-heading" className="text-sm font-bold">Shared patients</h2>
            <p className="text-[11px] text-muted">Only records behind an active ShareGrant are visible.</p>
          </div>
          <Link to="/sharing" className="text-[11px] font-bold text-primary hover:underline">View grants</Link>
        </div>
        {(data?.shared_patients || []).length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-line px-3 py-5 text-center text-xs text-muted">
            No patient has shared records with you yet.
          </p>
        ) : (
          <ul className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {(data?.shared_patients || []).map((patient) => (
              <li key={patient.patient_id} className="rounded-xl border border-line bg-bg/40 p-3">
                <p className="text-sm font-bold">{patient.name}</p>
                <p className="text-[10px] font-mono text-muted">{patient.patient_id}</p>
                <p className="mt-1 text-[11px] text-muted">{patient.documents} document(s) · {patient.open_flags} open flag(s)</p>
                <Link
                  to={`/comparison`}
                  className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'mt-1 px-0')}
                >
                  Open comparison
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="queue-heading">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 id="queue-heading" className="text-lg font-extrabold tracking-tight">Flags</h2>
            <p className="text-xs text-muted">{flags.length} item(s) in this filter.</p>
          </div>
          <div className="flex flex-wrap gap-1">
            {FILTERS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setFilter(item.id)}
                aria-pressed={filter === item.id}
                className={cn(
                  'rounded-full border px-3 py-1.5 text-[11px] font-semibold transition',
                  filter === item.id
                    ? 'border-primary bg-primary text-[var(--primary-contrast)]'
                    : 'border-line bg-surface text-muted hover:border-primary/40',
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {flags.length === 0 ? (
          <div className="mt-3">
            <EmptyState
              icon={ClipboardCheck}
              title="Nothing in this filter"
              description={
                filter === 'open'
                  ? 'No flags are waiting for review. When a patient shares a record or new flags are generated, they appear here.'
                  : 'No flags have this status yet.'
              }
            />
          </div>
        ) : (
          <ul className="mt-3 space-y-2">
            {flags.map((flag) => (
              <li key={flag.id}>
                <Link
                  to={`/review/${flag.id}`}
                  className="surface-card flex flex-wrap items-start gap-3 rounded-2xl p-4 transition hover:-translate-y-0.5 hover:border-primary/40"
                >
                  <FlagBadge type={flag.type} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold">{flag.drug}</span>
                    <span className="mt-0.5 block text-[11px] leading-relaxed text-muted">{flag.detail}</span>
                    <span className="mt-1 block text-[10px] text-muted">{formatDateTime(flag.created_at)}</span>
                  </span>
                  <StatusBadge status={flag.status} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

export function ReviewFlag() {
  const { flagId } = useParams()
  const id = Number(flagId)
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [comment, setComment] = useState('')
  const [pending, setPending] = useState<Decision | null>(null)
  const [busy, setBusy] = useState(false)

  const flag = useQuery({
    queryKey: ['flag', id],
    enabled: Number.isFinite(id) && id > 0,
    queryFn: () => api.flag(id),
  })

  function ask(decision: Decision) {
    if ((decision === 'rejected' || decision === 'needs_info') && !comment.trim()) {
      toast({ title: 'Add a short comment', description: 'Reject and needs-info decisions require an explanation.', variant: 'info' })
      return
    }
    setPending(decision)
  }

  async function confirmDecision() {
    if (!pending) return
    setBusy(true)
    try {
      await api.decide(id, pending, comment.trim())
      toast({
        title: `Flag ${pending === 'needs_info' ? 'marked needs info' : pending}`,
        description: 'The decision is recorded in the append-only audit trail. No medicine was changed.',
        variant: 'success',
      })
      setPending(null)
      setComment('')
      void queryClient.invalidateQueries({ queryKey: ['flag', id] })
      void queryClient.invalidateQueries({ queryKey: ['review-queue'] })
      void queryClient.invalidateQueries({ queryKey: ['comparison'] })
    } catch (error) {
      toast({ title: 'Could not record decision', description: error instanceof Error ? error.message : 'Try again.', variant: 'error' })
    } finally {
      setBusy(false)
    }
  }

  if (flag.isLoading) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading flag">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-44 w-full rounded-2xl" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    )
  }

  if (flag.isError || !flag.data) {
    return (
      <div className="space-y-4">
        <Link to="/review" className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-text">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to review queue
        </Link>
        <p role="alert" className="rounded-2xl border border-error/40 bg-error-soft/60 p-4 text-sm text-error">
          {flag.error instanceof Error ? flag.error.message : 'This flag could not be loaded, or you do not have access.'}
        </p>
      </div>
    )
  }

  const data = flag.data

  return (
    <div className="space-y-5">
      <Link to="/review" className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-text">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to review queue
      </Link>

      <PageHeader
        eyebrow={`Flag #${data.id} · ${data.patient_id}`}
        title={`${data.drug} · ${data.type.replaceAll('_', ' ').toLowerCase()}`}
        description="Review both source lines, correct an OCR value if necessary, then record a decision. A decision is not a prescription."
        actions={
          <>
            <FlagBadge type={data.type} />
            <StatusBadge status={data.status} />
          </>
        }
      />

      <section className="surface-card rounded-2xl p-5" aria-labelledby="flag-detail-heading">
        <h2 id="flag-detail-heading" className="text-sm font-bold">Why this flag exists</h2>
        <p className="mt-2 rounded-xl border border-warning/30 bg-warning-soft/60 px-3 py-2 text-xs leading-relaxed text-warning">
          {data.detail}
        </p>
        {(data.type === 'NOT_LISTED_LATER' || data.type === 'OUTDATED_COURSE') && (
          <p className="mt-2 rounded-xl border border-line bg-bg/50 px-3 py-2 text-[11px] leading-relaxed text-muted">
            Removed medicines are shown as “Not listed in newer prescription. Clinician to confirm.” Cura never suggests
            stopping a medicine.
          </p>
        )}
      </section>

      <section aria-labelledby="sources-heading" className="space-y-3">
        <div>
          <h2 id="sources-heading" className="text-sm font-bold">Source lines</h2>
          <p className="text-[11px] text-muted">Each value keeps its document, line, crop and confidence. Corrections are audited.</p>
        </div>
        {data.sources.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line px-4 py-8 text-center text-xs text-muted">
            No matching source lines were found for this flag.
          </p>
        ) : (
          data.sources.map((source) => {
            const med: MedLine = {
              id: source.medline_id,
              document_id: source.document_id,
              line_no: source.line_no,
              drug: source.drug,
              strength: source.strength,
              unit: source.unit,
              form: source.form,
              frequency: source.frequency,
              duration_days: source.duration_days,
              start_date: source.start_date,
              instructions: source.instructions,
              source_text: source.source_text,
              bbox: source.bbox,
              confidence: source.confidence,
              edited_by: null,
              edited_at: null,
            }
            return (
              <article key={`${source.document_id}-${source.line_no}`} className="surface-card rounded-2xl p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold">{source.clinic} · {formatDate(source.doc_date)}</h3>
                    <p className="text-[11px] text-muted">{source.filename} · line {source.line_no}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <CopyButton value={source.source_ref} label="Copy ref" />
                    <div className="w-40"><ConfidenceMeter value={source.confidence} compact /></div>
                  </div>
                </div>
                <p className="mt-2 rounded-xl border border-warning/30 bg-warning-soft/60 px-3 py-2 font-mono text-[11px] leading-relaxed text-warning">
                  {source.source_text || 'No source text recorded.'}
                </p>
                <p className="mt-1 font-mono text-[10px] text-muted">{source.source_ref}</p>
                <details className="mt-3 rounded-xl border border-line bg-bg/40 p-3">
                  <summary className="cursor-pointer text-xs font-semibold">Correct or confirm this OCR value</summary>
                  <div className="mt-3">
                    <MedlineEditor
                      med={med}
                      compact
                      onSaved={() => {
                        void queryClient.invalidateQueries({ queryKey: ['flag', id] })
                        void queryClient.invalidateQueries({ queryKey: ['comparison'] })
                      }}
                    />
                  </div>
                </details>
              </article>
            )
          })
        )}
      </section>

      <section className="surface-card rounded-2xl p-5" aria-labelledby="decision-heading">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
          <div>
            <h2 id="decision-heading" className="text-sm font-bold">Record your decision</h2>
            <p className="text-[11px] text-muted">Only open items can be decided. The audit trail is append-only.</p>
          </div>
        </div>

        {data.status !== 'open' ? (
          <p className="mt-3 rounded-xl border border-line bg-bg/50 px-3 py-2 text-xs text-muted">
            This flag is already {STATUS_LABEL[data.status].toLowerCase()}. Reopen it by generating a new flag; Cura does not
            overwrite review history.
          </p>
        ) : (
          <>
            <div className="mt-3">
              <Label htmlFor="decision-comment">Comment</Label>
              <Textarea
                id="decision-comment"
                value={comment}
                onChange={(event) => setComment(event.target.value)}
                maxLength={1000}
                placeholder="What did you check? Required for reject or needs-info."
              />
              <p className="mt-1 text-[10px] text-muted">{comment.length} / 1000 characters</p>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {(Object.keys(DECISION_META) as Decision[]).map((decision) => {
                const meta = DECISION_META[decision]
                const Icon = meta.icon
                return (
                  <Button key={decision} variant={meta.variant} onClick={() => ask(decision)}>
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    {meta.label}
                  </Button>
                )
              })}
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-muted">
              Approving confirms the flag was reviewed. It never changes a medicine, dose or instruction.
            </p>
          </>
        )}

        {(data.decisions || []).length > 0 && (
          <div className="mt-4">
            <h3 className="text-xs font-bold">Decision history</h3>
            <ul className="mt-2 space-y-2">
              {data.decisions.map((decision) => (
                <li key={decision.id} className="rounded-xl border border-line bg-bg/40 p-2.5 text-xs">
                  <p className="font-semibold">{decision.decision} · professional #{decision.professional_id}</p>
                  <p className="mt-0.5 text-[11px] text-muted">{decision.comment || 'No comment'}</p>
                  <p className="mt-0.5 text-[10px] text-muted">{formatDateTime(decision.ts)}</p>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <Modal
        open={Boolean(pending)}
        onClose={() => setPending(null)}
        title={pending ? `Confirm: ${DECISION_META[pending].label}` : 'Confirm decision'}
        description={pending ? DECISION_META[pending].hint : undefined}
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setPending(null)}>Cancel</Button>
            <Button
              variant={pending ? DECISION_META[pending].variant : 'primary'}
              onClick={() => void confirmDecision()}
              disabled={busy}
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Check className="h-4 w-4" aria-hidden="true" />}
              Confirm {pending ? DECISION_META[pending].label.toLowerCase() : ''}
            </Button>
          </div>
        }
      >
        <div className="space-y-2 text-sm">
          <p><strong>{data.drug}</strong> · {data.type.replaceAll('_', ' ')}</p>
          <p className="rounded-xl border border-warning/30 bg-warning-soft/60 px-3 py-2 text-xs leading-relaxed text-warning">
            {data.detail}
          </p>
          <p className="text-xs text-muted">
            Your comment: {comment.trim() || 'No comment added.'}
          </p>
          <p className="rounded-xl border border-line bg-bg/50 px-3 py-2 text-[11px] leading-relaxed text-muted">
            This records a review decision only. Cura does not prescribe, substitute or advise stopping any medicine.
          </p>
        </div>
      </Modal>

      {data.status === 'open' && (
        <p className="flex items-start gap-1.5 text-[11px] text-muted">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          If anything is unclear, choose “Needs info” and describe what is missing.
        </p>
      )}
    </div>
  )
}
