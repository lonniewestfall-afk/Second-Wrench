/* Homeowner sign-in for Ask Second Wrench.
 * Passwordless email code plus a magic link. No passwords.
 * Users and sessions live in the sw-users blob store, keyed by a hash of the email.
 * The email sender is chosen with EMAIL_PROVIDER (default resend).
 *
 * Required when SW_AUTH_ENABLED is on:
 *   AUTH_SESSION_SECRET   long random string; keep it stable
 *   EMAIL_FROM            mailbox both providers send from
 *   RESEND_API_KEY        when EMAIL_PROVIDER is resend (the default)
 *   POSTMARK_SERVER_TOKEN when EMAIL_PROVIDER is postmark
 * Optional:
 *   EMAIL_PROVIDER        resend (default) or postmark
 *   AUTH_STARTS_PER_DAY   default 10
 *   AUTH_CODE_TTL_SECONDS default 600
 */
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { envInt, flagOn, readCookie } from './_ask-flags.mjs';

export const SESSION_COOKIE = 'sw_session';
export const USER_STORE = 'sw-users';
const CODE_TTL_DEFAULT = 600;
const SESSION_SECONDS = 30 * 24 * 60 * 60;
const STARTS_PER_DAY = 10;
const MAX_ATTEMPTS = 5;
const SEND_COOLDOWN_MS = 60 * 1000;

export function authConfigured(env) {
  return flagOn(env && env.SW_AUTH_ENABLED) && sessionSecret(env).length >= 16;
}

export function sessionSecret(env) {
  return String(env && env.AUTH_SESSION_SECRET || '').trim();
}

export function normalizeEmail(value) {
  const email = String(value || '').trim().toLowerCase();
  if (!email || email.length > 254) return '';
  if (/[\s<>"'`]/.test(email)) return '';
  if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email)) return '';
  return email;
}

export function emailHash(email, secret) {
  return createHash('sha256').update('sw-user-v1|' + secret + '|' + email).digest('hex');
}

export function codeHash(emailKey, code, secret) {
  return createHash('sha256').update('sw-code-v1|' + secret + '|' + emailKey + '|' + code).digest();
}

export function tokenHash(token, secret) {
  return createHash('sha256').update('sw-token-v1|' + secret + '|' + token).digest('hex');
}

export function randomCode() {
  return String(randomInt(0, 1000000)).padStart(6, '0');
}

export function randomToken() {
  return randomBytes(32).toString('base64url');
}

export function randomSid() {
  return randomBytes(16).toString('hex');
}

function digestsEqual(a, b) {
  if (!Buffer.isBuffer(a) || !Buffer.isBuffer(b) || a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function signSession(sid, exp, secret) {
  const payload = Buffer.from(JSON.stringify({ sid, exp })).toString('base64url');
  const sig = createHmac('sha256', secret).update(payload).digest('base64url');
  return 'v1.' + payload + '.' + sig;
}

export function readSessionCookie(raw, secret, nowMs) {
  const parts = String(raw || '').split('.');
  if (parts.length !== 3 || parts[0] !== 'v1' || !secret) return null;
  const expected = createHmac('sha256', secret).update(parts[1]).digest('base64url');
  const got = Buffer.from(parts[2]);
  const want = Buffer.from(expected);
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  let data;
  try { data = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')); }
  catch (err) { return null; }
  if (!data || typeof data.sid !== 'string' || !/^[a-f0-9]{32}$/.test(data.sid)) return null;
  if (!Number.isInteger(data.exp) || data.exp * 1000 <= nowMs) return null;
  return { sid: data.sid, exp: data.exp };
}

export function sessionCookie(value, secure, maxAge) {
  const parts = [
    SESSION_COOKIE + '=' + encodeURIComponent(value),
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=' + String(Math.max(0, maxAge | 0))
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

export function clearSessionCookie(secure) {
  return SESSION_COOKIE + '=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0' + (secure ? '; Secure' : '');
}

export function codeTtlSeconds(env) {
  return envInt(env && env.AUTH_CODE_TTL_SECONDS, CODE_TTL_DEFAULT, 60, 3600);
}

export function startsPerDay(env) {
  return envInt(env && env.AUTH_STARTS_PER_DAY, STARTS_PER_DAY, 1, 100);
}

/* Active means a paid subscription that has not reached the period end.
 * cancel-at-period-end stays active until that timestamp. Trialing does not count. */
export function isEntitled(user, nowMs) {
  if (!user || user.subscriptionStatus !== 'active') return false;
  if (Number.isFinite(user.currentPeriodEnd) && nowMs >= user.currentPeriodEnd) return false;
  return true;
}

export function publicUser(user, nowMs) {
  if (!user) return null;
  return {
    email: typeof user.email === 'string' ? user.email : '',
    entitled: isEntitled(user, nowMs),
    subscriptionStatus: typeof user.subscriptionStatus === 'string' ? user.subscriptionStatus : '',
    currentPeriodEnd: Number.isFinite(user.currentPeriodEnd) ? user.currentPeriodEnd : null,
    cancelAtPeriodEnd: user.cancelAtPeriodEnd === true
  };
}

export async function openUserStore() {
  const blobs = await import('@netlify/blobs');
  return blobs.getStore({ name: USER_STORE, region: 'us-east-2', consistency: 'strong' });
}

async function mutateCount(store, key) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const current = await store.getWithMetadata(key, { type: 'json' });
    const previous = current && current.data && Number.isInteger(current.data.count) ? current.data.count : 0;
    const next = { count: previous + 1 };
    const opts = current && current.etag ? { onlyIfMatch: current.etag } : { onlyIfNew: true };
    const result = await store.setJSON(key, next, opts);
    if (!result || result.modified !== false) return next.count;
  }
  const err = new Error('conflict');
  err.status = 503;
  throw err;
}

export async function sessionFromRequest(request, store, env, nowMs) {
  const secret = sessionSecret(env);
  if (!store || !secret) return null;
  const raw = readCookie(request && request.headers && request.headers.get('cookie'), SESSION_COOKIE);
  const parsed = readSessionCookie(raw, secret, nowMs);
  if (!parsed) return null;
  const row = await store.getWithMetadata('s:' + parsed.sid, { type: 'json' });
  if (!row || !row.data || row.data.exp !== parsed.exp) return null;
  if (!row.data.userId) return null;
  const user = await store.getWithMetadata('u:' + row.data.userId, { type: 'json' });
  if (!user || !user.data || user.data.id !== row.data.userId) return null;
  return { sid: parsed.sid, user: user.data };
}

export function mailText(code, link) {
  return [
    'Your Second Wrench sign-in code is ' + code + '.',
    '',
    'It expires in 10 minutes. You can type the code, or open this link:',
    link,
    '',
    'If you did not ask for this, ignore this email.'
  ].join('\n');
}

export async function sendAuthEmail({ env, fetchImpl, to, code, link }) {
  const provider = String(env && env.EMAIL_PROVIDER || 'resend').trim().toLowerCase() || 'resend';
  const from = String(env && env.EMAIL_FROM || '').trim();
  const subject = 'Your Second Wrench sign-in code';
  const text = mailText(code, link);
  if (!from || !to) return { ok: false, error: 'unconfigured' };
  if (provider === 'postmark') {
    const key = String(env.POSTMARK_SERVER_TOKEN || '').trim();
    if (!key) return { ok: false, error: 'unconfigured' };
    return postJson(fetchImpl, 'https://api.postmarkapp.com/email', {
      'content-type': 'application/json',
      accept: 'application/json',
      'x-postmark-server-token': key
    }, { From: from, To: to, Subject: subject, TextBody: text, MessageStream: 'outbound' });
  }
  if (provider !== 'resend') return { ok: false, error: 'unconfigured' };
  const key = String(env.RESEND_API_KEY || '').trim();
  if (!key) return { ok: false, error: 'unconfigured' };
  return postJson(fetchImpl, 'https://api.resend.com/emails', {
    'content-type': 'application/json',
    authorization: 'Bearer ' + key
  }, { from, to: [to], subject, text });
}

async function postJson(fetchImpl, url, headers, body) {
  let res;
  try {
    res = await fetchImpl(url, { method: 'POST', headers, body: JSON.stringify(body) });
  } catch (err) {
    return { ok: false, error: 'mail' };
  }
  if (!res || !res.ok) return { ok: false, error: 'mail' };
  return { ok: true };
}

export async function beginSignIn({ store, env, email, ipHash, day, nowMs, origin }) {
  const secret = sessionSecret(env);
  const key = emailHash(email, secret);
  const limit = startsPerDay(env);
  const rateKey = 'n:' + ipHash + ':' + day;
  const current = await store.getWithMetadata(rateKey, { type: 'json' });
  const used = current && current.data && Number.isInteger(current.data.count) ? current.data.count : 0;
  if (used >= limit) return { ok: false, status: 429, error: 'limited' };
  const existing = await store.getWithMetadata('c:' + key, { type: 'json' });
  if (existing && existing.data && existing.data.sentAt && nowMs - existing.data.sentAt < SEND_COOLDOWN_MS && existing.data.expiresAt > nowMs) {
    await mutateCount(store, rateKey);
    return { ok: true, skipped: true };
  }
  const code = randomCode();
  const token = randomToken();
  const ttl = codeTtlSeconds(env) * 1000;
  const challenge = {
    email,
    codeHash: codeHash(key, code, secret).toString('hex'),
    tokenHash: tokenHash(token, secret),
    expiresAt: nowMs + ttl,
    attempts: 0,
    sentAt: nowMs
  };
  const tokenRow = { emailHash: key, expiresAt: challenge.expiresAt };
  await store.setJSON('c:' + key, challenge);
  await store.setJSON('t:' + challenge.tokenHash, tokenRow);
  await mutateCount(store, rateKey);
  const link = origin.replace(/\/$/, '') + '/api/auth/verify?token=' + encodeURIComponent(token);
  return { ok: true, code, token, link, emailKey: key };
}

export async function consumeCode({ store, env, email, code, nowMs }) {
  const secret = sessionSecret(env);
  const key = emailHash(normalizeEmail(email), secret);
  const presented = String(code || '').trim();
  const wellFormed = /^\d{6}$/.test(presented);
  const row = await store.getWithMetadata('c:' + key, { type: 'json' });
  const data = row && row.data;
  const hashed = wellFormed ? codeHash(key, presented, secret) : codeHash(key, '000000', secret);
  const stored = data && /^[a-f0-9]{64}$/.test(data.codeHash) ? Buffer.from(data.codeHash, 'hex') : Buffer.alloc(32);
  const match = wellFormed && data && digestsEqual(hashed, stored);
  if (!data || data.expiresAt <= nowMs || data.attempts >= MAX_ATTEMPTS || !match) {
    if (data && data.expiresAt > nowMs && data.attempts < MAX_ATTEMPTS && wellFormed) {
      const next = Object.assign({}, data, { attempts: data.attempts + 1 });
      const opts = row.etag ? { onlyIfMatch: row.etag } : {};
      await store.setJSON('c:' + key, next, opts);
      if (next.attempts >= MAX_ATTEMPTS) {
        await store.delete('c:' + key);
        if (data.tokenHash) await store.delete('t:' + data.tokenHash);
      }
    }
    return { ok: false };
  }
  await store.delete('c:' + key);
  if (data.tokenHash) await store.delete('t:' + data.tokenHash);
  const user = await ensureUser(store, key, data.email || email, nowMs);
  return openSession(store, user, secret, nowMs);
}

export async function consumeToken({ store, env, token, nowMs }) {
  const secret = sessionSecret(env);
  const hashed = tokenHash(String(token || ''), secret);
  const pointer = await store.getWithMetadata('t:' + hashed, { type: 'json' });
  if (!pointer || !pointer.data || pointer.data.expiresAt <= nowMs || !pointer.data.emailHash) {
    if (pointer && pointer.data) await store.delete('t:' + hashed);
    return { ok: false };
  }
  const key = pointer.data.emailHash;
  const row = await store.getWithMetadata('c:' + key, { type: 'json' });
  if (!row || !row.data || row.data.tokenHash !== hashed || row.data.expiresAt <= nowMs) {
    await store.delete('t:' + hashed);
    return { ok: false };
  }
  await store.delete('c:' + key);
  await store.delete('t:' + hashed);
  const user = await ensureUser(store, key, row.data.email, nowMs);
  return openSession(store, user, secret, nowMs);
}

async function ensureUser(store, key, email, nowMs) {
  const existing = await store.getWithMetadata('u:' + key, { type: 'json' });
  if (existing && existing.data && existing.data.id === key) {
    if (email && existing.data.email !== email) {
      const next = Object.assign({}, existing.data, { email });
      if (existing.etag) await store.setJSON('u:' + key, next, { onlyIfMatch: existing.etag });
      return next;
    }
    return existing.data;
  }
  const user = {
    id: key,
    emailHash: key,
    email: email || '',
    createdAt: new Date(nowMs).toISOString(),
    stripeCustomerId: '',
    subscriptionId: '',
    subscriptionStatus: '',
    currentPeriodEnd: null,
    cancelAtPeriodEnd: false
  };
  const result = await store.setJSON('u:' + key, user, { onlyIfNew: true });
  if (result && result.modified === false) {
    const again = await store.getWithMetadata('u:' + key, { type: 'json' });
    if (again && again.data) return again.data;
  }
  return user;
}

async function openSession(store, user, secret, nowMs) {
  const sid = randomSid();
  const exp = Math.floor(nowMs / 1000) + SESSION_SECONDS;
  await store.setJSON('s:' + sid, { userId: user.id, exp, createdAt: new Date(nowMs).toISOString() });
  return { ok: true, user, cookieValue: signSession(sid, exp, secret), maxAge: SESSION_SECONDS };
}

export async function endSession(store, request, env, nowMs) {
  const secret = sessionSecret(env);
  const raw = readCookie(request && request.headers && request.headers.get('cookie'), SESSION_COOKIE);
  const parsed = readSessionCookie(raw, secret, nowMs);
  if (parsed && store) await store.delete('s:' + parsed.sid);
  return { ok: true };
}
