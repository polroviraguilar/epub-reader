// Phase 04. Google tokens never enter the browser. The browser only holds an
// opaque, revocable archive session. No cookies are required across origins.
const API = 'https://epub-reader-api.proviraguilar.workers.dev';
const SESSION_KEY = 'folio.auth.v1.session';
const VERIFIER_KEY = 'folio.auth.v1.verifier';
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
export interface CloudUser { id: string; name: string; email: string }
interface CloudSession { token: string; user: CloudUser; expiresAt: number }
export type CloudState =
  | { kind: 'checking' }
  | { kind: 'signed-out'; message?: string }
  | { kind: 'signed-in'; user: CloudUser; expiresAt: number }
  | { kind: 'offline'; message: string };
class AuthError extends Error {
  constructor(public code: string, public status: number) { super(code); }
}
const MESSAGES: Record<string, string> = {
  google_cancelled: 'Has cancel·lat l’inici de sessió amb Google.',
  account_not_allowed: 'Aquest compte no està autoritzat a accedir al núvol de The Archive.',
  drive_permission: 'Cal autoritzar l’accés als fitxers gestionats per The Archive a Google Drive.',
  google_token: 'Google no ha pogut completar l’autorització. Torna-ho a provar.',
  google_identity: 'No s’ha pogut verificar la teva identitat amb Google.',
  invalid_callback: 'La resposta de Google no és vàlida. Torna a iniciar sessió.',
  invalid_grant: 'El codi de sessió ha caducat o ja s’ha utilitzat. Torna a iniciar sessió.',
  invalid_return: 'Aquesta adreça del lector no està autoritzada al backend.',
  origin_not_allowed: 'Aquest origen web no està autoritzat al backend.',
  not_configured: 'El servidor encara no té tota la configuració necessària.',
  auth_unavailable: 'No s’ha pogut completar l’autenticació. Torna-ho a provar.',
  service_unavailable: 'El servidor no està disponible. La teva biblioteca local es conserva.',
};
function friendly(error: unknown): string {
  return error instanceof AuthError ? (MESSAGES[error.code] ?? 'No s’ha pogut completar l’autenticació.') : 'No s’ha pogut connectar amb el servidor o desar la sessió. Torna-ho a provar amb connexió.';
}
const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 20_000);
  try {
    const response = await fetch(`${API}${path}`, { ...options, credentials: 'omit', cache: 'no-store', signal: controller.signal });
    const data = await response.json();
    if (!response.ok) throw new AuthError(typeof data?.error === 'string' ? data.error : 'service_unavailable', response.status);
    return data as T;
  } finally { window.clearTimeout(timer); }
}
function validSession(data: unknown): data is CloudSession {
  if (!data || typeof data !== 'object') return false;
  const s = data as Partial<CloudSession>;
  return typeof s.token === 'string' && TOKEN_RE.test(s.token) && typeof s.expiresAt === 'number' && Number.isFinite(s.expiresAt) && !!s.user && typeof s.user.id === 'string' && typeof s.user.name === 'string' && typeof s.user.email === 'string';
}
function getSaved(): CloudSession | null {
  const raw = localStorage.getItem(SESSION_KEY);
  if (!raw) return null;
  try {
    const s: unknown = JSON.parse(raw);
    if (validSession(s) && s.expiresAt > Date.now()) return s;
  } catch { /* malformed or old state */ }
  localStorage.removeItem(SESSION_KEY);
  return null;
}
function save(session: CloudSession) { localStorage.setItem(SESSION_KEY, JSON.stringify(session)); }
export const CLOUD_AUTH_EVENT = 'folio-auth-changed';
export function hasCloudSession(): boolean { try { return Boolean(getSaved()); } catch { return false; } }
// Capture an opaque session identity, without exposing the bearer token.
export function captureCloudSession(): (()=>boolean)|null {
  try {
    const saved=getSaved();if(!saved)return null;
    return ()=>{try{return getSaved()?.token===saved.token;}catch{return false;}};
  }catch{return null;}
}
export class CloudApiError extends Error { constructor(public code: string, public status: number) { super(code); } }
export async function cloudFetch(path: string, options: RequestInit = {}): Promise<Response> {
  const saved = getSaved();
  if (!saved) throw new CloudApiError('unauthorized', 401);
  if (!path.startsWith('/library/')) throw new Error('Invalid API path');
  const headers = new Headers(options.headers); headers.set('Authorization', `Bearer ${saved.token}`);
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), /(?:\/progress)(?:\?|$)/.test(path) ? 8_000 : /\/(upload|download)(?:\?|$)/.test(path) ? 120_000 : 20_000);
  try {
    const response = await fetch(`${API}${path}`, { ...options, headers, credentials: 'omit', cache: 'no-store', redirect: 'error', signal: controller.signal });
    if (!response.ok) {
      const data = await response.json().catch(() => null);
      if (response.status === 401 && getSaved()?.token === saved.token) { localStorage.removeItem(SESSION_KEY); window.dispatchEvent(new Event(CLOUD_AUTH_EVENT)); }
      throw new CloudApiError(typeof data?.error === 'string' ? data.error : 'library_unavailable', response.status);
    }
    // Keep the timeout active while consuming the body, not only until headers.
    // These private endpoints return bounded JSON or an EPUB (up to 20 MiB).
    const buffer=await response.arrayBuffer();
    if (getSaved()?.token !== saved.token) throw new CloudApiError('unauthorized', 401);
    return new Response(buffer,{status:response.status,statusText:response.statusText,headers:response.headers});
  } finally { window.clearTimeout(timer); }
}
function cleanCallback() { history.replaceState(null, '', `${location.pathname}${location.search}#/library`); }
async function initializeImpl(): Promise<CloudState> {
  try {
    const hash = location.hash;
    if (hash.startsWith('#folio_auth_error=')) {
      const error = new URLSearchParams(hash.slice(1)).get('folio_auth_error') ?? '';
      cleanCallback();
      sessionStorage.removeItem(VERIFIER_KEY);
      // A cancelled re-authentication should not silently revoke a valid session.
      const existing = getSaved();
      if (!existing) return { kind: 'signed-out', message: MESSAGES[error] ?? 'No s’ha pogut iniciar sessió.' };
    }
    if (hash.startsWith('#folio_auth=')) {
      const code = new URLSearchParams(hash.slice(1)).get('folio_auth') ?? '';
      cleanCallback();
      const verifier = sessionStorage.getItem(VERIFIER_KEY);
      sessionStorage.removeItem(VERIFIER_KEY);
      if (!verifier || !TOKEN_RE.test(verifier) || !TOKEN_RE.test(code)) return { kind: 'signed-out', message: 'No s’ha pogut recuperar la sessió d’inici de sessió. Obre The Archive al navegador i torna a iniciar sessió a la mateixa pestanya.' };
      try {
        const s = await request<CloudSession>('/auth/exchange', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, verifier }) });
        if (!validSession(s)) throw new Error('Bad session');
        save(s);
        window.dispatchEvent(new Event(CLOUD_AUTH_EVENT));
        return { kind: 'signed-in', user: s.user, expiresAt: s.expiresAt };
      } catch (error) { return { kind: 'signed-out', message: friendly(error) }; }
    }
    const saved = getSaved();
    if (!saved) return { kind: 'signed-out' };
    try {
      const verified = await request<{ user: CloudUser; expiresAt: number }>('/auth/me', { headers: { Authorization: `Bearer ${saved.token}` } });
      const updated = { ...verified, token: saved.token };
      if (!validSession(updated)) throw new Error('Bad session');
      // Do not resurrect a session if another tab logged out while the fetch ran.
      if (getSaved()?.token !== saved.token) return { kind: 'signed-out' };
      save(updated);
      return { kind: 'signed-in', user: updated.user, expiresAt: updated.expiresAt };
    } catch (error) {
      if (error instanceof AuthError && (error.status === 401 || error.status === 403)) {
        if (getSaved()?.token === saved.token) {localStorage.removeItem(SESSION_KEY);window.dispatchEvent(new Event(CLOUD_AUTH_EVENT));}
        return { kind: 'signed-out', message: 'La sessió ha caducat o s’ha revocat. Torna a iniciar sessió.' };
      }
      return { kind: 'offline', message: 'No s’ha pogut verificar la sessió. Pots continuar llegint els llibres locals.' };
    }
  } catch (error) { return { kind: 'signed-out', message: friendly(error) }; }
}
// React StrictMode can run mount effects twice; a grant must only be exchanged once.
let initializing: Promise<CloudState> | undefined;
export function initializeAuth(): Promise<CloudState> {
  if (!initializing) initializing = initializeImpl().finally(() => { initializing = undefined; });
  return initializing;
}
export async function beginGoogleLogin(): Promise<void> {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  sessionStorage.setItem(VERIFIER_KEY, verifier);
  try {
    const returnUrl = new URL(import.meta.env.BASE_URL, location.origin).href;
    const result = await request<{ authorizationUrl: string }>('/auth/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ returnUrl, challenge }) });
    const url = new URL(result.authorizationUrl);
    if (url.origin !== 'https://accounts.google.com') throw new Error('Bad authorization URL');
    location.assign(url.href);
  } catch (error) {
    sessionStorage.removeItem(VERIFIER_KEY);
    throw new Error(friendly(error));
  }
}
export async function endCloudSession(): Promise<void> {
  const saved = getSaved();
  if (!saved) return;
  try {
    await request('/auth/logout', { method: 'POST', headers: { Authorization: `Bearer ${saved.token}` } });
    if (getSaved()?.token === saved.token) { localStorage.removeItem(SESSION_KEY); window.dispatchEvent(new Event(CLOUD_AUTH_EVENT)); }
  } catch { throw new Error('No s’ha pogut tancar la sessió al servidor. Torna-ho a provar amb connexió.'); }
}
