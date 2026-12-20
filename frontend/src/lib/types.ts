export type Role = 'patient' | 'professional'
export type FlagType =
  | 'DOSE_INCREASED'
  | 'DOSE_DECREASED'
  | 'FREQUENCY_CHANGED'
  | 'NEW_MEDICINE'
  | 'NOT_LISTED_LATER'
  | 'OUTDATED_COURSE'
  | 'LOW_CONFIDENCE'
  | 'VERIFIED'
export type FlagStatus = 'open' | 'approved' | 'rejected' | 'needs_info'
export type Decision = 'approved' | 'rejected' | 'needs_info'

export interface PatientProfile {
  sex: string | null
  address: string | null
  emergency_contact: string | null
  language: string | null
  accessibility_needs: string | null
}

export interface ProfessionalProfile {
  hpr_id: string | null
  specialty: string | null
  facility: string | null
  verified: boolean
}

export interface User {
  id: number
  role: Role
  patient_id: string | null
  abha_number: string
  abha_address: string | null
  name: string
  mobile: string | null
  dob: string | null
  patient_profile: PatientProfile | null
  professional_profile: ProfessionalProfile | null
}

export interface MedLine {
  id: number
  document_id: number
  line_no: number
  drug: string
  strength: number
  unit: string
  form: string | null
  frequency: string
  duration_days: number | null
  start_date: string | null
  instructions: string | null
  source_text: string
  bbox: number[] | null
  confidence: number
  edited_by: number | null
  edited_at: string | null
}

export interface DocumentRecord {
  id: number
  patient_id: string
  clinic: string
  doc_date: string
  filename: string
  mime: string
  version: number
  tags: string[]
  deleted_at: string | null
  ocr_engine: string
  ocr_status: string
  raw_text: string
  line_count: number
  sha256: string
  created_at: string
  medline_count: number
  medlines?: MedLine[]
}

export interface Entry {
  medline_id: number
  document_id: number
  doc_date: string
  clinic: string
  filename: string
  drug: string
  strength: number
  unit: string
  form: string | null
  frequency: string
  duration_days: number | null
  start_date: string | null
  instructions: string | null
  line_no: number
  source_text: string
  bbox: number[] | null
  confidence: number
  source_ref: string
}

export interface DrugGroup {
  drug: string
  status: FlagType
  flags: FlagType[]
  entries: Entry[]
  cells: Record<string, Entry>
  not_listed: boolean
  outdated: boolean
}

export interface Flag {
  id: number
  patient_id: string
  doc_a: number | null
  doc_b: number | null
  drug: string
  type: FlagType
  status: FlagStatus
  detail: string
  assigned_professional_id: number | null
  created_at: string
}

export interface FlagDetail extends Flag {
  sources: (Entry & { filename: string })[]
  decisions: { id: number; decision: FlagStatus; comment: string; professional_id: number; ts: string }[]
}

export interface Stats {
  conflicts: number
  omissions: number
  outdated: number
  low_confidence: number
  new_medicine: number
  verified: number
  verified_pct: number
  open: number
  total_meds: number
}

export interface Comparison {
  patient_id: string
  patient: { patient_id: string; name: string; abha_address: string | null; dob: string | null }
  viewer_role: Role
  documents: DocumentRecord[]
  drugs: DrugGroup[]
  flags: Flag[]
  stats: Stats
  last_updated: string
}

export interface Meta {
  app: string
  version: string
  synthetic: boolean
  patient_id: string | null
  counts: { documents: number; medlines: number; flags: number; open_flags: number; quarantine: number }
  config: { storage_backend: string; ocr_engine: string; abha_verifier: string }
  sample_files: { bad_csv: string; images: string[] }
  demo_password: string
}

export interface DemoAccounts {
  password: string
  accounts: { role: Role; name: string; abha_number: string; patient_id: string | null }[]
  note: string
}

export interface UploadResponse {
  documents: DocumentRecord[]
  warnings: { document_id: number; filename: string; messages: string[] }[]
  duplicates: { filename: string; existing_id: number; message: string }[]
}

export interface Professional {
  id: number
  name: string
  specialty: string | null
  facility: string | null
  hpr_id: string | null
  verified: boolean
}

export interface ShareGrant {
  id: number
  patient_id: string
  professional_id: number
  professional_name: string | null
  specialty: string | null
  facility: string | null
  hpr_id: string | null
  document_id: number
  document: { id: number; filename: string; clinic: string; doc_date: string } | null
  status: string
  created_at: string
  revoked_at: string | null
}

export interface AuditEntry {
  id: number
  ts: string
  actor: string
  role: string
  action: string
  target: string
  note: string
}

export interface ProfessionalEdit {
  id: number
  name: string
  specialty: string | null
  facility: string | null
  hpr_id: string | null
  what: string
  action: string
  when: string
}

export interface QuarantineRow {
  id: number
  source: string
  row_ref: string
  reason: string
  original_value: string
  ts: string
}

export interface ImportResult {
  saved: number
  quarantined: number
  total: number
  document_id: number | null
  before: { documents: number; medlines: number; quarantine: number }
  after: { documents: number; medlines: number; quarantine: number }
  items: { row_ref: string; reason: string; original_value: string }[]
  message: string
}

export interface ReviewQueue {
  flags: Flag[]
  shared_patients: { patient_id: string; name: string; documents: number; open_flags: number }[]
  counts: Record<FlagStatus, number>
}

export interface OcrLine {
  text: string
  bbox: number[]
  conf: number
}

export interface OcrLabResult {
  engine_requested: string
  engine_used: string
  text: string
  warnings: string[]
  lines: OcrLine[]
  words: { text: string; bbox: number[]; conf: number }[]
  template: {
    patient_name: string
    age_sex: string
    doc_date: string | null
    clinic: string
    doctor_name: string
    doctor_reg_no: string
    medicines: {
      drug: string
      strength: number
      unit: string
      frequency: string
      duration_days: number | null
      instructions: string | null
      source_doc: number | null
      line_no: number | null
      bbox: number[] | null
      confidence: number
      engine: string
      match_note: string | null
      source_text: string
    }[]
  }
  preprocess: Record<string, boolean>
  image_size: [number, number]
  original_size: [number, number]
  preview: string
  original_preview: string
  auto_attempts: string[]
}

export interface TemplateMedicine {
  drug: string
  strength: number
  unit: string
  frequency: string
  duration_days: number | null
  instructions: string | null
  match_note: string | null
  source_text: string
  line_no: number | null
  bbox: number[] | null
  confidence: number
  engine: string
}
