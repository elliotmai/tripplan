import { createBrowserClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { claimsOf, faceSession, listenForFace } from './faceSignIn';

/*
 * Wander lives in Hive's Supabase project (schema wander), so it
 * shares one sign-in with Hive and every app under flyingdoublemranch.com:
 * the session is a cookie for the whole domain, the same as Hive's. Both
 * values are public by design; the database's row-level security decides who
 * reads what.
 */
// The dev-- and sandbox-- branch deploys use Hive's dev database branch, so nothing tried there touches real data.
const ON_DEV_DEPLOY = typeof window !== 'undefined' && /^(dev|sandbox)--[a-z0-9-]+\.netlify\.app$/.test(window.location.hostname);
export const SUPABASE_URL = ON_DEV_DEPLOY ? 'https://tlnexcgdobbgqmlgvujg.supabase.co' : 'https://fcjiummxpacwriwopcho.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = ON_DEV_DEPLOY ? 'sb_publishable_sQF-X7NXiKpI4-7Rq5EyPw_QYkP-NEu' : 'sb_publishable_fZo1FUg_j4O1EHH-W2Jr1A_4P8W3o2S';
export const HIVE_ORIGIN = 'https://hive.flyingdoublemranch.com';

const SHARED_DOMAIN = 'flyingdoublemranch.com';
const host = window.location.hostname;
const shared = host === SHARED_DOMAIN || host.endsWith(`.${SHARED_DOMAIN}`);

const face = window.parent !== window ? faceSession() : null;
const FACE_STORE = 'wander-face-auth';

// A household screen that recognized a face (lib/faceSignIn.js): that person's own sign-in, kept for this tab only.
function faceClient(f) {
  const c = claimsOf(f.access_token) || {};
  window.sessionStorage.setItem(FACE_STORE, JSON.stringify({
    access_token: f.access_token, refresh_token: f.refresh_token, token_type: 'bearer', expires_at: c.exp,
    expires_in: Math.max(0, (c.exp || 0) - Math.floor(Date.now() / 1000)),
    user: { id: c.sub, aud: c.aud, role: c.role, email: c.email, app_metadata: c.app_metadata || {}, user_metadata: c.user_metadata || {}, created_at: '' },
  }));
  return createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storage: window.sessionStorage, storageKey: FACE_STORE },
  });
}

export const supabase = face ? faceClient(face) : createBrowserClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  cookieOptions: {
    name: 'hive-auth', path: '/', sameSite: 'lax', secure: window.location.protocol === 'https:',
    maxAge: 60 * 60 * 24 * 400,
    ...(shared ? { domain: `.${SHARED_DOMAIN}` } : {}),
  },
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
});

/** Inside Hive: follow who the screen sees (a face signs Wander in as them). */
listenForFace();

export const wander = supabase.schema('wander');
