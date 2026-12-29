'use client'

import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import {
  getCachedUiPrefs,
  THEME_STORAGE_KEY,
  UI_PREFS_EVENT,
  updateUiPrefs,
  type ThemePreference,
} from '@/lib/ui-prefs'

export type ThemeMode = ThemePreference

interface ThemeContextValue {
  mode: ThemeMode
  resolved: 'light' | 'dark'
  setMode: (mode: ThemeMode) => void
  toggle: () => void
}

const ThemeContext = createContext<ThemeContextValue>({
  mode: 'light',
  resolved: 'light',
  setMode: () => {},
  toggle: () => {},
})

function resolveTheme(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'system') {
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      return 'dark'
    }
    return 'light'
  }
  return mode
}

function applyThemeClass(resolved: 'light' | 'dark') {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.classList.remove('light', 'dark')
  root.classList.add(resolved)
  root.style.colorScheme = resolved
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>('light')
  const [resolved, setResolved] = useState<'light' | 'dark'>('light')

  useEffect(() => {
    const syncFromStore = () => {
      let saved: ThemeMode = getCachedUiPrefs().theme ?? 'light'
      if (!getCachedUiPrefs().theme) {
        try {
          const raw = window.localStorage.getItem(THEME_STORAGE_KEY)
          if (raw === 'light' || raw === 'dark' || raw === 'system') {
            saved = raw
          }
        } catch {
          // Ignore blocked storage
        }
      }
      const nextResolved = resolveTheme(saved)
      setModeState(saved)
      setResolved(nextResolved)
      applyThemeClass(nextResolved)
    }

    syncFromStore()
    window.addEventListener(UI_PREFS_EVENT, syncFromStore)
    return () => window.removeEventListener(UI_PREFS_EVENT, syncFromStore)
  }, [])

  useEffect(() => {
    if (mode !== 'system' || typeof window === 'undefined') return
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => {
      const next = media.matches ? 'dark' : 'light'
      setResolved(next)
      applyThemeClass(next)
    }
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [mode])

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next)
    const nextResolved = resolveTheme(next)
    setResolved(nextResolved)
    applyThemeClass(nextResolved)
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next)
    } catch {
      // Ignore blocked storage
    }
    updateUiPrefs({ theme: next })
  }, [])

  const toggle = useCallback(() => {
    setMode(resolved === 'dark' ? 'light' : 'dark')
  }, [resolved, setMode])

  return (
    <ThemeContext.Provider value={{ mode, resolved, setMode, toggle }}>
      {children}
    </ThemeContext.Provider>
  )
}

export function useTheme() {
  return useContext(ThemeContext)
}
