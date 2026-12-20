import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { ScrollText, Search, ShieldCheck, Stethoscope, UserRound } from 'lucide-react'
import { api } from '../lib/api'
import type { AuditEntry } from '../lib/types'
import { useAuth } from '../context/AuthContext'
import { PageHeader } from '../components/PageHeader'
import { EmptyState } from '../components/EmptyState'
import { Input } from '../components/ui/input'
import { CardSkeleton, Skeleton } from '../components/ui/skeleton'
import { formatDateTime } from '../lib/utils'

const ACTION_TONE: Record<string, string> = {
  auth: 'border-primary/30 bg-primary-soft/60 text-primary',
  flag: 'border-warning/30 bg-warning-soft/60 text-warning',
  medline: 'border-verified/30 bg-verified-soft/60 text-verified',
  share: 'border-primary/30 bg-primary-soft/60 text-primary',
  grant: 'border-primary/30 bg-primary-soft/60 text-primary',
  profile: 'border-line bg-bg text-muted',
  import: 'border-warning/30 bg-warning-soft/60 text-warning',
}

function actionTone(action: string): string {
  const prefix = action.split('.')[0]
  return ACTION_TONE[prefix] || 'border-line bg-bg text-muted'
}

export default function Audit() {
  const { user, isPatient } = useAuth()
  const [search, setSearch] = useState('')
  const [role, setRole] = useState<'all' | 'patient' | 'professional' | 'system'>('all')
  const audit = useQuery({ queryKey: ['audit', user?.id], queryFn: () => api.audit(300) })
  const edits = useQuery({
    queryKey: ['professional-edits', user?.id],
    enabled: Boolean(user && isPatient),
    queryFn: () => api.professionalEdits(),
  })

  const rows = useMemo<AuditEntry[]>(() => {
    const needle = search.trim().toLowerCase()
    return (audit.data?.items || []).filter((row) => {
      if (role !== 'all' && row.role !== role) return false
      if (!needle) return true
      return [row.actor, row.action, row.target, row.note].join(' ').toLowerCase().includes(needle)
    })
  }, [audit.data, search, role])

  if (audit.isLoading) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading audit trail">
        <Skeleton className="h-8 w-56" />
        <div className="grid gap-3 sm:grid-cols-3">
          {[0, 1, 2].map((key) => <CardSkeleton key={key} />)}
        </div>
        <Skeleton className="h-72 w-full rounded-2xl" />
      </div>
    )
  }

  if (audit.isError) {
    return (
      <div className="space-y-4">
        <PageHeader eyebrow="Accountability" title="Audit trail" />
        <p role="alert" className="rounded-2xl border border-error/40 bg-error-soft/60 p-4 text-sm text-error">
          {audit.error instanceof Error ? audit.error.message : 'The audit trail could not be loaded.'}
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={isPatient ? 'Patient · accountability' : 'Professional · shared scope'}
        title="Audit trail"
        description="An append-only record of authentication, review edits, sharing and imports. Scoped to records you own or that a patient has actively shared with you."
        actions={
          <span className="status-pill border-verified/30 bg-verified-soft/60 text-verified">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Read-only
          </span>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { label: 'Visible entries', value: audit.data?.count || 0, icon: ScrollText },
          { label: 'Actor you', value: (audit.data?.items || []).filter((row) => row.actor === user?.name).length, icon: UserRound },
          { label: 'Append-only', value: 'Yes', icon: ShieldCheck },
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

      {isPatient && (
        <section className="surface-card rounded-2xl p-4" aria-labelledby="edits-heading">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-soft text-primary">
              <Stethoscope className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 id="edits-heading" className="text-sm font-bold">Professionals who edited my prescriptions</h2>
              <p className="text-[11px] text-muted">Name, specialty, facility, HPR ID, what changed and when.</p>
            </div>
          </div>
          {(edits.data?.items || []).length === 0 ? (
            <p className="mt-3 rounded-xl border border-dashed border-line px-3 py-5 text-center text-xs text-muted">
              {edits.data?.empty || 'No professional has edited your prescriptions yet.'}
            </p>
          ) : (
            <ul className="mt-3 grid gap-2 lg:grid-cols-2">
              {(edits.data?.items || []).map((edit) => (
                <li key={edit.id} className="rounded-xl border border-line bg-bg/40 p-3">
                  <div className="flex items-start gap-2">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-[10px] font-extrabold text-primary">
                      {edit.name.split(/\s+/).map((part) => part[0]).slice(0, 2).join('')}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-bold">{edit.name}</p>
                      <p className="text-[10px] text-muted">
                        {edit.specialty || 'Specialty not recorded'} · {edit.facility || 'Facility not recorded'}
                      </p>
                      <p className="font-mono text-[10px] text-muted">HPR {edit.hpr_id || 'not recorded'}</p>
                    </div>
                  </div>
                  <p className="mt-2 text-[11px] leading-relaxed text-muted">{edit.what}</p>
                  <p className="mt-1 text-[10px] font-semibold text-muted">{edit.action} · {formatDateTime(edit.when)}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section className="surface-card overflow-hidden rounded-2xl" aria-labelledby="audit-table-heading">
        <div className="flex flex-wrap items-end justify-between gap-2 border-b border-line px-4 py-3">
          <div>
            <h2 id="audit-table-heading" className="text-sm font-bold">Entries</h2>
            <p className="text-[11px] text-muted">Newest first. {rows.length} of {audit.data?.items.length || 0} loaded entries shown.</p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {(['all', 'patient', 'professional', 'system'] as const).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setRole(item)}
                aria-pressed={role === item}
                className={
                  role === item
                    ? 'rounded-full border border-primary bg-primary px-3 py-1.5 text-[11px] font-semibold text-[var(--primary-contrast)]'
                    : 'rounded-full border border-line bg-surface px-3 py-1.5 text-[11px] font-semibold capitalize text-muted hover:border-primary/40'
                }
              >
                {item}
              </button>
            ))}
          </div>
        </div>

        <div className="px-4 py-3">
          <label htmlFor="audit-search" className="sr-only">Search audit trail</label>
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted" aria-hidden="true" />
            <Input
              id="audit-search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search actor, action, target or note…"
              className="pl-9"
            />
          </div>
        </div>

        {rows.length === 0 ? (
          <div className="px-4 pb-6">
            <EmptyState
              icon={ScrollText}
              title="No audit entry matches"
              description="Try a different search or role filter. Entries are never edited or deleted, so this view only grows."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-xs">
              <caption className="sr-only">Append-only audit entries</caption>
              <thead>
                <tr className="bg-bg/60">
                  <th scope="col" className="border-b border-line px-3 py-2.5 text-[11px] font-bold uppercase tracking-[0.1em] text-muted">When</th>
                  <th scope="col" className="border-b border-line px-3 py-2.5 text-[11px] font-bold uppercase tracking-[0.1em] text-muted">Actor</th>
                  <th scope="col" className="border-b border-line px-3 py-2.5 text-[11px] font-bold uppercase tracking-[0.1em] text-muted">Role</th>
                  <th scope="col" className="border-b border-line px-3 py-2.5 text-[11px] font-bold uppercase tracking-[0.1em] text-muted">Action</th>
                  <th scope="col" className="border-b border-line px-3 py-2.5 text-[11px] font-bold uppercase tracking-[0.1em] text-muted">Target</th>
                  <th scope="col" className="border-b border-line px-3 py-2.5 text-[11px] font-bold uppercase tracking-[0.1em] text-muted">Note</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="align-top">
                    <td className="whitespace-nowrap border-b border-line px-3 py-3 text-[11px] text-muted">{formatDateTime(row.ts)}</td>
                    <td className="border-b border-line px-3 py-3 font-semibold">{row.actor}</td>
                    <td className="border-b border-line px-3 py-3">
                      <span className="status-pill border-line bg-bg capitalize text-muted">{row.role}</span>
                    </td>
                    <td className="border-b border-line px-3 py-3">
                      <span className={`status-pill ${actionTone(row.action)}`}>{row.action}</span>
                    </td>
                    <td className="border-b border-line px-3 py-3 font-mono text-[10px] text-muted">{row.target}</td>
                    <td className="border-b border-line px-3 py-3 text-[11px] leading-relaxed text-muted">{row.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <p className="text-[11px] leading-relaxed text-muted">
        A professional sees only audit rows tied to documents behind an active ShareGrant. Access can be revoked by the
        patient from the <Link to="/sharing" className="font-semibold text-primary hover:underline">Sharing manager</Link>.
      </p>
    </div>
  )
}
