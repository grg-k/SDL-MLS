import { Component, useEffect, useState, type ReactNode } from 'react'
import { useI18n } from '../i18n/i18n'
import { buttonPrimary } from '../pages/AuthScreen'

/** Without a connection, saves wait silently: say so, which matters at a camp. */
export function OfflineNotice() {
  const { t } = useI18n()
  const [online, setOnline] = useState(navigator.onLine)
  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])
  if (online) return null
  return (
    <p role="alert" className="border-b border-negative bg-white px-4 py-2 text-sm font-semibold text-negative">
      {t('offline')}
    </p>
  )
}

function Failed() {
  const { t } = useI18n()
  return (
    <div role="alert" className="p-6">
      <p className="mb-3 font-semibold">{t('loadFailed')}</p>
      <button type="button" className={buttonPrimary} onClick={() => window.location.reload()}>
        {t('reload')}
      </button>
    </div>
  )
}

/**
 * A screen that cannot be drawn, or downloaded after a new version is published, shows a
 * message instead of a blank page. `resetKey` lets the next screen try again.
 */
export class ErrorBoundary extends Component<{ resetKey: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidUpdate(previous: { resetKey: string }) {
    if (this.state.failed && previous.resetKey !== this.props.resetKey) this.setState({ failed: false })
  }
  render() {
    return this.state.failed ? <Failed /> : this.props.children
  }
}
