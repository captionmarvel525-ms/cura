import { useQuery } from '@tanstack/react-query'
import { api } from './api'
import { useAuth } from '../context/AuthContext'
import type { Comparison } from './types'

export interface PatientOption {
  patient_id: string
  name: string
  documents: number
  open_flags: number
}

export function usePatients() {
  const { user } = useAuth()
  return useQuery({
    queryKey: ['patients', user?.id, user?.role],
    enabled: Boolean(user),
    queryFn: async (): Promise<PatientOption[]> => {
      if (!user) return []
      if (user.role === 'patient') {
        return [{ patient_id: user.patient_id || '', name: user.name, documents: 0, open_flags: 0 }]
      }
      const data = await api.sharing()
      if ('shared_patients' in data) {
        return data.shared_patients.map((patient) => ({
          patient_id: patient.patient_id,
          name: patient.name,
          documents: patient.documents.length,
          open_flags: 0,
        }))
      }
      return []
    },
  })
}

export function useComparison(patientId: string | null | undefined) {
  const { user } = useAuth()
  return useQuery({
    queryKey: ['comparison', patientId, user?.id],
    enabled: Boolean(user && patientId),
    queryFn: () => api.comparison(patientId as string),
  })
}

export function useComparisonFor(patientId: string | null | undefined, docIds: number[] | null) {
  const { user } = useAuth()
  return useQuery({
    queryKey: ['comparison', patientId, docIds?.join(','), user?.id],
    enabled: Boolean(user && patientId && docIds && docIds.length === 2),
    queryFn: () => api.comparisonFor(patientId as string, docIds as number[]),
  })
}

export type { Comparison }
