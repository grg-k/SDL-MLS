import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { App } from './App'
import { AuthProvider } from './auth/AuthProvider'
import { ConfigProvider } from './config/config'
import { ConfigSync } from './config/ConfigSync'
import { I18nProvider } from './i18n/i18n'
import './theme/index.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ConfigProvider>
      <I18nProvider>
        <AuthProvider>
          <ConfigSync />
          <BrowserRouter>
            <App />
          </BrowserRouter>
        </AuthProvider>
      </I18nProvider>
    </ConfigProvider>
  </StrictMode>,
)
