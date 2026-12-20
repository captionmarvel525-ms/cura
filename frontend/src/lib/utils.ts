import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
import type { FlagStatus, FlagType } from './types'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatDate(value?: string | null): string {
  if (!value) return 'Not recorded'
  const date = new Date(value.length <= 10 ? `${value}T00:00:00` : value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(date)
}

export function formatDateTime(value?: string | null): string {
  if (!value) return 'Unknown'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(date)
}

export function relativeTime(value?: string | null): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const minutes = Math.round((Date.now() - date.getTime()) / 60000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} hr ago`
  const days = Math.round(hours / 24)
  if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`
  return formatDate(value)
}

export const FLAG_LABEL: Record<FlagType, string> = {
  DOSE_INCREASED: 'Dose higher',
  DOSE_DECREASED: 'Dose lower',
  FREQUENCY_CHANGED: 'Frequency changed',
  NEW_MEDICINE: 'New medicine',
  NOT_LISTED_LATER: 'Not listed later',
  OUTDATED_COURSE: 'Outdated course',
  LOW_CONFIDENCE: 'Low confidence',
  VERIFIED: 'Verified',
}

export const FLAG_MEANING: Record<FlagType, string> = {
  DOSE_INCREASED: 'The recorded strength is higher in the newer prescription. A clinician compares both source lines and confirms what is correct.',
  DOSE_DECREASED: 'The recorded strength is lower in the newer prescription. A clinician compares both source lines and confirms what is correct.',
  FREQUENCY_CHANGED: 'The recorded frequency differs between visits. This is a prompt to check the source lines, not advice to change anything.',
  NEW_MEDICINE: 'The medicine appears only in the latest prescription. A clinician reviews it with the patient.',
  NOT_LISTED_LATER: 'Not listed in newer prescription. Clinician to confirm. This is never a suggestion to stop a medicine.',
  OUTDATED_COURSE: 'The recorded start date plus duration ended before the latest visit. A clinician confirms whether that is intentional.',
  LOW_CONFIDENCE: 'OCR confidence is below 0.80. A human checks the original line and can correct the extracted values.',
  VERIFIED: 'The medicine, strength and frequency agree across the recorded visits. A clinician still owns every decision.',
}

export const STATUS_LABEL: Record<FlagStatus, string> = {
  open: 'Needs clinician review',
  approved: 'Approved by clinician',
  rejected: 'Rejected by clinician',
  needs_info: 'More information needed',
}

export const TYPE_ORDER: FlagType[] = [
  'DOSE_INCREASED', 'DOSE_DECREASED', 'FREQUENCY_CHANGED', 'NEW_MEDICINE',
  'NOT_LISTED_LATER', 'OUTDATED_COURSE', 'LOW_CONFIDENCE', 'VERIFIED',
]

export const FREQUENCIES = ['OD', 'BD', 'TDS', 'QID', 'HS', 'PRN', 'WEEKLY', 'STAT', 'NOCTE', 'MANE', 'UNKNOWN']
export const UNITS = ['mg', 'mcg', 'ml', 'g', 'iu', 'units']
