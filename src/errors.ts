/** One body for every credential/token failure so responses reveal nothing about which check failed. */
export const GENERIC_401_BODY = { errors: [{ message: 'Authentication failed' }] } as const

export function genericUnauthorized(): Response {
  return new Response(JSON.stringify(GENERIC_401_BODY), {
    status: 401,
    headers: { 'Content-Type': 'application/json' },
  })
}
