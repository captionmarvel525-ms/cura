import { Link } from 'react-router-dom'
import { ArrowRight, BookOpenCheck, ShieldAlert, ShieldCheck, Sparkles } from 'lucide-react'
import { PageHeader } from '../components/PageHeader'
import { Faq } from '../components/Faq'
import { FlagLegend } from '../components/FlagLegend'
import { Button } from '../components/ui/button'

const PRINCIPLES = [
  {
    icon: ShieldCheck,
    title: 'Source first',
    body: 'Every medicine, strength and frequency keeps a document and line reference so a reviewer can check the original text.',
  },
  {
    icon: ShieldAlert,
    title: 'Never advisory',
    body: 'Cura does not prescribe, substitute medicines, recommend dose changes or tell anyone to stop a medicine. A clinician decides.',
  },
  {
    icon: Sparkles,
    title: 'Synthetic only',
    body: 'All names, prescriptions and account details in this demo are synthetic. It is not a medical device and carries no real patient data.',
  },
]

export default function FaqPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Reference"
        title="FAQ & flag meanings"
        description="Plain-language answers about the flags, the evidence behind them and the limits of this synthetic demo."
        actions={
          <Link to="/comparison">
            <Button variant="outline" size="sm">
              <BookOpenCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Open comparison
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </Link>
        }
      />

      <div className="grid gap-4 md:grid-cols-3">
        {PRINCIPLES.map(({ icon: Icon, title, body }) => (
          <section key={title} className="surface-card rounded-2xl p-5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary-soft text-primary">
              <Icon className="h-4 w-4" aria-hidden="true" />
            </span>
            <h2 className="mt-3 text-sm font-bold">{title}</h2>
            <p className="mt-1 text-xs leading-relaxed text-muted">{body}</p>
          </section>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <Faq />
        <div className="space-y-4">
          <FlagLegend />
          <section className="surface-card rounded-2xl p-5">
            <h2 className="text-sm font-bold">Still unsure?</h2>
            <p className="mt-1.5 text-xs leading-relaxed text-muted">
              Open any flag in the comparison or review queue to see both source lines, the OCR confidence and the audit
              history of edits. Nothing is ever auto-resolved.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link to="/comparison">
                <Button size="sm" variant="primary">Comparison</Button>
              </Link>
              <Link to="/audit">
                <Button size="sm" variant="outline">Audit trail</Button>
              </Link>
            </div>
          </section>
        </div>
      </div>

      <p className="rounded-2xl border border-warning/30 bg-warning-soft/50 px-4 py-3 text-[11px] font-semibold leading-relaxed text-warning">
        Synthetic data. Not medical advice. Cura never prescribes, substitutes medicines or advises stopping a medicine.
      </p>
    </div>
  )
}
