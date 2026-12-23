import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type AnchorHTMLAttributes,
  type MouseEvent,
  type ReactNode,
} from 'react'

/*
 * The site has two pages, so this covers what they need from a router: the
 * current address, back and forward, and links that change page without a
 * reload. Clicks meant for a new tab, a window or a download stay with the
 * browser.
 */

interface Location {
  pathname: string
  search: string
  hash: string
  /** Changes on every navigation, also to the same address (a second click on an anchor scrolls again). */
  key: number
}

type Navigate = (to: string, options?: { replace?: boolean }) => void

const RouterContext = createContext<{ location: Location; navigate: Navigate } | null>(null)

function readLocation(key: number): Location {
  const { pathname, search, hash } = window.location
  return { pathname, search, hash, key }
}

export function RouterProvider({ children }: { children: ReactNode }) {
  const [location, setLocation] = useState(() => readLocation(0))

  useEffect(() => {
    // Fires on back and forward, and when the hash is edited in the address bar.
    const onPopState = () => setLocation((prev) => readLocation(prev.key + 1))
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  const navigate = useCallback<Navigate>((to, options) => {
    const url = new URL(to, window.location.href)
    // Like a plain link: going to the current address does not add a history entry.
    if (options?.replace || url.href === window.location.href) window.history.replaceState(null, '', url)
    else window.history.pushState(null, '', url)
    setLocation((prev) => readLocation(prev.key + 1))
  }, [])

  const value = useMemo(() => ({ location, navigate }), [location, navigate])

  return <RouterContext.Provider value={value}>{children}</RouterContext.Provider>
}

function useRouter() {
  const ctx = useContext(RouterContext)
  if (!ctx) throw new Error('The router hooks must be used within RouterProvider')
  return ctx
}

// eslint-disable-next-line react-refresh/only-export-components
export const useLocation = () => useRouter().location

// eslint-disable-next-line react-refresh/only-export-components
export const useNavigate = () => useRouter().navigate

interface LinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  to: string
}

export function Link({ to, onClick, ...rest }: LinkProps) {
  const navigate = useNavigate()

  const handleClick = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e)
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    if (rest.target && rest.target !== '_self') return
    e.preventDefault()
    navigate(to)
  }

  return <a {...rest} href={to} onClick={handleClick} />
}
