/**
 * auth.onAuthStateChange, except that it always answers.
 *
 * supabase-js throws, and never sends its first event, when the saved sign-in
 * has run out and carries no refresh token (the copy dev Hive hands its framed
 * apps has none). The app would then wait on its loading screen for good.
 * Nobody is signed in in that case, so say so.
 *
 * Returns a function that stops listening.
 */
export function watchSignIn(auth, next) {
  let heard = false
  let listening = true
  const { data } = auth.onAuthStateChange((event, session) => {
    heard = true
    next(event, session)
  })
  auth.getSession().catch(() => {
    if (listening && !heard) next('INITIAL_SESSION', null)
  })
  return () => {
    listening = false
    data.subscription.unsubscribe()
  }
}
