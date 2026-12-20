const DOTS = [
  { cx: 22, cy: 204, r: 3.2, delay: '0s' },
  { cx: 38, cy: 190, r: 2.2, delay: '0.3s' },
  { cx: 58, cy: 177, r: 2.8, delay: '0.6s' },
  { cx: 84, cy: 163, r: 2.1, delay: '0.9s' },
  { cx: 104, cy: 145, r: 3.4, delay: '1.2s' },
  { cx: 112, cy: 123, r: 2.3, delay: '1.5s' },
  { cx: 101, cy: 101, r: 2.7, delay: '1.8s' },
  { cx: 80, cy: 82, r: 2.1, delay: '2.1s' },
  { cx: 66, cy: 60, r: 3, delay: '2.4s' },
  { cx: 73, cy: 36, r: 2.2, delay: '2.7s' },
  { cx: 92, cy: 17, r: 2.8, delay: '3s' },
]

/** A small particle vine used beside the registration form. */
export function VineThread({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 140 228" className={className} aria-hidden="true" fill="none">
      <path
        d="M18 214C58 202 86 188 101 166C116 144 116 120 101 101C84 80 52 69 59 43C63 27 78 16 96 12"
        stroke="currentColor"
        strokeWidth="1"
        strokeDasharray="2 6"
        className="text-muted opacity-45"
      />
      {DOTS.map((dot, index) => (
        <circle
          key={`${dot.cx}-${dot.cy}`}
          cx={dot.cx}
          cy={dot.cy}
          r={dot.r}
          fill={index % 3 === 0 ? 'var(--accent)' : 'currentColor'}
          className={index % 3 === 0 ? 'motion-safe:animate-pulse-soft' : 'text-text opacity-50'}
          style={{ animationDelay: dot.delay }}
        />
      ))}
    </svg>
  )
}
