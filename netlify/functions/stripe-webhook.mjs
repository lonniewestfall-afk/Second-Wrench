/* Stripe webhook. Signature is checked before any user record changes.
 * Off unless SW_BILLING_ENABLED is on. Test mode secret only (whsec_).
 * Event bodies are not stored. Card data is not copied onto the user. */
import { flagOn } from './_ask-flags.mjs';
import { openUserStore } from './_ask-auth.mjs';
import { applyStripeEvent, stripeWebhookSecret, verifyStripeSignature } from './_ask-billing.mjs';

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

function eventIdOk(value) {
  return typeof value === 'string' && /^evt_[A-Za-z0-9]{8,80}$/.test(value);
}

export async function handleStripeWebhook(request, deps) {
  const env = Object.assign({}, process.env, deps && deps.env);
  const nowSec = Math.floor(((deps && deps.now) ? deps.now().getTime() : Date.now()) / 1000);
  if (!request || request.method !== 'POST') return json(405, { ok: false, error: 'method' });
  if (!flagOn(env.SW_BILLING_ENABLED)) return json(404, { ok: false, error: 'disabled' });
  const secret = stripeWebhookSecret(env.STRIPE_WEBHOOK_SECRET);
  if (!secret) return json(503, { ok: false, error: 'unconfigured' });
  const raw = await request.text();
  if (raw.length > 200000) return json(413, { ok: false, error: 'too_large' });
  const header = request.headers.get('stripe-signature');
  if (!verifyStripeSignature(raw, header, secret, nowSec)) return json(400, { ok: false, error: 'signature' });
  let event;
  try { event = JSON.parse(raw); }
  catch (err) { return json(400, { ok: false, error: 'invalid_json' }); }
  if (!event || !eventIdOk(event.id) || typeof event.type !== 'string') return json(400, { ok: false, error: 'invalid' });

  let store = deps && deps.store;
  try { if (!store) store = await openUserStore(); }
  catch (err) { return json(503, { ok: false, error: 'unconfigured' }); }

  const seenKey = 'e:' + event.id;
  const seen = await store.getWithMetadata(seenKey, { type: 'json' });
  if (seen && seen.data && seen.data.id === event.id) return json(200, { ok: true, duplicate: true });

  try {
    await applyStripeEvent(store, event);
  } catch (err) {
    return json(500, { ok: false, error: 'retry' });
  }
  await store.setJSON(seenKey, { id: event.id, type: String(event.type).slice(0, 80), at: nowSec }, { onlyIfNew: true });
  return json(200, { ok: true });
}

export default async function handler(request) {
  return handleStripeWebhook(request);
}
