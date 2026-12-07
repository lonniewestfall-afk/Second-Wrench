/* /api/billing — Stripe Checkout and the customer portal.
 * Off unless SW_BILLING_ENABLED is on. Test keys only.
 * The browser never talks to Stripe. It receives a Checkout or portal URL. */
import { chatMode, flagOn, readPreviewToken, requestAllowed, tokenMatches } from './_ask-flags.mjs';
import { isEntitled, openUserStore, sessionFromRequest } from './_ask-auth.mjs';
import {
  billingConfigured,
  checkoutDisclosure,
  checkoutParams,
  portalParams,
  stripeForm,
  stripePriceId,
  stripeRedirect,
  stripeTestKey
} from './_ask-billing.mjs';

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff'
    }
  });
}

function sameOrigin(request) {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  try { return new URL(origin).host === new URL(request.url).host; }
  catch (err) { return false; }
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

function originOf(request) {
  try { return new URL(request.url).origin; }
  catch (err) { return 'https://secondwrench.co'; }
}

export async function handleBilling(request, deps) {
  const env = Object.assign({}, process.env, deps && deps.env);
  const fetchImpl = (deps && deps.fetch) || globalThis.fetch;
  const nowMs = (deps && deps.now) ? deps.now().getTime() : Date.now();
  if (!request || request.method !== 'POST') return json(405, { ok: false, error: 'method' });
  if (!flagOn(env.SW_BILLING_ENABLED)) return json(404, { ok: false, error: 'disabled' });
  if (!sameOrigin(request)) return json(403, { ok: false, error: 'origin' });
  if (!previewOk(request, env)) return json(404, { ok: false, error: 'disabled' });
  if (!flagOn(env.SW_AUTH_ENABLED)) return json(503, { ok: false, error: 'unconfigured', message: 'Sign-in is not configured. The guided check is at /#/.' });
  const key = stripeTestKey(env.STRIPE_SECRET_KEY);
  const price = stripePriceId(env.STRIPE_PRICE_ID);
  if (!billingConfigured(env) || !key || !price) {
    return json(503, { ok: false, error: 'unconfigured', message: 'Billing is not configured. The guided check is at /#/.' });
  }
  let store = deps && deps.store;
  try { if (!store) store = await openUserStore(); }
  catch (err) { return json(503, { ok: false, error: 'unconfigured', message: 'Billing is not configured. The guided check is at /#/.' }); }
  const session = await sessionFromRequest(request, store, env, nowMs);
  if (!session) return json(401, { ok: false, error: 'auth', message: 'Sign in with the email code first. The guided check is at /#/.' });

  const route = routeOf(request);
  const origin = originOf(request);
  if (route === 'portal') return portalResponse(fetchImpl, key, session.user, origin);
  if (route === 'checkout') {
    if (isEntitled(session.user, nowMs) && session.user.stripeCustomerId) {
      return portalResponse(fetchImpl, key, session.user, origin, true);
    }
    return checkoutResponse(fetchImpl, key, price, session.user, origin, env);
  }
  return json(405, { ok: false, error: 'method' });
}

async function checkoutResponse(fetchImpl, key, price, user, origin, env) {
  const created = await stripeForm(fetchImpl, key, '/v1/checkout/sessions', checkoutParams({
    price,
    user,
    origin,
    disclosure: checkoutDisclosure(env)
  }));
  const url = created.ok ? stripeRedirect(created.data && created.data.url, 'checkout') : '';
  if (!url) return json(502, { ok: false, error: 'billing', message: 'Checkout could not be started. The guided check is at /#/.' });
  return json(200, { ok: true, url });
}

async function portalResponse(fetchImpl, key, user, origin, already) {
  if (!user.stripeCustomerId) {
    return json(400, { ok: false, error: 'none', message: 'There is no billing account yet. The guided check is at /#/.' });
  }
  const created = await stripeForm(fetchImpl, key, '/v1/billing_portal/sessions', portalParams(user, origin));
  const url = created.ok ? stripeRedirect(created.data && created.data.url, 'portal') : '';
  if (!url) return json(502, { ok: false, error: 'billing', message: 'Billing could not be opened. The guided check is at /#/.' });
  return json(200, { ok: true, url, already: already === true });
}

export default async function handler(request) {
  return handleBilling(request);
}
