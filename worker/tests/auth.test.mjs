import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import worker from '../index.js';

// Runs the actual Worker code against SQLite and simulated Google HTTP responses.
// This is a local integration test, not a live Cloudflare/Google test.
const origin = 'https://polroviraguilar.github.io';
const returnUrl = `${origin}/epub-reader/`;
const api = 'https://example.workers.dev';
const email = 'reader@example.test';
const scope = 'openid email profile https://www.googleapis.com/auth/drive.file';
const token = () => randomBytes(32).toString('base64url');
const hash = value => createHash('sha256').update(value).digest('base64url');
function makeEnv() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys=ON;');
  sqlite.exec(readFileSync(new URL('../migrations/0001_auth.sql', import.meta.url), 'utf8'));
  function prepare(sql, args = []) {
    return {
      bind: (...values) => prepare(sql, values),
      first: async () => sqlite.prepare(sql).get(...args) ?? null,
      run: async () => sqlite.prepare(sql).run(...args),
    };
  }
  const DB = { prepare, batch: async statements => {
    sqlite.exec('BEGIN');
    try { const result = []; for (const statement of statements) result.push(await statement.run()); sqlite.exec('COMMIT'); return result; }
    catch (e) { sqlite.exec('ROLLBACK'); throw e; }
  } };
  return { sqlite, env: { DB, FRONTEND_URLS: `${returnUrl},http://127.0.0.1:5173/`, GOOGLE_CLIENT_ID: 'test-client', GOOGLE_CLIENT_SECRET: 'test-secret', GOOGLE_REDIRECT_URI: `${api}/auth/google/callback`, ALLOWED_EMAIL: email, TOKEN_ENCRYPTION_KEY: token() } };
}
function call(env, path, options = {}) {
  const headers = { Origin: origin, ...options.headers };
  if (options.body) headers['Content-Type'] = 'application/json';
  return worker.fetch(new Request(`${api}${path}`, { method: options.method ?? 'GET', headers, body: options.body ? JSON.stringify(options.body) : undefined }), env);
}
async function start(env, verifier = token()) {
  const result = await call(env, '/auth/start', { method:'POST', body:{ returnUrl, challenge:hash(verifier) } });
  assert.equal(result.status, 200);
  const url = new URL((await result.json()).authorizationUrl);
  assert.equal(url.origin,'https://accounts.google.com');
  assert.equal(url.searchParams.get('access_type'), 'offline');
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  return { verifier, state: url.searchParams.get('state'), googleChallenge: url.searchParams.get('code_challenge') };
}
function googleMock({ user = { sub:'test-subject', email, name:'Test Reader', email_verified:true }, scopes = scope, refresh = 'private-google-refresh-token', expectedChallenge } = {}) {
  const original = globalThis.fetch;
  globalThis.fetch = async (input, options) => {
    if (input === 'https://oauth2.googleapis.com/token') {
      const p = options.body;
      assert.equal(p.get('client_secret'), 'test-secret');
      assert.equal(p.get('redirect_uri'), `${api}/auth/google/callback`);
      if (expectedChallenge) assert.equal(hash(p.get('code_verifier')), expectedChallenge);
      return Response.json({ access_token:'private-google-access-token', refresh_token:refresh, scope:scopes });
    }
    if (input === 'https://openidconnect.googleapis.com/v1/userinfo') {
      assert.equal(options.headers.Authorization, 'Bearer private-google-access-token');
      return Response.json(user);
    }
    throw new Error('Unexpected request');
  };
  return () => { globalThis.fetch = original; };
}
async function callback(env, flow) {
  return worker.fetch(new Request(`${api}/auth/google/callback?state=${flow.state}&code=fake-google-code`),env);
}
function returnedGrant(response) {
  assert.equal(response.status,303);
  const url=new URL(response.headers.get('Location'));
  assert.equal(url.href.split('#')[0],returnUrl);
  return new URLSearchParams(url.hash.slice(1));
}
async function login(env) {
  const flow = await start(env);
  const restore = googleMock({ expectedChallenge:flow.googleChallenge });
  try {
    const result = await callback(env,flow);
    const grant = returnedGrant(result).get('folio_auth');
    assert.ok(grant);
    const exchange = await call(env, '/auth/exchange', { method:'POST', body:{code:grant, verifier:flow.verifier} });
    assert.equal(exchange.status,200);
    return await exchange.json();
  } finally { restore(); }
}

test('phase 04 authentication', async t => {
  await t.test('healthy configuration, explicit CORS, and unauthorized access rejected', async () => {
    const { env,sqlite }=makeEnv();
    try {
      assert.deepEqual(await (await call(env,'/health')).json(),{ok:true});
      assert.equal((await call({...env,TOKEN_ENCRYPTION_KEY:''},'/health')).status,503);
      const cors = await call(env,'/auth/start',{method:'OPTIONS'});
      assert.equal(cors.status,204);
      assert.equal(cors.headers.get('Access-Control-Allow-Origin'),origin);
      const bad = await call(env,'/auth/start',{method:'POST',headers:{Origin:'https://evil.example'},body:{returnUrl,challenge:token()}});
      assert.equal(bad.status,403);assert.equal(bad.headers.get('Access-Control-Allow-Origin'),null);
      assert.equal((await call(env,'/auth/me')).status,401);
      assert.equal((await call(env,'/auth/start',{method:'POST',body:{returnUrl:`${origin}/other-repo/`,challenge:token()}})).status,400);
    } finally {sqlite.close();}
  });
  await t.test('Google callback, PKCE, one-time state and grant, session and encryption',async()=>{
    const {env,sqlite}=makeEnv();
    const flow=await start(env);
    const restore=googleMock({expectedChallenge:flow.googleChallenge});
    try {
      assert.notEqual(sqlite.prepare('SELECT state_hash FROM auth_flows').get().state_hash,flow.state);
      const response=await callback(env,flow);
      assert.equal(response.headers.get('Cache-Control'),'no-store');
      assert.equal(response.headers.get('Referrer-Policy'),'no-referrer');
      const params=returnedGrant(response);
      const code=params.get('folio_auth');assert.ok(code);
      assert.equal((await callback(env,flow)).status,400);
      assert.equal((await call(env,'/auth/exchange',{method:'POST',body:{code,verifier:token()}})).status,401);
      const grantResult=await call(env,'/auth/exchange',{method:'POST',body:{code,verifier:flow.verifier}});
      assert.equal(grantResult.status,200);
      const data=await grantResult.json();
      assert.deepEqual(data.user,{id:'test-subject',email,name:'Test Reader'});
      assert.equal(data.token.length,43);
      assert.equal((await call(env,'/auth/exchange',{method:'POST',body:{code,verifier:flow.verifier}})).status,401);
      const saved=sqlite.prepare('SELECT refresh_token_encrypted FROM auth_users').get().refresh_token_encrypted;
      assert.ok(saved.startsWith('v1.'));assert.ok(!saved.includes('private-google-refresh-token'));
      const [,iv,cipher]=saved.split('.');
      const k=await crypto.subtle.importKey('raw',Buffer.from(env.TOKEN_ENCRYPTION_KEY,'base64url'),'AES-GCM',false,['decrypt']);
      const decrypted=await crypto.subtle.decrypt({name:'AES-GCM',iv:Buffer.from(iv,'base64url'),additionalData:new TextEncoder().encode('folio:google-refresh:v1:test-subject')},k,Buffer.from(cipher,'base64url'));
      assert.equal(new TextDecoder().decode(decrypted),'private-google-refresh-token');
      assert.equal(sqlite.prepare('SELECT token_hash FROM auth_sessions').get().token_hash,hash(data.token));
      const auth={Authorization:`Bearer ${data.token}`};
      assert.equal((await call(env,'/auth/me',{headers:auth})).status,200);
      assert.equal((await call(env,'/auth/logout',{method:'POST',headers:auth})).status,200);
      assert.equal((await call(env,'/auth/me',{headers:auth})).status,401);
    } finally {restore();sqlite.close();}
  });
  await t.test('reject wrong account, unverified email, and missing Drive consent',async()=>{
    const {env,sqlite}=makeEnv();
    try {
      for(const config of [
        {user:{sub:'wrong',email:'other@example.test',email_verified:true},error:'account_not_allowed'},
        {user:{sub:'wrong',email,email_verified:false},error:'account_not_allowed'},
        {scopes:'openid email profile',error:'drive_permission'},
        {refresh:null,error:'drive_permission'},
      ]){
        const flow=await start(env);
        const restore=googleMock(config);
        try {assert.equal(returnedGrant(await callback(env,flow)).get('folio_auth_error'),config.error);}finally{restore();}
      }
      assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM auth_users').get().n,0);
      assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM auth_sessions').get().n,0);
    }finally{sqlite.close();}
  });
  await t.test('expired states and sessions do not authorize; cancellation consumes state',async()=>{
    const {env,sqlite}=makeEnv();
    try {
      const flow=await start(env);
      sqlite.exec('UPDATE auth_flows SET expires_at=0');
      assert.equal((await callback(env,flow)).status,400);
      const canceled=await start(env);
      const result=await worker.fetch(new Request(`${api}/auth/google/callback?state=${canceled.state}&error=access_denied`),env);
      assert.equal(returnedGrant(result).get('folio_auth_error'),'google_cancelled');
      assert.equal((await callback(env,canceled)).status,400);
      const data=await login(env);
      sqlite.exec('UPDATE auth_sessions SET expires_at=0');
      assert.equal((await call(env,'/auth/me',{headers:{Authorization:`Bearer ${data.token}`}})).status,401);
    }finally{sqlite.close();}
  });
});
