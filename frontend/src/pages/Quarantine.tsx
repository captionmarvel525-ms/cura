import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { AlertTriangle, FlaskConical, Search, ShieldAlert, ShieldCheck } from 'lucide-react'
import { api } from '../lib/api'
import { useAuth } from '../context/AuthContext'
import { PageHeader } from '../components/PageHeader'
import { EmptyState } from '../components/EmptyState'
import { Input } from '../components/ui/input'
import { CardSkeleton, Skeleton } from '../components/ui/skeleton'
import { buttonVariants } from '../components/ui/button'
import { cn, formatDateTime } from '../lib/utils'

export default function Quarantine() {
  const { isPatient } = useAuth()
  const [search, setSearch] = useState('')
  const quarantine = useQuery({ queryKey: ['quarantine'], queryFn: () => api.quarantine() })

  if (quarantine.isLoading) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading quarantine">
        <Skeleton className="h-8 w-56" />
        <div className="grid gap-3 sm:grid-cols-3">
          {[0, 1, 2].map((key) => <CardSkeleton key={key} />)}
        </div>
      </div>
    )
  }

  if (quarantine.isError) {
    return (
      <div className="space-y-4">
        <PageHeader eyebrow="Validation" title="Quarantine" />
        <p role="alert" className="rounded-2xl border border-error/40 bg-error-soft/60 p-4 text-sm text-error">
          {quarantine.error instanceof Error ? quarantine.error.message : 'The quarantine could not be loaded.'}
        </p>
      </div>
    )
  }

  const rows = (quarantine.data?.items || []).filter((row) => {
    const needle = search.trim().toLowerCase()
    if (!needle) return true
    return [row.source, row.row_ref, row.reason, row.original_value].join(' ').toLowerCase().includes(needle)
  })

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={isPatient ? 'Patient · data quality' : 'Professional · shared data quality'}
        title="Quarantine"
        description="Rows rejected at a validation boundary are kept here with a plain-language reason and an audit entry. Valid rows in the same file continue. Nothing is coerced or silently corrected."
        actions={
          isPatient ? (
            <Link to="/lab" className={cn(buttonVariants({ variant: 'secondary' }))}>
              <FlaskConical className="h-4 w-4" aria-hidden="true" />
              Open constraint lab
            </Link>
          ) : undefined
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { label: 'Quarantined rows', value: quarantine.data?.count || 0, icon: ShieldAlert },
          { label: 'Append-only', value: 'Yes', icon: ShieldCheck },
          { label: 'Silent coercion', value: 'Never', icon: AlertTriangle },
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

      <p className="rounded-xl border border-line bg-surface/70 px-3 py-2 text-[11px] leading-relaxed text-muted">
        Rows are shown with the original value exactly as received. There is deliberately no edit or delete endpoint;
        corrections belong in a new import, and every decision stays in the audit trail.
      </p>

      {(quarantine.data?.items || []).length === 0 ? (
        <EmptyState
          icon={ShieldCheck}
          title="Nothing quarantined"
          description="No row for this record has failed validation. Import the synthetic bad sample in the Constraint Lab to see the quarantine path end to end."
          actionLabel={isPatient ? 'Open constraint lab' : undefined}
          actionTo={isPatient ? '/lab' : undefined}
        />
      ) : (
        <section className="surface-card overflow-hidden rounded-2xl" aria-labelledby="quarantine-table-heading">
          <div className="flex flex-wrap items-end justify-between gap-2 border-b border-line px-4 py-3">
            <div>
              <h2 id="quarantine-table-heading" className="text-sm font-bold">Rejected rows</h2>
              <p className="text-[11px] text-muted">{rows.length} of {quarantine.data?.count || 0} row(s) shown.</p>
            </div>
            <label htmlFor="quarantine-search" className="sr-only">Search quarantine</label>
            <div className="relative min-w-[220px]">
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted" aria-hidden="true" />
              <Input
                id="quarantine-search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search source, row or reason…"
                className="pl-9"
              />
            </div>
          </div>

          {rows.length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-muted">No quarantined row matches “{search}”.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-xs">
                <caption className="sr-only">Quarantined import rows and their validation reasons</caption>
                <thead>
                  <tr className="bg-bg/60">
                    <th scope="col" className="border-b border-line px-3 py-2.5 text-[11px] font-bold uppercase tracking-[0.1em] text-muted">Source</th>
                    <th scope="col" className="border-b border-line px-3 py-2.5 text-[11px] font-bold uppercase tracking-[0.1em] text-muted">Row</th>
                    <th scope="col" className="border-b border-line px-3 py-2.5 text-[11px] font-bold uppercase tracking-[0.1em] text-muted">Reason</th>
                    <th scope="col" className="border-b border-line px-3 py-2.5 text-[11px] font-bold uppercase tracking-[0.1em] text-muted">Original value</th>
                    <th scope="col" className="border-b border-line px-3 py-2.5 text-[11px] font-bold uppercase tracking-[0.1em] text-muted">When</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id} className="align-top">
                      <td className="border-b border-line px-3 py-3 font-semibold">{row.source}</td>
                      <td className="border-b border-line px-3 py-3 font-mono text-[11px] text-muted">{row.row_ref}</td>
                      <td className="border-b border-line px-3 py-3">
                        <span className="inline-flex items-start gap-1.5 font-medium text-warning">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          {row.reason}
                        </span>
                      </td>
                      <td className="border-b border-line px-3 py-3">
                        <code className="block max-w-[320px] whitespace-pre-wrap break-words rounded-lg bg-bg/70 px-2 py-1 font-mono text-[10px] text-muted">
                          {row.original_value}
                        </code>
                      </td>
                      <td className="border-b border-line px-3 py-3 text-[11px] text-muted">{formatDateTime(row.ts)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
