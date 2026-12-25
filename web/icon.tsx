import type { ComponentPropsWithRef } from 'react'

export function Icon({ label, children, ...props }: ComponentPropsWithRef<'button'> & { label: string }) {
  return (
    <button type="button" className="icon" aria-label={label} data-tip={label} {...props}>
      {children}
    </button>
  )
}
