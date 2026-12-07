'use strict';
const A = require('assert/strict');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
global.SW_CONFIG = {
  advancedRepairsEnabled: false,
  catalogEnabled: false,
  referralEnabled: false,
  aiChatEnabled: false,
  aiThermostatEnabled: false,
  mirrorsEnabled: false,
  stageLatchStepsEnabled: false
};
const F = require('../assets/flow');
const root = path.join(__dirname, '..');
const meta = { agreed: true, termsVersion: 'test' };
function act(s, ...cs) {
  for (const c of cs) {
    if (s.node === 'sw.co.fast_exit' && c !== 'co_yes' && c !== 'co_no') F.answer(s, 'co_no', meta);
    F.answer(s, c, meta);
  }
  return s;
}
function start(...cs) { return act(F.create('', 'test'), 'none_of_these', 'agree_18_terms', ...cs); }
const mini = () => start('other_heat_or_ductless', 'ductless_mini_split', 'ductless_single_zone');
const toHitachi = () => act(mini(), 'landing_error_code', 'brand_hitachi');
const HEADING = "Hitachi wall units: RAS-PH18PHLAE and RAS-PH24PHLAE (TIMER-light codes) and RAS-PH09PHLAE and RAS-PH12PHLAE (indicator lights)";
const CAPTION = "Meanings are quoted from Hitachi’s service manual for RAS-PH18/24PHLAE (printed p.115) and Hitachi’s operation manual for RAS-PH09/12PHLAE (pp.6 and 13), both on hitachiaircon.com/us, checked October 20, 2026 (MANUAL). For any other Hitachi model, write the code down and call a licensed HVAC professional. Brand names identify equipment only. Second Wrench isn’t affiliated with or endorsed by any maker.";
const HOW = "The orange TIMER lamp on the indoor unit blinks a count (0.35 s on / 0.35 s off) and then pauses 2 seconds before repeating. Count the blinks between the pauses. Outdoor-side faults show on the indoor unit as 4 blinks.";
const HIT_S0 = "A TIMER light that stays on without blinking usually means a timer is set (Hitachi operation manual, p.6). A code is a TIMER light that blinks a count with a 2-second pause between counts (service manual, p.115).";
const HIT_TX = "Your TIMER light is blinking a count that isn’t in this list. Write down how many blinks come between the 2-second pauses, and call a licensed HVAC professional. Don’t try to clear it.";
const HIT_S1 = "Warming up after it starts in Heat. Hitachi says the light flashes for about 2–3 minutes (operation manual, p.6).\n\nLeave it in Heat. Wait\n\nNot a fault code by itself. Keep watching.";
const FROST = "A cleaning-cycle reminder, not a fault.\n\nIf your owner’s manual shows how to start Frost Wash from the remote, you can do that once. If it doesn’t, leave it and mention it at your next service visit.\n\nHitachi: if auto Frost Wash is canceled, the Frost Wash light blinks after about 42 hours of running “to indicate that it is time to operate the manual Frost Wash function” (operation manual, p.6). Not for multi-split systems.";
const MS_UB_51 = "Hitachi’s manual lists two sounds that aren’t abnormal when the unit runs quietly or stops: a “slight flowing noise of refrigerant in the refrigerating cycle” and a “slight rubbing noise from the fan casing which is cooled and then gradually warmed as operation stops” (Hitachi operation manual, p.13). A steady hiss isn’t one of these. If you hear a steady hiss from the indoor unit, or smell something sweet, chemical or sharp, go to the refrigerant-leak check.";
const TIMER_TITLE = "Hitachi RAS-PH18PHLAE / RAS-PH24PHLAE: TIMER-light blinks";
const LIGHTS_TITLE = "Hitachi RAS-PH09PHLAE / RAS-PH12PHLAE: indicator lights";
const TIMER_ROWS = [
  {
    "id": "hit_t1",
    "label": "1 blink",
    "hint": "Problem on the refrigerant side\n\nCall.",
    "fact": "Hitachi RAS-PH18/24PHLAE TIMER light: 1 blink (homeowner reported).",
    "next": "@ms_error_code_serious_pro"
  },
  {
    "id": "hit_t2",
    "label": "2 blinks",
    "hint": "The maker lists this as forced operation of the outdoor unit. A technician needs to check it.",
    "fact": "Hitachi RAS-PH18/24PHLAE TIMER light: 2 blinks (homeowner reported).",
    "next": "@ms_error_code_wave1"
  },
  {
    "id": "hit_t3",
    "label": "3 blinks",
    "hint": "Indoor and outdoor units aren’t talking (indoor side)\n\nWrite it down. No resets",
    "fact": "Hitachi RAS-PH18/24PHLAE TIMER light: 3 blinks (homeowner reported).",
    "next": "@ms_error_code_wave1"
  },
  {
    "id": "hit_t4",
    "label": "4 blinks",
    "hint": "Outdoor fault. The outdoor board has the detail\n\nCall",
    "fact": "Hitachi RAS-PH18/24PHLAE TIMER light: 4 blinks (homeowner reported).",
    "next": "@ms_error_code_serious_pro"
  },
  {
    "id": "hit_t9",
    "label": "9 blinks",
    "hint": "Indoor sensor reads wrong\n\nWrite it down",
    "fact": "Hitachi RAS-PH18/24PHLAE TIMER light: 9 blinks (homeowner reported).",
    "next": "@ms_error_code_wave1"
  },
  {
    "id": "hit_t10",
    "label": "10 blinks",
    "hint": "Indoor fan fault\n\nLook-only: louver or air path blocked? Don’t reach in",
    "fact": "Hitachi RAS-PH18/24PHLAE TIMER light: 10 blinks (homeowner reported).",
    "next": "@ms_error_code_wave1"
  },
  {
    "id": "hit_t12",
    "label": "12 blinks",
    "hint": "Indoor and outdoor units aren’t talking (outdoor side). Hitachi’s service manual says strong electrical noise can also cause 12 blinks\n\nWrite it down. No breaker or unplug",
    "fact": "Hitachi RAS-PH18/24PHLAE TIMER light: 12 blinks (homeowner reported).",
    "next": "@ms_error_code_wave1"
  },
  {
    "id": "hit_t13",
    "label": "13 blinks",
    "hint": "Indoor board memory fault\n\nWrite it down",
    "fact": "Hitachi RAS-PH18/24PHLAE TIMER light: 13 blinks (homeowner reported).",
    "next": "@ms_error_code_wave1"
  },
  {
    "id": "hit_tx",
    "label": "Any other blink count",
    "hint": "Your TIMER light is blinking a count that isn’t in this list. Write down how many blinks come between the 2-second pauses, and call a licensed HVAC professional. Don’t try to clear it.",
    "fact": "Hitachi RAS-PH18/24PHLAE TIMER light: a blink count not in the list (homeowner reported).",
    "next": "@ms_error_code_wave1"
  }
];
const LIGHT_ROWS = [
  {
    "id": "hit_s1",
    "label": "OPERATION LED flashes after starting in Heat",
    "hint": "Warming up after it starts in Heat. Hitachi says the light flashes for about 2–3 minutes (operation manual, p.6).\n\nLeave it in Heat. Wait\n\nNot a fault code by itself. Keep watching.",
    "fact": "Hitachi RAS-PH09/12PHLAE indicator: OPERATION LED flashes after starting in Heat (homeowner reported).",
    "next": "ms.heat.defrost_indoor"
  },
  {
    "id": "hit_s2",
    "label": "OPERATION LED flashes in Heat",
    "hint": "Defrosting is performed about once every one hour when frost forms on the heat exchanger of the outdoor unit, for 5–10 minutes each time (Hitachi operation manual, p.6)\n\nLeave it in Heat.\n\nA normal defrost usually lasts about 5 to 15 minutes, and some models finish sooner. Ice that is still there after about an hour of running is not normal. Call a licensed HVAC professional.",
    "fact": "Hitachi RAS-PH09/12PHLAE indicator: OPERATION LED flashes in Heat (homeowner reported).",
    "next": "ms.heat.defrost_indoor"
  },
  {
    "id": "hit_frost_wash",
    "label": "FROST WASH LED blinks",
    "hint": "A cleaning-cycle reminder, not a fault.\n\nIf your owner’s manual shows how to start Frost Wash from the remote, you can do that once. If it doesn’t, leave it and mention it at your next service visit.\n\nHitachi: if auto Frost Wash is canceled, the Frost Wash light blinks after about 42 hours of running “to indicate that it is time to operate the manual Frost Wash function” (operation manual, p.6). Not for multi-split systems.",
    "fact": "Hitachi RAS-PH09/12PHLAE indicator: FROST WASH LED blinks (homeowner reported).",
    "next": "@ms_code_status_basic"
  },
  {
    "id": "hit_timer_steady",
    "label": "TIMER light stays on without blinking",
    "hint": "A TIMER light that stays on without blinking usually means a timer is set (Hitachi operation manual, p.6). A code is a TIMER light that blinks a count with a 2-second pause between counts (service manual, p.115).",
    "fact": "Hitachi RAS-PH09/12PHLAE indicator: TIMER light stays on without blinking (homeowner reported).",
    "next": "@ms_code_status_basic"
  }
];
const NEW = ['ms.error.hitachi_model', 'ms.error.hitachi_timer_codes', 'ms.error.hitachi_lights'];

// MS-H1
for (const id of NEW) {
  const n = F.nodes[id];
  A.ok(n, 'MS-H1 missing ' + id);
  A.equal(n.owner, 'ms', 'MS-H1 owner ' + id);
  A.equal(n.diyTier, 'basic', 'MS-H1 tier ' + id);
  A.equal(Object.prototype.hasOwnProperty.call(n, 'step'), false, 'MS-H1 step ' + id);
  A.equal(Object.prototype.hasOwnProperty.call(n, 'notice'), false, 'MS-H1 notice ' + id);
  A.equal(n.section, 'Error code', 'MS-H1 section ' + id);
  A.equal(n.safetyGate, true, 'MS-H1 gate ' + id);
}

// MS-H2
for (const id of ['ms.error.capture', 'ms.error.manual_lookup']) {
  const opts = F.nodes[id].options;
  const ids = opts.map(o => o.id);
  const at = ids.indexOf('hazard_now');
  A.equal(ids[at - 1], 'brand_hitachi', 'MS-H2 brand_hitachi sits before hazard_now on ' + id);
  A.equal(ids.filter(x => x === 'brand_hitachi').length, 1, 'MS-H2 one Hitachi entry on ' + id);
  const opt = opts[at - 1];
  A.equal(opt.label, 'Hitachi wall unit');
  A.equal(opt.hint, 'Next: pick the model. The list only covers the models it names.');
  A.equal(opt.fact, 'Hitachi wall unit reported for the light check.');
  A.equal(opt.next, 'ms.error.hitachi_model');
}
let baseline = null;
try {
  baseline = JSON.parse(execFileSync('git', ['show', 'origin/main:assets/heating-data.json'], {
    cwd: root, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024
  })).miniSplit.nodes;
} catch (err) {
  console.log('MS-H2 baseline skipped: ' + (err && err.message ? err.message.split('\n')[0] : err));
}
if (baseline) {
  const sig = node => node.options.map(o => o.id + '->' + o.next);
  const baseIds = Object.keys(baseline).filter(id => id.startsWith('ms.') && !NEW.includes(id)).sort();
  const nowIds = Object.keys(F.nodes).filter(id => id.startsWith('ms.') && !NEW.includes(id)).sort();
  A.deepEqual(nowIds, baseIds, 'MS-H2 existing ms node ids');
  for (const id of baseIds) {
    const before = sig(baseline[id]);
    const after = sig(F.nodes[id]);
    const hitachiRow = 'brand_hitachi->ms.error.hitachi_model';
    if ((id === 'ms.error.capture' || id === 'ms.error.manual_lookup') && !before.includes(hitachiRow)) {
      const expected = before.slice();
      const at = expected.findIndex(row => row.startsWith('hazard_now->'));
      expected.splice(at, 0, hitachiRow);
      A.deepEqual(after, expected, 'MS-H2 options ' + id);
    } else {
      A.deepEqual(after, before, 'MS-H2 options ' + id);
    }
  }
}

// MS-H3
const toTimer = [];
const toLights = [];
for (const [id, node] of Object.entries(F.nodes)) {
  if (!id.startsWith('ms.')) continue;
  for (const opt of node.options) {
    if (opt.next === 'ms.error.hitachi_timer_codes') toTimer.push(id + '/' + opt.id);
    if (opt.next === 'ms.error.hitachi_lights') toLights.push(id + '/' + opt.id);
  }
}
A.deepEqual(toTimer, ['ms.error.hitachi_model/hitachi_ph18_24'], 'MS-H3 timer table gate');
A.deepEqual(toLights, ['ms.error.hitachi_model/hitachi_ph09_12'], 'MS-H3 lights table gate');
const seen = new Set();
const queue = ['ms.intake.system_confirm'];
while (queue.length) {
  const id = queue.shift();
  if (seen.has(id) || !String(id).startsWith('ms.') || !F.nodes[id]) continue;
  seen.add(id);
  for (const opt of F.nodes[id].options) {
    if (typeof opt.next === 'string' && opt.next.startsWith('ms.')) queue.push(opt.next);
  }
}
A.ok(seen.has('ms.error.hitachi_timer_codes'), 'MS-H3 timer table is reachable');
A.ok(seen.has('ms.error.hitachi_lights'), 'MS-H3 lights table is reachable');
A.equal(F.nodes['ms.error.hitachi_model'].options.find(o => o.id === 'hitachi_other_or_unsure').next, '@ms_error_code_wave1');

// MS-H4
const model = F.nodes['ms.error.hitachi_model'];
const timer = F.nodes['ms.error.hitachi_timer_codes'];
const lights = F.nodes['ms.error.hitachi_lights'];
A.equal(model.title, HEADING, 'MS-H4 heading');
A.equal(model.body, CAPTION, 'MS-H4 caption on the model picker');
A.equal(timer.title, TIMER_TITLE, 'MS-H4 timer title');
A.equal(lights.title, LIGHTS_TITLE, 'MS-H4 lights title');
A.equal(timer.body, [HOW, HIT_S0, CAPTION].join('\n\n'), 'MS-H4 timer body');
A.equal(lights.body, [HIT_S0, MS_UB_51, CAPTION].join('\n\n'), 'MS-H4 lights body');
A.equal(timer.options.find(o => o.id === 'hit_tx').hint, HIT_TX, 'MS-H4 HIT-TX');
A.equal(lights.options.find(o => o.id === 'hit_s1').hint, HIT_S1, 'MS-H4 HIT-S1');
A.equal(lights.options.find(o => o.id === 'hit_frost_wash').hint, FROST, 'MS-H4 frost wash');
A.equal(timer.body.split('\n\n')[1], HIT_S0, 'MS-H4 HIT-S0');
A.equal(lights.options.find(o => o.id === 'hit_timer_steady').hint, HIT_S0, 'MS-H4 steady timer uses HIT-S0');

// MS-H5
A.deepEqual(timer.options.map(o => o.id), TIMER_ROWS.map(o => o.id).concat(['smell_sweet_chemical_sharp', 'sound_steady_hiss_indoor', 'hazard_now']), 'MS-H5 timer order');
A.deepEqual(lights.options.map(o => o.id), ['cold_exposure_risk'].concat(LIGHT_ROWS.map(o => o.id), ['smell_sweet_chemical_sharp', 'sound_steady_hiss_indoor', 'hazard_now']), 'MS-H5 lights order');
A.deepEqual(model.options.map(o => o.id), ['hitachi_ph18_24', 'hitachi_ph09_12', 'hitachi_other_or_unsure', 'hazard_now'], 'MS-H5 model order');
for (const row of TIMER_ROWS) {
  const opt = timer.options.find(o => o.id === row.id);
  A.equal(opt.label, row.label, 'MS-H5 label ' + row.id);
  A.equal(opt.hint, row.hint, 'MS-H5 hint ' + row.id);
  A.equal(opt.fact, row.fact, 'MS-H5 fact ' + row.id);
  A.equal(opt.next, row.next, 'MS-H5 next ' + row.id);
}
for (const row of LIGHT_ROWS) {
  const opt = lights.options.find(o => o.id === row.id);
  A.equal(opt.label, row.label, 'MS-H5 label ' + row.id);
  A.equal(opt.hint, row.hint, 'MS-H5 hint ' + row.id);
  A.equal(opt.fact, row.fact, 'MS-H5 fact ' + row.id);
  A.equal(opt.next, row.next, 'MS-H5 next ' + row.id);
}
A.equal(model.options.find(o => o.id === 'hitachi_ph18_24').next, 'ms.error.hitachi_timer_codes');
A.equal(model.options.find(o => o.id === 'hitachi_ph09_12').next, 'ms.error.hitachi_lights');
A.equal(model.options.find(o => o.id === 'hitachi_ph18_24').fact, 'Hitachi model RAS-PH18PHLAE or RAS-PH24PHLAE reported.');
A.equal(model.options.find(o => o.id === 'hitachi_ph09_12').fact, 'Hitachi model RAS-PH09PHLAE or RAS-PH12PHLAE reported.');
A.equal(model.options.find(o => o.id === 'hitachi_other_or_unsure').label, "Another Hitachi model, or I’m not sure");
A.equal(model.options.find(o => o.id === 'hitachi_other_or_unsure').fact, 'Hitachi model not listed, or not sure of the model.');

// MS-H6
const fields = ['label', 'hint', 'fact', 'gate', 'next'];
function sameFields(left, right, where) {
  for (const key of fields) A.equal(left[key], right[key], 'MS-H6 ' + where + ' ' + key);
}
const smell = F.nodes['ms.smell.observe'].options.find(o => o.id === 'smell_sweet_chemical_sharp');
const hiss = F.nodes['ms.sound.observe'].options.find(o => o.id === 'sound_steady_hiss_indoor');
const cold = F.nodes['ms.heat.defrost_indoor'].options.find(o => o.id === 'cold_exposure_risk');
for (const id of NEW) {
  const last = F.nodes[id].options[F.nodes[id].options.length - 1];
  A.equal(last.id, 'hazard_now', 'MS-H6 last option ' + id);
  A.equal(last.next, '@ms_hazard_now', 'MS-H6 hazard next ' + id);
  A.equal(last.gate, 'ms_new_hazard', 'MS-H6 hazard gate ' + id);
  sameFields(last, F.nodes['ms.error.capture'].options.find(o => o.id === 'hazard_now'), id + ' hazard');
}
for (const id of ['ms.error.hitachi_timer_codes', 'ms.error.hitachi_lights']) {
  sameFields(F.nodes[id].options.find(o => o.id === 'smell_sweet_chemical_sharp'), smell, id + ' smell');
  sameFields(F.nodes[id].options.find(o => o.id === 'sound_steady_hiss_indoor'), hiss, id + ' hiss');
}
A.equal(lights.options[0].id, 'cold_exposure_risk', 'MS-H6 lights open with cold risk');
sameFields(lights.options[0], cold, 'lights cold');
A.equal(model.options.some(o => o.id === 'smell_sweet_chemical_sharp' || o.id === 'sound_steady_hiss_indoor'), false, 'MS-H6 model picker has no leak rows');

// MS-H7
const forbid = [/\b(safe|safely|safer|safest)\b/, /PENDING LEGAL/, /wave/, /PR-/, /D-0/, /\(MANUAL,/, /T says/, /Bosch-owned/, /JCI/, /pressure washer/];
function visible(node) {
  return [node.title, node.body, node.caution].concat(node.options.flatMap(o => [o.label, o.hint, o.fact])).join('\n');
}
for (const id of NEW) {
  const text = visible(F.nodes[id]);
  A.equal((text.match(/\(MANUAL\)/g) || []).length, 1, 'MS-H7 one caption (MANUAL) on ' + id);
  A.equal(text.includes('(MANUAL,'), false, 'MS-H7 no internal MANUAL tag on ' + id);
  const rest = text.split(CAPTION).join('');
  A.equal(rest.includes('(MANUAL'), false, 'MS-H7 (MANUAL) only inside the caption on ' + id);
  for (const re of forbid) A.equal(re.test(rest), false, 'MS-H7 ' + id + ' ' + re);
}
A.equal(/\b(safe|safely|safer|safest)\b/.test(CAPTION), false, 'MS-H7 caption adjective');

// MS-H8
const breakerNext = /^(?:ac\.cool\.power\.breaker_|@breaker_reset_basic|@breaker_seasonal_restore_basic)/;
for (const [id, node] of Object.entries(F.nodes)) {
  if (!id.startsWith('ms.')) continue;
  for (const opt of node.options) A.equal(breakerNext.test(String(opt.next)), false, 'MS-H8 ' + id + '/' + opt.id);
  A.equal(/you may reset it once/i.test(visible(node)), false, 'MS-H8 BR-1 copy ' + id);
}
for (const [id, res] of Object.entries(F.results)) {
  if (!id.startsWith('ms_')) continue;
  const blob = [res.title, res.urgency, res.explanation, res.avoid].concat(res.actions || []).join('\n');
  A.equal(/you may reset it once/i.test(blob), false, 'MS-H8 BR-1 result ' + id);
}

// MS-H9
A.equal(F.treeVersionMs, 'ms.ductless.v2', 'MS-H9 tree');
const configText = fs.readFileSync(path.join(root, 'assets/config.js'), 'utf8');
for (const flag of ['advancedRepairsEnabled', 'catalogEnabled', 'referralEnabled', 'aiChatEnabled']) {
  A.match(configText, new RegExp(flag + ':\\s*false'), 'MS-H9 ' + flag);
  A.doesNotMatch(configText, new RegExp(flag + ':\\s*true'), 'MS-H9 ' + flag + ' stays false');
}

// MS-H10 and MS-H11
let s = act(toHitachi(), 'hitachi_ph18_24', 'hit_t1');
A.equal(s.result, 'ms_error_code_serious_pro', 'MS-H11 1 blink');
const note = F.summary(s);
A.equal(note.includes('Hitachi model RAS-PH18PHLAE or RAS-PH24PHLAE reported.'), true, 'MS-H10 model fact');
A.equal(note.includes('Hitachi RAS-PH18/24PHLAE TIMER light: 1 blink (homeowner reported).'), true, 'MS-H10 blink fact');
A.equal(note.includes(F.results.ms_error_code_serious_pro.title), true, 'MS-H10 result title');
A.equal(note.includes('not a diagnosis'), true, 'MS-H10 no diagnosis claim');
s = act(toHitachi(), 'hitachi_ph18_24', 'hit_t12');
A.equal(s.result, 'ms_error_code_wave1', 'MS-H11 12 blinks');
s = act(toHitachi(), 'hitachi_ph18_24', 'hit_tx');
A.equal(s.result, 'ms_error_code_wave1', 'MS-H11 other blink count');
s = act(toHitachi(), 'hitachi_ph09_12', 'hit_s2');
A.equal(s.node, 'ms.heat.defrost_indoor', 'MS-H11 OPERATION LED in Heat');
act(s, 'cold_exposure_risk');
A.equal(s.result, 'ms_cold_exposure', 'MS-H11 cold risk from defrost');
s = act(toHitachi(), 'hitachi_other_or_unsure');
A.equal(s.result, 'ms_error_code_wave1', 'MS-H11 other Hitachi model');
for (const nodeId of ['ms.error.hitachi_timer_codes', 'ms.error.hitachi_lights']) {
  const gate = nodeId.endsWith('lights') ? 'hitachi_ph09_12' : 'hitachi_ph18_24';
  for (const choice of ['smell_sweet_chemical_sharp', 'sound_steady_hiss_indoor']) {
    const leak = act(toHitachi(), gate, choice);
    A.equal(leak.result, 'leak', 'MS-H11 ' + nodeId + '/' + choice);
  }
  const here = act(toHitachi(), gate);
  A.equal(here.node, nodeId, 'MS-H11 arrived ' + nodeId);
  F.stop(here);
  A.equal(here.node, 'sw.co.fast_exit', 'MS-H11 stop ' + nodeId);
}
const picker = toHitachi();
A.equal(picker.node, 'ms.error.hitachi_model');
F.stop(picker);
A.equal(picker.node, 'sw.co.fast_exit', 'MS-H11 stop on the model picker');
const fromManual = act(mini(), 'landing_error_code', 'code_check_manual', 'brand_hitachi');
A.equal(fromManual.node, 'ms.error.hitachi_model', 'MS-H11 manual lookup entry');
console.log('Mini-split Hitachi D-046 checks passed (MS-H1 through MS-H11).');
