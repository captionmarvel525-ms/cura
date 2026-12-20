import { useMemo, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  FileImage,
  Loader2,
  RotateCcw,
  ScanLine,
  UploadCloud,
  X,
} from 'lucide-react'
import { API_URL, uploadFiles } from '../lib/api'
import type { DocumentRecord, MedLine, UploadResponse } from '../lib/types'
import { useToast } from '../context/ToastContext'
import { PageHeader } from '../components/PageHeader'
import { Button } from '../components/ui/button'
import { Input, Label, Textarea } from '../components/ui/input'
import { Switch } from '../components/ui/switch'
import { PipelineStrip } from '../components/PipelineStrip'
import { MedlineEditor } from '../components/MedlineEditor'
import { formatDate, cn } from '../lib/utils'

const ACCEPT = '.pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg'
const MAX_BYTES = 10 * 1024 * 1024

function todayInput(): string {
  return new Date().toISOString().slice(0, 10)
}

export default function Upload() {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const inputRef = useRef<HTMLInputElement>(null)
  const cameraRef = useRef<HTMLInputElement>(null)
  const [files, setFiles] = useState<File[]>([])
  const [clinic, setClinic] = useState('Unfiled')
  const [docDate, setDocDate] = useState(todayInput())
  const [tags, setTags] = useState('')
  const [engine, setEngine] = useState('auto')
  const [processing, setProcessing] = useState(false)
  const [progress, setProgress] = useState(0)
  const [result, setResult] = useState<UploadResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [toggles, setToggles] = useState({ grayscale: true, deskew: true, denoise: true, threshold: false, upscale: true })

  const reviewCount = useMemo(
    () => (result?.documents || []).reduce((total, doc) => total + (doc.medlines?.length || 0), 0),
    [result],
  )

  function addFiles(incoming: FileList | File[]) {
    setError(null)
    const next: File[] = []
    for (const file of Array.from(incoming)) {
      const allowed = /\.(pdf|png|jpe?g)$/i.test(file.name) || ['application/pdf', 'image/png', 'image/jpeg'].includes(file.type)
      if (!allowed) {
        setError(`'${file.name}' is not a PDF, PNG or JPG file.`)
        continue
      }
      if (file.size > MAX_BYTES) {
        setError(`'${file.name}' is over the 10 MB limit.`)
        continue
      }
      next.push(file)
    }
    setFiles((current) => [...current, ...next].slice(0, 10))
  }

  async function upload() {
    if (!files.length) return
    setProcessing(true)
    setProgress(0)
    setError(null)
    try {
      const response = await uploadFiles(
        files,
        { clinic: clinic || 'Unfiled', docDate, tags, engine, preprocess: toggles },
        setProgress,
      )
      setResult(response)
      setFiles([])
      toast({
        title: `${response.documents.length} file${response.documents.length === 1 ? '' : 's'} processed`,
        description: `${response.documents.reduce((total, doc) => total + (doc.medlines?.length || 0), 0)} medication line(s) extracted. Review anything below 80% confidence.`,
        variant: 'success',
      })
      if (response.duplicates.length) {
        toast({
          title: 'Duplicate warning',
          description: response.duplicates.map((duplicate) => duplicate.message).join(' '),
          variant: 'info',
        })
      }
      void queryClient.invalidateQueries({ queryKey: ['documents'] })
      void queryClient.invalidateQueries({ queryKey: ['comparison'] })
      void queryClient.invalidateQueries({ queryKey: ['meta'] })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The upload failed. Please try again.')
    } finally {
      setProcessing(false)
      setProgress(0)
    }
  }

  async function loadSample() {
    try {
      const response = await fetch(`${API_URL}/samples/handwriting_1.png`)
      if (!response.ok) throw new Error('Sample not available')
      const blob = await response.blob()
      const file = new File([blob], 'demo-handwriting-1.png', { type: 'image/png' })
      setFiles((current) => (current.some((item) => item.name === file.name) ? current : [...current, file]))
      setClinic('Clinic A')
      setTags('sample, handwriting')
      toast({ title: 'Sample added', description: 'Synthetic handwriting sample ready to upload.', variant: 'info' })
    } catch {
      toast({ title: 'Sample unavailable', description: 'Start the backend to load the synthetic sample.', variant: 'error' })
    }
  }

  function updateDocumentMedline(documentId: number, medline: MedLine) {
    setResult((current) =>
      current
        ? {
            ...current,
            documents: current.documents.map((doc) =>
              doc.id === documentId
                ? { ...doc, medlines: (doc.medlines || []).map((med) => (med.id === medline.id ? medline : med)) }
                : doc,
            ),
          }
        : current,
    )
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Patient · prescriptions"
        title="Upload and review a prescription"
        description="Drag-drop or use a camera, watch the nine-stage pipeline, then check every extracted value against its image crop before saving."
        actions={
          <>
            <Button variant="secondary" onClick={() => void loadSample()}>
              <FileImage className="h-4 w-4" aria-hidden="true" />
              Use synthetic sample
            </Button>
            {result && (
              <Button variant="ghost" onClick={() => setResult(null)}>
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Upload another
              </Button>
            )}
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[1.05fr_0.95fr]">
        <section className="surface-card rounded-2xl p-5" aria-labelledby="upload-heading">
          <h2 id="upload-heading" className="text-sm font-bold">1. Choose files</h2>
          <p className="mt-1 text-xs text-muted">PDF, PNG or JPG · maximum 10 MB each · up to 10 files.</p>

          <div
            className={cn(
              'mt-3 rounded-2xl border-2 border-dashed px-4 py-8 text-center transition',
              files.length ? 'border-primary/40 bg-primary-soft/30' : 'border-line bg-bg/50',
            )}
            onDragOver={(event) => {
              event.preventDefault()
              event.currentTarget.classList.add('border-primary', 'bg-primary-soft/40')
            }}
            onDragLeave={(event) => {
              event.currentTarget.classList.remove('border-primary', 'bg-primary-soft/40')
            }}
            onDrop={(event) => {
              event.preventDefault()
              event.currentTarget.classList.remove('border-primary', 'bg-primary-soft/40')
              addFiles(event.dataTransfer.files)
            }}
          >
            <UploadCloud className="mx-auto h-9 w-9 text-primary" aria-hidden="true" />
            <p className="mt-2 text-sm font-bold">Drag files here</p>
            <p className="mt-0.5 text-xs text-muted">or choose from your device</p>
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              <Button type="button" variant="secondary" size="sm" onClick={() => inputRef.current?.click()}>
                <UploadCloud className="h-3.5 w-3.5" aria-hidden="true" />
                Choose files
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => cameraRef.current?.click()}>
                <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                Camera
              </Button>
            </div>
            <input
              ref={inputRef}
              type="file"
              accept={ACCEPT}
              multiple
              className="sr-only"
              onChange={(event) => {
                if (event.target.files) addFiles(event.target.files)
                event.target.value = ''
              }}
            />
            <input
              ref={cameraRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
              onChange={(event) => {
                if (event.target.files) addFiles(event.target.files)
                event.target.value = ''
              }}
            />
          </div>

          {files.length > 0 && (
            <ul className="mt-3 space-y-1.5">
              {files.map((file, index) => (
                <li key={`${file.name}-${index}`} className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-xs">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{file.name}</span>
                    <span className="block text-[10px] text-muted">{(file.size / 1024).toFixed(0)} KB · {file.type || 'unknown type'}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setFiles((current) => current.filter((_, position) => position !== index))}
                    className="rounded-lg p-1.5 text-muted hover:bg-error-soft hover:text-error"
                    aria-label={`Remove ${file.name}`}
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="clinic">Clinic / hospital</Label>
              <Input id="clinic" value={clinic} onChange={(event) => setClinic(event.target.value)} placeholder="Clinic A" />
            </div>
            <div>
              <Label htmlFor="visit-date">Visit date</Label>
              <Input id="visit-date" type="date" value={docDate} onChange={(event) => setDocDate(event.target.value)} />
            </div>
            <div>
              <Label htmlFor="engine">OCR engine</Label>
              <select
                id="engine"
                value={engine}
                onChange={(event) => setEngine(event.target.value)}
                className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm"
              >
                <option value="auto">Auto (Gemini, then local EasyOCR, then Tesseract)</option>
                <option value="gemini">Gemini vision</option>
                <option value="local">Local EasyOCR</option>
                <option value="tesseract">Tesseract (last resort)</option>
                <option value="textract">AWS Textract</option>
                <option value="custom">Custom (TrOCR stub)</option>
              </select>
            </div>
            <div>
              <Label htmlFor="tags">Tags (comma separated)</Label>
              <Input id="tags" value={tags} onChange={(event) => setTags(event.target.value)} placeholder="cardiology, follow-up" />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="notes">Note for this visit (optional)</Label>
              <Textarea id="notes" placeholder="Synthetic demo note. No clinical instruction." />
            </div>
          </div>

          {error && (
            <p role="alert" className="mt-3 rounded-xl border border-error/40 bg-error-soft/60 px-3 py-2 text-xs font-medium text-error">
              {error}
            </p>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button size="lg" onClick={() => void upload()} disabled={!files.length || processing}>
              {processing ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ScanLine className="h-4 w-4" aria-hidden="true" />}
              {processing ? `Processing ${progress}%` : 'Upload and run OCR'}
            </Button>
            {processing && (
              <div className="min-w-[140px] flex-1" aria-live="polite">
                <div className="h-2 overflow-hidden rounded-full bg-primary-soft">
                  <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${progress}%` }} />
                </div>
                <p className="mt-1 text-[11px] text-muted">Uploading… OCR begins when the bytes arrive.</p>
              </div>
            )}
          </div>
        </section>

        <section className="surface-card rounded-2xl p-5" aria-labelledby="pipeline-heading">
          <h2 id="pipeline-heading" className="text-sm font-bold">2. Pipeline</h2>
          <p className="mt-1 text-xs text-muted">Deterministic stages. The used engine is recorded on every document.</p>
          <div className="mt-4">
            <PipelineStrip processing={processing} />
          </div>
          <div className="mt-4 rounded-2xl border border-line bg-bg/50 p-4">
            <h3 className="text-xs font-bold">Preprocessing toggles</h3>
            <p className="mt-0.5 text-[11px] text-muted">Turn steps off to compare OCR output in the OCR lab.</p>
            <div className="mt-1 divide-y divide-line">
              <Switch checked={toggles.grayscale} onChange={(value) => setToggles((t) => ({ ...t, grayscale: value }))} label="Grayscale" description="Remove colour before recognition." />
              <Switch checked={toggles.deskew} onChange={(value) => setToggles((t) => ({ ...t, deskew: value }))} label="Deskew" description="Straighten a photographed page." />
              <Switch checked={toggles.denoise} onChange={(value) => setToggles((t) => ({ ...t, denoise: value }))} label="Denoise" description="Reduce scanner grain." />
              <Switch checked={toggles.threshold} onChange={(value) => setToggles((t) => ({ ...t, threshold: value }))} label="Adaptive threshold" description="Separate ink from paper." />
              <Switch checked={toggles.upscale} onChange={(value) => setToggles((t) => ({ ...t, upscale: value }))} label="Upscale" description="Enlarge small handwriting." />
            </div>
          </div>
          <p className="mt-3 rounded-xl border border-warning/25 bg-warning-soft/50 px-3 py-2 text-[11px] leading-relaxed text-warning">
            Cura never silently corrects OCR. Values below 80% confidence are marked for review with the image crop beside the field.
          </p>
        </section>
      </div>

      {result && (
        <section className="space-y-4" aria-labelledby="review-heading">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 id="review-heading" className="text-lg font-extrabold tracking-tight">3. Review extracted lines</h2>
              <p className="text-xs text-muted">{reviewCount} line(s) across {result.documents.length} document(s). Save any correction; every edit is audited.</p>
            </div>
            <span className="status-pill border-verified/30 bg-verified-soft/70 text-verified">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Auto-filed by year and clinic
            </span>
          </div>

          {result.duplicates.map((duplicate) => (
            <p key={`${duplicate.filename}-${duplicate.existing_id}`} className="rounded-xl border border-warning/30 bg-warning-soft/60 px-3 py-2 text-xs text-warning">
              <AlertTriangle className="mr-1 inline h-3.5 w-3.5" aria-hidden="true" />
              {duplicate.filename}: {duplicate.message} Existing document #{duplicate.existing_id}.
            </p>
          ))}

          {result.documents.map((document) => (
            <DocumentReviewCard
              key={document.id}
              document={document}
              warnings={result.warnings.find((warning) => warning.document_id === document.id)?.messages || []}
              onSaved={(med) => updateDocumentMedline(document.id, med)}
            />
          ))}
        </section>
      )}
    </div>
  )
}

function DocumentReviewCard({
  document,
  warnings,
  onSaved,
}: {
  document: DocumentRecord
  warnings: string[]
  onSaved: (med: MedLine) => void
}) {
  return (
    <article className="surface-card rounded-2xl p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold">{document.filename}</h3>
          <p className="text-[11px] text-muted">
            {document.clinic} · {formatDate(document.doc_date)} · engine {document.ocr_engine} · status {document.ocr_status.replace('_', ' ')}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {document.tags.map((tag) => (
            <span key={tag} className="rounded-full border border-line bg-bg px-2 py-0.5 text-[10px] font-semibold text-muted">{tag}</span>
          ))}
        </div>
      </div>

      {warnings.length > 0 && (
        <ul className="mt-2 space-y-1">
          {warnings.map((warning) => (
            <li key={warning} className="rounded-lg border border-warning/25 bg-warning-soft/50 px-2.5 py-1.5 text-[11px] text-warning">{warning}</li>
          ))}
        </ul>
      )}

      {(document.medlines || []).length === 0 ? (
        <div className="mt-4 rounded-xl border border-dashed border-line px-4 py-8 text-center">
          <AlertTriangle className="mx-auto h-6 w-6 text-warning" aria-hidden="true" />
          <p className="mt-2 text-sm font-bold">No medicine rows were detected</p>
          <p className="mt-1 text-xs text-muted">
            The file is kept. Open the OCR lab to inspect raw text, or upload a clearer image. No values were invented.
          </p>
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          {(document.medlines || []).map((med) => (
            <div key={med.id} className="rounded-2xl border border-line p-4">
              <MedlineEditor med={med} onSaved={onSaved} />
            </div>
          ))}
        </div>
      )}
    </article>
  )
}
