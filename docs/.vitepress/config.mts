import { readFileSync } from 'node:fs'
import { defineConfig } from 'vitepress'
import { withMermaid } from 'vitepress-plugin-mermaid'

/**
 * GitHub Pages project sites live at /<repo>/.
 * Override with DOCS_BASE=/ for a custom domain or user site root.
 */
const base = process.env.DOCS_BASE ?? '/payload-plugin-mobile-auth/'

/** Social previews need absolute URLs, so these always point at the published site. */
const siteUrl = 'https://aaronksaunders.github.io/payload-plugin-mobile-auth/'
const ogImage = `${siteUrl}og-image.png`
const description =
  'Payload CMS 3 plugin: long-lived, revocable mobile sign-in with rotating refresh tokens and reuse detection.'
const { version } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'))

export default withMermaid(
  defineConfig({
    title: 'Mobile Auth',
    description,
    base,
    cleanUrls: true,
    lastUpdated: true,
    ignoreDeadLinks: [/^https?:\/\/localhost/],
    head: [
      ['meta', { name: 'theme-color', content: '#0f2744' }],
      ['meta', { property: 'og:type', content: 'website' }],
      ['meta', { property: 'og:site_name', content: 'Payload Mobile Auth' }],
      ['meta', { property: 'og:title', content: 'Payload Mobile Auth Plugin' }],
      ['meta', { property: 'og:description', content: description }],
      ['meta', { property: 'og:url', content: siteUrl }],
      ['meta', { property: 'og:image', content: ogImage }],
      ['meta', { property: 'og:image:width', content: '1200' }],
      ['meta', { property: 'og:image:height', content: '630' }],
      ['meta', { property: 'og:image:alt', content: 'Mobile Auth: a Payload CMS 3 plugin. Stay signed in. Lose a token, lose nothing. Shown with the sign-in and token-refresh screens of the demo app.' }],
      ['meta', { name: 'twitter:card', content: 'summary_large_image' }],
      ['meta', { name: 'twitter:title', content: 'Payload Mobile Auth Plugin' }],
      ['meta', { name: 'twitter:description', content: description }],
      ['meta', { name: 'twitter:image', content: ogImage }],
    ],
    themeConfig: {
      siteTitle: 'Mobile Auth',
      nav: [
        { text: 'Guide', link: '/guide/introduction' },
        { text: 'Recipes', link: '/recipes/capacitor' },
        { text: 'Security', link: '/security/' },
        { text: 'API', link: '/api/' },
        {
          text: version,
          items: [
            { text: 'Changelog', link: '/changelog' },
            { text: 'Payload 4 migration', link: '/migration' },
          ],
        },
      ],
      sidebar: {
        '/guide/': [
          {
            text: 'Guide',
            items: [
              { text: 'Introduction', link: '/guide/introduction' },
              { text: 'Install', link: '/guide/install' },
              { text: 'Server setup', link: '/guide/server-setup' },
              { text: 'Configuration', link: '/guide/configuration' },
              { text: 'Use from any mobile app', link: '/guide/http-api' },
              { text: 'JavaScript client', link: '/guide/client' },
              { text: 'Databases', link: '/guide/databases' },
              { text: 'Local development', link: '/guide/development' },
            ],
          },
        ],
        '/recipes/': [
          {
            text: 'Recipes',
            items: [
              { text: 'Capacitor', link: '/recipes/capacitor' },
              { text: 'Expo (React Native)', link: '/recipes/expo' },
              { text: 'Physical devices on your LAN', link: '/recipes/physical-devices' },
              { text: 'Public sign-up', link: '/recipes/sign-up' },
              { text: 'Shared rate-limit store', link: '/recipes/rate-limit-store' },
            ],
          },
        ],
        '/security/': [
          {
            text: 'Security',
            items: [
              { text: 'Security model', link: '/security/' },
              { text: 'Controls (S1–S16)', link: '/security/controls' },
              { text: 'Operational notes', link: '/security/operations' },
            ],
          },
        ],
        '/api/': [
          {
            text: 'API reference',
            items: [
              { text: 'Overview', link: '/api/' },
              { text: 'Plugin', link: '/api/plugin' },
              { text: 'Endpoints', link: '/api/endpoints' },
              { text: 'Client', link: '/api/client' },
              { text: 'Admin', link: '/api/admin' },
              { text: 'Types', link: '/api/types' },
            ],
          },
        ],
      },
      socialLinks: [{ icon: 'github', link: 'https://github.com/aaronksaunders/payload-plugin-mobile-auth' }],
      search: { provider: 'local' },
      footer: {
        message: 'MIT Licensed',
        copyright: 'Secure mobile auth for Payload CMS 3',
      },
      outline: [2, 3],
    },
    markdown: {
      theme: { light: 'github-light', dark: 'github-dark' },
    },
    mermaid: { theme: 'neutral' },
  }),
)
