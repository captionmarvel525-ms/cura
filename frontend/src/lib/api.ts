import type {
  AuditEntry, Comparison, Decision, DemoAccounts, DocumentRecord, Flag, FlagDetail, ImportResult,
  MedLine, Meta, OcrLabResult, Professional, ProfessionalEdit, QuarantineRow,
  ReviewQueue, ShareGrant, UploadResponse, User,
} from './types'

export function resolveApiUrl(): string {
  const configured = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '')
  if (configured) return configured
  if (typeof window === 'undefined') return 'http://localhost:8000'
  const { protocol, hostname, port, origin } = window.location
  // Vite dev server. Derive the API host from the page host so opening the app
  // through a LAN address (for example 172.19.192.1:5173) also works.
  if (port === '5173') return `${protocol}//${hostname}:8000`
  return origin
}

export const API_URL = resolveApiUrl()

function describeNetworkFailure(url: string): string {
  console.error(
    `[Cura] Network or CORS failure while calling ${url}.\n` +
      'Check that the backend is running, that the URL and port are correct, and that this exact ' +
      'frontend origin is listed in CORS_ORIGINS on the backend. The browser blocks cross-origin ' +
      'responses without the Access-Control-Allow-Origin header.',
  )
  if (window.location.hostname.endsWith('github.io')) {
    return 'This GitHub Pages site has no backend URL configured. Set the VITE_API_URL repository variable to a hosted Cura API, then rebuild the Pages site.'
  }
  return `Cannot reach the Cura API at ${url}. Network error or CORS rejection. Check the browser console and the backend CORS_ORIGINS setting.`
}

function detailMessage(detail: unknown, fallback: string): string {
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail) && detail.length) {
    const first = detail[0]
    if (typeof first === 'string') return first
    if (first && typeof first === 'object' && 'msg' in first) {
      return String((first as { msg: unknown }).msg).replace('Value error, ', '')
    }
  }
  return fallback
}

function csrfToken(): string {
  const match = document.cookie.match(/(?:^|; )cura_csrf=([^;]+)/)
  return match ? decodeURIComponent(match[1]) : ''
}

const MUTATING = new Set(['POST', 'PATCH', 'PUT', 'DELETE'])

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const method = (init.method || 'GET').toUpperCase()
  const headers = new Headers(init.headers)
  if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  if (MUTATING.has(method)) headers.set('X-CSRF-Token', csrfToken())
  let response: Response
  const url = `${API_URL}${path}`
  try {
    response = await fetch(url, { ...init, method, headers, credentials: 'include' })
  } catch {
    throw new Error(describeNetworkFailure(url))
  }
  if (!response.ok) {
    let message = `Request failed (${response.status}).`
    try {
      const body = await response.json()
      message = detailMessage(body?.detail, message)
    } catch { /* plain-text error */ }
    if (response.status >= 500) {
      console.error(`[Cura] Backend error ${response.status} from ${url}: ${message}`)
    }
    const error = new Error(message) as Error & { status?: number }
    error.status = response.status
    throw error
  }
  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}

function json<T>(path: string, method: string, body?: unknown): Promise<T> {
  return request<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) })
}

export const api = {
  // auth
  me: () => request<{ user: User }>('/auth/me'),
  demoAccounts: () => request<DemoAccounts>('/auth/demo-accounts'),
  login: (abha_number: string, password: string, portal: 'patient' | 'professional') =>
    json<{ user: User; csrf_token: string }>('/auth/login', 'POST', { abha_number, password, portal }),
  signupPatient: (payload: Record<string, unknown>) =>
    json<{ user: User; csrf_token: string }>('/auth/signup/patient', 'POST', payload),
  signupProfessional: (payload: Record<string, unknown>) =>
    json<{ user: User; csrf_token: string }>('/auth/signup/professional', 'POST', payload),
  logout: () => json<{ ok: boolean }>('/auth/logout', 'POST'),

  // profile & people
  profile: () => request<{ user: User }>('/profile'),
  updateProfile: (payload: Record<string, unknown>) => json<{ user: User; changed: string[] }>('/profile', 'PATCH', payload),
  professionals: () => request<{ items: Professional[] }>('/professionals'),

  // dashboard
  meta: () => request<Meta>('/meta'),
  comparison: (patientId?: string | null) =>
    request<Comparison>(`/patients/${patientId || 'pat_001'}/comparison`),
  comparisonFor: (patientId: string, docIds: number[]) =>
    request<Comparison>(`/patients/${patientId}/comparison?doc_ids=${docIds.join(',')}`),

  // documents
  documents: () => request<{ items: DocumentRecord[]; count: number; tree: Record<string, Record<string, { id: number; filename: string; doc_date: string }[]>> }>('/documents'),
  document: (id: number) => request<DocumentRecord>(`/documents/${id}`),
  patchDocument: (id: number, payload: Record<string, unknown>) => json<DocumentRecord>(`/documents/${id}`, 'PATCH', payload),
  deleteDocument: (id: number) => json<{ ok: boolean }>(`/documents/${id}`, 'DELETE'),
  patchMedline: (id: number, payload: Record<string, unknown>) =>
    json<{ medline: MedLine; changed: string[] }>(`/medlines/${id}`, 'PATCH', payload),
  confirmMedline: (id: number) => json<{ medline: MedLine; confirmed: boolean }>(`/medlines/${id}/confirm`, 'POST'),
  fileUrl: (id: number) => `${API_URL}/documents/${id}/file`,
  previewUrl: (id: number) => `${API_URL}/documents/${id}/preview`,
  cropUrl: (id: number, bbox: number[]) => `${API_URL}/documents/${id}/crop?bbox=${bbox.join(',')}`,

  // flags & review
  flags: (status?: string) => request<{ items: Flag[]; count: number }>(`/flags${status ? `?status=${status}` : ''}`),
  flag: (id: number) => request<FlagDetail>(`/flags/${id}`),
  decide: (id: number, decision: Decision, comment: string) =>
    json<{ flag: Flag; decision: { id: number; decision: string; comment: string; ts: string } }>(`/flags/${id}/decision`, 'POST', { decision, comment }),
  reviewQueue: () => request<ReviewQueue>('/review-queue'),

  // sharing
  share: (professional_id: number, document_ids: number[], flag_ids: number[], note = '') =>
    json<{ grants: ShareGrant[]; flags_assigned: number; message: string }>('/sharing', 'POST', { professional_id, document_ids, flag_ids, note }),
  sharing: () => request<{ grants: ShareGrant[]; count: number } | { shared_patients: { patient_id: string; name: string; documents: { id: number; filename: string; clinic: string; doc_date: string }[] }[] }>('/sharing'),
  revoke: (grantId: number) => json<{ ok: boolean }>(`/sharing/${grantId}`, 'DELETE'),

  // audit & quarantine
  audit: (limit = 200) => request<{ items: AuditEntry[]; count: number }>(`/audit?limit=${limit}`),
  professionalEdits: () => request<{ items: ProfessionalEdit[]; empty: string | null }>('/audit/professionals'),
  quarantine: () => request<{ items: QuarantineRow[]; count: number }>('/quarantine'),

  // lab
  importData: (payload: { content: string; filename: string; format: 'csv' | 'json'; clinic?: string }) =>
    json<ImportResult>('/import', 'POST', payload),
  injectBad: () => json<ImportResult>('/lab/inject-bad-data', 'POST'),
  labStats: () => request<{ counts: Record<string, number>; sample_bad: string; validation_rules: string[] }>('/lab/stats'),

  // ocr lab
  ocrLab: (form: FormData) => request<OcrLabResult>('/ocr-lab', { method: 'POST', body: form }),
}

export function uploadFiles(
  files: File[],
  options: { clinic?: string; docDate?: string; tags?: string; engine?: string; preprocess?: Record<string, boolean> },
  onProgress?: (percent: number) => void,
): Promise<UploadResponse> {
  return new Promise((resolve, reject) => {
    const form = new FormData()
    files.forEach((file) => form.append('files', file))
    form.append('clinic', options.clinic || 'Unfiled')
    if (options.docDate) form.append('doc_date', options.docDate)
    form.append('tags', options.tags || '')
    if (options.engine) form.append('engine', options.engine)
    Object.entries(options.preprocess || {}).forEach(([key, value]) => form.append(key, String(value)))

    const xhr = new XMLHttpRequest()
    xhr.open('POST', `${API_URL}/upload`)
    xhr.withCredentials = true
    xhr.setRequestHeader('X-CSRF-Token', csrfToken())
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) onProgress(Math.round((event.loaded / event.total) * 100))
    }
    xhr.onerror = () => reject(new Error(describeNetworkFailure(`${API_URL}/upload`)))
    xhr.onload = () => {
      let parsed: unknown = null
      try { parsed = JSON.parse(xhr.responseText) } catch { /* handled below */ }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(parsed as UploadResponse)
      } else {
        const detail = parsed && typeof parsed === 'object' ? (parsed as { detail?: unknown }).detail : null
        reject(new Error(detailMessage(detail, `Upload failed (${xhr.status}).`)))
      }
    }
    xhr.send(form)
  })
}

export async function downloadHandover(patientId: string): Promise<void> {
  let response: Response
  try {
    response = await fetch(`${API_URL}/patients/${patientId}/handover.pdf`, { credentials: 'include' })
  } catch {
    throw new Error(`Cannot reach the Cura API at ${API_URL}. Is the backend running?`)
  }
  if (!response.ok) throw new Error('The handover PDF could not be generated. Please try again.')
  const blob = await response.blob()
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `cura-handover-${patientId}.pdf`
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 3000)
}
