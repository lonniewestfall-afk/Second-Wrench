/* Sign-in, usage ledger, allowance, and Stripe webhook. No network. */
'use strict';
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

let failed = 0;
function assert(cond, msg) {
  if (!cond) {
    failed += 1;
    console.error('FAIL', msg);
  }
}

const configText = read('assets/config.js');
const chatText = read('assets/ask-chat.js');
const headers = read('_headers');
const toml = read('netlify.toml');
const providerSrc = read('netlify/functions/_ask-provider.mjs');
const authSrc = read('netlify/functions/_ask-auth.mjs') + read('netlify/functions/auth.mjs');
const billSrc = read('netlify/functions/_ask-billing.mjs') + read('netlify/functions/billing.mjs') + read('netlify/functions/stripe-webhook.mjs');

assert(/aiChatEnabled:\s*false/.test(configText) && !/aiChatEnabled:\s*true/.test(configText), 'aiChatEnabled stays false');
assert(!/SW_AUTH_ENABLED\s*[:=]\s*['"]?true/.test(configText), 'auth is not turned on in the public config');
assert(headers.includes("connect-src 'self'") && !/js\.stripe\.com|api\.stripe\.com|api\.resend\.com/.test(headers), 'third parties stay off the browser CSP');
assert(toml.includes('from = "/api/auth/*"') && toml.includes('from = "/api/billing/*"') && toml.includes('from = "/api/stripe/webhook"'), 'auth, billing, and webhook routes');
assert(!/sk_live_|whsec_[A-Za-z0-9]{20,}|re_[A-Za-z0-9]{20,}/.test(authSrc + billSrc), 'no live keys in source');
assert(!/\b(safe|safely|safer|safest|unsafe)\b/i.test(chatText), 'chat UI copy avoids safe as an adjective');
assert(!/sessionStorage|FormData|FileReader/.test(chatText), 'chat does not store a session or attach original files');
assert(!read('index.html').includes('Powered by Claude') && !/ai chat/i.test(read('index.html')), 'public homepage does not mention the chat credit');
const anthropicSrc = providerSrc.slice(providerSrc.indexOf('export async function anthropicComplete'), providerSrc.indexOf('const ADAPTERS'));
assert(!anthropicSrc.includes('temperature'), 'Opus adapter source sends no temperature');

function post(url, body, headers) {
  return new Request(url, {
    method: 'POST',
    headers: Object.assign({ 'content-type': 'application/json' }, headers || {}),
    body: body == null ? '{}' : (typeof body === 'string' ? body : JSON.stringify(body))
  });
}

async function main() {
  const hits = await import('../netlify/functions/hit.mjs');
  const flags = await import('../netlify/functions/_ask-flags.mjs');
  const auth = await import('../netlify/functions/_ask-auth.mjs');
  const authHttp = await import('../netlify/functions/auth.mjs');
  const meter = await import('../netlify/functions/_ask-meter.mjs');
  const billing = await import('../netlify/functions/_ask-billing.mjs');
  const billingHttp = await import('../netlify/functions/billing.mjs');
  const webhook = await import('../netlify/functions/stripe-webhook.mjs');
  const ask = await import('../netlify/functions/ask.mjs');
  const { JSDOM } = require('jsdom');
  const chat = require('../assets/ask-chat.js');

  assert(flags.flagOn(undefined) === false && flags.flagOn('false') === false && flags.flagOn('') === false, 'new flags default off');
  assert(flags.flagOn('on') === true && flags.flagOn('1') === true && flags.flagOn('true') === true, 'explicit on values enable a flag');

  const secret = 'test-session-secret-0123456789abcdef';
  const previewEnv = {
    SW_AUTH_ENABLED: 'true',
    AUTH_SESSION_SECRET: secret,
    EMAIL_PROVIDER: 'resend',
    RESEND_API_KEY: 're_test_key',
    EMAIL_FROM: 'Second Wrench <signin@secondwrench.co>',
    PREVIEW_TOKENS: 'invite-one',
    AUTH_STARTS_PER_DAY: '4'
  };
  const index = JSON.parse(read('netlify/functions/_ask-index.json'));

  let mailCalls = [];
  const mailFetch = async (url, init) => {
    mailCalls.push({ url: String(url), headers: init.headers, body: JSON.parse(init.body) });
    return { ok: true, json: async () => ({ id: 'email_1' }) };
  };
  const when = new Date('2026-12-07T16:00:00Z');
  let clock = when.getTime();
  const store = hits.memoryStore();
  const closed = await authHttp.handleAuth(post('https://secondwrench.test/api/auth/start', { email: 'owner@example.com' }, { cookie: 'sw_preview=invite-one' }), {
    env: { PREVIEW_TOKENS: 'invite-one', AUTH_SESSION_SECRET: secret, RESEND_API_KEY: 're_test_key', EMAIL_FROM: 'Second Wrench <signin@secondwrench.co>' },
    fetch: mailFetch,
    store,
    now: () => new Date(clock)
  });
  assert(closed.status === 404 && mailCalls.length === 0, 'auth stays closed when its flag is off');

  const noPreview = await authHttp.handleAuth(post('https://secondwrench.test/api/auth/start', { email: 'owner@example.com' }), {
    env: previewEnv, fetch: mailFetch, store, now: () => new Date(clock)
  });
  assert(noPreview.status === 404 && mailCalls.length === 0, 'sign-in still requires the preview gate');

  const badEmail = await authHttp.handleAuth(post('https://secondwrench.test/api/auth/start', { email: 'not-an-email' }, { cookie: 'sw_preview=invite-one' }), {
    env: previewEnv, fetch: mailFetch, store, now: () => new Date(clock)
  });
  assert(badEmail.status === 400 && mailCalls.length === 0, 'a bad email does not send');

  const started = await authHttp.handleAuth(post('https://secondwrench.test/api/auth/start', { email: 'Owner@Example.com', password: 'hunter2' }, { cookie: 'sw_preview=invite-one' }), {
    env: previewEnv, fetch: mailFetch, store, now: () => new Date(clock)
  });
  const startedBody = await started.json();
  assert(started.status === 200 && startedBody.ok === true && mailCalls.length === 1, 'a preview sign-in sends one email');
  assert(mailCalls[0].url === 'https://api.resend.com/emails' && mailCalls[0].headers.authorization === 'Bearer re_test_key', 'Resend is the default sender');
  let postmarkUrl = '';
  const postmark = await auth.sendAuthEmail({
    env: { EMAIL_PROVIDER: 'postmark', POSTMARK_SERVER_TOKEN: 'pm_test', EMAIL_FROM: 'Second Wrench <signin@secondwrench.co>' },
    fetchImpl: async (url, init) => { postmarkUrl = String(url); return { ok: true }; },
    to: 'owner@example.com',
    code: '123456',
    link: 'https://secondwrench.test/api/auth/verify?token=abc'
  });
  assert(postmark.ok === true && postmarkUrl === 'https://api.postmarkapp.com/email', 'Postmark is selected with EMAIL_PROVIDER');
  assert(!mailCalls[0].body.html && mailCalls[0].body.text.includes('sign-in code'), 'the email is plain text');
  const code = (mailCalls[0].body.text.match(/\b(\d{6})\b/) || [])[1];
  const link = (mailCalls[0].body.text.match(/https:\/\/secondwrench\.test\/api\/auth\/verify\?token=([^\s]+)/) || [])[1];
  assert(code && link, 'the email has a code and a link');
  assert(!JSON.stringify(startedBody).includes(code) && !JSON.stringify(startedBody).includes('hunter2'), 'the HTTP response hides the code and any password');
  const emailKey = auth.emailHash('owner@example.com', secret);
  const challenge = await store.getWithMetadata('c:' + emailKey, { type: 'json' });
  assert(challenge && challenge.data && challenge.data.codeHash !== code && !JSON.stringify(challenge.data).includes(code), 'the blob stores a hash, not the code');
  assert(!JSON.stringify(challenge.data).includes(decodeURIComponent(link)) && !JSON.stringify(challenge.data).includes('hunter2'), 'the blob does not store the raw link or a password');
  assert(!challenge.data.password, 'no password field is stored');

  const again = await authHttp.handleAuth(post('https://secondwrench.test/api/auth/start', { email: 'owner@example.com' }, { cookie: 'sw_preview=invite-one' }), {
    env: previewEnv, fetch: mailFetch, store, now: () => new Date(clock)
  });
  assert(again.status === 200 && mailCalls.length === 1, 'a second start inside a minute does not send another email');

  const wrong = await authHttp.handleAuth(post('https://secondwrench.test/api/auth/verify', { email: 'owner@example.com', code: '000000' }, { cookie: 'sw_preview=invite-one' }), {
    env: previewEnv, fetch: mailFetch, store, now: () => new Date(clock)
  });
  assert(wrong.status === 400, 'a wrong code is rejected');
  const afterWrong = await store.getWithMetadata('c:' + emailKey, { type: 'json' });
  assert(afterWrong && afterWrong.data.attempts === 1, 'a wrong code consumes an attempt');

  const verified = await authHttp.handleAuth(post('https://secondwrench.test/api/auth/verify', { email: 'owner@example.com', code }, { cookie: 'sw_preview=invite-one' }), {
    env: previewEnv, fetch: mailFetch, store, now: () => new Date(clock + 1000)
  });
  const setCookie = verified.headers.get('set-cookie') || '';
  const verifiedBody = await verified.json();
  assert(verified.status === 200 && verifiedBody.signedIn === true, 'the right code signs in');
  assert(setCookie.includes('HttpOnly') && setCookie.includes('SameSite=Lax') && setCookie.includes('Secure') && setCookie.includes('sw_session='), 'the session cookie is HttpOnly, Secure, and SameSite=Lax');
  assert(!JSON.stringify(verifiedBody).includes('sw_session'), 'the session token is not in the JSON body');
  const user = await store.getWithMetadata('u:' + emailKey, { type: 'json' });
  assert(user && user.data.email === 'owner@example.com' && !user.data.password && user.data.subscriptionStatus === '', 'the user record has the email and no password or entitlement');
  const sessionHeader = setCookie.split(';')[0];
  const session = await authHttp.handleAuth(new Request('https://secondwrench.test/api/auth/session', { headers: { cookie: 'sw_preview=invite-one; ' + sessionHeader } }), {
    env: previewEnv, fetch: mailFetch, store, now: () => new Date(clock + 2000)
  });
  const sessionBody = await session.json();
  assert(session.status === 200 && sessionBody.signedIn === true && sessionBody.email === 'owner@example.com' && sessionBody.entitled === false && sessionBody.authEnabled === true, 'the session reports the signed-in homeowner');

  const burned = hits.memoryStore();
  mailCalls = [];
  const burnStart = await authHttp.handleAuth(post('https://secondwrench.test/api/auth/start', { email: 'limit@example.com' }, { cookie: 'sw_preview=invite-one' }), {
    env: previewEnv, fetch: mailFetch, store: burned, now: () => new Date(clock)
  });
  assert(burnStart.status === 200 && mailCalls.length === 1, 'a fresh inbox can request a code');
  const burnCode = (mailCalls[0].body.text.match(/\b(\d{6})\b/) || [])[1];
  for (let i = 0; i < 5; i += 1) {
    await authHttp.handleAuth(post('https://secondwrench.test/api/auth/verify', { email: 'limit@example.com', code: '111111' }, { cookie: 'sw_preview=invite-one' }), {
      env: previewEnv, store: burned, now: () => new Date(clock)
    });
  }
  const burnedGood = await authHttp.handleAuth(post('https://secondwrench.test/api/auth/verify', { email: 'limit@example.com', code: burnCode }, { cookie: 'sw_preview=invite-one' }), {
    env: previewEnv, store: burned, now: () => new Date(clock)
  });
  assert(burnedGood.status === 400, 'five wrong codes burn the challenge');

  const linked = hits.memoryStore();
  mailCalls = [];
  await authHttp.handleAuth(post('https://secondwrench.test/api/auth/start', { email: 'link@example.com' }, { cookie: 'sw_preview=invite-one' }), {
    env: previewEnv, fetch: mailFetch, store: linked, now: () => new Date(clock)
  });
  const token = decodeURIComponent((mailCalls[0].body.text.match(/token=([^\s]+)/) || [])[1] || '');
  const jumped = await authHttp.handleAuth(new Request('https://secondwrench.test/api/auth/verify?token=' + encodeURIComponent(token), {
    headers: { cookie: 'sw_preview=invite-one' }
  }), { env: previewEnv, store: linked, now: () => new Date(clock + 5000) });
  assert(jumped.status === 303 && (jumped.headers.get('location') || '').includes('signed-in=1'), 'the magic link redirects home');
  assert((jumped.headers.get('set-cookie') || '').includes('HttpOnly'), 'the magic link sets the session cookie');
  const gone = await linked.getWithMetadata('t:' + auth.tokenHash(token, secret), { type: 'json' });
  assert(!gone, 'the magic link token is single use');

  const out = await authHttp.handleAuth(post('https://secondwrench.test/api/auth/signout', {}, { cookie: 'sw_preview=invite-one; ' + sessionHeader }), {
    env: previewEnv, store, now: () => new Date(clock + 3000)
  });
  assert(out.status === 200 && (out.headers.get('set-cookie') || '').includes('Max-Age=0'), 'sign-out clears the cookie');

  const evalUsage = { model: 'claude-opus-5-5', input_tokens: 2265, output_tokens: 248, cache_read_input_tokens: 1500, cache_creation_input_tokens: 40 };
  const priced = meter.costMicros(evalUsage, 'claude-opus-5-5');
  assert(priced.complete === true && priced.micros === 14520, 'Opus eval usage prices to 14520 micro-dollars, got ' + priced.micros);
  const reserved = meter.reserveMicros(2265, 400, 'claude-opus-5-5');
  assert(reserved === 2265 * 4 + 400 * 20 && reserved > priced.micros, 'the reserve is the worst-case input plus max output');
  const missing = meter.settledMicros({ input_tokens: null, output_tokens: null }, 17060, 'claude-opus-5-5');
  assert(missing.complete === false && missing.micros === 17060, 'a missing usage report keeps the reserve instead of billing zero');
  assert(meter.costMicros({ input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }).micros === 0, 'a reported zero stays zero');

  const limits = { allowance: 150, hardCap: 400, dailyCap: 40, globalMonthCents: 5000, globalDayCents: 1500 };
  const ledgerStore = hits.memoryStore();
  const holdA = meter.makeHoldId(clock);
  const specA = { userId: 'user-a', month: '2026-12', day: '2026-12-07', holdId: holdA, micros: reserved, limits, now: clock };
  const held = await meter.reserveAll(ledgerStore, specA);
  assert(held.ok === true, 'reserve writes the hold');
  const openHold = await ledgerStore.getWithMetadata('u:user-a:2026-12', { type: 'json' });
  assert(openHold.data.answers === 0 && openHold.data.holds[holdA].answers === 1, 'a hold is not a settled answer yet');
  const settled = await meter.settleAll(ledgerStore, specA, {
    micros: priced.micros,
    counted: true,
    action: 'answer',
    model: 'claude-opus-5-5',
    usage: evalUsage
  });
  assert(settled.counted === true && settled.costMicros === 14520, 'settle records the actual cost');
  const closedHold = await ledgerStore.getWithMetadata('u:user-a:2026-12', { type: 'json' });
  assert(closedHold.data.answers === 1 && closedHold.data.spentMicros === 14520 && !closedHold.data.holds[holdA], 'settle drops the hold and keeps the answer');
  const row = await ledgerStore.getWithMetadata('r:user-a:' + holdA, { type: 'json' });
  assert(row && row.data.input_tokens === 2265 && row.data.costMicros === 14520 && row.data.counted === true, 'the request row keeps tokens and cost');
  assert(!JSON.stringify(row.data).includes('air conditioner') && !row.data.content, 'the request row has no chat text');
  const againSettle = await meter.settleAll(ledgerStore, specA, { micros: priced.micros, counted: true, action: 'answer', model: 'claude-opus-5-5', usage: evalUsage });
  const afterReplay = await ledgerStore.getWithMetadata('u:user-a:2026-12', { type: 'json' });
  assert(againSettle.counted === true && afterReplay.data.answers === 1 && afterReplay.data.spentMicros === 14520, 'settling the same hold twice does not double the charge');

  const holdB = meter.makeHoldId(clock + 10);
  const specB = Object.assign({}, specA, { holdId: holdB, now: clock + 10 });
  assert((await meter.reserveAll(ledgerStore, specB)).ok === true, 'a second reserve is allowed under the allowance');
  await meter.releaseAll(ledgerStore, specB);
  const released = await ledgerStore.getWithMetadata('u:user-a:2026-12', { type: 'json' });
  assert(released.data.answers === 1 && !released.data.holds[holdB] && released.data.spentMicros === 14520, 'release removes the hold and does not bill');

  await ledgerStore.setJSON('u:user-cap:2026-12', { answers: 400, spentMicros: 0, holds: {} });
  const capped = await meter.reserveAll(ledgerStore, {
    userId: 'user-cap', month: '2026-12', day: '2026-12-07', holdId: meter.makeHoldId(clock), micros: 100, limits: Object.assign({}, limits, { allowance: 500 }), now: clock
  });
  assert(capped.ok === false && capped.reason === 'cap', 'the fair-use cap blocks even when the allowance is higher');
  await ledgerStore.setJSON('u:user-allow:2026-12', { answers: 150, spentMicros: 0, holds: {} });
  const allowedOut = await meter.reserveAll(ledgerStore, {
    userId: 'user-allow', month: '2026-12', day: '2026-12-07', holdId: meter.makeHoldId(clock), micros: 100, limits, now: clock
  });
  assert(allowedOut.ok === false && allowedOut.reason === 'allowance', 'the included allowance blocks the next answer');

  let flips = 0;
  const base = hits.memoryStore();
  const flaky = {
    getWithMetadata: (key, opts) => base.getWithMetadata(key, opts),
    setJSON: async (key, value, opts) => {
      flips += 1;
      if (flips === 1) return { modified: false };
      return base.setJSON(key, value, opts);
    },
    list: () => base.list(),
    delete: key => base.delete(key)
  };
  const raced = await meter.reserveAll(flaky, {
    userId: 'user-race', month: '2026-12', day: '2026-12-07', holdId: 'race-1', micros: 100, limits, now: clock
  });
  assert(raced.ok === true, 'a lost conditional write is retried');
  const racedRow = await base.getWithMetadata('u:user-race:2026-12', { type: 'json' });
  assert(racedRow && racedRow.data.holds['race-1'], 'the retried reserve lands one hold');

  const disclosure = meter.disclosureText({ SW_PRICE_LABEL: '$9.99', AI_MONTHLY_ALLOWANCE: '150', AI_MONTHLY_HARD_CAP: '400' });
  assert(disclosure.includes('$9.99') && /renews each month/i.test(disclosure) && disclosure.includes('150') && disclosure.includes('400'), 'the disclosure states price, renewal, allowance, and cap');
  assert(!/\b(safe|safely|safer|safest|unsafe)\b/i.test(disclosure) && !/attorney/i.test(disclosure) && !/\bpro\b/i.test(disclosure), 'the disclosure avoids safe, attorney, and pro');

  function answerFetch(payload) {
    return async (url, init) => {
      answerFetch.calls.push({ url: String(url), body: JSON.parse(init.body) });
      return { ok: true, json: async () => payload };
    };
  }
  answerFetch.calls = [];
  const answerPayload = { model: 'claude-opus-5-5', content: [{ type: 'text', text: 'How old is the outdoor unit, and when did this start?' }], usage: evalUsage };

  async function signed(userStore, email, status, periodEnd) {
    const id = auth.emailHash(email, secret);
    const exp = Math.floor(clock / 1000) + 86400;
    const sid = auth.randomSid();
    await userStore.setJSON('u:' + id, {
      id,
      emailHash: id,
      email,
      stripeCustomerId: status ? 'cus_test_123' : '',
      subscriptionId: status ? 'sub_test_123' : '',
      subscriptionStatus: status || '',
      currentPeriodEnd: periodEnd == null ? null : periodEnd,
      cancelAtPeriodEnd: false
    });
    await userStore.setJSON('s:' + sid, { userId: id, exp });
    const cookie = auth.sessionCookie(auth.signSession(sid, exp, secret), true, 86400).split(';')[0];
    return { id, cookie };
  }

  const meterEnv = Object.assign({}, previewEnv, {
    SW_METERING_ENABLED: 'true',
    SW_BILLING_ENABLED: 'false',
    AI_CHAT_ENABLED: 'true',
    ANTHROPIC_API_KEY: 'sk-ant-test',
    AI_IP_HASH_SALT: 'salt',
    AI_MONTHLY_ALLOWANCE: '2',
    AI_MONTHLY_HARD_CAP: '400',
    AI_USER_DAILY_CAP: '40'
  });
  const users = hits.memoryStore();
  const usage = hits.memoryStore();
  const who = await signed(users, 'payer@example.com', 'active', null);
  const askHeaders = { cookie: who.cookie, 'x-nf-client-connection-ip': '203.0.113.80' };
  const askNow = () => new Date(clock);

  const quiet = () => {};
  const offTopic = await ask.handleAsk(post('https://secondwrench.test/api/ask', { messages: [{ role: 'user', content: 'How do I bake a chocolate cake' }] }, askHeaders), {
    env: meterEnv, fetch: answerFetch(answerPayload), log: quiet, index, store: hits.memoryStore(), userStore: users, usageStore: usage, now: askNow
  });
  const offBody = await offTopic.json();
  assert(offTopic.status === 200 && offBody.safety && offBody.safety.code === 'off_topic' && answerFetch.calls.length === 0, 'off-topic refusals do not call the model');
  assert((await usage.list()).blobs.length === 0, 'off-topic refusals write no ledger');

  const gas = await ask.handleAsk(post('https://secondwrench.test/api/ask', { messages: [{ role: 'user', content: 'I smell gas in the kitchen' }] }), {
    env: meterEnv, fetch: answerFetch(answerPayload), log: quiet, index, store: hits.memoryStore(), userStore: users, usageStore: usage, now: askNow
  });
  const gasBody = await gas.json();
  assert(gas.status === 200 && gasBody.safety && gasBody.safety.code === 'gas_air' && answerFetch.calls.length === 0, 'a hard stop does not call the model or need a session');
  assert((await usage.list()).blobs.length === 0, 'a hard stop writes no ledger');

  const anon = await ask.handleAsk(post('https://secondwrench.test/api/ask', { messages: [{ role: 'user', content: 'My central air conditioner is not cooling' }] }, { 'x-nf-client-connection-ip': '203.0.113.81' }), {
    env: meterEnv, fetch: answerFetch(answerPayload), log: quiet, index, store: hits.memoryStore(), userStore: users, usageStore: usage, now: askNow
  });
  assert(anon.status === 401 && (await anon.json()).error === 'auth' && answerFetch.calls.length === 0, 'metering requires sign-in');

  const guest = await signed(users, 'guest@example.com', '', null);
  const noPlan = await ask.handleAsk(post('https://secondwrench.test/api/ask', { messages: [{ role: 'user', content: 'My central air conditioner is not cooling' }] }, { cookie: guest.cookie, 'x-nf-client-connection-ip': '203.0.113.82' }), {
    env: meterEnv, fetch: answerFetch(answerPayload), log: quiet, index, store: hits.memoryStore(), userStore: users, usageStore: usage, now: askNow
  });
  assert(noPlan.status === 402 && (await noPlan.json()).error === 'subscribe' && answerFetch.calls.length === 0, 'no free trial: an unentitled user is not answered');

  const past = await signed(users, 'past@example.com', 'active', clock - 1000);
  const expired = await ask.handleAsk(post('https://secondwrench.test/api/ask', { messages: [{ role: 'user', content: 'My central air conditioner is not cooling' }] }, { cookie: past.cookie, 'x-nf-client-connection-ip': '203.0.113.83' }), {
    env: meterEnv, fetch: answerFetch(answerPayload), log: quiet, index, store: hits.memoryStore(), userStore: users, usageStore: usage, now: askNow
  });
  assert(expired.status === 402 && answerFetch.calls.length === 0, 'an ended period is not entitled');

  const killed = await ask.handleAsk(post('https://secondwrench.test/api/ask', { messages: [{ role: 'user', content: 'My central air conditioner is not cooling' }] }, askHeaders), {
    env: Object.assign({}, meterEnv, { AI_SPEND_KILL: 'true' }), fetch: answerFetch(answerPayload), log: quiet, index, store: hits.memoryStore(), userStore: users, usageStore: usage, now: askNow
  });
  assert(killed.status === 503 && (await killed.json()).error === 'paused' && answerFetch.calls.length === 0, 'the spend kill switch stops the model');

  const first = await ask.handleAsk(post('https://secondwrench.test/api/ask', { messages: [{ role: 'user', content: 'My central air conditioner is not cooling' }] }, askHeaders), {
    env: meterEnv, fetch: answerFetch(answerPayload), log: quiet, index, store: hits.memoryStore(), userStore: users, usageStore: usage, now: askNow
  });
  const firstBody = await first.json();
  assert(first.status === 200 && firstBody.ok === true && !Object.prototype.hasOwnProperty.call(firstBody, 'usage'), 'a metered answer stays on the HVAC path and hides usage');
  assert(answerFetch.calls.length === 1 && !Object.prototype.hasOwnProperty.call(answerFetch.calls[0].body, 'temperature'), 'the metered Opus call sends no temperature');
  const monthLedger = await usage.getWithMetadata('u:' + who.id + ':2026-12', { type: 'json' });
  assert(monthLedger.data.answers === 1 && monthLedger.data.spentMicros === 14520, 'the answer is counted at the computed cost');
  const blobs = await usage.list();
  const texts = [];
  for (const blob of blobs.blobs) {
    const got = await usage.getWithMetadata(blob.key, { type: 'json' });
    texts.push(JSON.stringify(got && got.data));
  }
  assert(!texts.join('\n').includes('air conditioner'), 'ledger values do not include the question');

  const second = await ask.handleAsk(post('https://secondwrench.test/api/ask', { messages: [{ role: 'user', content: 'My central air conditioner is not cooling' }] }, askHeaders), {
    env: meterEnv, fetch: answerFetch(answerPayload), log: quiet, index, store: hits.memoryStore(), userStore: users, usageStore: usage, now: () => new Date(clock + 60000)
  });
  assert(second.status === 200 && answerFetch.calls.length === 2, 'the second included answer is allowed');
  const third = await ask.handleAsk(post('https://secondwrench.test/api/ask', { messages: [{ role: 'user', content: 'My central air conditioner is not cooling' }] }, askHeaders), {
    env: meterEnv, fetch: answerFetch(answerPayload), log: quiet, index, store: hits.memoryStore(), userStore: users, usageStore: usage, now: () => new Date(clock + 120000)
  });
  const thirdBody = await third.json();
  assert(third.status === 402 && thirdBody.error === 'allowance' && thirdBody.answersLeft === 0 && answerFetch.calls.length === 2, 'the third answer is blocked at the allowance');

  const capUsers = hits.memoryStore();
  const capUsage = hits.memoryStore();
  const cappedWho = await signed(capUsers, 'cap@example.com', 'active', null);
  let capCalls = 0;
  const capFetch = async (url, init) => {
    capCalls += 1;
    answerFetch.calls.push({ url: String(url), body: JSON.parse(init.body) });
    return { ok: true, json: async () => answerPayload };
  };
  const capEnv = Object.assign({}, meterEnv, { AI_MONTHLY_ALLOWANCE: '50', AI_MONTHLY_HARD_CAP: '1' });
  const capOne = await ask.handleAsk(post('https://secondwrench.test/api/ask', { messages: [{ role: 'user', content: 'My central air conditioner is not cooling' }] }, { cookie: cappedWho.cookie, 'x-nf-client-connection-ip': '203.0.113.90' }), {
    env: capEnv, fetch: capFetch, log: quiet, index, store: hits.memoryStore(), userStore: capUsers, usageStore: capUsage, now: askNow
  });
  const capTwo = await ask.handleAsk(post('https://secondwrench.test/api/ask', { messages: [{ role: 'user', content: 'My central air conditioner is not cooling' }] }, { cookie: cappedWho.cookie, 'x-nf-client-connection-ip': '203.0.113.90' }), {
    env: capEnv, fetch: capFetch, log: quiet, index, store: hits.memoryStore(), userStore: capUsers, usageStore: capUsage, now: () => new Date(clock + 60000)
  });
  assert(capOne.status === 200 && capTwo.status === 402 && (await capTwo.json()).error === 'cap' && capCalls === 1, 'the fair-use cap blocks inside the handler');

  const dailyUsers = hits.memoryStore();
  const dailyUsage = hits.memoryStore();
  const dailyWho = await signed(dailyUsers, 'daily@example.com', 'active', null);
  let dailyCalls = 0;
  const dailyFetch = async () => { dailyCalls += 1; return { ok: true, json: async () => answerPayload }; };
  const dailyEnv = Object.assign({}, meterEnv, { AI_MONTHLY_ALLOWANCE: '150', AI_USER_DAILY_CAP: '1' });
  await ask.handleAsk(post('https://secondwrench.test/api/ask', { messages: [{ role: 'user', content: 'My central air conditioner is not cooling' }] }, { cookie: dailyWho.cookie, 'x-nf-client-connection-ip': '203.0.113.91' }), {
    env: dailyEnv, fetch: dailyFetch, log: quiet, index, store: hits.memoryStore(), userStore: dailyUsers, usageStore: dailyUsage, now: askNow
  });
  const dailyStop = await ask.handleAsk(post('https://secondwrench.test/api/ask', { messages: [{ role: 'user', content: 'My central air conditioner is not cooling' }] }, { cookie: dailyWho.cookie, 'x-nf-client-connection-ip': '203.0.113.91' }), {
    env: dailyEnv, fetch: dailyFetch, log: quiet, index, store: hits.memoryStore(), userStore: dailyUsers, usageStore: dailyUsage, now: () => new Date(clock + 60000)
  });
  assert(dailyStop.status === 402 && (await dailyStop.json()).error === 'daily' && dailyCalls === 1, 'the daily sub-cap blocks the second answer');

  const errUsers = hits.memoryStore();
  const errUsage = hits.memoryStore();
  const errWho = await signed(errUsers, 'err@example.com', 'active', null);
  let errCalls = 0;
  const errFetch = async () => { errCalls += 1; return { ok: false, status: 500, json: async () => ({ type: 'error' }) }; };
  const providerDown = await ask.handleAsk(post('https://secondwrench.test/api/ask', { messages: [{ role: 'user', content: 'My central air conditioner is not cooling' }] }, { cookie: errWho.cookie, 'x-nf-client-connection-ip': '203.0.113.92' }), {
    env: meterEnv, fetch: errFetch, log: quiet, index, store: hits.memoryStore(), userStore: errUsers, usageStore: errUsage, now: askNow
  });
  const errLedger = await errUsage.getWithMetadata('u:' + errWho.id + ':2026-12', { type: 'json' });
  const errList = await errUsage.list();
  assert(providerDown.status === 502 && errCalls === 1 && errLedger && errLedger.data.answers === 0 && errLedger.data.spentMicros === 0, 'a provider error releases the reserve');
  assert(!errList.blobs.some(blob => blob.key.startsWith('r:')), 'a provider error writes no request row');

  const refuseUsers = hits.memoryStore();
  const refuseUsage = hits.memoryStore();
  const refuseWho = await signed(refuseUsers, 'refuse@example.com', 'active', null);
  const refuseFetch = async () => ({ ok: true, json: async () => ({ model: 'claude-opus-5-5', content: [{ type: 'text', text: 'You can relight the pilot by holding the button.' }], usage: evalUsage }) });
  const refused = await ask.handleAsk(post('https://secondwrench.test/api/ask', { messages: [{ role: 'user', content: 'My central air conditioner is not cooling' }] }, { cookie: refuseWho.cookie, 'x-nf-client-connection-ip': '203.0.113.93' }), {
    env: meterEnv, fetch: refuseFetch, log: quiet, index, store: hits.memoryStore(), userStore: refuseUsers, usageStore: refuseUsage, now: askNow
  });
  const refuseLedger = await refuseUsage.getWithMetadata('u:' + refuseWho.id + ':2026-12', { type: 'json' });
  assert(refused.status === 200 && refuseLedger.data.answers === 0 && refuseLedger.data.spentMicros === 14520, 'a replaced model reply is not counted as an answer');
  const refuseDump = [];
  for (const blob of (await refuseUsage.list()).blobs) {
    refuseDump.push(JSON.stringify((await refuseUsage.getWithMetadata(blob.key, { type: 'json' })).data));
  }
  assert(!refuseDump.join('\n').includes('holding the button'), 'the refusal text is not stored');

  const dark = await ask.handleAsk(post('https://secondwrench.test/api/ask', { messages: [{ role: 'user', content: 'My central air conditioner is not cooling' }] }, { 'x-nf-client-connection-ip': '203.0.113.94' }), {
    env: { AI_CHAT_ENABLED: 'true', ANTHROPIC_API_KEY: 'sk-ant-test', AI_IP_HASH_SALT: 'salt' },
    fetch: answerFetch(answerPayload),
    log: quiet,
    index,
    store: hits.memoryStore(),
    userStore: users,
    usageStore: hits.memoryStore(),
    now: askNow
  });
  assert(dark.status === 200 && (await dark.json()).ok === true, 'with metering off, preview-style answers do not require a subscription');

  const billEnv = Object.assign({}, previewEnv, {
    SW_BILLING_ENABLED: 'true',
    STRIPE_SECRET_KEY: 'sk_test_abc123',
    STRIPE_PRICE_ID: 'price_1test999',
    STRIPE_WEBHOOK_SECRET: 'whsec_test_secret_value',
    SW_PRICE_LABEL: '$9.99'
  });
  let stripeCalls = [];
  const stripeFetch = async (url, init) => {
    stripeCalls.push({ url: String(url), headers: init.headers, body: init.body });
    const path = String(url);
    const sessionUrl = path.includes('checkout') ? 'https://checkout.stripe.com/c/pay/cs_test_123' : 'https://billing.stripe.com/p/session/test_123';
    return { ok: true, json: async () => ({ url: sessionUrl }) };
  };
  const billUsers = hits.memoryStore();
  const buyer = await signed(billUsers, 'buyer@example.com', '', null);
  const live = await billingHttp.handleBilling(post('https://secondwrench.test/api/billing/checkout', {}, { cookie: 'sw_preview=invite-one; ' + buyer.cookie }), {
    env: Object.assign({}, billEnv, { STRIPE_SECRET_KEY: 'sk_live_nope' }),
    fetch: stripeFetch,
    store: billUsers,
    now: () => new Date(clock)
  });
  assert(live.status === 503 && stripeCalls.length === 0, 'a live Stripe key is refused');

  const checkout = await billingHttp.handleBilling(post('https://secondwrench.test/api/billing/checkout', {}, { cookie: 'sw_preview=invite-one; ' + buyer.cookie }), {
    env: billEnv, fetch: stripeFetch, store: billUsers, now: () => new Date(clock)
  });
  const checkoutBody = await checkout.json();
  assert(checkout.status === 200 && checkoutBody.url === 'https://checkout.stripe.com/c/pay/cs_test_123', 'checkout returns a Stripe-hosted URL');
  const params = new URLSearchParams(stripeCalls[0].body);
  assert(params.get('mode') === 'subscription' && params.get('line_items[0][price]') === 'price_1test999', 'checkout is the monthly price');
  assert(!params.has('subscription_data[trial_period_days]') && !stripeCalls[0].body.includes('trial'), 'checkout has no trial');
  assert(params.get('payment_method_collection') === 'always' && params.get('customer_email') === 'buyer@example.com' && !params.get('customer'), 'the email is sent and card collection stays on');
  assert(params.get('metadata[user_id]') === buyer.id && /renews each month/.test(params.get('custom_text[submit][message]')), 'checkout repeats the renewal disclosure');
  assert(stripeCalls[0].headers.authorization === 'Bearer sk_test_abc123', 'the test secret stays on the server');

  const darkBill = await billingHttp.handleBilling(post('https://secondwrench.test/api/billing/checkout', {}, { cookie: 'sw_preview=invite-one; ' + buyer.cookie }), {
    env: Object.assign({}, billEnv, { SW_BILLING_ENABLED: 'false' }), fetch: stripeFetch, store: billUsers, now: () => new Date(clock)
  });
  assert(darkBill.status === 404, 'billing stays closed when its flag is off');

  const stamp = Math.floor(clock / 1000);
  function signedEvent(event, delta) {
    const body = JSON.stringify(event);
    const t = stamp + (delta || 0);
    return { body, header: 't=' + t + ',v1=' + billing.signStripePayload(body, billEnv.STRIPE_WEBHOOK_SECRET, t), t };
  }
  const cardEvent = {
    id: 'evt_card1234567890',
    type: 'checkout.session.completed',
    data: { object: {
      mode: 'subscription',
      payment_status: 'paid',
      client_reference_id: buyer.id,
      customer: 'cus_buyer_123',
      subscription: 'sub_buyer_123',
      metadata: { user_id: buyer.id },
      card: { number: '4242424242424242' }
    } }
  };
  const badSig = signedEvent(cardEvent, 0);
  const tampered = await webhook.handleStripeWebhook(new Request('https://secondwrench.test/api/stripe/webhook', {
    method: 'POST',
    headers: { 'stripe-signature': badSig.header.replace(/v1=[a-f0-9]+/, 'v1=' + 'ab'.repeat(32)), 'content-type': 'application/json' },
    body: badSig.body
  }), { env: billEnv, store: billUsers, now: () => new Date(clock) });
  assert(tampered.status === 400, 'a bad webhook signature is rejected');
  let buyerRow = await billUsers.getWithMetadata('u:' + buyer.id, { type: 'json' });
  assert(buyerRow.data.subscriptionStatus === '' && !JSON.stringify(buyerRow.data).includes('4242'), 'a bad signature does not change the user or store a card');

  const paid = signedEvent(cardEvent, 0);
  const activated = await webhook.handleStripeWebhook(new Request('https://secondwrench.test/api/stripe/webhook', {
    method: 'POST',
    headers: { 'stripe-signature': paid.header, 'content-type': 'application/json' },
    body: paid.body
  }), { env: billEnv, store: billUsers, now: () => new Date(clock) });
  assert(activated.status === 200, 'a signed checkout event is accepted');
  buyerRow = await billUsers.getWithMetadata('u:' + buyer.id, { type: 'json' });
  assert(buyerRow.data.subscriptionStatus === 'active' && buyerRow.data.stripeCustomerId === 'cus_buyer_123' && buyerRow.data.subscriptionId === 'sub_buyer_123', 'payment activates the entitlement');
  assert(auth.isEntitled(buyerRow.data, clock) === true, 'an active subscription is entitled');
  const storedDump = [];
  for (const blob of (await billUsers.list()).blobs) {
    storedDump.push(JSON.stringify((await billUsers.getWithMetadata(blob.key, { type: 'json' })).data));
  }
  assert(!storedDump.join('\n').includes('4242424242424242'), 'card data from the event is not stored');

  const replay = await webhook.handleStripeWebhook(new Request('https://secondwrench.test/api/stripe/webhook', {
    method: 'POST',
    headers: { 'stripe-signature': paid.header, 'content-type': 'application/json' },
    body: paid.body
  }), { env: billEnv, store: billUsers, now: () => new Date(clock + 1000) });
  assert(replay.status === 200 && (await replay.json()).duplicate === true, 'a replayed event is ignored');
  buyerRow.data.subscriptionStatus = 'canceled';
  await billUsers.setJSON('u:' + buyer.id, buyerRow.data);
  await webhook.handleStripeWebhook(new Request('https://secondwrench.test/api/stripe/webhook', {
    method: 'POST',
    headers: { 'stripe-signature': paid.header, 'content-type': 'application/json' },
    body: paid.body
  }), { env: billEnv, store: billUsers, now: () => new Date(clock + 2000) });
  buyerRow = await billUsers.getWithMetadata('u:' + buyer.id, { type: 'json' });
  assert(buyerRow.data.subscriptionStatus === 'canceled', 'a duplicate event does not resurrect a canceled plan');

  buyerRow.data.subscriptionStatus = '';
  await billUsers.setJSON('u:' + buyer.id, buyerRow.data);
  const trialEvent = signedEvent({
    id: 'evt_trial123456789',
    type: 'customer.subscription.updated',
    data: { object: { id: 'sub_buyer_123', customer: 'cus_buyer_123', status: 'trialing', metadata: { user_id: buyer.id }, current_period_end: stamp + 86400 * 30 } }
  }, 5);
  await webhook.handleStripeWebhook(new Request('https://secondwrench.test/api/stripe/webhook', {
    method: 'POST', headers: { 'stripe-signature': trialEvent.header }, body: trialEvent.body
  }), { env: billEnv, store: billUsers, now: () => new Date((stamp + 5) * 1000) });
  buyerRow = await billUsers.getWithMetadata('u:' + buyer.id, { type: 'json' });
  assert(buyerRow.data.subscriptionStatus === 'trialing' && auth.isEntitled(buyerRow.data, clock) === false, 'a trial does not entitle');

  const renewEvent = signedEvent({
    id: 'evt_renew123456789',
    type: 'customer.subscription.updated',
    data: { object: { id: 'sub_buyer_123', customer: 'cus_buyer_123', status: 'active', cancel_at_period_end: true, metadata: { user_id: buyer.id }, current_period_end: stamp + 86400 * 20 } }
  }, 10);
  await webhook.handleStripeWebhook(new Request('https://secondwrench.test/api/stripe/webhook', {
    method: 'POST', headers: { 'stripe-signature': renewEvent.header }, body: renewEvent.body
  }), { env: billEnv, store: billUsers, now: () => new Date((stamp + 10) * 1000) });
  buyerRow = await billUsers.getWithMetadata('u:' + buyer.id, { type: 'json' });
  assert(buyerRow.data.subscriptionStatus === 'active' && buyerRow.data.cancelAtPeriodEnd === true && auth.isEntitled(buyerRow.data, clock) === true, 'cancel at period end keeps access through the paid month');

  stripeCalls = [];
  const portal = await billingHttp.handleBilling(post('https://secondwrench.test/api/billing/portal', {}, { cookie: 'sw_preview=invite-one; ' + buyer.cookie }), {
    env: billEnv, fetch: stripeFetch, store: billUsers, now: () => new Date(clock)
  });
  const portalBody = await portal.json();
  const portalParams = new URLSearchParams(stripeCalls[0].body);
  assert(portal.status === 200 && portalBody.url.startsWith('https://billing.stripe.com/'), 'portal returns a Stripe-hosted URL');
  assert(portalParams.get('flow_data[type]') === 'subscription_cancel' && portalParams.get('flow_data[subscription_cancel][subscription]') === 'sub_buyer_123', 'the portal link opens cancellation');

  const endEvent = signedEvent({
    id: 'evt_end12345678901',
    type: 'customer.subscription.deleted',
    data: { object: { id: 'sub_buyer_123', customer: 'cus_buyer_123', status: 'canceled', metadata: { user_id: buyer.id } } }
  }, 15);
  await webhook.handleStripeWebhook(new Request('https://secondwrench.test/api/stripe/webhook', {
    method: 'POST', headers: { 'stripe-signature': endEvent.header }, body: endEvent.body
  }), { env: billEnv, store: billUsers, now: () => new Date((stamp + 15) * 1000) });
  buyerRow = await billUsers.getWithMetadata('u:' + buyer.id, { type: 'json' });
  assert(buyerRow.data.subscriptionStatus === 'canceled' && auth.isEntitled(buyerRow.data, clock) === false, 'a deleted subscription removes entitlement');

  const stale = signedEvent({ id: 'evt_stale123456789', type: 'checkout.session.completed', data: { object: { mode: 'subscription', payment_status: 'paid', metadata: { user_id: buyer.id } } } }, 0);
  const old = await webhook.handleStripeWebhook(new Request('https://secondwrench.test/api/stripe/webhook', {
    method: 'POST',
    headers: { 'stripe-signature': 't=' + (stamp - 1000) + ',v1=' + billing.signStripePayload(stale.body, billEnv.STRIPE_WEBHOOK_SECRET, stamp - 1000) },
    body: stale.body
  }), { env: billEnv, store: billUsers, now: () => new Date(clock) });
  assert(old.status === 400, 'an old signature is rejected');

  const dom = new JSDOM('<!doctype html><head></head><body></body>', { url: 'https://secondwrench.co/?preview=invite-one' });
  const assigned = [];
  try { dom.window.location.assign = url => { assigned.push(String(url)); }; } catch (err) { /* jsdom may keep assign read-only */ }
  const disclosureText = meter.disclosureText(billEnv);
  dom.window.fetch = (url, init) => {
    const target = String(url);
    if (target === '/api/ask' && (!init || init.method === 'GET')) {
      return Promise.resolve({ ok: true, status: 200, json: async () => ({ ok: true, preview: true }) });
    }
    if (target === '/api/auth/session') {
      return Promise.resolve({ ok: true, status: 200, json: async () => ({
        ok: true, authEnabled: true, signedIn: true, email: 'buyer@example.com', entitled: false,
        billingEnabled: true, metering: true, answersLeft: 150, disclosure: disclosureText
      }) });
    }
    if (target === '/api/billing/checkout') {
      const wanted = dom.window.__stripeUrl || 'https://evil.example/phish';
      return Promise.resolve({ ok: true, status: 200, json: async () => ({ ok: true, url: wanted }) });
    }
    return Promise.resolve({ ok: false, status: 404, json: async () => ({}) });
  };
  const panel = await chat.mountIfPreview(dom.window.document, { aiChatEnabled: false });
  await new Promise(resolve => setTimeout(resolve, 30));
  assert(panel && dom.window.document.querySelector('.ask-credit').textContent === 'Powered by Claude', 'preview shows the plain-text credit');
  assert(!dom.window.document.querySelector('.ask-credit img') && !dom.window.document.querySelector('a[href*="anthropic"]'), 'no Anthropic logo or link');
  assert(!dom.window.document.querySelector('input[type="password"]'), 'the panel has no password field');
  const note = dom.window.document.querySelector('.ask-disclosure');
  const button = dom.window.document.querySelector('.ask-subscribe');
  assert(note && button && note.nextElementSibling === button && note.hidden === false, 'the renewal disclosure sits with the subscribe button');
  assert(note.textContent === disclosureText, 'the panel shows the server disclosure');
  button.click();
  await new Promise(resolve => setTimeout(resolve, 30));
  assert(!assigned.some(url => url.includes('evil.example')) && dom.window.location.hostname === 'secondwrench.co', 'a non-Stripe URL is not opened');
  dom.window.__stripeUrl = 'https://checkout.stripe.com/c/pay/cs_test_ui';
  button.click();
  await new Promise(resolve => setTimeout(resolve, 30));
  assert(chat.stripeAssignTarget('https://checkout.stripe.com/c/pay/cs_test_ui').startsWith('https://checkout.stripe.com/') && chat.stripeAssignTarget('https://evil.example/phish') === '', 'only Stripe hosts are navigation targets');
  if (assigned.length) assert(assigned[assigned.length - 1] === 'https://checkout.stripe.com/c/pay/cs_test_ui', 'subscribe navigates to Checkout');

  if (failed) {
    console.error(failed + ' failed');
    process.exit(1);
  }
  console.log('ask account checks passed');
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
