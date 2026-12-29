'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  CalendarClock,
  Copy,
  Layers,
  LogOut,
  Moon,
  Network,
  Puzzle,
  Settings,
  Shield,
  Sun,
  Trash2,
  Users,
} from 'lucide-react'

import { useI18n } from '@/components/i18n-provider'
import { LanguageSelector } from '@/components/language-selector'
import { useAuth } from '@/components/login-gate'
import { useTheme } from '@/components/theme-provider'
import { browsersAPI, systemAPI } from '@/lib/api'
import { hydrateUiPrefs } from '@/lib/ui-prefs'

const PRIMARY_NAV = [
  { href: '/', label: 'Profiles', icon: Users },
  { href: '/proxies/', label: 'Proxy library', icon: Network },
  { href: '/groups/', label: 'Groups', icon: Layers },
  { href: '/templates/', label: 'Templates', icon: Copy },
  { href: '/extensions/', label: 'Extensions', icon: Puzzle },
  { href: '/schedules/', label: 'Schedules', icon: CalendarClock },
]

const SECONDARY_NAV = [
  { href: '/trash/', label: 'Trash', icon: Trash2 },
  { href: '/access/', label: 'Access and activity', icon: Shield },
  { href: '/settings/', label: 'Settings', icon: Settings },
]

/** Sleek Donut-inspired sidebar + crisp scrollable work area. */
export function AppShell({ children }: { children: React.ReactNode }) {
  const { t } = useI18n()
  const { resolved, toggle } = useTheme()
  const pathname = usePathname()
  const current = pathname.replace(/\/+$/, '') || '/'
  const [address, setAddress] = useState<string | null>(null)
  const [runningCount, setRunningCount] = useState(0)
  const { username, logout, canManageAccess, role } = useAuth()

  useEffect(() => {
    void hydrateUiPrefs(canManageAccess)
  }, [canManageAccess])

  useEffect(() => {
    if (!canManageAccess) return
    systemAPI
      .config()
      .then((config) => setAddress(`${config.host}:${config.port}`))
      .catch(() => setAddress(null))
  }, [canManageAccess])

  useEffect(() => {
    let alive = true
    const poll = () => {
      browsersAPI
        .active()
        .then((res) => {
          if (alive) setRunningCount(res.count ?? res.active_browsers.length)
        })
        .catch(() => {})
    }
    poll()
    const timer = setInterval(poll, 6000)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [])

  function isVisible(href: string) {
    return canManageAccess || href === '/' || (role === 'operator' && href === '/schedules/')
  }

  function renderNavItem({ href, label, icon: Icon }: (typeof PRIMARY_NAV)[number]) {
    const target = href.replace(/\/+$/, '') || '/'
    const active = current === target
    const showRunning = target === '/' && runningCount > 0
    return (
      <Link
        key={href}
        href={href}
        aria-current={active ? 'page' : undefined}
        className={`group flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors ${
          active
            ? 'bg-canvas text-ink shadow-xs ring-1 ring-line'
            : 'text-ink-dim hover:bg-raised/80 hover:text-ink'
        }`}
      >
        <Icon
          size={15}
          strokeWidth={active ? 2 : 1.75}
          className={active ? 'text-ink' : 'text-ink-faint group-hover:text-ink-dim'}
        />
        <span className="truncate">{t(label)}</span>
        {showRunning && (
          <span
            className="ml-auto inline-flex items-center gap-1 rounded-full bg-ok-shade px-1.5 py-0.5 font-mono text-[10px] font-semibold text-ok"
            title={t('{count} running', { count: runningCount })}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-ok" />
            {runningCount}
          </span>
        )}
      </Link>
    )
  }

  const visiblePrimary = PRIMARY_NAV.filter((item) => isVisible(item.href))
  const visibleSecondary = SECONDARY_NAV.filter((item) => isVisible(item.href))

  return (
    <div className="flex h-screen bg-canvas">
      <aside className="flex w-[212px] shrink-0 flex-col border-r border-line bg-surface">
        <div className="flex h-[54px] items-center justify-between gap-2 px-4">
          <Link href="/" className="flex items-center gap-2.5 rounded-md focus-visible:outline-none">
            <Wordmark />
          </Link>
          <button
            type="button"
            onClick={toggle}
            aria-label={resolved === 'dark' ? t('Switch to light mode') : t('Switch to dark mode')}
            title={resolved === 'dark' ? t('Switch to light mode') : t('Switch to dark mode')}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-ink-dim transition-colors hover:bg-raised hover:text-ink"
          >
            {resolved === 'dark' ? <Sun size={15} strokeWidth={1.8} /> : <Moon size={15} strokeWidth={1.8} />}
          </button>
        </div>

        <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-2.5 py-1">
          {visiblePrimary.map(renderNavItem)}

          {visibleSecondary.length > 0 && (
            <>
              <div className="my-2.5 h-px bg-line" />
              {visibleSecondary.map(renderNavItem)}
            </>
          )}
        </nav>

        <div className="mt-auto border-t border-line px-3 py-3">
          <LanguageSelector />

          {username && (
            <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg bg-raised/70 px-2.5 py-1.5">
              <span className="truncate text-[12px] font-medium text-ink-dim" title={username}>
                {username}
              </span>
              <button
                type="button"
                onClick={logout}
                aria-label={t('Log out')}
                title={t('Log out')}
                className="rounded-md p-1 text-ink-faint transition-colors hover:bg-canvas hover:text-ink"
              >
                <LogOut size={13} strokeWidth={1.8} />
              </button>
            </div>
          )}

          {address && (
            <div className="mt-2 flex items-center gap-1.5 px-1 font-mono text-[11px] text-ink-faint">
              <span className="h-1.5 w-1.5 rounded-full bg-ok/80" />
              <span className="truncate">{address}</span>
            </div>
          )}
        </div>
      </aside>

      <main className="min-w-0 flex-1 overflow-y-auto bg-canvas">
        {canManageAccess || current === '/' || (role === 'operator' && current === '/schedules') ? (
          children
        ) : (
          <div className="p-6" role="alert">
            {t('Access denied')}
          </div>
        )}
      </main>
    </div>
  )
}

function Wordmark() {
  return (
    <>
      <span
        className="flex h-7 w-7 items-center justify-center rounded-lg shadow-xs"
        style={{ background: 'var(--accent-brand)' }}
      >
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <rect x="1.5" y="2.5" width="13" height="2.3" rx="1.15" fill="#ffffff" />
          <rect x="3.5" y="6.85" width="9" height="2.3" rx="1.15" fill="#ffffff" opacity="0.82" />
          <rect x="5.75" y="11.2" width="4.5" height="2.3" rx="1.15" fill="#ffffff" opacity="0.58" />
        </svg>
      </span>
      <div className="flex flex-col leading-none">
        <span className="text-[13.5px] font-semibold tracking-tight text-ink">Camoufox</span>
      </div>
    </>
  )
}
