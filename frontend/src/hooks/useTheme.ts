import { useEffect, useState } from 'react'

export type ThemePref = 'system' | 'dark' | 'light'

function resolveTheme(pref: ThemePref): 'dark' | 'light' {
  if (pref === 'system') {
    return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
  }
  return pref
}

export function useTheme() {
  const [pref, setPref] = useState<ThemePref>(() => {
    const saved = localStorage.getItem('velocoach-theme')
    return saved === 'light' || saved === 'dark' || saved === 'system' ? saved : 'dark'
  })
  const [resolved, setResolved] = useState<'dark' | 'light'>(() => resolveTheme(pref))

  useEffect(() => {
    const apply = () => {
      const next = resolveTheme(pref)
      setResolved(next)
      document.documentElement.dataset.theme = next
    }
    apply()
    localStorage.setItem('velocoach-theme', pref)
    if (pref === 'system') {
      const mq = window.matchMedia('(prefers-color-scheme: light)')
      mq.addEventListener('change', apply)
      return () => mq.removeEventListener('change', apply)
    }
  }, [pref])

  const cycleTheme = () => {
    setPref((curr) => (curr === 'dark' ? 'light' : curr === 'light' ? 'system' : 'dark'))
  }

  return { pref, resolved, setPref, cycleTheme }
}
