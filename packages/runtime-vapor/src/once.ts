/**
 * Whether the code running now belongs to a v-once region: slot content or
 * fallback rendered by a `<slot v-once>`, or a compiled v-once directive.
 * While set, renderEffect runs its function once instead of creating an
 * effect. Every component boundary resets it (Vapor setup, vdom mount), and
 * deferred work captures it at creation. Call sites test `inOnce` first so
 * the common path pays neither the closure nor the call.
 */
export let inOnce = false
// Set on the first withOnce() call so callers that only run when `inOnce` is
// already true (component boundaries, deferred directive/v-model hooks) can
// drop `withOnce` and `inOnce` when the app never enters a v-once region.
export let runWithOnce: (<T>(fn: () => T, value?: boolean) => T) | undefined

export function withOnce<T>(fn: () => T, value = true): T {
  runWithOnce = withOnce
  if (inOnce === value) return fn()
  const prev = inOnce
  try {
    inOnce = value
    return fn()
  } finally {
    inOnce = prev
  }
}
