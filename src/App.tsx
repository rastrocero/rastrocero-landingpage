import { useEffect } from 'react'
import { RouterProvider, useLocation, useNavigate } from './lib/router'
import { LanguageProvider } from './i18n/LanguageContext'
import { Navbar } from './components/Navbar'
import { Footer } from './components/Footer'
import { Home } from './pages/Home'
import { Contact } from './pages/Contact'

/**
 * Scrolls to `#hash` targets (also when arriving from another route, where the
 * section mounts a frame later) and to the top on plain route changes.
 */
function ScrollManager() {
  const { pathname, hash, key } = useLocation()

  useEffect(() => {
    if (!hash) {
      window.scrollTo({ top: 0, behavior: 'instant' })
      return
    }
    let frame = 0
    let tries = 0
    const scroll = () => {
      const el = document.getElementById(decodeURIComponent(hash.slice(1)))
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
      else if (tries++ < 20) frame = requestAnimationFrame(scroll)
    }
    scroll()
    return () => cancelAnimationFrame(frame)
  }, [pathname, hash, key])

  return null
}

/** `/contact`, or the home page; any other address goes to `/`. */
function Page() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const page = pathname.toLowerCase().replace(/\/+$/, '')
  const known = page === '' || page === '/contact'

  useEffect(() => {
    if (!known) navigate('/', { replace: true })
  }, [known, navigate])

  if (!known) return null
  return page === '/contact' ? <Contact /> : <Home />
}

export default function App() {
  return (
    <LanguageProvider>
      <RouterProvider>
        <ScrollManager />
        <Navbar />
        <main>
          <Page />
        </main>
        <Footer />
      </RouterProvider>
    </LanguageProvider>
  )
}
