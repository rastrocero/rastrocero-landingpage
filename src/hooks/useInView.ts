import { useEffect, useRef, useState } from 'react'

interface UseInViewOptions {
  threshold?: number
  rootMargin?: string
  /** `true` (default): stays on after the first time. `false`: follows the element in and out of view. */
  once?: boolean
}

/**
 * Whether the element is in view. Per-element state (rather than a
 * document-wide classList sweep) survives language switches and elements that
 * mount after the first paint.
 */
export function useInView<T extends Element>({ threshold = 0.15, rootMargin, once = true }: UseInViewOptions = {}) {
  const ref = useRef<T>(null)
  // Without IntersectionObserver there is nothing to wait for: render visible.
  const [inView, setInView] = useState(() => !('IntersectionObserver' in window))
  const done = once && inView

  useEffect(() => {
    const el = ref.current
    if (!el || done || !('IntersectionObserver' in window)) return
    const observer = new IntersectionObserver(
      (entries) => {
        const { isIntersecting } = entries[entries.length - 1]
        if (isIntersecting || !once) setInView(isIntersecting)
      },
      { threshold, rootMargin },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [done, once, threshold, rootMargin])

  return { ref, inView }
}
