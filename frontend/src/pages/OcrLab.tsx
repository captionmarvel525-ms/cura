import { useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  Braces,
  CheckCircle2,
  FileImage,
  Loader2,
  ScanLine,
  ScanText,
  UploadCloud,
} from 'lucide-react'
import { api } from '../lib/api'
import type { OcrLabResult } from '../lib/types'
import { useToast } from '../context/ToastContext'
import { PageHeader } from '../components/PageHeader'
import { Button } from '../components/ui/button'
import { Input, Label } from '../components/ui/input'
import { Switch } from '../components/ui/switch'
import { ConfidenceMeter } from '../components/ConfidenceMeter'
import { cn } from '../lib/utils'

const ENGINES = [
  { id: 'auto', label: 'Auto', note: 'Gemini vision, then local EasyOCR, then Tesseract as a last resort.' },
  { id: 'gemini', label: 'Gemini vision', note: 'Needs GEMINI_API_KEY. Pretrained handwriting reader; the image is sent to Google.' },
  { id: 'local', label: 'Local EasyOCR', note: 'Pretrained local model. The first run downloads weights once; later runs are offline.' },
  { id: 'tesseract', label: 'Tesseract', note: 'Last-resort local printed-text fallback. Only used when installed.' },
  { id: 'textract', label: 'AWS Textract', note: 'Explicit opt-in only. Needs AWS credentials.' },
  { id: 'custom', label: 'Custom (TrOCR)', note: 'Stub interface for local weights.' },
]

const DEFAULT_TOGGLES = { grayscale: true, deskew: true, denoise: true, threshold: false, upscale: true }

export default function OcrLab() {
  const { toast } = useToast()
  const fileRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [engine, setEngine] = useState('auto')
  const [toggles, setToggles] = useState(DEFAULT_TOGGLES)
  const [result, setResult] = useState<OcrLabResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [overlay, setOverlay] = useState<'lines' | 'words' | 'off'>('lines')
  const [sourceView, setSourceView] = useState<'preprocessed' | 'original'>('preprocessed')

  const lowConfidence = useMemo(
    () => (result?.template.medicines || []).filter((medicine) => medicine.confidence < 0.8),
    [result],
  )

  async function run() {
    if (!file) {
      setError('Choose a PDF, PNG or JPG file first.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const form = new FormData()
      form.append('file', file)
      form.append('engine', engine)
      Object.entries(toggles).forEach(([key, value]) => form.append(key, String(value)))
      const response = await api.ocrLab(form)
      setResult(response)
      toast({
        title: `OCR finished with ${response.engine_used}`,
        description: `${response.lines.length} line(s) and ${response.template.medicines.length} parsed medicine row(s).`,
        variant: 'success',
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The OCR lab run failed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="OCR · inspect every stage"
        title="OCR lab"
        description="Upload a synthetic prescription, choose an engine, toggle preprocessing and inspect raw text, bounding boxes, per-field confidence and the parsed fixed template. The lab never saves a document."
        actions={
          <span className="status-pill border-line bg-surface text-muted">
            <ScanText className="h-3.5 w-3.5" aria-hidden="true" />
            Read-only sandbox
          </span>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[0.9fr_1.1fr]">
        <section className="surface-card rounded-2xl p-5" aria-labelledby="ocr-input-heading">
          <h2 id="ocr-input-heading" className="text-sm font-bold">1. Input and engine</h2>
          <p className="mt-1 text-xs text-muted">PDF, PNG or JPG · maximum 10 MB. Nothing is written to the patient record.</p>

          <div className="mt-3 rounded-2xl border-2 border-dashed border-line bg-bg/50 px-4 py-6 text-center">
            <FileImage className="mx-auto h-8 w-8 text-primary" aria-hidden="true" />
            <p className="mt-2 text-sm font-bold">{file ? file.name : 'Choose a source file'}</p>
            <p className="mt-0.5 text-[11px] text-muted">
              {file ? `${(file.size / 1024).toFixed(0)} KB · ${file.type || 'unknown type'}` : 'A synthetic handwriting sample works well.'}
            </p>
            <Button variant="secondary" size="sm" className="mt-3" onClick={() => fileRef.current?.click()}>
              <UploadCloud className="h-3.5 w-3.5" aria-hidden="true" />
              Choose file
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
              className="sr-only"
              onChange={(event) => {
                setFile(event.target.files?.[0] || null)
                setResult(null)
                setError(null)
                event.target.value = ''
              }}
            />
          </div>

          <div className="mt-4">
            <Label htmlFor="ocr-engine">Engine</Label>
            <select
              id="ocr-engine"
              value={engine}
              onChange={(event) => setEngine(event.target.value)}
              className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm"
            >
              {ENGINES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
            <p className="mt-1 text-[11px] text-muted">{ENGINES.find((item) => item.id === engine)?.note}</p>
          </div>

          <div className="mt-4 rounded-2xl border border-line bg-bg/40 px-3">
            <h3 className="pt-3 text-xs font-bold">Preprocessing</h3>
            <div className="divide-y divide-line">
              <Switch checked={toggles.grayscale} onChange={(value) => setToggles((t) => ({ ...t, grayscale: value }))} label="Grayscale" description="Remove colour before recognition." />
              <Switch checked={toggles.deskew} onChange={(value) => setToggles((t) => ({ ...t, deskew: value }))} label="Deskew" description="Straighten a photographed page." />
              <Switch checked={toggles.denoise} onChange={(value) => setToggles((t) => ({ ...t, denoise: value }))} label="Denoise" description="Reduce scanner grain." />
              <Switch checked={toggles.threshold} onChange={(value) => setToggles((t) => ({ ...t, threshold: value }))} label="Adaptive threshold" description="Separate ink from paper." />
              <Switch checked={toggles.upscale} onChange={(value) => setToggles((t) => ({ ...t, upscale: value }))} label="Upscale" description="Enlarge small handwriting." />
            </div>
          </div>

          {error && (
            <p role="alert" className="mt-3 rounded-xl border border-error/40 bg-error-soft/60 px-3 py-2 text-xs font-medium text-error">
              {error}
            </p>
          )}

          <Button className="mt-4 w-full" size="lg" onClick={() => void run()} disabled={!file || busy}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ScanLine className="h-4 w-4" aria-hidden="true" />}
            {busy ? 'Running OCR…' : 'Run OCR'}
          </Button>

          <p className="mt-3 rounded-xl border border-warning/25 bg-warning-soft/50 px-3 py-2 text-[11px] leading-relaxed text-warning">
            Low confidence is never auto-corrected. Values below 80% are marked needs-review in the real upload flow.
          </p>
        </section>

        <section className="surface-card rounded-2xl p-5" aria-labelledby="ocr-preview-heading">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 id="ocr-preview-heading" className="text-sm font-bold">2. Box overlay</h2>
              <p className="text-[11px] text-muted">
                {result ? `${result.image_size[0]} × ${result.image_size[1]} px preprocessed · ${result.original_size[0]} × ${result.original_size[1]} px original · engine ${result.engine_used}` : 'The preprocessed image appears here after a run.'}
              </p>
            </div>
            {result && (
              <div className="flex gap-1">
                {(['lines', 'words', 'off'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setOverlay(mode)}
                    aria-pressed={overlay === mode}
                    className={cn(
                      'rounded-full border px-2.5 py-1 text-[10px] font-semibold capitalize transition',
                      overlay === mode ? 'border-primary bg-primary text-[var(--primary-contrast)]' : 'border-line bg-surface text-muted',
                    )}
                  >
                    {mode}
                  </button>
                ))}
                {(['preprocessed', 'original'] as const).map((view) => (
                  <button
                    key={view}
                    type="button"
                    onClick={() => setSourceView(view)}
                    aria-pressed={sourceView === view}
                    className={cn(
                      'rounded-full border px-2.5 py-1 text-[10px] font-semibold capitalize transition',
                      sourceView === view ? 'border-primary bg-primary text-[var(--primary-contrast)]' : 'border-line bg-surface text-muted',
                    )}
                  >
                    {view}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="mt-3 min-h-[240px] rounded-2xl border border-line bg-surface p-1">
            {result ? (
              <div className="relative inline-block w-full">
                <img
                  src={sourceView === 'preprocessed' ? result.preview : result.original_preview}
                  alt={sourceView === 'preprocessed' ? 'Preprocessed OCR source' : 'Original uploaded image'}
                  className="w-full rounded-xl object-contain"
                />
                {overlay !== 'off' && sourceView === 'preprocessed' && (
                  <div className="pointer-events-none absolute inset-1" aria-hidden="true">
                    {(overlay === 'lines' ? result.lines : result.words).map((box, index) => {
                      const [x, y, width, height] = box.bbox
                      const low = box.conf < 0.8
                      return (
                        <span
                          key={`${box.text}-${index}`}
                          title={`${box.text} · ${Math.round(box.conf * 100)}%`}
                          className={cn(
                            'absolute rounded border',
                            low ? 'border-warning bg-warning/12' : 'border-verified bg-verified/10',
                          )}
                          style={{
                            left: `${(x / result.image_size[0]) * 100}%`,
                            top: `${(y / result.image_size[1]) * 100}%`,
                            width: `${(width / result.image_size[0]) * 100}%`,
                            height: `${(height / result.image_size[1]) * 100}%`,
                          }}
                        />
                      )
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex min-h-[240px] flex-col items-center justify-center text-center">
                <Braces className="h-8 w-8 text-muted" aria-hidden="true" />
                <p className="mt-2 text-sm font-semibold text-muted">No OCR run yet</p>
                <p className="mt-0.5 max-w-xs text-[11px] text-muted">
                  Choose a sample image and run an engine. The original file is not stored by this lab.
                </p>
              </div>
            )}
          </div>

          {result && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="status-pill border-primary/30 bg-primary-soft/60 text-primary">
                Requested {result.engine_requested}
              </span>
              <span className="status-pill border-verified/30 bg-verified-soft/60 text-verified">
                Used {result.engine_used}
              </span>
              <span className="text-[11px] text-muted">
                {result.lines.length} line(s) · {result.words.length} word(s) · {lowConfidence.length} low-confidence medicine row(s)
              </span>
              {result.auto_attempts.length > 0 && (
                <span className="text-[11px] text-muted">
                  Auto tried: {result.auto_attempts.join(' | ')}
                </span>
              )}
            </div>
          )}

          {result && result.warnings.length > 0 && (
            <ul className="mt-3 space-y-1">
              {result.warnings.map((warning) => (
                <li key={warning} className="rounded-lg border border-warning/25 bg-warning-soft/50 px-2.5 py-1.5 text-[11px] text-warning">
                  <AlertTriangle className="mr-1 inline h-3 w-3" aria-hidden="true" />
                  {warning}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {result && (
        <>
          <section className="surface-card rounded-2xl p-5" aria-labelledby="template-heading">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2 id="template-heading" className="text-sm font-bold">3. Parsed fixed template v1</h2>
                <p className="text-[11px] text-muted">Every medicine keeps its source line, bounding box, confidence and engine.</p>
              </div>
              <span className="status-pill border-line bg-bg text-muted">{result.template.medicines.length} medicine row(s)</span>
            </div>

            <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2 xl:grid-cols-4">
              {[
                ['Patient name', result.template.patient_name || 'Not found'],
                ['Age / sex', result.template.age_sex || 'Not found'],
                ['Document date', result.template.doc_date || 'Not found'],
                ['Clinic', result.template.clinic || 'Not found'],
                ['Doctor', result.template.doctor_name || 'Not found'],
                ['Registration', result.template.doctor_reg_no || 'Not found'],
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl border border-line bg-bg/40 p-2.5">
                  <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-muted">{label}</p>
                  <p className="mt-0.5 font-semibold">{value}</p>
                </div>
              ))}
            </div>

            {result.template.medicines.length === 0 ? (
              <p className="mt-3 rounded-xl border border-dashed border-line px-4 py-8 text-center text-xs text-muted">
                No medicine row could be parsed. The raw text is still shown below. No value was invented.
              </p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[820px] text-left text-xs">
                  <caption className="sr-only">Parsed medicine rows from the OCR lab</caption>
                  <thead>
                    <tr className="bg-bg/60">
                      {['Drug', 'Strength', 'Frequency', 'Duration', 'Source', 'Confidence', 'Engine'].map((heading) => (
                        <th key={heading} scope="col" className="border-b border-line px-3 py-2.5 text-[11px] font-bold uppercase tracking-[0.1em] text-muted">
                          {heading}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {result.template.medicines.map((medicine, index) => (
                      <tr key={`${medicine.drug}-${index}`} className="align-top">
                        <td className="border-b border-line px-3 py-3">
                          <p className="font-bold">{medicine.drug}</p>
                          <p className="mt-0.5 max-w-[220px] font-mono text-[10px] leading-relaxed text-muted">{medicine.source_text || 'No source text'}</p>
                          {medicine.match_note && <p className="mt-0.5 text-[10px] text-warning">{medicine.match_note}</p>}
                        </td>
                        <td className="border-b border-line px-3 py-3 font-semibold">
                          {medicine.strength > 0 && medicine.unit !== '[unclear]'
                            ? `${medicine.strength} ${medicine.unit}`
                            : '[unclear]'}
                        </td>
                        <td className="border-b border-line px-3 py-3">{medicine.frequency === 'UNKNOWN' ? '[unclear]' : medicine.frequency}</td>
                        <td className="border-b border-line px-3 py-3">{medicine.duration_days == null ? '[unclear]' : `${medicine.duration_days} days`}</td>
                        <td className="border-b border-line px-3 py-3 font-mono text-[10px] text-muted">
                          {medicine.source_doc ? `Doc${medicine.source_doc}` : 'Doc n/a'}:L{medicine.line_no ?? 'n/a'}
                        </td>
                        <td className="w-40 border-b border-line px-3 py-3">
                          <ConfidenceMeter value={medicine.confidence} compact />
                        </td>
                        <td className="border-b border-line px-3 py-3 text-[11px] text-muted">{medicine.engine}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <div className="grid gap-4 lg:grid-cols-2">
            <section className="surface-card rounded-2xl p-4" aria-labelledby="raw-text-heading">
              <h2 id="raw-text-heading" className="text-sm font-bold">Raw OCR text</h2>
              <p className="text-[11px] text-muted">Exactly as returned by {result.engine_used}. No post-hoc correction.</p>
              <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-xl border border-line bg-bg/50 p-3 font-mono text-[11px] leading-relaxed">
                {result.text || 'No text was detected.'}
              </pre>
            </section>

            <section className="surface-card rounded-2xl p-4" aria-labelledby="line-confidence-heading">
              <h2 id="line-confidence-heading" className="text-sm font-bold">Per-line confidence</h2>
              <p className="text-[11px] text-muted">Below 80% is highlighted with an icon and text, not colour alone.</p>
              <ul className="mt-2 max-h-72 space-y-1.5 overflow-auto pr-1">
                {result.lines.map((line, index) => (
                  <li key={`${line.text}-${index}`} className="rounded-xl border border-line bg-bg/40 p-2.5">
                    <p className="font-mono text-[11px] leading-relaxed">{line.text}</p>
                    <div className="mt-1 flex items-center gap-2">
                      <div className="w-32"><ConfidenceMeter value={line.conf} showLabel={false} compact /></div>
                      <span className={cn('text-[10px] font-semibold', line.conf < 0.8 ? 'text-warning' : 'text-verified')}>
                        {Math.round(line.conf * 100)}%{line.conf < 0.8 ? ' · needs review' : ' · above threshold'}
                      </span>
                    </div>
                  </li>
                ))}
                {result.lines.length === 0 && <li className="text-[11px] text-muted">No lines were detected.</li>}
              </ul>
            </section>
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-verified/30 bg-verified-soft/50 px-3 py-2 text-[11px] text-verified">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Preprocessing applied: {Object.entries(result.preprocess).filter(([, value]) => value).map(([key]) => key).join(', ') || 'none'}.
            The lab does not persist the upload or any extracted value.
          </div>
        </>
      )}
    </div>
  )
}
