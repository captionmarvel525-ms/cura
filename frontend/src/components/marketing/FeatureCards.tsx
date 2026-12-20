import { GitCompareArrows, ScanText, Share2 } from 'lucide-react'

const FEATURES = [
  {
    icon: ScanText,
    title: 'Real OCR and review',
    body: 'Pretrained vision reads printed and handwritten prescriptions. Low-confidence fields stay marked and go to a person.',
  },
  {
    icon: Share2,
    title: 'Patient-controlled sharing',
    body: 'Patients choose exactly which prescription documents a clinician can open, and can revoke access at any time.',
  },
  {
    icon: GitCompareArrows,
    title: 'Deterministic comparisons',
    body: 'Rule-based checks show dose, frequency and omission changes. Cura never guesses a medicine or a dose.',
  },
]

export function FeatureCards() {
  return (
    <div className="grid gap-4 md:grid-cols-3">
      {FEATURES.map((feature, index) => {
        const Icon = feature.icon
        return (
          <article key={feature.title} className="feature-card" tabIndex={0}>
            <div className="flex items-start justify-between gap-4">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-line bg-bg text-primary">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="feature-number">0{index + 1}</span>
            </div>
            <div className="mt-8">
              <h3 className="text-lg font-semibold text-text">{feature.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{feature.body}</p>
            </div>
          </article>
        )
      })}
    </div>
  )
}
