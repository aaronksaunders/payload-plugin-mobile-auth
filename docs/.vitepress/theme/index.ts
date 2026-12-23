import type { Theme } from 'vitepress'
import DefaultTheme from 'vitepress/theme'
import './custom.css'

/** The default theme, plus a page view after each client-side route change (see `../config.mts`). */
export default {
  extends: DefaultTheme,
  /**
   * Hooks the router. `window.gaPageView` is absent on localhost. The call is deferred so that
   * `document.title` already belongs to the new page.
   */
  enhanceApp({ router }) {
    // Nothing to count in the server-side build, where there is no window.
    if (typeof window === 'undefined') return
    router.onAfterRouteChange = () => {
      setTimeout(() => (window as Window & { gaPageView?: () => void }).gaPageView?.())
    }
  },
} satisfies Theme
