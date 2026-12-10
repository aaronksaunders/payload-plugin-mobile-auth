export type SessionState = {
  refreshCount: number
  refreshedAt: number // ms epoch
  expiresAt: number // ms epoch
  revokedAt?: number | null
}

export type RefreshDecision = 'rotate' | 'grace' | 'revoke' | 'reject'

/**
 * Pure refresh decision.
 *  reject: no session / revoked / expired
 *  rotate: token count equals session count
 *  grace : token count == count-1 and now - refreshedAt < reuseInterval
 *  revoke: anything else on an active session (reuse)
 */
export function decideRefresh(
  session: SessionState | null | undefined,
  tokenCount: number,
  now: number,
  reuseInterval: number,
): RefreshDecision {
  if (!session || session.revokedAt || session.expiresAt <= now) return 'reject'
  if (tokenCount === session.refreshCount) return 'rotate'
  if (tokenCount === session.refreshCount - 1 && now - session.refreshedAt < reuseInterval) return 'grace'
  return 'revoke'
}
