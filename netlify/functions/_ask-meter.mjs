/* Per-user answer ledger for Ask Second Wrench.
 * Runs only when SW_METERING_ENABLED is on. Otherwise the caller skips this module.
 * sw-usage holds totals and per-request token rows. It does not hold chat text.
 * A request reserves one answer and a worst-case cost, then settles to the
 * provider's usage. Hard stops, off-topic refusals, and provider errors never
 * reserve. A model reply that is replaced by a refusal is not counted as an answer.
 *
 * Prices are Anthropic list prices in micro-dollars per million tokens
 * (1 dollar = 1,000,000 micros). Opus 5.5 is $4 / $20 / $0.20 cache read.
 * Cache writes use the 5-minute rate, 1.25 times input.
 * A missing input or output count is not treated as a free call.
 *
 * Optional env (defaults match the $9.99 plan):
 *   AI_MONTHLY_ALLOWANCE          150 included answers
 *   AI_MONTHLY_HARD_CAP           400 fair-use ceiling
 *   AI_USER_DAILY_CAP             40 answers per user per day
 *   AI_GLOBAL_MONTHLY_CAP_CENTS   5000 ($50) across all users
 *   AI_GLOBAL_DAILY_CAP_CENTS     1500 ($15) across all users
 *   AI_SPEND_KILL                 true pauses model calls
 *   SW_PRICE_LABEL                $9.99, shown in the renewal disclosure
 */
import { randomBytes } from 'node:crypto';
import { envInt, flagOn } from './_ask-flags.mjs';
import { isEntitled, sessionFromRequest } from './_ask-auth.mjs';
import { usageRecord } from './_ask-provider.mjs';

export const USAGE_STORE = 'sw-usage';
const HOLD_MS = 120000;
const MICROS = 1000000n;

const MODEL_PRICES = {
  'claude-opus-5-5': { input: 4000000n, output: 20000000n, cacheRead: 200000n, cacheWrite: 5000000n },
  'claude-sonnet-5-5': { input: 2000000n, output: 10000000n, cacheRead: 100000n, cacheWrite: 2500000n },
  'claude-haiku-5-5': { input: 100000n, output: 500000n, cacheRead: 10000n, cacheWrite: 125000n }
};
const OPUS = MODEL_PRICES['claude-opus-5-5'];

export function pricesFor(model) {
  return MODEL_PRICES[String(model || '')] || OPUS;
}

function tokenInt(value) {
  if (value == null) return null;
  if (!Number.isInteger(value) || value < 0) return null;
  return value;
}

export function costMicros(usage, model) {
  const record = usage && usage.input_tokens !== undefined ? usage : usageRecord(usage, model);
  const input = tokenInt(record.input_tokens);
  const output = tokenInt(record.output_tokens);
  if (input == null || output == null) return { micros: null, complete: false, usage: record };
  const prices = pricesFor(record.model || model);
  const cacheRead = tokenInt(record.cache_read_input_tokens) || 0;
  const cacheWrite = tokenInt(record.cache_creation_input_tokens) || 0;
  const micros = (BigInt(input) * prices.input
    + BigInt(output) * prices.output
    + BigInt(cacheRead) * prices.cacheRead
    + BigInt(cacheWrite) * prices.cacheWrite) / MICROS;
  return { micros: Number(micros), complete: true, usage: record };
}

export function estimateInputTokens(messages) {
  let chars = 0;
  let images = 0;
  (messages || []).forEach(message => {
    if (!message) return;
    if (typeof message.content === 'string') chars += message.content.length;
    if (Array.isArray(message.images)) images += message.images.length;
  });
  return Math.max(1, Math.ceil(chars / 4) + images * 1600);
}

export function reserveMicros(inputTokens, outputTokens, model) {
  const cost = costMicros({
    model: model || 'claude-opus-5-5',
    input_tokens: Math.max(1, inputTokens | 0),
    output_tokens: Math.max(1, outputTokens | 0),
    cache_read_input_tokens: 0,
    cache_creation_input_tokens: 0
  }, model);
  return cost.micros || 0;
}

export function limitsFromEnv(env) {
  return {
    allowance: envInt(env && env.AI_MONTHLY_ALLOWANCE, 150, 1, 100000),
    hardCap: envInt(env && env.AI_MONTHLY_HARD_CAP, 400, 1, 100000),
    dailyCap: envInt(env && env.AI_USER_DAILY_CAP, 40, 1, 10000),
    globalMonthCents: envInt(env && env.AI_GLOBAL_MONTHLY_CAP_CENTS, 5000, 1, 100000000),
    globalDayCents: envInt(env && env.AI_GLOBAL_DAILY_CAP_CENTS, 1500, 1, 100000000)
  };
}

export function priceLabel(env) {
  const raw = String(env && env.SW_PRICE_LABEL || '$9.99').trim();
  if (!/^\$\d{1,4}(\.\d{2})?$/.test(raw)) return '$9.99';
  return raw;
}

export function disclosureText(env) {
  const limits = limitsFromEnv(env);
  const price = priceLabel(env);
  return 'One month of Ask Second Wrench is ' + price + '. '
    + 'It renews each month until you cancel. '
    + 'Cancel in Manage billing before the next renewal and the next month is not charged. '
    + 'The month already paid for stays available until it ends. '
    + 'The plan includes ' + limits.allowance + ' answers in that month. '
    + 'At that point, new answers stop. The guided check at /#/ remains available. '
    + 'There is a monthly limit of ' + limits.hardCap + ' answers. '
    + 'Passing the included answers does not add extra charges. '
    + 'Card details are entered on Stripe and are not stored here. '
    + 'This is general information. It can be wrong. It is not a licensed technician, not a diagnosis, and not emergency help.';
}

function nonNeg(value) {
  if (!Number.isInteger(value) || value < 0) return 0;
  return value;
}

function blankLedger() {
  return { answers: 0, spentMicros: 0, holds: {} };
}

export function normalizeLedger(raw, nowMs, keepId) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const holds = {};
  const bag = src.holds && typeof src.holds === 'object' ? src.holds : {};
  const cutoff = nowMs - HOLD_MS;
  Object.keys(bag).forEach(id => {
    const hold = bag[id];
    if (!hold || typeof hold !== 'object') return;
    const at = nonNeg(hold.at);
    if (id !== keepId && (!at || at < cutoff)) return;
    holds[id] = { answers: hold.answers === 1 ? 1 : 0, micros: nonNeg(hold.micros), at };
  });
  return { answers: nonNeg(src.answers), spentMicros: nonNeg(src.spentMicros), holds };
}

export function holdTotals(ledger) {
  let answers = 0;
  let micros = 0;
  const holds = ledger && ledger.holds || {};
  Object.keys(holds).forEach(id => {
    answers += holds[id].answers || 0;
    micros += holds[id].micros || 0;
  });
  return { answers, micros };
}

export function usedAnswers(ledger) {
  return (ledger ? ledger.answers : 0) + holdTotals(ledger).answers;
}

export function answersLeft(ledger, limits) {
  const ceiling = Math.min(limits.allowance, limits.hardCap);
  return Math.max(0, ceiling - usedAnswers(ledger));
}

export function blockReason(ledger, limits, kind) {
  if (kind === 'answers') {
    const used = usedAnswers(ledger);
    if (used >= limits.hardCap) return 'cap';
    if (used >= limits.allowance) return 'allowance';
    return '';
  }
  if (kind === 'daily') {
    if (usedAnswers(ledger) >= limits.dailyCap) return 'daily';
    return '';
  }
  return '';
}

export function monthKey(date) {
  return date.toISOString().slice(0, 7);
}

export function makeHoldId(nowMs) {
  return nowMs.toString(36) + '-' + randomBytes(6).toString('hex');
}

async function mutate(store, key, updater) {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const current = await store.getWithMetadata(key, { type: 'json' });
    const decision = updater(current && current.data, current && current.etag);
    if (!decision || decision.skip) return { ok: true, skipped: true };
    if (decision.deny) return { ok: false, reason: decision.deny, ledger: decision.ledger || null };
    const opts = current && current.etag ? { onlyIfMatch: current.etag } : { onlyIfNew: true };
    const result = await store.setJSON(key, decision.data, opts);
    if (!result || result.modified !== false) return { ok: true, data: decision.data };
  }
  const err = new Error('conflict');
  err.status = 503;
  throw err;
}

function ledgerKeys(userId, month, day) {
  return [
    { key: 'g:' + month, kind: 'spend', cap: 'globalMonthCents' },
    { key: 'g:' + day, kind: 'spend', cap: 'globalDayCents' },
    { key: 'u:' + userId + ':' + month, kind: 'answers' },
    { key: 'd:' + userId + ':' + day, kind: 'daily' }
  ];
}

export async function reserveAll(store, spec) {
  const placed = [];
  const keys = ledgerKeys(spec.userId, spec.month, spec.day);
  for (let index = 0; index < keys.length; index += 1) {
    const item = keys[index];
    const wrote = await mutate(store, item.key, raw => {
      const ledger = normalizeLedger(raw, spec.now, spec.holdId);
      if (item.kind === 'spend') {
        const cap = spec.limits[item.cap] * 10000;
        const projected = ledger.spentMicros + holdTotals(ledger).micros + spec.micros;
        if (projected > cap) return { deny: 'spend', ledger };
      } else {
        const reason = blockReason(ledger, spec.limits, item.kind);
        if (reason) return { deny: reason, ledger };
      }
      if (!ledger.holds[spec.holdId]) {
        ledger.holds[spec.holdId] = {
          answers: item.kind === 'spend' ? 0 : 1,
          micros: spec.micros,
          at: spec.now
        };
      }
      return { data: ledger };
    });
    if (!wrote.ok) {
      await releaseAll(store, Object.assign({}, spec, { keys: placed }));
      return { ok: false, reason: wrote.reason, ledger: wrote.ledger };
    }
    placed.push(item.key);
  }
  return { ok: true };
}

export async function releaseAll(store, spec) {
  const keys = spec.keys || ledgerKeys(spec.userId, spec.month, spec.day).map(item => item.key);
  for (let index = 0; index < keys.length; index += 1) {
    await mutate(store, keys[index], raw => {
      if (!raw) return { skip: true };
      const ledger = normalizeLedger(raw, spec.now, spec.holdId);
      if (ledger.holds[spec.holdId]) delete ledger.holds[spec.holdId];
      return { data: ledger };
    });
  }
}

export async function settleAll(store, spec, outcome) {
  const keys = ledgerKeys(spec.userId, spec.month, spec.day);
  let charged = 0;
  for (let index = 0; index < keys.length; index += 1) {
    const item = keys[index];
    const wrote = await mutate(store, item.key, raw => {
      if (!raw) return { skip: true };
      const ledger = normalizeLedger(raw, spec.now, spec.holdId);
      const hold = ledger.holds[spec.holdId];
      if (!hold) return { data: ledger };
      delete ledger.holds[spec.holdId];
      if (outcome.counted && item.kind !== 'spend') ledger.answers += 1;
      ledger.spentMicros += outcome.micros;
      return { data: ledger };
    });
    if (wrote.ok && wrote.data) charged = wrote.data.spentMicros;
  }
  const row = {
    model: String(outcome.model || '').slice(0, 80),
    action: String(outcome.action || '').slice(0, 40),
    counted: outcome.counted === true,
    input_tokens: outcome.usage ? outcome.usage.input_tokens : null,
    output_tokens: outcome.usage ? outcome.usage.output_tokens : null,
    cache_read_input_tokens: outcome.usage ? outcome.usage.cache_read_input_tokens : null,
    cache_creation_input_tokens: outcome.usage ? outcome.usage.cache_creation_input_tokens : null,
    costMicros: outcome.micros,
    at: spec.now
  };
  await store.setJSON('r:' + spec.userId + ':' + spec.holdId, row, { onlyIfNew: true });
  return { costMicros: outcome.micros, counted: row.counted, spentMicros: charged };
}

export function settledMicros(usage, reserved, model) {
  const cost = costMicros(usage, model);
  if (!cost.complete) return { micros: reserved, usage: cost.usage, complete: false };
  return { micros: cost.micros, usage: cost.usage, complete: true };
}

function meterMessage(reason, limits) {
  if (reason === 'cap') return 'You have reached this month\'s answer limit. The guided check is at /#/.';
  if (reason === 'allowance') return 'You have used the ' + limits.allowance + ' answers included this month. The guided check is at /#/.';
  if (reason === 'daily') return 'You have reached today\'s answer limit. The guided check is at /#/.';
  if (reason === 'spend' || reason === 'paused') return 'Ask Second Wrench is paused for now. The guided check is at /#/.';
  if (reason === 'subscribe') return 'This month of Ask Second Wrench needs a subscription. The guided check is at /#/.';
  return 'Sign in with the email code to continue. The guided check is at /#/.';
}

function meterStatus(reason) {
  if (reason === 'auth') return 401;
  if (reason === 'spend' || reason === 'paused') return 503;
  return 402;
}

export async function readMonthLedger(store, userId, month, nowMs) {
  if (!store) return blankLedger();
  const row = await store.getWithMetadata('u:' + userId + ':' + month, { type: 'json' });
  return normalizeLedger(row && row.data, nowMs);
}

export async function openUsageStore() {
  const blobs = await import('@netlify/blobs');
  return blobs.getStore({ name: USAGE_STORE, region: 'us-east-2', consistency: 'strong' });
}

export async function beginMeter(opts) {
  const env = opts.env || {};
  if (!flagOn(env.SW_METERING_ENABLED)) return { ok: true, metering: false };
  if (flagOn(env.AI_SPEND_KILL)) {
    return { ok: false, metering: true, status: 503, error: 'paused', message: meterMessage('paused') };
  }
  const nowMs = opts.now;
  const session = await sessionFromRequest(opts.request, opts.userStore, env, nowMs);
  if (!session) {
    return { ok: false, metering: true, status: 401, error: 'auth', message: meterMessage('auth') };
  }
  if (!isEntitled(session.user, nowMs)) {
    return { ok: false, metering: true, status: 402, error: 'subscribe', message: meterMessage('subscribe'), answersLeft: 0 };
  }
  const limits = limitsFromEnv(env);
  const when = new Date(nowMs);
  const month = monthKey(when);
  const day = when.toISOString().slice(0, 10);
  const micros = reserveMicros(estimateInputTokens(opts.messages), opts.maxTokens, opts.model);
  const holdId = makeHoldId(nowMs);
  const spec = {
    userId: session.user.id,
    month,
    day,
    holdId,
    micros,
    limits,
    now: nowMs
  };
  const reserved = await reserveAll(opts.usageStore, spec);
  if (!reserved.ok) {
    const reason = reserved.reason || 'allowance';
    const denied = {
      ok: false,
      metering: true,
      status: meterStatus(reason),
      error: reason,
      message: meterMessage(reason, limits)
    };
    if (reason === 'allowance' || reason === 'cap' || reason === 'daily') {
      denied.answersLeft = reserved.ledger ? answersLeft(reserved.ledger, limits) : 0;
    }
    return denied;
  }
  return {
    ok: true,
    metering: true,
    userId: session.user.id,
    month,
    day,
    holdId,
    micros,
    limits,
    now: nowMs,
    usageStore: opts.usageStore,
    model: opts.model
  };
}

export async function abortMeter(meter) {
  if (!meter || !meter.metering || !meter.holdId || !meter.usageStore) return;
  await releaseAll(meter.usageStore, meter);
}

export async function finishMeter(meter, outcome) {
  if (!meter || !meter.metering || !meter.holdId || !meter.usageStore) return null;
  const settled = settledMicros(outcome.usage, meter.micros, outcome.model || meter.model);
  return settleAll(meter.usageStore, meter, {
    micros: settled.micros,
    counted: outcome.counted === true,
    action: outcome.action || (outcome.counted ? 'answer' : 'refuse'),
    model: outcome.model || meter.model,
    usage: settled.usage
  });
}
