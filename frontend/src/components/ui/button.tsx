import { forwardRef } from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '../../lib/utils'

export const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 rounded-2xl font-semibold transition-[background-color,border-color,color,box-shadow,transform] duration-150 disabled:pointer-events-none disabled:opacity-50 active:translate-y-px focus-visible:outline-none',
  {
    variants: {
      variant: {
        primary:
          'border-2 border-[var(--accent)] bg-transparent text-text hover:bg-[var(--accent)] hover:text-[#121212]',
        secondary: 'border border-line bg-transparent text-text hover:border-[var(--accent)] hover:bg-[var(--primary-soft)]/60',
        outline:
          'border border-[var(--accent)] bg-transparent text-text hover:bg-[var(--accent)] hover:text-[#121212]',
        ghost: 'border border-transparent text-muted hover:border-line hover:bg-[var(--primary-soft)]/50 hover:text-text',
        danger: 'border border-error bg-transparent text-error hover:bg-error-soft',
        success: 'border border-verified bg-transparent text-verified hover:bg-verified-soft',
        warning: 'border border-warning bg-transparent text-warning hover:bg-warning-soft',
      },
      size: {
        sm: 'h-8 px-3 text-xs',
        md: 'h-10 px-4 text-sm',
        lg: 'h-12 px-5 text-sm',
        icon: 'h-9 w-9',
      },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, type = 'button', ...props }, ref) => (
    <button ref={ref} type={type} className={cn(buttonVariants({ variant, size }), className)} {...props} />
  ),
)
Button.displayName = 'Button'
