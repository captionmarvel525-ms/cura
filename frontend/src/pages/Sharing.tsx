import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  EyeOff,
  FileText,
  Loader2,
  LockKeyhole,
  Share2,
  ShieldCheck,
  Stethoscope,
  Unlock,
  Users,
} from 'lucide-react'
import { api } from '../lib/api'
import type { ShareGrant } from '../lib/types'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { PageHeader } from '../components/PageHeader'
import { EmptyState } from '../components/EmptyState'
import { Button, buttonVariants } from '../components/ui/button'
import { Modal } from '../components/ui/modal'
import { Skeleton } from '../components/ui/skeleton'
import { cn, formatDate, formatDateTime } from '../lib/utils'

interface SharedPatient {
  patient_id: string
  name: string
  documents: { id: number; filename: string; clinic: string; doc_date: string }[]
  grant_ids: number[]
}

export default function Sharing() {
  const { user, isPatient } = useAuth()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [revokeTarget, setRevokeTarget] = useState<ShareGrant | null>(null)
  const [revoking, setRevoking] = useState(false)

  const sharing = useQuery({
    queryKey: ['sharing', user?.id, user?.role],
    enabled: Boolean(user),
    queryFn: () => api.sharing(),
  })

  const grants = useMemo<ShareGrant[]>(() => {
    const data = sharing.data
    if (!data || !('grants' in data)) return []
    return data.grants
  }, [sharing.data])

  const sharedPatients = useMemo<SharedPatient[]>(() => {
    const data = sharing.data
    if (!data || !('shared_patients' in data)) return []
    return data.shared_patients as SharedPatient[]
  }, [sharing.data])

  const active = grants.filter((grant) => grant.status === 'active')
  const revoked = grants.filter((grant) => grant.status !== 'active')
  const professionals = Array.from(
    new Map(active.map((grant) => [grant.professional_id, grant])).values(),
  )

  async function revoke() {
    if (!revokeTarget) return
    setRevoking(true)
    try {
      await api.revoke(revokeTarget.id)
      toast({
        title: 'Access revoked',
        description: `${revokeTarget.professional_name || 'The professional'} can no longer open this document. Flags assigned for this document were unassigned.`,
        variant: 'success',
      })
      setRevokeTarget(null)
      void queryClient.invalidateQueries({ queryKey: ['sharing'] })
      void queryClient.invalidateQueries({ queryKey: ['patients'] })
      void queryClient.invalidateQueries({ queryKey: ['review-queue'] })
      void queryClient.invalidateQueries({ queryKey: ['comparison'] })
    } catch (error) {
      toast({ title: 'Could not revoke', description: error instanceof Error ? error.message : 'Try again.', variant: 'error' })
    } finally {
      setRevoking(false)
    }
  }

  if (sharing.isLoading) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading sharing manager">
        <Skeleton className="h-8 w-64" />
        <div className="grid gap-3 sm:grid-cols-3">
          {[0, 1, 2].map((key) => <Skeleton key={key} className="h-24 rounded-2xl" />)}
        </div>
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    )
  }

  if (sharing.isError) {
    return (
      <div className="space-y-4">
        <PageHeader eyebrow="Patient-controlled access" title="Sharing manager" />
        <p role="alert" className="rounded-2xl border border-error/40 bg-error-soft/60 p-4 text-sm text-error">
          {sharing.error instanceof Error ? sharing.error.message : 'The sharing manager could not be loaded.'}
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={isPatient ? 'Patient · access control' : 'Professional · active grants'}
        title="Sharing manager"
        description={
          isPatient
            ? 'Every ShareGrant is one document for one professional. Access is denied unless a grant is active, and you can revoke it at any time.'
            : 'You only see documents behind an active ShareGrant. When a patient revokes access, the document disappears from your comparison and review queue.'
        }
        actions={
          isPatient ? (
            <Link to="/comparison" className={cn(buttonVariants({ variant: 'primary' }))}>
              <Share2 className="h-4 w-4" aria-hidden="true" />
              Share from comparison
            </Link>
          ) : undefined
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: 'Active grants', value: isPatient ? active.length : sharedPatients.reduce((sum, patient) => sum + patient.grant_ids.length, 0), icon: ShieldCheck },
          { label: 'Professionals', value: isPatient ? professionals.length : 1, icon: Stethoscope },
          { label: 'Documents', value: isPatient ? new Set(active.map((grant) => grant.document_id)).size : sharedPatients.reduce((sum, patient) => sum + patient.documents.length, 0), icon: FileText },
          { label: isPatient ? 'Revoked' : 'Shared patients', value: isPatient ? revoked.length : sharedPatients.length, icon: isPatient ? EyeOff : Users },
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

      {isPatient ? (
        active.length === 0 ? (
          <EmptyState
            icon={Share2}
            title="No active ShareGrant yet"
            description="Open the comparison, choose two files or the full record, then use “Send to a medical professional”. Sharing is per document and can be revoked here."
            actionLabel="Open comparison"
            actionTo="/comparison"
          />
        ) : (
          <>
            <section aria-labelledby="active-grants-heading" className="space-y-3">
              <div>
                <h2 id="active-grants-heading" className="text-lg font-extrabold tracking-tight">Active access</h2>
                <p className="text-xs text-muted">A professional can read only the documents listed under their grant.</p>
              </div>
              <div className="grid gap-3 lg:grid-cols-2">
                {professionals.map((grant) => {
                  const rows = active.filter((item) => item.professional_id === grant.professional_id)
                  return (
                    <section key={grant.professional_id} className="surface-card rounded-2xl p-4" aria-label={`Grants for ${grant.professional_name || 'professional'}`}>
                      <div className="flex items-start gap-2.5">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-extrabold text-primary">
                          {(grant.professional_name || 'MD').split(/\s+/).map((part) => part[0]).slice(0, 2).join('')}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold">{grant.professional_name || `Professional #${grant.professional_id}`}</p>
                          <p className="text-[11px] text-muted">
                            {grant.specialty || 'Specialty not recorded'} · {grant.facility || 'Facility not recorded'}
                          </p>
                          <p className="mt-0.5 font-mono text-[10px] text-muted">HPR {grant.hpr_id || 'not recorded'}</p>
                        </div>
                        <span className="status-pill border-verified/30 bg-verified-soft/60 text-verified">
                          <Unlock className="h-3 w-3" aria-hidden="true" />
                          {rows.length} file(s)
                        </span>
                      </div>
                      <ul className="mt-3 space-y-1.5">
                        {rows.map((row) => (
                          <li key={row.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-bg/40 px-2.5 py-2">
                            <FileText className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden="true" />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-xs font-semibold">{row.document?.filename || `Document #${row.document_id}`}</span>
                              <span className="block text-[10px] text-muted">
                                {row.document?.clinic || 'Clinic not recorded'} · {row.document ? formatDate(row.document.doc_date) : 'Date not recorded'}
                              </span>
                            </span>
                            <span className="text-[10px] text-muted">since {formatDateTime(row.created_at)}</span>
                            <Button size="sm" variant="danger" onClick={() => setRevokeTarget(row)}>
                              <LockKeyhole className="h-3 w-3" aria-hidden="true" />
                              Revoke
                            </Button>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )
                })}
              </div>
            </section>

            {revoked.length > 0 && (
              <section className="surface-card rounded-2xl p-4" aria-labelledby="revoked-heading">
                <h2 id="revoked-heading" className="text-sm font-bold">Revoked access</h2>
                <p className="text-[11px] text-muted">Kept for the record. A revoked grant no longer grants any access.</p>
                <ul className="mt-2 divide-y divide-line">
                  {revoked.map((grant) => (
                    <li key={grant.id} className="flex flex-wrap items-center gap-2 py-2 text-xs">
                      <EyeOff className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                      <span className="font-semibold">{grant.professional_name || `Professional #${grant.professional_id}`}</span>
                      <span className="text-muted">· {grant.document?.filename || `Document #${grant.document_id}`}</span>
                      <span className="ml-auto text-[10px] text-muted">revoked {grant.revoked_at ? formatDateTime(grant.revoked_at) : 'unknown'}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )
      ) : sharedPatients.length === 0 ? (
        <EmptyState
          icon={Share2}
          title="Nothing has been shared with you yet"
          description="A patient controls access from their Sharing manager. You cannot grant yourself access, and a patient can revoke it at any time."
          actionLabel="Review your professional profile"
          actionTo="/profile"
        />
      ) : (
        <section aria-labelledby="shared-patients-heading" className="space-y-3">
          <div>
            <h2 id="shared-patients-heading" className="text-lg font-extrabold tracking-tight">Shared with you</h2>
            <p className="text-xs text-muted">Only documents behind an active grant are listed. Access is read-only for filing metadata.</p>
          </div>
          <div className="grid gap-3 lg:grid-cols-2">
            {sharedPatients.map((patient) => (
              <article key={patient.patient_id} className="surface-card rounded-2xl p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold">{patient.name}</p>
                    <p className="font-mono text-[10px] text-muted">{patient.patient_id}</p>
                  </div>
                  <span className="status-pill border-verified/30 bg-verified-soft/60 text-verified">
                    <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                    {patient.grant_ids.length} active grant(s)
                  </span>
                </div>
                <ul className="mt-3 space-y-1.5">
                  {patient.documents.map((document) => (
                    <li key={document.id} className="flex items-center gap-2 rounded-xl border border-line bg-bg/40 px-2.5 py-2 text-xs">
                      <FileText className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate font-semibold">{document.filename}</span>
                      <span className="text-[10px] text-muted">{document.clinic} · {formatDate(document.doc_date)}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link to="/comparison" className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }))}>
                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                    Review comparison
                  </Link>
                  <Link to="/review" className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }))}>
                    Open review queue
                  </Link>
                </div>
              </article>
            ))}
          </div>
          <p className="rounded-xl border border-line bg-surface/70 px-3 py-2 text-[11px] leading-relaxed text-muted">
            Only the patient can revoke a grant. If a document is missing, the patient has not shared it or has revoked access.
          </p>
        </section>
      )}

      <Modal
        open={Boolean(revokeTarget)}
        onClose={() => setRevokeTarget(null)}
        title="Revoke this professional’s access?"
        description="The professional loses access to this document immediately. The audit trail keeps the decision; flags assigned for this document are unassigned."
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setRevokeTarget(null)}>Keep access</Button>
            <Button variant="danger" onClick={() => void revoke()} disabled={revoking}>
              {revoking ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <LockKeyhole className="h-4 w-4" aria-hidden="true" />}
              Revoke access
            </Button>
          </div>
        }
      >
        <div className="space-y-2 text-sm">
          <p>
            <strong>{revokeTarget?.professional_name || 'This professional'}</strong> will no longer be able to open{' '}
            <strong>{revokeTarget?.document?.filename || `document #${revokeTarget?.document_id}`}</strong>.
          </p>
          <p className="rounded-xl border border-warning/30 bg-warning-soft/60 px-3 py-2 text-xs leading-relaxed text-warning">
            Revoking access does not change any medicine, dose or instruction. It only removes read access.
          </p>
        </div>
      </Modal>
    </div>
  )
}
