/* /api/auth — email code and magic link. Off unless SW_AUTH_ENABLED is on.
 * The preview gate still applies: a signed-in session does not open public chat.
 * Chat text is not accepted here. Passwords are not accepted. */
import { chatMode, flagOn, readPreviewToken, requestAllowed, tokenMatches } from './_ask-flags.mjs';
import { clientIp, dayStamp, hashIp } from './_ask-limits.mjs';
import { answersLeft, disclosureText, limitsFromEnv, monthKey, priceLabel, readMonthLedger } from './_ask-meter.mjs';
import {
  authConfigured,
  beginSignIn,
  clearSessionCookie,
  codeTtlSeconds,
  consumeCode,
  consumeToken,
  endSession,
  normalizeEmail,
  openUserStore,
  publicUser,
  sendAuthEmail,
  sessionCookie,
  sessionFromRequest,
  tokenHash
} from './_ask-auth.mjs';

function json(status, body, extra) {
  const headers = new Headers({
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff'
  });
  (extra || []).forEach(pair => headers.append(pair[0], pair[1]));
  return new Response(JSON.stringify(body), { status, headers });
}

function redirect(location, extra) {
  const headers = new Headers({
    location,
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff'
  });
  (extra || []).forEach(pair => headers.append(pair[0], pair[1]));
  return new Response(null, { status: 303, headers });
}

function sameOrigin(request) {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  try { return new URL(origin).host === new URL(request.url).host; }
  catch (err) { return false; }
}

function secureRequest(request) {
  try { if (new URL(request.url).protocol === 'https:') return true; }
  catch (err) { /* ignore */ }
  return request.headers.get('x-forwarded-proto') === 'https';
}

function routeOf(request) {
  try {
    const path = new URL(request.url).pathname.replace(/\/+$/, '');
    const mark = path.lastIndexOf('/');
    return mark === -1 ? path : path.slice(mark + 1);
  } catch (err) {
    return '';
  }
}

function previewOk(request, env) {
  const mode = chatMode(env.AI_CHAT_ENABLED);
  const presented = readPreviewToken(request);
  return requestAllowed(mode, tokenMatches(presented, env.PREVIEW_TOKENS));
}

async function stores(deps) {
  if (deps && deps.store) return deps.store;
  return openUserStore();
}

export async function handleAuth(request, deps) {
  const env = Object.assign({}, process.env, deps && deps.env);
  const fetchImpl = (deps && deps.fetch) || globalThis.fetch;
  const now = (deps && deps.now) ? deps.now() : new Date();
  const nowMs = now.getTime();
  if (!request || !request.method) return json(405, { ok: false, error: 'method' });
  if (!flagOn(env.SW_AUTH_ENABLED)) return json(404, { ok: false, error: 'disabled' });
  if (!previewOk(request, env)) return json(404, { ok: false, error: 'disabled' });
  if (!authConfigured(env)) return json(503, { ok: false, error: 'unconfigured', message: 'Sign-in is not configured. The guided check is at /#/.' });

  let store;
  try { store = await stores(deps); }
  catch (err) { return json(503, { ok: false, error: 'unconfigured', message: 'Sign-in is not configured. The guided check is at /#/.' }); }

  const route = routeOf(request);
  const secure = secureRequest(request);
  if (route === 'session' && request.method === 'GET') return sessionResponse(request, store, env, nowMs, deps);
  if (route === 'signout' && request.method === 'POST') {
    if (!sameOrigin(request)) return json(403, { ok: false, error: 'origin' });
    await endSession(store, request, env, nowMs);
    return json(200, { ok: true, signedIn: false }, [['set-cookie', clearSessionCookie(secure)]]);
  }
  if (route === 'start' && request.method === 'POST') {
    if (!sameOrigin(request)) return json(403, { ok: false, error: 'origin' });
    return startResponse(request, store, env, fetchImpl, now, nowMs);
  }
  if (route === 'verify' && request.method === 'POST') {
    if (!sameOrigin(request)) return json(403, { ok: false, error: 'origin' });
    return verifyCode(request, store, env, nowMs, secure);
  }
  if (route === 'verify' && request.method === 'GET') return verifyLink(request, store, env, nowMs, secure);
  return json(405, { ok: false, error: 'method' });
}

async function readJson(request) {
  const text = await request.text();
  if (text.length > 4000) return { error: 'too_large' };
  try { return { body: JSON.parse(text) }; }
  catch (err) { return { error: 'invalid_json' }; }
}

async function startResponse(request, store, env, fetchImpl, now, nowMs) {
  const parsed = await readJson(request);
  if (parsed.error) return json(400, { ok: false, error: parsed.error, message: 'Enter an email address.' });
  const email = normalizeEmail(parsed.body && parsed.body.email);
  if (!email) return json(400, { ok: false, error: 'email', message: 'Enter an email address.' });
  const day = dayStamp(now);
  const ipHash = hashIp(clientIp(request), env.AUTH_SESSION_SECRET, day);
  let origin = 'https://secondwrench.co';
  try { origin = new URL(request.url).origin; } catch (err) { /* keep the public origin */ }
  let pending;
  try {
    pending = await beginSignIn({ store, env, email, ipHash, day, nowMs, origin });
  } catch (err) {
    return json(503, { ok: false, error: 'unconfigured', message: 'Sign-in is not available right now. The guided check is at /#/.' });
  }
  if (!pending.ok && pending.status === 429) {
    return json(429, { ok: false, error: 'limited', message: 'Too many sign-in emails from this network today. Try again tomorrow.' });
  }
  if (!pending.ok) return json(503, { ok: false, error: 'unconfigured', message: 'Sign-in is not available right now. The guided check is at /#/.' });
  const message = 'If that inbox can receive mail, a sign-in code is on the way.';
  if (pending.skipped) return json(200, { ok: true, message });
  const sent = await sendAuthEmail({ env, fetchImpl, to: email, code: pending.code, link: pending.link });
  if (!sent.ok) {
    try {
      await store.delete('c:' + pending.emailKey);
      await store.delete('t:' + tokenHash(pending.token, env.AUTH_SESSION_SECRET));
    } catch (err) { /* the code expires on its own */ }
    return json(503, { ok: false, error: 'mail', message: 'The email could not be sent. Try again in a few minutes.' });
  }
  return json(200, { ok: true, message, ttl: codeTtlSeconds(env) });
}

async function verifyCode(request, store, env, nowMs, secure) {
  const parsed = await readJson(request);
  if (parsed.error) return json(400, { ok: false, error: 'code', message: 'That code is wrong or expired.' });
  const email = parsed.body && parsed.body.email;
  const code = parsed.body && parsed.body.code;
  const result = await consumeCode({ store, env, email, code, nowMs });
  if (!result.ok) return json(400, { ok: false, error: 'code', message: 'That code is wrong or expired.' });
  return json(200, { ok: true, signedIn: true }, [['set-cookie', sessionCookie(result.cookieValue, secure, result.maxAge)]]);
}

async function verifyLink(request, store, env, nowMs, secure) {
  let token = '';
  try { token = new URL(request.url).searchParams.get('token') || ''; }
  catch (err) { token = ''; }
  const result = await consumeToken({ store, env, token, nowMs });
  if (!result.ok) return redirect('/?signed-in=0');
  return redirect('/?signed-in=1', [['set-cookie', sessionCookie(result.cookieValue, secure, result.maxAge)]]);
}

async function sessionResponse(request, store, env, nowMs, deps) {
  const billingEnabled = flagOn(env.SW_BILLING_ENABLED);
  const base = {
    ok: true,
    authEnabled: true,
    metering: flagOn(env.SW_METERING_ENABLED),
    billingEnabled,
    priceLabel: priceLabel(env),
    allowance: limitsFromEnv(env).allowance,
    hardCap: limitsFromEnv(env).hardCap,
    disclosure: billingEnabled ? disclosureText(env) : ''
  };
  const session = await sessionFromRequest(request, store, env, nowMs);
  if (!session) return json(200, Object.assign({ signedIn: false }, base));
  const view = publicUser(session.user, nowMs);
  let answersUsed = 0;
  let left = 0;
  if (flagOn(env.SW_METERING_ENABLED) && view.entitled) {
    try {
      const usage = (deps && deps.usageStore) || await (await import('./_ask-meter.mjs')).openUsageStore();
      const ledger = await readMonthLedger(usage, session.user.id, monthKey(new Date(nowMs)), nowMs);
      answersUsed = ledger.answers;
      left = answersLeft(ledger, limitsFromEnv(env));
    } catch (err) {
      answersUsed = 0;
      left = 0;
    }
  }
  return json(200, Object.assign({}, base, {
    signedIn: true,
    email: view.email,
    entitled: view.entitled,
    answersUsed,
    answersLeft: left,
    currentPeriodEnd: view.currentPeriodEnd,
    cancelAtPeriodEnd: view.cancelAtPeriodEnd
  }));
}

export default async function handler(request) {
  return handleAuth(request);
}
