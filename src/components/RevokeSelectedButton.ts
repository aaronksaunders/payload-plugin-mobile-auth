// @ts-nocheck - React and @payloadcms/ui are peer dependencies of the host Payload app, not of this package.
'use client'
import { createElement as h, useState } from 'react'
import { useConfig, useSelection } from '@payloadcms/ui'

/**
 * List-view bulk action for the mobile-sessions collection: revokes the selected rows (reason 'admin')
 * through POST /api/{slug}/revoke, then reloads the list. Register via
 * admin.components.beforeListTable: ['@clearlyinnovative/payload-plugin-mobile-auth/admin#RevokeSelectedButton'].
 */
export function RevokeSelectedButton() {
  const { selected } = useSelection()
  const { config } = useConfig()
  const [busy, setBusy] = useState(false)
  const ids = [...selected.entries()].filter(([, on]) => on).map(([id]) => id)
  if (!ids.length) return null
  const slug = typeof window !== 'undefined' ? window.location.pathname.split('/collections/')[1]?.split('/')[0] : 'mobile-sessions'
  const onClick = async () => {
    setBusy(true)
    try {
      await fetch(`${config.serverURL ?? ''}${config.routes.api}/${slug}/revoke`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids }),
      })
    } finally {
      window.location.reload()
    }
  }
  return h('button', { type: 'button', className: 'btn btn--style-primary btn--size-small', disabled: busy, onClick, id: 'mobile-sessions-revoke' }, busy ? 'Revoking...' : `Revoke ${ids.length} selected`)
}
export default RevokeSelectedButton
