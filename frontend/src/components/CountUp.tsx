import { useEffect, useState } from 'react'
import { animate, useReducedMotion } from 'framer-motion'
import { cn } from '../lib/utils'

export function CountUp({
  value,
  suffix = '',
  decimals = 0,
  className,
}: {
  value: number
  suffix?: string
  decimals?: number
  className?: string
}) {
  const reduce = useReducedMotion()
  const [display, setDisplay] = useState(0)

  useEffect(() => {
    if (reduce) {
      setDisplay(value)
      return
    }
    const controls = animate(0, value, {
      duration: 0.9,
      ease: 'easeOut',
      onUpdate: (latest) => setDisplay(latest),
    })
    return () => controls.stop()
  }, [value, reduce])

  const text = decimals ? display.toFixed(decimals) : Math.round(display).toString()
  return (
    <span className={cn('tabular-nums', className)} aria-label={`${value}${suffix}`}>
      <span aria-hidden="true">
        {text}
        {suffix}
      </span>
    </span>
  )
}
