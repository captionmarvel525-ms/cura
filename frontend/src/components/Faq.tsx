import { ChevronDown, HelpCircle } from 'lucide-react'
import { FLAG_MEANING, FLAG_LABEL, TYPE_ORDER } from '../lib/utils'

const FAQS = [
  ...TYPE_ORDER.map((type) => ({
    question: `What does “${FLAG_LABEL[type]}” mean?`,
    answer: FLAG_MEANING[type],
  })),
  {
    question: 'Does Cura change my medicines or doses?',
    answer:
      'No. Cura only shows structured source evidence and deterministic flags. It never prescribes, substitutes medicines, recommends dose changes or says to stop anything. Every decision belongs to a clinician.',
  },
  {
    question: 'Why does every value show a document and line?',
    answer:
      'Source traceability is the point. Each extracted value links to “Doc2:L4” so a reviewer can open the original text, see the exact line, and check the OCR confidence before acting.',
  },
  {
    question: 'What happens to malformed data?',
    answer:
      'Rows are validated at the input boundary. Invalid values are held in Quarantine with a plain-language reason and an audit entry. Valid rows in the same file continue. Nothing is silently coerced. A strength of -50 is never flipped to 50.',
  },
  {
    question: 'Is this real patient data?',
    answer:
      'No. Everything is synthetic demo data. Cura is a hackathon prototype and is not a medical device. The banner stays visible on every screen for that reason.',
  },
]

export function Faq() {
  return (
    <section aria-labelledby="faq-heading" className="surface-card rounded-2xl p-5 sm:p-6">
      <div className="mb-4 flex items-center gap-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-soft text-primary">
          <HelpCircle className="h-4 w-4" aria-hidden="true" />
        </span>
        <div>
          <h2 id="faq-heading" className="text-sm font-bold">
            Frequently asked questions
          </h2>
          <p className="text-[11px] text-muted">Plain-language explanations. Expand any question.</p>
        </div>
      </div>
      <div className="divide-y divide-line">
        {FAQS.map((item) => (
          <details key={item.question} className="group py-2">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-lg px-1 py-2 text-sm font-semibold text-text transition hover:text-primary focus-visible:outline-none">
              <span>{item.question}</span>
              <ChevronDown
                className="h-4 w-4 shrink-0 text-muted transition-transform group-open:rotate-180"
                aria-hidden="true"
              />
            </summary>
            <p className="px-1 pb-3 pr-8 text-xs leading-relaxed text-muted">{item.answer}</p>
          </details>
        ))}
      </div>
    </section>
  )
}
