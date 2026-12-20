import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { Activity, ArrowLeft, BadgeCheck, Loader2, ShieldCheck, Stethoscope, UserRound } from 'lucide-react'
import { api } from '../lib/api'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { Button } from '../components/ui/button'
import { Input, Label, FieldError } from '../components/ui/input'
import { VineThread } from '../components/marketing/VineThread'

const COUNTRIES = [
  { code: '+91', label: 'India' },
  { code: '+1', label: 'United States' },
  { code: '+44', label: 'United Kingdom' },
  { code: '+971', label: 'United Arab Emirates' },
  { code: '+65', label: 'Singapore' },
  { code: '+61', label: 'Australia' },
  { code: '+49', label: 'Germany' },
  { code: '+33', label: 'France' },
]

function digits(value: string): string {
  return value.replace(/\D/g, '')
}

function e164(country: string, phone: string): string {
  return `${country}${digits(phone).replace(/^0+/, '')}`
}

function mobileIssue(country: string, phone: string): string | null {
  if (!digits(phone)) return null
  const value = e164(country, phone)
  if (!/^\+[1-9][0-9]{7,14}$/.test(value)) {
    return 'Enter a valid mobile number including the country code.'
  }
  return null
}

const base = {
  name: z.string().min(1, 'Enter your full name.'),
  abha_number: z.string().refine((value) => digits(value).length === 14, 'ABHA number must contain exactly 14 digits.'),
  abha_address: z.string().optional(),
  country: z.string().regex(/^\+\d{1,4}$/, 'Choose a country code.'),
  phone: z.string().optional(),
  dob: z.string().optional(),
  password: z.string().min(10, 'Password must be at least 10 characters.').max(128, 'Keep the password under 128 characters.'),
  confirm: z.string(),
}

const patientSchema = z
  .object(base)
  .refine((values) => values.password === values.confirm, { path: ['confirm'], message: 'Passwords do not match.' })
  .refine((values) => mobileIssue(values.country, values.phone || '') === null, {
    path: ['phone'],
    message: 'Enter a valid mobile number including the country code.',
  })

const professionalSchema = z
  .object({
    ...base,
    hpr_id: z.string().min(4, 'Enter your HPR ID.').regex(/^[A-Za-z0-9-]{4,60}$/, 'Use letters, numbers and hyphens only.'),
    specialty: z.string().min(1, 'Enter your specialty.'),
    facility: z.string().min(1, 'Enter your facility.'),
  })
  .refine((values) => values.password === values.confirm, { path: ['confirm'], message: 'Passwords do not match.' })
  .refine((values) => mobileIssue(values.country, values.phone || '') === null, {
    path: ['phone'],
    message: 'Enter a valid mobile number including the country code.',
  })

type PatientValues = z.infer<typeof patientSchema>
type ProfessionalValues = z.infer<typeof professionalSchema>

export default function Signup({ portal }: { portal: 'patient' | 'professional' }) {
  const navigate = useNavigate()
  const { setUser } = useAuth()
  const { toast } = useToast()
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const isPatient = portal === 'patient'
  const schema = useMemo(() => (isPatient ? patientSchema : professionalSchema), [isPatient])

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<PatientValues & Partial<ProfessionalValues>>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: '', abha_number: '', abha_address: '', country: '+91', phone: '', dob: '', password: '', confirm: '',
      hpr_id: '', specialty: '', facility: '',
    },
  })

  useEffect(() => {
    document.title = `Create a ${portal} account | Cura`
    return () => { document.title = 'Cura: medication reconciliation' }
  }, [portal])

  async function onSubmit(values: PatientValues & Partial<ProfessionalValues>) {
    setBusy(true)
    setError(null)
    try {
      const phone = values.phone?.trim() || ''
      const payload: Record<string, unknown> = {
        name: values.name,
        abha_number: values.abha_number,
        abha_address: values.abha_address || null,
        mobile: phone ? e164(values.country, phone) : null,
        dob: values.dob || null,
        password: values.password,
      }
      if (!isPatient) {
        payload.hpr_id = values.hpr_id
        payload.specialty = values.specialty
        payload.facility = values.facility
      }
      const result = isPatient
        ? await api.signupPatient(payload)
        : await api.signupProfessional(payload)
      setUser(result.user)
      toast({
        title: `Welcome, ${result.user.name}`,
        description: 'Your account is ready.',
        variant: 'success',
      })
      navigate('/', { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The account could not be created.')
    } finally {
      setBusy(false)
    }
  }

  const Icon = isPatient ? UserRound : Stethoscope

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-6xl flex-col px-4 py-6 sm:px-8">
      <div className="flex items-center justify-between">
        <Link to={`/login/${portal}`} className="inline-flex items-center gap-2 text-sm font-semibold text-muted hover:text-text">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to sign in
        </Link>
        <Link to="/login/patient" className="flex items-center gap-2" aria-label="Cura home">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-text/15 bg-surface">
            <Activity className="h-5 w-5 text-primary" aria-hidden="true" />
          </span>
          <span className="font-display text-xl font-medium tracking-tight">Cura</span>
        </Link>
      </div>

      <div className="mt-8 grid flex-1 gap-8 lg:grid-cols-[0.85fr_1.15fr]">
        <aside className="mesh-hero relative overflow-hidden rounded-3xl border border-line p-7">
          <span className="inline-flex items-center gap-2 rounded-full border border-[var(--accent)]/40 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-primary">
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            {isPatient ? 'Patient account' : 'Professional account'}
          </span>
          <h1 className="mt-5 text-4xl leading-[1.02]">
            {isPatient ? 'Your prescriptions, traceable.' : 'Review only what is shared.'}
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-muted">
            {isPatient
              ? 'Create an account with an ABHA-style number and a password. A mobile number is optional.'
              : 'Professional accounts are verified with an HPR-style ID. Patients control every share and can revoke access at any time.'}
          </p>
          <ul className="mt-7 space-y-3 text-sm text-muted">
            {[
              'Argon2 password hashing and a five-failure lockout.',
              'A single-step form. No phone verification and no verification code.',
              'Unclear OCR fields always go to a person for review.',
            ].map((line) => (
              <li key={line} className="flex items-start gap-2">
                <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                {line}
              </li>
            ))}
          </ul>
          <p className="mt-8 text-[11px] font-semibold text-muted">Synthetic data. Not medical advice.</p>
        </aside>

        <section className="surface-card relative rounded-3xl p-5 sm:p-7">
          <VineThread className="pointer-events-none absolute -right-3 top-8 hidden h-44 w-24 text-text opacity-70 sm:block" />

          <h2 className="text-3xl leading-tight sm:text-4xl">Create your {portal} account</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Fill in the form to create your account. The mobile number is optional and is never used for verification.
          </p>

          <form className="mt-6 grid gap-4 sm:grid-cols-2" onSubmit={handleSubmit(onSubmit)} noValidate>
            <div className="sm:col-span-2">
              <Label htmlFor="name">Full name</Label>
              <Input id="name" autoComplete="name" {...register('name')} aria-invalid={Boolean(errors.name)} />
              <FieldError>{errors.name?.message}</FieldError>
            </div>
            <div>
              <Label htmlFor="abha">ABHA number</Label>
              <Input id="abha" inputMode="numeric" placeholder="12-3456-7890-1234" {...register('abha_number')} aria-invalid={Boolean(errors.abha_number)} />
              <FieldError>{errors.abha_number?.message}</FieldError>
            </div>
            <div>
              <Label htmlFor="abha_address">ABHA address (optional)</Label>
              <Input id="abha_address" placeholder="asha@abdm" {...register('abha_address')} />
            </div>

            <div className="sm:col-span-2">
              <Label htmlFor="phone">Mobile number (optional)</Label>
              <div className="field-shell">
                <select
                  aria-label="Country code"
                  className="w-[7.6rem] shrink-0 border-r border-line px-3 text-sm focus:outline-none"
                  {...register('country')}
                >
                  {COUNTRIES.map((country) => (
                    <option key={country.code} value={country.code}>
                      {country.code} {country.label}
                    </option>
                  ))}
                </select>
                <Input
                  id="phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel-national"
                  placeholder="90000 00000"
                  className="rounded-none border-0 shadow-none"
                  {...register('phone')}
                  aria-invalid={Boolean(errors.phone)}
                />
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
                You can leave this blank. If you add one, it is stored in E.164 form, for example +919000000000.
              </p>
              <FieldError>{errors.phone?.message}</FieldError>
            </div>

            <div className="sm:col-span-2">
              <Label htmlFor="dob">Date of birth (optional)</Label>
              <Input id="dob" type="date" {...register('dob')} />
            </div>

            {!isPatient && (
              <>
                <div>
                  <Label htmlFor="hpr_id">HPR ID</Label>
                  <Input id="hpr_id" placeholder="HPR-12345" {...register('hpr_id')} aria-invalid={Boolean(errors.hpr_id)} />
                  <FieldError>{errors.hpr_id?.message}</FieldError>
                </div>
                <div>
                  <Label htmlFor="specialty">Specialty</Label>
                  <Input id="specialty" placeholder="Internal medicine" {...register('specialty')} aria-invalid={Boolean(errors.specialty)} />
                  <FieldError>{errors.specialty?.message}</FieldError>
                </div>
                <div className="sm:col-span-2">
                  <Label htmlFor="facility">Facility</Label>
                  <Input id="facility" placeholder="City General Hospital" {...register('facility')} aria-invalid={Boolean(errors.facility)} />
                  <FieldError>{errors.facility?.message}</FieldError>
                </div>
              </>
            )}

            <div>
              <Label htmlFor="password">Password</Label>
              <Input id="password" type="password" autoComplete="new-password" {...register('password')} aria-invalid={Boolean(errors.password)} />
              <FieldError>{errors.password?.message}</FieldError>
            </div>
            <div>
              <Label htmlFor="confirm">Confirm password</Label>
              <Input id="confirm" type="password" autoComplete="new-password" {...register('confirm')} aria-invalid={Boolean(errors.confirm)} />
              <FieldError>{errors.confirm?.message}</FieldError>
            </div>

            {error && (
              <p role="alert" className="rounded-xl border border-error/40 bg-error-soft/60 px-3 py-2 text-xs font-medium text-error sm:col-span-2">
                {error}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
              <Button type="submit" size="lg" disabled={busy}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ShieldCheck className="h-4 w-4" aria-hidden="true" />}
                Create account
              </Button>
              <Link to={`/login/${portal}`} className="text-xs font-semibold text-muted hover:text-text">
                Already registered? Sign in
              </Link>
            </div>
          </form>
        </section>
      </div>
    </div>
  )
}
