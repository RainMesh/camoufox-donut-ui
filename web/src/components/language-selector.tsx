'use client'

import { Globe } from 'lucide-react'
import { useI18n } from '@/components/i18n-provider'
import type { Locale } from '@/lib/i18n'

export function LanguageSelector() {
  const { locale, setLocale, t } = useI18n()
  return (
    <div className="relative flex items-center">
      <Globe
        size={13}
        aria-hidden="true"
        className="pointer-events-none absolute left-2.5 text-ink-faint"
      />
      <select
        aria-label={t('Language')}
        className="field field-compact pl-7 text-[12px]"
        value={locale}
        onChange={(event) => setLocale(event.target.value as Locale)}
      >
        <option value="en" lang="en">English</option>
        <option value="ru" lang="ru">Русский</option>
        <option value="zh-CN" lang="zh-CN">简体中文</option>
      </select>
    </div>
  )
}
