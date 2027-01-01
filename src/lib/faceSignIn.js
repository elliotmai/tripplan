/*
 * Opening Wander as the person a household screen recognized.
 *
 * Inside Hive on a household screen, Wander signs in as the household (the
 * shared hive-auth cookie holds the screen's sign-in). When Hive sees a face
 * it sends { type: 'hive:face', id, session }: that person's sign-in, made by
 * Hive's server (netlify/lib/faceSession.mjs in the Hive repo). It is kept
 * here, for this tab only (sessionStorage), never in the shared cookie, so it
 * can't turn Hive itself into that person. When Hive says nobody (the face
 * left, or two people are there) it's dropped and Wander goes back to the
 * household. The database shows a face sign-in no private events
 * (wander.can_read), so what a visitor can see is the same as the household.
 */
const KEY = 'wander-face';

const read = () => { try { return JSON.parse(window.sessionStorage.getItem(KEY) || 'null'); } catch { return null; } };
const write = (v) => { try { if (v) window.sessionStorage.setItem(KEY, JSON.stringify(v)); else window.sessionStorage.removeItem(KEY); } catch { /* private mode */ } };

/** The saved face sign-in for this tab, or null. */
export const faceSession = () => {
  const s = read();
  return s?.id && s.access_token && s.refresh_token ? s : null;
};

/** The person a token is for, read from its claims (Hive's server checked it; this only builds the client's copy). */
export function claimsOf(accessToken) {
  try { const bin = atob(String(accessToken).split('.')[1].replace(/-/g, '+').replace(/_/g, '/'));
    return JSON.parse(decodeURIComponent(bin.split('').map((c) => `%${c.charCodeAt(0).toString(16).padStart(2, '0')}`).join(''))); } catch { return null; }
}

/**
 * Listen to Hive. `reload()` runs when the person changes (a new face, or none),
 * because Wander's sign-in is made once at load. Returns a stop function.
 */
export function listenForFace(reload = () => window.location.reload()) {
  if (window.parent === window) return () => {};
  const onMessage = (e) => {
    if (e.source !== window.parent || e.data?.type !== 'hive:face') return;
    const now = faceSession();
    const { id, session } = e.data;
    if (id && session?.access_token && session?.refresh_token && claimsOf(session.access_token)?.sub === id) {
      if (now?.id === id) return;
      write({ id, ...session });
      reload();
    } else if (now) {
      write(null);
      reload();
    }
  };
  window.addEventListener('message', onMessage);
  window.parent.postMessage({ type: 'hive:face?', v: 1 }, '*');
  return () => window.removeEventListener('message', onMessage);
}
