import { render } from 'preact'
import { registerSW } from 'virtual:pwa-register'
import './index.css'
import { App } from './app.jsx'

// Ensure users get fresh deployments automatically without Ctrl+Shift+R
if (typeof window !== 'undefined') {
  let reloading = false
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloading) return
      reloading = true
      window.location.reload()
    })
  }

  registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return
      const checkUpdate = () => registration.update().catch(() => {})
      setInterval(checkUpdate, 60 * 1000)
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') checkUpdate()
      })
    },
  })
}

render(<App />, document.getElementById('app'))
