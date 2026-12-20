import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import {
  Activity,
  ArrowRight,
  Loader2,
  LockKeyhole,
  Stethoscope,
  UserRound,
} from 'lucide-react'
import { api } from '../lib/api'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { Button } from '../components/ui/button'
import { Input, Label, FieldError } from '../components/ui/input'
import { FeatureCards } from '../components/marketing/FeatureCards'

const schema = z.object({
  abha_number: z
    .string()
    .min(1, 'Enter your 14-digit ABHA number.')
    .refine((value) => value.replace(/\D/g, '').length === 14, 'ABHA number must contain exactly 14 digits.'),
  password: z.string().min(1, 'Enter your password.'),
})
type FormValues = z.infer<typeof schema>

export default function Login({ portal }: { portal: 'patient' | 'professional' }) {
  const navigate = useNavigate()
  const { user, setUser } = useAuth()
  const { toast } = useToast()
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { abha_number: '', password: '' } })

  useEffect(() => {
    if (user) navigate('/', { replace: true })
  }, [user, navigate])

  async function onSubmit(values: FormValues) {
    setBusy(true)
    setError(null)
    try {
      const result = await api.login(values.abha_number, values.password, portal)
      setUser(result.user)
      toast({
        title: `Welcome, ${result.user.name}`,
        description: 'Signed in with your ABHA number and password.',
        variant: 'success',
      })
      navigate('/', { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const isPatient = portal === 'patient'
  const Icon = isPatient ? UserRound : Stethoscope

  return (
    <div className="min-h-screen">
      <div className="mx-auto grid min-h-[92vh] w-full max-w-[1600px] lg:grid-cols-[1.1fr_0.9fr]">
        <section className="mesh-hero relative flex flex-col justify-between overflow-hidden px-5 py-8 sm:px-8 lg:px-12 lg:py-10">
          <div className="relative z-10">
            <Link to="/login/patient" className="inline-flex items-center gap-3" aria-label="Cura home">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-text/15 bg-surface">
                <Activity className="h-6 w-6 text-primary" aria-hidden="true" />
              </span>
              <span>
                <span className="block font-display text-2xl font-medium tracking-tight">Cura</span>
                <span className="block text-[11px] font-medium uppercase tracking-[0.18em] text-muted">
                  Medication reconciliation
                </span>
              </span>
            </Link>

            <p className="eyebrow mt-10">Source-linked review</p>
            <h1 className="mt-3 max-w-2xl text-[2.65rem] leading-[0.98] sm:text-6xl lg:text-[4.4rem]">
              Two prescriptions.
              <br />
              One clear picture.
            </h1>
            <p className="mt-5 max-w-lg text-sm leading-relaxed text-muted sm:text-base">
              Cura reads synthetic prescription images, keeps every value tied to its source line, and puts uncertain
              fields in front of a person. It never prescribes, substitutes medicines or recommends dose changes.
            </p>
          </div>

          <div className="relative mt-6">
            <p className="max-w-[22rem] text-[11px] leading-relaxed text-muted">
              Pretrained vision reads the page. Deterministic rules compare it. A person confirms what is unclear.
            </p>
            <p className="mt-4 text-[11px] font-semibold tracking-wide text-muted">
              Synthetic data. Not medical advice.
            </p>
          </div>
        </section>

        <section className="flex items-center justify-center px-4 py-10 sm:px-8">
          <div className="w-full max-w-md">
            <div className="mb-6 flex items-center justify-between lg:hidden">
              <Link to="/login/patient" className="flex items-center gap-2" aria-label="Cura home">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-text/15 bg-surface">
                  <Activity className="h-5 w-5 text-primary" aria-hidden="true" />
                </span>
                <span className="font-display text-xl font-medium tracking-tight">Cura</span>
              </Link>
              <span className="status-pill border-warning/40 bg-warning-soft/70 text-warning">Synthetic demo</span>
            </div>

            <div className="surface-card rounded-3xl p-6 sm:p-8">
              <span className="inline-flex items-center gap-2 rounded-full border border-[var(--accent)]/40 bg-transparent px-3 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-primary">
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {isPatient ? 'Patient portal' : 'Professional portal'}
              </span>
              <h2 className="mt-4 text-3xl leading-tight sm:text-4xl">
                {isPatient ? 'Sign in to your records' : 'Sign in to shared records'}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                {isPatient
                  ? 'Use your ABHA number and password.'
                  : 'Professionals only see records explicitly shared by a patient. Sign in with your ABHA number and password.'}
              </p>

              <form className="mt-6 space-y-4" onSubmit={handleSubmit(onSubmit)} noValidate>
                <div>
                  <Label htmlFor="abha">ABHA number</Label>
                  <Input
                    id="abha"
                    inputMode="numeric"
                    autoComplete="username"
                    placeholder="12-3456-7890-1234"
                    aria-invalid={Boolean(errors.abha_number)}
                    aria-describedby={errors.abha_number ? 'abha-error' : undefined}
                    {...register('abha_number')}
                  />
                  <div id="abha-error"><FieldError>{errors.abha_number?.message}</FieldError></div>
                </div>
                <div>
                  <Label htmlFor="password">Password</Label>
                  <Input
                    id="password"
                    type="password"
                    autoComplete="current-password"
                    placeholder="At least 10 characters"
                    aria-invalid={Boolean(errors.password)}
                    aria-describedby={errors.password ? 'password-error' : undefined}
                    {...register('password')}
                  />
                  <div id="password-error"><FieldError>{errors.password?.message}</FieldError></div>
                </div>

                {error && (
                  <p role="alert" className="rounded-xl border border-error/40 bg-error-soft/60 px-3 py-2 text-xs font-medium text-error">
                    {error}
                  </p>
                )}

                <Button type="submit" className="w-full" size="lg" disabled={busy}>
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <LockKeyhole className="h-4 w-4" aria-hidden="true" />}
                  Sign in
                </Button>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <Link to={`/signup/${portal}`} className="accent-link">
                    Create an account
                  </Link>
                  <Link
                    to={isPatient ? '/login/professional' : '/login/patient'}
                    className="font-semibold text-muted hover:text-text"
                  >
                    {isPatient ? 'Professional portal' : 'Patient portal'}
                  </Link>
                </div>
              </form>
            </div>

            <p className="mt-5 text-center text-[11px] leading-relaxed text-muted">
              Synthetic data. Not medical advice. Cura never prescribes, substitutes medicines or advises stopping a medicine.
            </p>
          </div>
        </section>
      </div>

      <section className="mx-auto w-full max-w-[1600px] px-5 pb-12 pt-4 sm:px-8 lg:px-12">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="eyebrow">How Cura works</p>
            <h2 className="mt-2 text-3xl sm:text-4xl">Built around the source document</h2>
          </div>
          <Link to={`/signup/${portal}`} className="accent-link inline-flex items-center gap-1.5 text-sm">
            Create an account <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
        <FeatureCards />
      </section>
    </div>
  )
}
