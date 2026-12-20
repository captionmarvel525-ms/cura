import { useEffect, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Header } from './Header'
import { Sidebar, MobileNav } from './Sidebar'
import { CommandPalette } from './CommandPalette'
import { DisclaimerBanner } from './DisclaimerBanner'
import { Footer } from './Footer'
import { Modal } from '../ui/modal'
import { useAuth } from '../../context/AuthContext'

const PAGE_SHORTCUTS: Record<string, string> = {
  '1': '/',
  '2': '/upload',
  '3': '/documents',
  '4': '/comparison',
  '5': '/review',
  '6': '/timeline',
  '7': '/sharing',
  '8': '/quarantine',
  '9': '/audit',
}

export function AppShell() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()
  const { isPatient, isProfessional } = useAuth()

  useEffect(() => {
    setMenuOpen(false)
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [location.pathname])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setSearchOpen(true)
        return
      }
      if (event.altKey && PAGE_SHORTCUTS[event.key]) {
        const target = PAGE_SHORTCUTS[event.key]
        if ((target === '/upload' && !isPatient) || (target === '/review' && !isProfessional)) return
        event.preventDefault()
        navigate(target)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [navigate, isPatient, isProfessional])

  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <DisclaimerBanner />
      <Header onOpenMenu={() => setMenuOpen(true)} onOpenSearch={() => setSearchOpen(true)} />
      <div className="mx-auto flex w-full max-w-[1600px] flex-1 items-start">
        <Sidebar />
        <main id="main-content" tabIndex={-1} className="min-w-0 flex-1 px-4 pb-14 pt-6 sm:px-6 lg:pl-6">
          <Outlet />
        </main>
      </div>
      <Footer />
      <Modal open={menuOpen} onClose={() => setMenuOpen(false)} title="Navigate Cura" size="sm" placement="right">
        <p className="mb-3 rounded-xl border border-warning/25 bg-warning-soft/50 px-3 py-2 text-[11px] leading-relaxed text-warning">
          Synthetic demo · no real patient data · not medical advice.
        </p>
        <MobileNav onNavigate={() => setMenuOpen(false)} />
      </Modal>
      <CommandPalette open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  )
}
