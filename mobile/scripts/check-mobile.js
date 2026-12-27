'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const mobileRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(mobileRoot, '..');
let failed = 0;

function assert(cond, msg) {
  if (!cond) {
    failed += 1;
    console.error('FAIL', msg);
  }
}

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function walk(dir, files = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(full, files);
    else files.push(full);
  }
  return files;
}

const config = JSON.parse(fs.readFileSync(path.join(mobileRoot, 'vendor/config.json'), 'utf8'));
for (const flag of ['advancedRepairsEnabled', 'catalogEnabled', 'referralEnabled', 'aiChatEnabled']) {
  assert(config[flag] === false, flag + ' stays false in the mobile config');
}

const webConfig = fs.readFileSync(path.join(repoRoot, 'assets/config.js'), 'utf8');
for (const flag of ['advancedRepairsEnabled', 'catalogEnabled', 'referralEnabled', 'aiChatEnabled']) {
  assert(new RegExp(flag + ':\\s*false').test(webConfig), 'website ' + flag + ' stays false');
}

const manifest = JSON.parse(fs.readFileSync(path.join(mobileRoot, 'vendor/manifest.json'), 'utf8'));
for (const [rel, hash] of Object.entries(manifest.hashes)) {
  const source = path.join(repoRoot, rel);
  const copied = path.join(mobileRoot, 'vendor', rel);
  assert(fs.existsSync(copied), 'vendor copy exists for ' + rel);
  assert(sha256(source) === hash, 'vendor hash matches source for ' + rel);
  assert(sha256(copied) === hash, 'copied engine matches source for ' + rel);
}

global.SW_CONFIG = {
  advancedRepairsEnabled: false,
  aiThermostatEnabled: false,
  mirrorsEnabled: false,
  stageLatchStepsEnabled: false,
  contentVersion: config.contentVersion,
  breakerResetOnceEnabled: true,
  tsAnalogWave3Enabled: true,
  tsBlankScreenV2Enabled: true,
  catalogEnabled: false,
  referralEnabled: false,
  aiChatEnabled: false
};

const F = require(path.join(mobileRoot, 'vendor/assets/flow.js'));
assert(Object.keys(F.nodes).length > 200, 'engine loaded website nodes');
assert(Object.keys(F.results).length > 200, 'engine loaded website results');

function play(choices, mode) {
  const state = F.create('', mode || 'test');
  for (const choice of choices) {
    if (state.result) break;
    const meta = choice === 'agree_18_terms'
      ? { agreed: true, termsVersion: config.termsVersion, privacyVersion: config.privacyVersion }
      : {};
    if (state.node === 'sw.intake.system_type') F.selectSystem(state, choice, meta);
    else F.answer(state, choice, meta);
  }
  return state;
}

const ac = play(['co_no', 'none_of_these', 'agree_18_terms', 'cooling_only_ac']);
assert(ac.product === 'ac' && ac.node === 'ac.cool.intake.system_confirm', 'central AC path enters the website tree');

const hp = play(['co_no', 'none_of_these', 'agree_18_terms', 'heat_pump']);
assert(hp.product === 'hp', 'heat pump path enters the website tree');
assert(hp.node !== 'ac.cool.power.breaker_reset_gate', 'heat-pump start does not open a breaker reset');

const gas = play(['co_yes']);
assert(gas.result, 'CO yes ends at a stop result from the website tree');
const shown = F.presentResult(gas);
assert(shown && (shown.tier === 'Emergency' || shown.outcome === 'emergency_exit'), 'CO stop is an emergency result');

const uiFiles = walk(path.join(mobileRoot, 'src')).filter(file => /\.(ts|tsx)$/.test(file));
const uiText = uiFiles.map(file => fs.readFileSync(file, 'utf8')).join('\n');
assert(!/\bAsk Second Wrench\b/.test(uiText), 'mobile UI does not mention Ask chat');
assert(!/\breferral\b/i.test(uiText), 'mobile UI does not mention referrals');
assert(!/\bcatalog\b/i.test(uiText), 'mobile UI does not mention the catalog');
assert(!/advanced repair/i.test(uiText), 'mobile UI does not offer advanced repairs');
assert(!['Lon' + 'nie', 'West' + 'fall', 'Don' + 'nie'].some(name => uiText.includes(name)), 'mobile UI keeps personal identity off public screens');
const publicCopy = uiText
  .replace(/SafeAreaView/g, '')
  .replace(/react-native-safe-area-context/g, '')
  .replace(/styles\.safe\b/g, '')
  .replace(/\bsafe:/g, '')
  .replace(/Safety/g, '')
  .replace(/safety/g, '');
assert(!/\bsafe\b/.test(publicCopy), 'mobile UI does not use safe as an adjective');

const appJson = JSON.parse(fs.readFileSync(path.join(mobileRoot, 'app.json'), 'utf8'));
assert(appJson.expo.name === 'Second Wrench', 'display name is Second Wrench');
assert(appJson.expo.ios.bundleIdentifier === 'co.secondwrench.app', 'iOS bundle id');
assert(appJson.expo.android.package === 'co.secondwrench.app', 'Android package');
assert(appJson.expo.extra.organization === 'Second Wrench LLC', 'organization metadata');
assert(appJson.expo.extra.supportEmail === 'support@secondwrench.co', 'public support email');

const legal = JSON.parse(fs.readFileSync(path.join(mobileRoot, 'vendor/legal.json'), 'utf8'));
assert(legal.terms && legal.privacy && legal.safety, 'legal pages were extracted from the website');
assert(/pressure washer/i.test(JSON.stringify(legal.safety)), 'safety page keeps the condenser pressure-washer limit');
assert(/support@secondwrench.co/.test(JSON.stringify(legal.terms)), 'terms keep the public support email');

if (failed) {
  console.error(failed + ' mobile checks failed');
  process.exit(1);
}
console.log('Mobile checks passed.');
