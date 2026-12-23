import { useEffect, useRef, useState } from 'react'

interface UseInViewOptions {
  threshold?: number
  rootMargin?: string
  /** `true` (default): stays on after the first time. `false`: turns off again once no part of the element is in view. */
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
        const { isIntersecting, intersectionRatio } = entries[entries.length - 1]
        if (once ? isIntersecting : isIntersecting && intersectionRatio >= threshold) setInView(true)
        else if (!once && !isIntersecting) setInView(false)
      },
      { threshold: once ? threshold : [0, threshold], rootMargin },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [done, once, threshold, rootMargin])

  return { ref, inView }
}
