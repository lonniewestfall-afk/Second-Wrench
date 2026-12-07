/* Stripe Billing for the monthly Ask plan. Test mode only.
 * Card numbers stay at Stripe. This module stores customer id, subscription id, and status.
 *
 * Env, all required when SW_BILLING_ENABLED is on:
 *   STRIPE_SECRET_KEY      must start with the test-mode prefix sk_test_
 *   STRIPE_WEBHOOK_SECRET  whsec_...
 *   STRIPE_PRICE_ID        price_... for the $9.99/month price, no trial
 * SW_PRICE_LABEL defaults to $9.99 and must match that Stripe price.
 * Create the Checkout Session and the customer portal on the server.
 * The webhook signature is verified before any entitlement change.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { flagOn } from './_ask-flags.mjs';
import { disclosureText } from './_ask-meter.mjs';

export const STRIPE_API = 'https://api.stripe.com';
export const STRIPE_VERSION = '2024-11-20.acacia';
const TOLERANCE_SECONDS = 300;
const STATUSES = new Set(['active', 'trialing', 'past_due', 'canceled', 'unpaid', 'incomplete', 'incomplete_expired', 'paused']);

export function stripeTestKey(value) {
  const key = String(value || '').trim();
  if (!key.startsWith('sk_test_')) return '';
  if (!/^sk_test_[A-Za-z0-9]+$/.test(key)) return '';
  return key;
}

export function stripePriceId(value) {
  const price = String(value || '').trim();
  if (!/^price_[A-Za-z0-9]+$/.test(price)) return '';
  return price;
}

export function stripeWebhookSecret(value) {
  const secret = String(value || '').trim();
  if (!secret.startsWith('whsec_')) return '';
  if (secret.length < 12 || secret.length > 200) return '';
  return secret;
}

export function billingConfigured(env) {
  if (!flagOn(env && env.SW_BILLING_ENABLED)) return false;
  return !!(stripeTestKey(env.STRIPE_SECRET_KEY) && stripePriceId(env.STRIPE_PRICE_ID));
}

export function stripeRedirect(url, kind) {
  try {
    const parsed = new URL(String(url || ''));
    if (parsed.protocol !== 'https:') return '';
    if (kind === 'checkout' && parsed.hostname === 'checkout.stripe.com') return parsed.toString();
    if (kind === 'portal' && parsed.hostname === 'billing.stripe.com') return parsed.toString();
    return '';
  } catch (err) {
    return '';
  }
}

export function signStripePayload(payload, secret, timestamp) {
  return createHmac('sha256', secret).update(String(timestamp) + '.' + payload).digest('hex');
}

export function verifyStripeSignature(payload, header, secret, nowSec) {
  if (!secret || typeof payload !== 'string') return false;
  const parts = String(header || '').split(',').map(item => item.trim()).filter(Boolean);
  let timestamp = '';
  const sigs = [];
  parts.forEach(part => {
    const eq = part.indexOf('=');
    if (eq === -1) return;
    const name = part.slice(0, eq);
    const value = part.slice(eq + 1);
    if (name === 't' && /^\d+$/.test(value)) timestamp = value;
    if (name === 'v1' && /^[a-f0-9]+$/.test(value)) sigs.push(value);
  });
  if (!timestamp || !sigs.length) return false;
  const age = Math.abs(Number(nowSec) - Number(timestamp));
  if (!Number.isFinite(age) || age > TOLERANCE_SECONDS) return false;
  const expected = signStripePayload(payload, secret, timestamp);
  const want = Buffer.from(expected);
  return sigs.some(sig => {
    const got = Buffer.from(sig);
    if (got.length !== want.length) return false;
    return timingSafeEqual(got, want);
  });
}

function stripeId(value, prefix) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text.startsWith(prefix)) return '';
  if (!/^[A-Za-z0-9_]+$/.test(text) || text.length > 80) return '';
  return text;
}

function periodEndMs(obj) {
  let sec = obj && obj.current_period_end;
  if (!Number.isFinite(sec) && obj && obj.items && Array.isArray(obj.items.data) && obj.items.data[0]) {
    sec = obj.items.data[0].current_period_end;
  }
  if (!Number.isFinite(sec) || sec <= 0) return null;
  if (sec > 100000000000) return Math.round(sec);
  if (sec > 1000000000) return Math.round(sec * 1000);
  return null;
}

function knownStatus(value) {
  const status = String(value || '').slice(0, 32);
  return STATUSES.has(status) ? status : '';
}

async function mutateUser(store, userId, updater) {
  const key = 'u:' + userId;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const current = await store.getWithMetadata(key, { type: 'json' });
    if (!current || !current.data || current.data.id !== userId) return { ok: false, missing: true };
    const next = updater(Object.assign({}, current.data));
    if (!next) return { ok: false, missing: true };
    const result = await store.setJSON(key, next, { onlyIfMatch: current.etag });
    if (!result || result.modified !== false) return { ok: true, user: next };
  }
  const err = new Error('conflict');
  err.status = 503;
  throw err;
}

async function rememberCustomer(store, customerId, userId) {
  if (!customerId || !userId) return;
  const key = 'cus:' + customerId;
  const existing = await store.getWithMetadata(key, { type: 'json' });
  if (existing && existing.data && existing.data.userId && existing.data.userId !== userId) return;
  await store.setJSON(key, { userId });
}

async function userIdFromStripe(store, obj) {
  const meta = obj && obj.metadata && typeof obj.metadata.user_id === 'string' ? obj.metadata.user_id : '';
  if (/^[a-f0-9]{64}$/.test(meta)) return meta;
  const ref = obj && typeof obj.client_reference_id === 'string' ? obj.client_reference_id : '';
  if (/^[a-f0-9]{64}$/.test(ref)) return ref;
  const customer = stripeId(obj && obj.customer, 'cus_');
  if (!customer) return '';
  const row = await store.getWithMetadata('cus:' + customer, { type: 'json' });
  return row && row.data && /^[a-f0-9]{64}$/.test(row.data.userId) ? row.data.userId : '';
}

export async function applyStripeEvent(store, event) {
  const obj = event && event.data && event.data.object;
  if (!obj || typeof obj !== 'object') return { ok: true, ignored: true };
  if (event.type === 'checkout.session.completed') {
    if (obj.mode !== 'subscription' || obj.payment_status !== 'paid') return { ok: true, ignored: true };
    const userId = await userIdFromStripe(store, obj);
    if (!userId) return { ok: true, ignored: true };
    const customer = stripeId(obj.customer, 'cus_');
    const subscription = stripeId(obj.subscription, 'sub_');
    await rememberCustomer(store, customer, userId);
    return mutateUser(store, userId, user => {
      if (customer) user.stripeCustomerId = customer;
      if (subscription) user.subscriptionId = subscription;
      const current = knownStatus(user.subscriptionStatus);
      if (!current || current === 'incomplete' || current === 'incomplete_expired') user.subscriptionStatus = 'active';
      return user;
    });
  }
  if (event.type === 'customer.subscription.created' || event.type === 'customer.subscription.updated' || event.type === 'customer.subscription.deleted') {
    const userId = await userIdFromStripe(store, obj);
    if (!userId) return { ok: true, ignored: true };
    const customer = stripeId(obj.customer, 'cus_');
    const subscription = stripeId(obj.id, 'sub_');
    await rememberCustomer(store, customer, userId);
    const deleted = event.type === 'customer.subscription.deleted';
    return mutateUser(store, userId, user => {
      if (customer) user.stripeCustomerId = customer;
      if (subscription) user.subscriptionId = subscription;
      user.subscriptionStatus = deleted ? 'canceled' : knownStatus(obj.status);
      user.cancelAtPeriodEnd = obj.cancel_at_period_end === true;
      const end = periodEndMs(obj);
      if (end) user.currentPeriodEnd = end;
      if (deleted) user.cancelAtPeriodEnd = false;
      return user;
    });
  }
  return { ok: true, ignored: true };
}

export async function stripeForm(fetchImpl, key, path, params) {
  const body = new URLSearchParams();
  Object.keys(params).forEach(name => {
    if (params[name] == null || params[name] === '') return;
    body.append(name, String(params[name]));
  });
  let res;
  try {
    res = await fetchImpl(STRIPE_API + path, {
      method: 'POST',
      headers: {
        authorization: 'Bearer ' + key,
        'content-type': 'application/x-www-form-urlencoded',
        'stripe-version': STRIPE_VERSION
      },
      body: body.toString()
    });
  } catch (err) {
    return { ok: false, status: 0 };
  }
  let data = null;
  try { data = await res.json(); } catch (err) { data = null; }
  if (!res || !res.ok || !data) return { ok: false, status: res && res.status || 0 };
  return { ok: true, data };
}

export function checkoutParams({ price, user, origin, disclosure }) {
  const params = {
    mode: 'subscription',
    'line_items[0][price]': price,
    'line_items[0][quantity]': '1',
    success_url: origin + '/?billing=return',
    cancel_url: origin + '/?billing=return',
    client_reference_id: user.id,
    'metadata[user_id]': user.id,
    'subscription_data[metadata][user_id]': user.id,
    'custom_text[submit][message]': String(disclosure || '').slice(0, 1200),
    payment_method_collection: 'always'
  };
  const customer = stripeId(user.stripeCustomerId, 'cus_');
  if (customer) params.customer = customer;
  else if (user.email) params.customer_email = user.email;
  return params;
}

export function portalParams(user, origin) {
  const params = {
    customer: stripeId(user.stripeCustomerId, 'cus_'),
    return_url: origin + '/'
  };
  const subscription = stripeId(user.subscriptionId, 'sub_');
  if (subscription) {
    params['flow_data[type]'] = 'subscription_cancel';
    params['flow_data[subscription_cancel][subscription]'] = subscription;
    params['flow_data[after_completion][type]'] = 'redirect';
    params['flow_data[after_completion][redirect][return_url]'] = origin + '/';
  }
  return params;
}

export function checkoutDisclosure(env) {
  return disclosureText(env);
}
