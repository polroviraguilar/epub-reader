import { organizationRoute } from './organization.js';
import { statsRoute } from "./stats.js";
import { libraryRoute } from './library.js';
import { isProgressPath, progressRoute } from './progress.js';
// Folio phase 04: private single-account OAuth, without third-party cookies.
// Public source: no client secret, allowed email, encryption key or tokens here.
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const SCOPES = ['openid', 'email', 'profile', DRIVE_SCOPE].join(' ');
const FLOW_MS = 15 * 60 * 1000;
const GRANT_MS = 5 * 60 * 1000;
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
const encoder = new TextEncoder();
const base64url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const randomToken = () => base64url(crypto.getRandomValues(new Uint8Array(32)));
async function digest(text) {
  return base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(text))));
}
function fromBase64url(value) {
  return Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4)), c => c.charCodeAt(0));
}
function frontendUrls(env) {
  return String(env.FRONTEND_URLS || '').split(',').map(s => s.trim()).filter(Boolean);
}
function allowedOrigin(request, env) {
  const origin = request.headers.get('Origin');
  return origin && frontendUrls(env).some(v => new URL(v).origin === origin) ? origin : null;
}
function headers(origin) {
  const h = new Headers({
    'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer', 'Vary': 'Origin',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  });
  if (origin) {
    h.set('Access-Control-Allow-Origin', origin);
    h.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    h.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    h.set('Access-Control-Max-Age', '600');
  }
  return h;
}
function json(value, status = 200, origin = null) {
  const h = headers(origin);
  h.set('Content-Type', 'application/json; charset=utf-8');
  return new Response(JSON.stringify(value), { status, headers: h });
}
function redirect(returnUrl, key, value) {
  const url = new URL(returnUrl);
  url.hash = `${key}=${encodeURIComponent(value)}`;
  const h = headers(null);
  h.set('Location', url.href);
  return new Response(null, { status: 303, headers: h });
}
function configured(env) {
  return !!(env.DB && env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.GOOGLE_REDIRECT_URI && env.ALLOWED_EMAIL && TOKEN_RE.test(env.TOKEN_ENCRYPTION_KEY || '') && frontendUrls(env).length);
}
function isAllowedAccount(email, env) {
  return typeof email === 'string' && email.trim().toLowerCase() === String(env.ALLOWED_EMAIL || '').trim().toLowerCase();
}
function publicUser(row) {
  return { id: row.sub, name: row.name, email: row.email };
}
async function encryptRefreshToken(value, sub, env) {
  const keyBytes = fromBase64url(env.TOKEN_ENCRYPTION_KEY);
  if (keyBytes.length !== 32) throw new Error('Bad encryption key');
  const key = await crypto.subtle.importKey('raw', keyBytes, 'AES-GCM', false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: encoder.encode(`folio:google-refresh:v1:${sub}`) }, key, encoder.encode(value));
  return `v1.${base64url(iv)}.${base64url(new Uint8Array(encrypted))}`;
}
async function readJson(request) {
  if (!request.headers.get('Content-Type')?.toLowerCase().startsWith('application/json')) return null;
  try {
    const text = await request.text();
    if (text.length > 4096) return null;
    const data = JSON.parse(text);
    return data && typeof data === 'object' && !Array.isArray(data) ? data : null;
  } catch { return null; }
}
async function cleanup(env, now) {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM auth_flows WHERE expires_at <= ?').bind(now),
    env.DB.prepare('DELETE FROM auth_grants WHERE expires_at <= ?').bind(now),
    env.DB.prepare('DELETE FROM auth_sessions WHERE expires_at <= ?').bind(now),
  ]);
}
async function start(request, env, origin) {
  const body = await readJson(request);
  if (!body || typeof body.returnUrl !== 'string' || typeof body.challenge !== 'string' || !TOKEN_RE.test(body.challenge)) return json({ error: 'invalid_request' }, 400, origin);
  if (!frontendUrls(env).includes(body.returnUrl) || new URL(body.returnUrl).origin !== origin) return json({ error: 'invalid_return' }, 400, origin);
  const state = randomToken();
  const googleVerifier = randomToken();
  const now = Date.now();
  await cleanup(env, now);
  await env.DB.prepare('INSERT INTO auth_flows(state_hash,browser_challenge,google_verifier,return_url,expires_at) VALUES (?,?,?,?,?)')
    .bind(await digest(state), body.challenge, googleVerifier, body.returnUrl, now + FLOW_MS).run();
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, redirect_uri: env.GOOGLE_REDIRECT_URI, response_type: 'code', scope: SCOPES,
    state, code_challenge: await digest(googleVerifier), code_challenge_method: 'S256', access_type: 'offline', prompt: 'select_account consent' }).toString();
  return json({ authorizationUrl: url.href }, 200, origin);
}
async function callback(url, env) {
  const state = url.searchParams.get('state');
  if (!state || !TOKEN_RE.test(state)) return json({ error: 'invalid_state' }, 400);
  // Single-use state: no replay, even across concurrent callbacks.
  const flow = await env.DB.prepare('DELETE FROM auth_flows WHERE state_hash=? AND expires_at>? RETURNING browser_challenge,google_verifier,return_url')
    .bind(await digest(state), Date.now()).first();
  if (!flow || !frontendUrls(env).includes(flow.return_url)) return json({ error: 'invalid_state' }, 400);
  const fail = code => redirect(flow.return_url, 'folio_auth_error', code);
  if (url.searchParams.has('error')) return fail('google_cancelled');
  const code = url.searchParams.get('code');
  if (!code || code.length > 4096) return fail('invalid_callback');
  try {
    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'authorization_code', code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: env.GOOGLE_REDIRECT_URI, code_verifier: flow.google_verifier }),
      redirect: 'manual',
    });
    if (!tokenResponse.ok) return fail('google_token');
    const tokens = await tokenResponse.json();
    if (typeof tokens.access_token !== 'string' || !tokens.access_token) return fail('google_token');
    // Google userinfo is retrieved directly over HTTPS with the access token obtained
    // by this confidential client's code exchange. No unverified browser claims.
    const infoResponse = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${tokens.access_token}` }, redirect: 'manual',
    });
    if (!infoResponse.ok) return fail('google_identity');
    const user = await infoResponse.json();
    if (typeof user.sub !== 'string' || !user.sub || user.email_verified !== true || !isAllowedAccount(user.email, env)) return fail('account_not_allowed');
    if (!String(tokens.scope || '').split(/\s+/).includes(DRIVE_SCOPE)) return fail('drive_permission');
    const previous = await env.DB.prepare('SELECT refresh_token_encrypted FROM auth_users WHERE sub=?').bind(user.sub).first();
    const encrypted = typeof tokens.refresh_token === 'string' && tokens.refresh_token ? await encryptRefreshToken(tokens.refresh_token, user.sub, env) : previous?.refresh_token_encrypted;
    if (!encrypted) return fail('drive_permission');
    const name = typeof user.name === 'string' && user.name.trim() ? user.name.trim().slice(0, 200) : user.email;
    const grant = randomToken();
    const now = Date.now();
    await env.DB.batch([
      env.DB.prepare('INSERT INTO auth_users(sub,email,name,refresh_token_encrypted,updated_at) VALUES (?,?,?,?,?) ON CONFLICT(sub) DO UPDATE SET email=excluded.email,name=excluded.name,refresh_token_encrypted=excluded.refresh_token_encrypted,updated_at=excluded.updated_at')
        .bind(user.sub, user.email, name, encrypted, now),
      env.DB.prepare('INSERT INTO auth_grants(code_hash,sub,browser_challenge,origin,expires_at) VALUES (?,?,?,?,?)')
        .bind(await digest(grant), user.sub, flow.browser_challenge, new URL(flow.return_url).origin, now + GRANT_MS),
    ]);
    // Only a short-lived, proof-bound one-time grant goes to the frontend.
    return redirect(flow.return_url, 'folio_auth', grant);
  } catch {
    return fail('auth_unavailable');
  }
}
async function exchange(request, env, origin) {
  const body = await readJson(request);
  if (!body || typeof body.code !== 'string' || typeof body.verifier !== 'string' || !TOKEN_RE.test(body.code) || !TOKEN_RE.test(body.verifier)) return json({ error: 'invalid_request' }, 400, origin);
  const now = Date.now();
  const grant = await env.DB.prepare('DELETE FROM auth_grants WHERE code_hash=? AND browser_challenge=? AND origin=? AND expires_at>? RETURNING sub')
    .bind(await digest(body.code), await digest(body.verifier), origin, now).first();
  if (!grant) return json({ error: 'invalid_grant' }, 401, origin);
  const user = await env.DB.prepare('SELECT sub,email,name FROM auth_users WHERE sub=?').bind(grant.sub).first();
  if (!user || !isAllowedAccount(user.email, env)) return json({ error: 'account_not_allowed' }, 403, origin);
  const token = randomToken();
  const expiresAt = now + SESSION_MS;
  await env.DB.prepare('INSERT INTO auth_sessions(token_hash,sub,created_at,expires_at) VALUES (?,?,?,?)').bind(await digest(token), user.sub, now, expiresAt).run();
  return json({ token, user: publicUser(user), expiresAt }, 200, origin);
}
async function session(request, env) {
  const auth = request.headers.get('Authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!TOKEN_RE.test(token)) return null;
  const hash = await digest(token);
  const user = await env.DB.prepare('SELECT u.sub,u.email,u.name,s.expires_at FROM auth_sessions s JOIN auth_users u ON u.sub=s.sub WHERE s.token_hash=? AND s.expires_at>?').bind(hash, Date.now()).first();
  if (!user || !isAllowedAccount(user.email, env)) return null;
  return { hash, user: publicUser(user), expiresAt: user.expires_at };
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    let origin = null;
    try {
      origin = allowedOrigin(request, env);
      if (request.method === 'GET' && url.pathname === '/health') {
        if (!configured(env)) return json({ ok: false }, 503, origin);
        await env.DB.prepare('SELECT sub FROM auth_users LIMIT 1').first();
        return json({ ok: true }, 200, origin);
      }
      if (!configured(env)) return json({ error: 'not_configured' }, 503, origin);
      if (request.method === 'GET' && url.pathname === '/auth/google/callback') return await callback(url, env);
      if (!origin) return json({ error: 'origin_not_allowed' }, 403);
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: headers(origin) });
      if (request.method === 'POST' && url.pathname === '/auth/start') return await start(request, env, origin);
      if (request.method === 'POST' && url.pathname === '/auth/exchange') return await exchange(request, env, origin);
      if (request.method === 'GET' && url.pathname === '/auth/me') {
        const current = await session(request, env);
        return current ? json({ user: current.user, expiresAt: current.expiresAt }, 200, origin) : json({ error: 'unauthorized' }, 401, origin);
      }
      if (request.method === 'POST' && url.pathname === '/auth/logout') {
        const current = await session(request, env);
        if (current) await env.DB.prepare('DELETE FROM auth_sessions WHERE token_hash=?').bind(current.hash).run();
        return json({ ok: true }, 200, origin);
      }
      if (url.pathname === '/library/organization') return await organizationRoute(request, env, url, origin, await session(request, env), json);
      if (url.pathname === "/library/sessions") return await statsRoute(request, env, url, origin, await session(request, env), json);
      if (isProgressPath(url.pathname)) return await progressRoute(request, env, url, origin, await session(request, env), json);
      if (url.pathname.startsWith('/library/')) return await libraryRoute(request, env, url, origin, await session(request, env), json, headers);
      return json({ error: 'not_found' }, 404, origin);
    } catch {
      // Do not log request URLs, headers, provider responses or tokens.
      return json({ error: 'service_unavailable' }, 503, origin);
    }
  },
};
