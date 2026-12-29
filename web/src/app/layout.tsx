import type { Metadata } from 'next'
import 'flag-icons/css/flag-icons.min.css'

import { AppShell } from '@/components/app-shell'
import { I18nProvider } from '@/components/i18n-provider'
import { LoginGate } from '@/components/login-gate'
import { ThemeProvider } from '@/components/theme-provider'
import { ToastProvider } from '@/components/toast'
import './fonts.css'
import './globals.css'

export const metadata: Metadata = {
  title: 'Camoufox Profile Manager',
  description: 'Antidetect browser profile management',
}

const THEME_INIT_SCRIPT = `(function(){try{var m=localStorage.getItem('camoufox-donut.theme')||'light';var r=m==='system'?(window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):m;document.documentElement.classList.remove('light','dark');document.documentElement.classList.add(r);document.documentElement.style.colorScheme=r;}catch(e){document.documentElement.classList.add('light');}})();`

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="light" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        <ThemeProvider>
          <I18nProvider>
            <LoginGate>
              <ToastProvider>
                <AppShell>{children}</AppShell>
              </ToastProvider>
            </LoginGate>
          </I18nProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}
