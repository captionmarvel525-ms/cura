import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'

interface A11ySettings {
  keyboardHints: boolean
  contrast: boolean
  largeText: boolean
}

interface A11yContextValue extends A11ySettings {
  setKeyboardHints: (value: boolean) => void
  setContrast: (value: boolean) => void
  setLargeText: (value: boolean) => void
  reset: () => void
}

const DEFAULTS: A11ySettings = { keyboardHints: false, contrast: false, largeText: false }
const A11yContext = createContext<A11yContextValue | null>(null)
const STORAGE_KEY = 'cura-a11y'

function load(): A11ySettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) return { ...DEFAULTS, ...(JSON.parse(raw) as Partial<A11ySettings>) }
  } catch {
    /* storage unavailable */
  }
  return DEFAULTS
}

export function A11yProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<A11ySettings>(load)

  useEffect(() => {
    const root = document.documentElement
    root.dataset.kbdHints = String(settings.keyboardHints)
    root.dataset.noColour = String(settings.contrast)
    root.dataset.contrast = settings.contrast ? 'high' : 'normal'
    root.dataset.largeText = String(settings.largeText)
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
    } catch {
      /* storage unavailable */
    }
  }, [settings])

  const setKeyboardHints = useCallback((value: boolean) => setSettings((s) => ({ ...s, keyboardHints: value })), [])
  const setContrast = useCallback((value: boolean) => setSettings((s) => ({ ...s, contrast: value })), [])
  const setLargeText = useCallback((value: boolean) => setSettings((s) => ({ ...s, largeText: value })), [])
  const reset = useCallback(() => setSettings(DEFAULTS), [])

  const value = useMemo(
    () => ({ ...settings, setKeyboardHints, setContrast, setLargeText, reset }),
    [settings, setKeyboardHints, setContrast, setLargeText, reset],
  )
  return <A11yContext.Provider value={value}>{children}</A11yContext.Provider>
}

export function useA11y() {
  const context = useContext(A11yContext)
  if (!context) throw new Error('useA11y must be used inside A11yProvider')
  return context
}
