import type { Endpoint, PayloadRequest } from 'payload'
import type { ResolvedOptions } from '../options.js'

/** Admin-panel user (a Payload-session user of the admin collection); never a mobile-jwt caller. */
export function isAdminReq(req: PayloadRequest): boolean {
  const user = req.user as Record<string, any> | null
  if (!user || user._strategy === 'mobile-jwt') return false
  return user.collection === (req.payload.config.admin?.user ?? 'users')
}

/** POST /api/{sessionsSlug}/revoke  { ids: [...] }  - admin only; backs the list view's bulk "Revoke". */
export function buildAdminRevokeEndpoint(opts: ResolvedOptions): Endpoint {
  return {
    path: '/revoke',
    method: 'post',
    handler: async (req) => {
      if (!isAdminReq(req)) return Response.json({ errors: [{ message: 'Forbidden' }] }, { status: 403 })
      let body: any
      try {
        body = await req.json!()
      } catch {
        body = null
      }
      const ids = Array.isArray(body?.ids) ? body.ids.filter((i: unknown) => typeof i === 'string' || typeof i === 'number') : []
      if (!ids.length) return Response.json({ errors: [{ message: 'ids required' }] }, { status: 400 })
      const res = await req.payload.update({
        collection: opts.sessionsSlug as never,
        where: { and: [{ id: { in: ids } }, { revokedAt: { exists: false } }] } as never,
        data: { revokedAt: new Date(opts.now()).toISOString(), revokedReason: 'admin' } as never,
        overrideAccess: true,
        depth: 0,
      })
      return Response.json({ revoked: res.docs.length })
    },
  }
}
