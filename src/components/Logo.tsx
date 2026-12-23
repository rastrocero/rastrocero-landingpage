import { cn } from '../lib/cn'

/**
 * Corporate logo rules: gray wordmark + green leaf on light backgrounds, white
 * wordmark + green leaf on dark backgrounds, all-white on the brand green.
 */
const SOURCES = {
  light: '/brand/logo-gris.webp',
  dark: '/brand/logo-blanco-hoja.webp',
  green: '/brand/logo-blanco.webp',
} as const

interface LogoProps {
  on?: keyof typeof SOURCES
  className?: string
  loading?: 'eager' | 'lazy'
}

export function Logo({ on = 'light', className = 'h-4', loading = 'eager' }: LogoProps) {
  return (
    <img
      src={SOURCES[on]}
      alt="RastroCero"
      width={630}
      height={54}
      loading={loading}
      decoding="async"
      className={cn('w-auto select-none', className)}
      draggable={false}
    />
  )
}
