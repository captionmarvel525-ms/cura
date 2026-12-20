import { Link } from 'react-router-dom'
import { ArrowLeft, Compass, SearchX } from 'lucide-react'
import { PageHeader } from '../components/PageHeader'
import { Button } from '../components/ui/button'

export default function NotFound() {
  return (
    <div className="mx-auto max-w-2xl space-y-6 py-6">
      <PageHeader eyebrow="404" title="That page is not in this demo" description="The link may be out of date, or the page may need a different role." />

      <section className="surface-card rounded-3xl p-6 sm:p-8">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary-soft text-primary">
          <SearchX className="h-6 w-6" aria-hidden="true" />
        </span>
        <h2 className="mt-4 text-lg font-extrabold tracking-tight">Nothing to show here</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-muted">
          Cura only exposes pages that match your signed-in role. Patient accounts cannot open the professional review
          queue, and professionals only see records behind an active ShareGrant.
        </p>

        <div className="mt-5 flex flex-wrap gap-2">
          <Link to="/">
            <Button size="sm">
              <Compass className="h-3.5 w-3.5" aria-hidden="true" />
              Go to dashboard
            </Button>
          </Link>
          <Button size="sm" variant="outline" onClick={() => window.history.back()}>
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Go back
          </Button>
        </div>
      </section>

      <p className="text-[11px] leading-relaxed text-muted">
        Synthetic data. Not medical advice. If you followed a link from inside Cura, the page may have moved during the
        demo build.
      </p>
    </div>
  )
}
