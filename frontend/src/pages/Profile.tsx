import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  BadgeCheck,
  CheckCircle2,
  KeyRound,
  Loader2,
  LogOut,
  Save,
  ShieldCheck,
  Stethoscope,
  UserRound,
} from 'lucide-react'
import { api } from '../lib/api'
import { useAuth } from '../context/AuthContext'
import { useA11y } from '../context/A11yContext'
import { useTheme } from '../context/ThemeContext'
import { useToast } from '../context/ToastContext'
import { PageHeader } from '../components/PageHeader'
import { Switch } from '../components/ui/switch'
import { Button } from '../components/ui/button'
import { Input, Label, Textarea } from '../components/ui/input'

interface FormState {
  name: string
  mobile: string
  abha_address: string
  dob: string
  sex: string
  address: string
  emergency_contact: string
  language: string
  accessibility_needs: string
  specialty: string
  facility: string
}

const EMPTY: FormState = {
  name: '',
  mobile: '',
  abha_address: '',
  dob: '',
  sex: '',
  address: '',
  emergency_contact: '',
  language: '',
  accessibility_needs: '',
  specialty: '',
  facility: '',
}

function fromUser(user: ReturnType<typeof useAuth>['user']): FormState {
  if (!user) return EMPTY
  return {
    ...EMPTY,
    name: user.name || '',
    mobile: user.mobile || '',
    abha_address: user.abha_address || '',
    dob: user.dob ? user.dob.slice(0, 10) : '',
    sex: user.patient_profile?.sex || '',
    address: user.patient_profile?.address || '',
    emergency_contact: user.patient_profile?.emergency_contact || '',
    language: user.patient_profile?.language || '',
    accessibility_needs: user.patient_profile?.accessibility_needs || '',
    specialty: user.professional_profile?.specialty || '',
    facility: user.professional_profile?.facility || '',
  }
}

export default function Profile() {
  const { user, isPatient, isProfessional, setUser, logout } = useAuth()
  const { keyboardHints, contrast, largeText, setKeyboardHints, setContrast, setLargeText, reset } = useA11y()
  const { theme, toggleTheme } = useTheme()
  const { toast } = useToast()
  const navigate = useNavigate()
  const [form, setForm] = useState<FormState>(() => fromUser(user))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<string[]>([])

  useEffect(() => {
    setForm(fromUser(user))
  }, [user])

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }))
    setSaved([])
  }

  const dirty = user ? JSON.stringify(form) !== JSON.stringify(fromUser(user)) : false

  async function save(event: React.FormEvent) {
    event.preventDefault()
    if (!user) return
    if (!form.name.trim()) {
      setError('Name cannot be empty.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const payload: Record<string, unknown> = {
        name: form.name.trim(),
        mobile: form.mobile,
        abha_address: form.abha_address,
      }
      if (form.dob) payload.dob = form.dob
      if (isPatient) {
        payload.sex = form.sex
        payload.address = form.address
        payload.emergency_contact = form.emergency_contact
        payload.language = form.language
        payload.accessibility_needs = form.accessibility_needs
      }
      if (isProfessional) {
        payload.specialty = form.specialty
        payload.facility = form.facility
      }
      const result = await api.updateProfile(payload)
      setUser(result.user)
      setSaved(result.changed)
      toast({
        title: 'Profile updated',
        description: `Saved ${result.changed.length} field${result.changed.length === 1 ? '' : 's'} and wrote an audit entry.`,
        variant: 'success',
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The profile could not be saved.')
    } finally {
      setBusy(false)
    }
  }

  async function signOut() {
    await logout()
    toast({ title: 'Signed out', description: 'Your session cookie has been cleared.', variant: 'info' })
    navigate('/login/patient', { replace: true })
  }

  if (!user) return null

  const initials = user.name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('')

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={isPatient ? 'Patient · account' : 'Professional · account'}
        title="Profile & accessibility"
        description="Edit your demo details, tune the interface, and review how this session is protected. Every saved change is audited."
        actions={
          <span className="status-pill border-verified/30 bg-verified-soft/60 text-verified">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            ABHA login · password protected
          </span>
        }
      />

      <div className="grid gap-5 lg:grid-cols-[1.35fr_1fr]">
        <form className="surface-card rounded-3xl p-5 sm:p-6" onSubmit={save} noValidate>
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-text text-base font-extrabold text-bg">
              {initials || (isPatient ? <UserRound className="h-5 w-5" /> : <Stethoscope className="h-5 w-5" />)}
            </span>
            <div className="min-w-0">
              <h2 className="truncate font-display text-lg font-medium tracking-tight">{user.name}</h2>
              <p className="font-mono text-[11px] text-muted">{user.abha_number}</p>
            </div>
            <span className="status-pill ml-auto border-primary/30 bg-primary-soft/70 text-primary">
              {isPatient ? <UserRound className="h-3 w-3" aria-hidden="true" /> : <Stethoscope className="h-3 w-3" aria-hidden="true" />}
              {user.role}
            </span>
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label htmlFor="profile-name">Full name</Label>
              <Input id="profile-name" value={form.name} onChange={(event) => update('name', event.target.value)} required />
            </div>
            <div>
              <Label htmlFor="profile-abha">ABHA number</Label>
              <Input id="profile-abha" value={user.abha_number} readOnly disabled />
              <p className="mt-1 text-[10px] text-muted">Your login ID cannot be changed in the demo.</p>
            </div>
            <div>
              <Label htmlFor="profile-abha-address">ABHA address</Label>
              <Input id="profile-abha-address" value={form.abha_address} onChange={(event) => update('abha_address', event.target.value)} placeholder="asha@abdm" />
            </div>
            <div>
              <Label htmlFor="profile-mobile">Mobile</Label>
              <Input id="profile-mobile" value={form.mobile} onChange={(event) => update('mobile', event.target.value)} inputMode="tel" autoComplete="tel" placeholder="+91 90000 00000" />
            </div>
            <div>
              <Label htmlFor="profile-dob">Date of birth</Label>
              <Input id="profile-dob" type="date" value={form.dob} onChange={(event) => update('dob', event.target.value)} />
            </div>

            {isPatient && (
              <>
                <div>
                  <Label htmlFor="profile-sex">Sex</Label>
                  <Input id="profile-sex" value={form.sex} onChange={(event) => update('sex', event.target.value)} placeholder="Female / Male / Other" />
                </div>
                <div>
                  <Label htmlFor="profile-language">Preferred language</Label>
                  <Input id="profile-language" value={form.language} onChange={(event) => update('language', event.target.value)} placeholder="English" />
                </div>
                <div className="sm:col-span-2">
                  <Label htmlFor="profile-address">Address</Label>
                  <Input id="profile-address" value={form.address} onChange={(event) => update('address', event.target.value)} placeholder="Synthetic address" />
                </div>
                <div>
                  <Label htmlFor="profile-emergency">Emergency contact</Label>
                  <Input id="profile-emergency" value={form.emergency_contact} onChange={(event) => update('emergency_contact', event.target.value)} placeholder="Name · number" />
                </div>
                <div className="sm:col-span-2">
                  <Label htmlFor="profile-accessibility">Accessibility needs</Label>
                  <Textarea
                    id="profile-accessibility"
                    value={form.accessibility_needs}
                    onChange={(event) => update('accessibility_needs', event.target.value)}
                    placeholder="Anything a clinician should know about communication or access."
                  />
                </div>
              </>
            )}

            {isProfessional && (
              <>
                <div>
                  <Label htmlFor="profile-hpr">HPR ID</Label>
                  <Input id="profile-hpr" value={user.professional_profile?.hpr_id || 'Not recorded'} readOnly disabled />
                </div>
                <div>
                  <Label htmlFor="profile-specialty">Specialty</Label>
                  <Input id="profile-specialty" value={form.specialty} onChange={(event) => update('specialty', event.target.value)} placeholder="Internal medicine" />
                </div>
                <div className="sm:col-span-2">
                  <Label htmlFor="profile-facility">Facility</Label>
                  <Input id="profile-facility" value={form.facility} onChange={(event) => update('facility', event.target.value)} placeholder="City General Hospital" />
                </div>
              </>
            )}
          </div>

          {error && (
            <p role="alert" className="mt-4 rounded-xl border border-error/40 bg-error-soft/60 px-3 py-2 text-xs font-medium text-error">
              {error}
            </p>
          )}
          {saved.length > 0 && (
            <p role="status" className="mt-4 flex items-start gap-2 rounded-xl border border-verified/40 bg-verified-soft/60 px-3 py-2 text-xs font-medium text-verified">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Saved: {saved.join(', ')}
            </p>
          )}

          <div className="mt-5 flex flex-wrap items-center gap-2">
            <Button type="submit" disabled={busy || !dirty}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
              Save changes
            </Button>
            <Button type="button" variant="outline" onClick={() => { setForm(fromUser(user)); setError(null); setSaved([]) }} disabled={busy || !dirty}>
              Reset
            </Button>
            <span className="text-[11px] text-muted">{dirty ? 'Unsaved changes' : 'No pending changes'}</span>
          </div>
        </form>

        <div className="space-y-4">
          <section className="surface-card rounded-2xl p-5">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-soft text-primary">
                <BadgeCheck className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-sm font-bold">Display & accessibility</h2>
                <p className="text-[11px] text-muted">Saved on this device only.</p>
              </div>
            </div>
            <div className="mt-2 divide-y divide-line">
              <Switch checked={keyboardHints} onChange={setKeyboardHints} label="Keyboard hints" description="Show shortcut hints beside navigation and actions." />
              <Switch checked={contrast} onChange={setContrast} label="High contrast" description="Stronger borders and text contrast for WCAG AA review." />
              <Switch checked={largeText} onChange={setLargeText} label="Large text" description="Increase the base font size across the app." />
              <Switch checked={theme === 'dark'} onChange={() => toggleTheme()} label="Dark mode" description="Switch the colour theme. Follows your system choice by default." />
            </div>
            <Button variant="ghost" size="sm" className="mt-2" onClick={reset}>
              Reset accessibility settings
            </Button>
          </section>

          <section className="surface-card rounded-2xl p-5">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-soft text-primary">
                <KeyRound className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-sm font-bold">Session & security</h2>
                <p className="text-[11px] text-muted">How this demo protects the account.</p>
              </div>
            </div>
            <ul className="mt-3 space-y-2 text-xs leading-relaxed text-muted">
              {[
                'Passwords are hashed with Argon2; the demo password is never stored in the browser.',
                'Sessions use an httpOnly SameSite cookie with a CSRF header on every write.',
                'Five failed sign-ins lock the account for 15 minutes.',
                'Patient records are only visible to professionals behind an active ShareGrant.',
              ].map((line) => (
                <li key={line} className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-verified" aria-hidden="true" />
                  {line}
                </li>
              ))}
            </ul>
            <Button variant="outline" size="sm" className="mt-4" onClick={() => void signOut()}>
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Sign out
            </Button>
          </section>

          <p className="rounded-2xl border border-warning/30 bg-warning-soft/50 px-3 py-2 text-[11px] font-semibold leading-relaxed text-warning">
            Synthetic data. Not medical advice. Changes here do not alter any real clinical record.
          </p>
        </div>
      </div>
    </div>
  )
}
