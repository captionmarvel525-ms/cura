import { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle,
  ChevronRight,
  FileText,
  FolderOpen,
  Loader2,
  Pencil,
  Search,
  ShieldAlert,
  Trash2,
  UploadCloud,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { api } from '../lib/api'
import type { DocumentRecord } from '../lib/types'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { PageHeader } from '../components/PageHeader'
import { EmptyState } from '../components/EmptyState'
import { ConfidenceMeter } from '../components/ConfidenceMeter'
import { MedlineEditor } from '../components/MedlineEditor'
import { Button, buttonVariants } from '../components/ui/button'
import { Input, Label } from '../components/ui/input'
import { Modal } from '../components/ui/modal'
import { CardSkeleton, Skeleton } from '../components/ui/skeleton'
import { cn, formatDate, formatDateTime } from '../lib/utils'

const STATUS_TONE: Record<string, string> = {
  parsed: 'border-verified/30 bg-verified-soft/70 text-verified',
  needs_review: 'border-warning/30 bg-warning-soft/70 text-warning',
  failed: 'border-error/30 bg-error-soft/70 text-error',
  processing: 'border-primary/30 bg-primary-soft/70 text-primary',
}

function statusLabel(status: string): string {
  if (status === 'needs_review') return 'Needs review'
  if (status === 'parsed') return 'Parsed'
  if (status === 'failed') return 'OCR failed'
  if (status === 'processing') return 'Processing'
  return status
}

export default function Documents() {
  const { user, isPatient } = useAuth()
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [saving, setSaving] = useState(false)

  const documents = useQuery({
    queryKey: ['documents', user?.id],
    queryFn: () => api.documents(),
  })

  const detail = useQuery({
    queryKey: ['document', selectedId, user?.id],
    enabled: Boolean(selectedId),
    queryFn: () => api.document(selectedId as number),
  })

  const [clinic, setClinic] = useState('')
  const [docDate, setDocDate] = useState('')
  const [tags, setTags] = useState('')

  useEffect(() => {
    if (!detail.data) return
    setClinic(detail.data.clinic)
    setDocDate(detail.data.doc_date || '')
    setTags((detail.data.tags || []).join(', '))
  }, [detail.data])

  const items = useMemo(() => {
    const list = documents.data?.items || []
    const needle = search.trim().toLowerCase()
    if (!needle) return list
    return list.filter((document) =>
      [document.filename, document.clinic, document.doc_date, ...(document.tags || [])]
        .join(' ')
        .toLowerCase()
        .includes(needle),
    )
  }, [documents.data, search])

  const tree = documents.data?.tree || {}
  const selected = detail.data || documents.data?.items.find((document) => document.id === selectedId) || null

  async function saveMetadata() {
    if (!selected) return
    setSaving(true)
    try {
      await api.patchDocument(selected.id, {
        clinic,
        tags: tags.split(',').map((tag) => tag.trim()).filter(Boolean),
        ...(isPatient ? { doc_date: docDate } : {}),
      })
      toast({ title: 'Filing updated', description: 'Clinic, date and tags were saved and audited.', variant: 'success' })
      void queryClient.invalidateQueries({ queryKey: ['documents'] })
      void queryClient.invalidateQueries({ queryKey: ['document', selected.id] })
      void queryClient.invalidateQueries({ queryKey: ['comparison'] })
    } catch (error) {
      toast({ title: 'Could not save filing', description: error instanceof Error ? error.message : 'Try again.', variant: 'error' })
    } finally {
      setSaving(false)
    }
  }

  async function removeDocument() {
    if (!selected) return
    try {
      await api.deleteDocument(selected.id)
      toast({ title: 'File soft-deleted', description: 'The original file is retained. The record is hidden from comparisons.', variant: 'success' })
      setDeleteOpen(false)
      setSelectedId(null)
      void queryClient.invalidateQueries({ queryKey: ['documents'] })
      void queryClient.invalidateQueries({ queryKey: ['comparison'] })
      void queryClient.invalidateQueries({ queryKey: ['meta'] })
    } catch (error) {
      toast({ title: 'Could not delete', description: error instanceof Error ? error.message : 'Try again.', variant: 'error' })
    }
  }

  if (documents.isLoading) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading documents">
        <Skeleton className="h-8 w-64" />
        <CardSkeleton />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((key) => <CardSkeleton key={key} />)}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={isPatient ? 'Patient · filed prescriptions' : 'Professional · shared prescriptions'}
        title="Prescription documents"
        description={
          isPatient
            ? 'Every upload is auto-filed by year and clinic. Open a file to inspect the image, raw text and source-linked medication lines.'
            : 'Only documents behind an active ShareGrant appear here. You can inspect the source and correct OCR values.'
        }
        actions={
          isPatient ? (
            <Link to="/upload" className={cn(buttonVariants({ variant: 'primary' }))}>
              <UploadCloud className="h-4 w-4" aria-hidden="true" />
              Upload prescription
            </Link>
          ) : undefined
        }
      />

      {documents.isError && (
        <p role="alert" className="rounded-xl border border-error/40 bg-error-soft/60 px-3 py-2 text-sm text-error">
          {documents.error instanceof Error ? documents.error.message : 'The documents could not be loaded.'}
        </p>
      )}

      {items.length === 0 ? (
        <EmptyState
          icon={FileText}
          title={isPatient ? 'Your uploaded files will appear here.' : 'No documents have been shared with you.'}
          description={
            isPatient
              ? 'Upload a PDF, PNG or JPG prescription. The file is stored, OCR runs locally, and the extracted lines stay tied to their source.'
              : 'A patient controls access from their Sharing manager. When they share a document, it appears here with an active grant.'
          }
          actionLabel={isPatient ? 'Upload your first prescription' : undefined}
          actionTo={isPatient ? '/upload' : undefined}
          secondary={
            isPatient ? (
              <Link to="/lab" className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }))}>
                Try the synthetic import lab
              </Link>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
          <aside className="surface-card h-fit rounded-2xl p-4" aria-label="Folders by year and clinic">
            <div className="flex items-center gap-2">
              <FolderOpen className="h-4 w-4 text-primary" aria-hidden="true" />
              <h2 className="text-sm font-bold">Folder tree</h2>
            </div>
            <p className="mt-1 text-[11px] text-muted">Auto-filed as year → clinic. Tags and visit date are editable.</p>
            <div className="mt-3 space-y-3">
              {Object.entries(tree)
                .sort(([a], [b]) => Number(b) - Number(a))
                .map(([year, clinics]) => (
                  <div key={year}>
                    <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted">{year}</p>
                    <ul className="mt-1 space-y-1">
                      {Object.entries(clinics).map(([clinicName, docs]) => (
                        <li key={clinicName}>
                          <details open className="group">
                            <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-lg px-1.5 py-1 text-xs font-semibold hover:bg-primary-soft/50">
                              <ChevronRight className="h-3 w-3 shrink-0 text-muted transition-transform group-open:rotate-90" aria-hidden="true" />
                              <span className="truncate">{clinicName}</span>
                              <span className="ml-auto text-[10px] text-muted">{docs.length}</span>
                            </summary>
                            <ul className="ml-4 mt-0.5 space-y-0.5 border-l border-line pl-2">
                              {docs.map((entry) => (
                                <li key={entry.id}>
                                  <button
                                    type="button"
                                    onClick={() => setSelectedId(entry.id)}
                                    className={cn(
                                      'w-full truncate rounded px-1.5 py-1 text-left text-[11px] transition hover:bg-primary-soft/60',
                                      selectedId === entry.id ? 'bg-primary-soft/70 font-semibold text-primary' : 'text-muted',
                                    )}
                                    title={`${entry.filename} · ${formatDate(entry.doc_date)}`}
                                  >
                                    {entry.filename}
                                  </button>
                                </li>
                              ))}
                            </ul>
                          </details>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
            </div>
          </aside>

          <section aria-label="Document grid" className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="document-search" className="sr-only">Search documents</label>
              <div className="relative min-w-[220px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted" aria-hidden="true" />
                <Input
                  id="document-search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search filename, clinic, tag…"
                  className="pl-9"
                />
              </div>
              <span className="text-xs font-semibold text-muted">{items.length} file(s)</span>
            </div>

            {items.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-line px-4 py-12 text-center text-sm text-muted">
                No files match “{search}”.
              </p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {items.map((document) => (
                  <button
                    key={document.id}
                    type="button"
                    onClick={() => setSelectedId(document.id)}
                    className="surface-card group overflow-hidden rounded-2xl text-left transition hover:-translate-y-0.5 hover:border-primary/40 focus-visible:-translate-y-0.5"
                    aria-label={`Open ${document.filename} from ${document.clinic}`}
                  >
                    <div className="relative h-36 overflow-hidden border-b border-line bg-bg">
                      <img
                        src={api.previewUrl(document.id)}
                        alt={`Preview of ${document.filename}`}
                        loading="lazy"
                        className="h-full w-full object-cover transition group-hover:scale-[1.02]"
                      />
                      <span className={cn('status-pill absolute left-2 top-2 bg-surface/95', STATUS_TONE[document.ocr_status] || 'border-line text-muted')}>
                        {document.ocr_status === 'needs_review' && <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />}
                        {statusLabel(document.ocr_status)}
                      </span>
                    </div>
                    <div className="p-3.5">
                      <p className="truncate text-sm font-bold">{document.filename}</p>
                      <p className="mt-0.5 truncate text-[11px] text-muted">
                        {document.clinic} · {formatDate(document.doc_date)} · v{document.version}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <span className="rounded-full border border-line bg-bg px-2 py-0.5 text-[10px] font-semibold text-muted">
                          {document.medline_count} line(s)
                        </span>
                        <span className="rounded-full border border-line bg-bg px-2 py-0.5 text-[10px] font-semibold text-muted">
                          {document.ocr_engine}
                        </span>
                        {document.tags.slice(0, 2).map((tag) => (
                          <span key={tag} className="rounded-full border border-primary/20 bg-primary-soft/60 px-2 py-0.5 text-[10px] font-semibold text-primary">
                            {tag}
                          </span>
                        ))}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      <Modal
        open={Boolean(selectedId)}
        onClose={() => setSelectedId(null)}
        title={selected ? selected.filename : 'Document'}
        description={selected ? `${selected.clinic} · ${formatDate(selected.doc_date)} · version ${selected.version}` : undefined}
        size="xl"
        footer={
          selected ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-[11px] text-muted">
                SHA-256 <span className="font-mono">{selected.sha256.slice(0, 16)}…</span> · uploaded {formatDateTime(selected.created_at)}
              </p>
              <div className="flex flex-wrap gap-2">
                {isPatient && (
                  <Button variant="danger" size="sm" onClick={() => setDeleteOpen(true)}>
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Soft-delete
                  </Button>
                )}
                <Button variant="secondary" size="sm" onClick={() => void detail.refetch()} disabled={detail.isFetching}>
                  {detail.isFetching ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : null}
                  Refresh source
                </Button>
              </div>
            </div>
          ) : undefined
        }
      >
        {detail.isLoading ? (
          <div className="grid gap-4 lg:grid-cols-2" aria-busy="true">
            <Skeleton className="h-72 w-full" />
            <Skeleton className="h-72 w-full" />
          </div>
        ) : detail.isError ? (
          <p role="alert" className="rounded-xl border border-error/40 bg-error-soft/60 p-3 text-sm text-error">
            {detail.error instanceof Error ? detail.error.message : 'This document could not be loaded.'}
          </p>
        ) : detail.data ? (
          <div className="space-y-5">
            <div className="grid gap-4 lg:grid-cols-[1.05fr_0.95fr]">
              <figure>
                <img
                  src={api.previewUrl(detail.data.id)}
                  alt={`Source image for ${detail.data.filename}`}
                  className="max-h-[420px] w-full rounded-2xl border border-line bg-surface object-contain p-1"
                />
                <figcaption className="mt-1.5 text-[11px] text-muted">
                  Original kept immutable. OCR engine: {detail.data.ocr_engine}. Status: {statusLabel(detail.data.ocr_status)}.
                </figcaption>
              </figure>
              <div className="space-y-3">
                <div className="rounded-2xl border border-line bg-bg/50 p-3">
                  <h3 className="text-xs font-bold">Filing</h3>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    <div>
                      <Label htmlFor="doc-clinic">Clinic</Label>
                      <Input id="doc-clinic" value={clinic} onChange={(event) => setClinic(event.target.value)} />
                    </div>
                    <div>
                      <Label htmlFor="doc-date">Visit date</Label>
                      <Input
                        id="doc-date"
                        type="date"
                        value={docDate}
                        disabled={!isPatient}
                        onChange={(event) => setDocDate(event.target.value)}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <Label htmlFor="doc-tags">Tags (comma separated)</Label>
                      <Input id="doc-tags" value={tags} onChange={(event) => setTags(event.target.value)} />
                    </div>
                  </div>
                  <Button className="mt-2" size="sm" onClick={() => void saveMetadata()} disabled={saving}>
                    {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Pencil className="h-3.5 w-3.5" aria-hidden="true" />}
                    Save filing
                  </Button>
                </div>
                <div className="rounded-2xl border border-line bg-bg/50 p-3">
                  <h3 className="text-xs font-bold">Raw OCR text</h3>
                  <pre className="mt-1.5 max-h-40 overflow-auto whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-muted">
                    {detail.data.raw_text || 'No text was extracted. Open the OCR lab to inspect the pipeline.'}
                  </pre>
                </div>
              </div>
            </div>

            <section aria-labelledby="medlines-heading">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h3 id="medlines-heading" className="text-sm font-bold">Source-linked medication lines</h3>
                  <p className="text-[11px] text-muted">
                    {detail.data.medlines?.length || 0} line(s). Edits are audited; the OCR value is never silently rewritten.
                  </p>
                </div>
              </div>
              {(detail.data.medlines || []).length === 0 ? (
                <p className="mt-2 rounded-xl border border-dashed border-line px-4 py-8 text-center text-xs text-muted">
                  No medicine rows were extracted. The file is retained, and no values were invented.
                </p>
              ) : (
                <div className="mt-3 space-y-3">
                  {(detail.data.medlines || []).map((med) => (
                    <div key={med.id} className="rounded-2xl border border-line p-4">
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-bold">{med.drug} · {med.strength} {med.unit} · {med.frequency}</p>
                        <div className="w-44">
                          <ConfidenceMeter value={med.confidence} compact />
                        </div>
                      </div>
                      <MedlineEditor
                        med={med}
                        compact
                        onSaved={() => {
                          void queryClient.invalidateQueries({ queryKey: ['document', detail.data?.id] })
                          void queryClient.invalidateQueries({ queryKey: ['documents'] })
                        }}
                      />
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Soft-delete this document?"
        description="The file is retained on the server and audit trail. It disappears from comparisons and the folder tree."
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setDeleteOpen(false)}>Keep file</Button>
            <Button variant="danger" onClick={() => void removeDocument()}>
              <ShieldAlert className="h-4 w-4" aria-hidden="true" />
              Soft-delete
            </Button>
          </div>
        }
      >
        <p className="text-sm text-muted">
          {selected?.filename} from {selected?.clinic}. This is reversible only by the seed/database owner; Cura has no
          restore button by design.
        </p>
      </Modal>
    </div>
  )
}
