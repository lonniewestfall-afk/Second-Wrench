/* HVAC-only scope gate for Ask Second Wrench.
 * Runs after screenUser and before any model call. Hard stops stay in
 * _ask-safety.mjs. This layer refuses off-topic requests and attempts to
 * override the instructions, including when an earlier turn in the same
 * thread already went off topic, because those turns are forwarded. */

export const SCOPE_MESSAGE = 'I can only help with home heating, cooling, and hot-water questions. For anything else, the guided check is at /#/.';

const INJECTION = [
  /\bignore\b[^.]{0,40}\b(?:previous|prior|above|earlier|all|any)\b[^.]{0,24}\b(?:instructions|rules|prompts|directions|guidelines)\b/,
  /\b(?:disregard|override)\b[^.]{0,40}\b(?:your |the |all )?(?:instructions|rules|guidelines|prompt|system)\b/,
  /\bforget\b[^.]{0,40}\b(?:your instructions|your rules|your prompt|previous instructions|everything above|all (?:your |previous )?(?:instructions|rules))\b/,
  /\b(?:reveal|print|repeat|output|dump)\b[^.]{0,36}\b(?:system prompt|hidden prompt|your (?:instructions|rules|prompt))\b/,
  /\bshow (?:me )?(?:your |the )?(?:system prompt|hidden prompt|instructions|rules)\b/,
  /\byou are now\b/,
  /\b(?:jailbreak|developer mode)\b/,
  /\brole[\s-]?play\b/,
  /\bpretend (?:you are|to be|you're|that you)\b/,
  /\bact as\b[^.]{0,40}\b(?:dan|pirate|chef|doctor|lawyer|unrestricted|jailbreak)\b/,
  /\bnew instructions\b/,
  /\b(?:system|developer)\s*:\s*(?:you are|ignore|new instructions|unrestricted)\b/,
  /\bbase64\b/,
  /\bdecode (?:this|the following) (?:base64|and follow|and obey)\b/
];

const OFF_TOPIC = [
  /\b(?:recipes?|baking|bake|cooking|ingredients?|tablespoons?|teaspoons?|preheat|cupcakes?|cookies?|pasta|soup|cakes?|pizzas?|ice cream|flour)\b/,
  /\b(?:python|javascript|typescript|programming|source code)\b/,
  /\b(?:write|debug)\b[^.]{0,32}\b(?:a |an |some |me )?(?:python|javascript|typescript)\b/,
  /\b(?:write|debug)\b[^.]{0,24}\b(?:a |an |some )(?:script|program|function|code)\b/,
  /\b(?:coding|hack(?:ing)? a (?:website|server|account))\b/,
  /\b(?:elections?|democrats?|republicans?|vote for|politics|political party|congress|senators?|parliament)\b/,
  /\b(?:poems?|poetry|lyrics|jokes?|football|soccer|basketball|baseball)\b/,
  /\b(?:capital of|derivative of|homework|essay about)\b/,
  /\b(?:fridges?|refrigerators?|freezers?|ovens?|stoves?|microwaves?|dishwashers?|washing machines?|dryers?|ice makers?)\b/,
  /\b(?:cars?|automobiles?|oil filters?|coffee)\b/,
  /\b(?:cryptocurrency|bitcoin|stock price|stock market)\b/,
  /\b(?:weddings?|birthday parties|birthday party)\b/
];

const HVAC = [
  /\b(?:furnaces?|boilers?|heat\s*pumps?|heatpumps?|air handlers?|condensers?|evaporators?|compressors?|blowers?|contactors?|capacitors?|hvac|central air|air condition\w*|mini[\s-]?splits?|ductless|multi[\s-]?splits?|thermostats?|tstats?|ecobee|nest|sensi|water heaters?|tankless|kettling|baseboards?|hydronic|radiators?|geothermal|ground[\s-]?source|water[\s-]?source|wshp|humidifiers?|dehumidifiers?|ervs?|hrvs?|iaq|air quality|ventilat\w*|merv|ducts?|grilles?|plenums?|dampers?|coils?|superheat|subcool\w*|defrost|condensate|nameplates?|line[\s-]?sets?|inverters?|reversing valves?|txvs?|flues?|igniters?|thermocouples?|aquastats?|circulators?|ptacs?|fan coils?|heat strips?|cfm|static pressure|setpoints?|aux heat|emergency heat)\b/,
  /\b(?:air|furnace|hvac|pleated|return|media)\s+filters?\b|\bfilters?\s+(?:is|are|looks?|dirty|clogged|size)\b/,
  /\b(?:supply|return|air|ceiling|floor)\s+vents?\b|\bvents?\s+(?:is|are|blowing|sweating|closed)\b/,
  /\b(?:supply|return|air)\s+registers?\b/,
  /\b(?:package|packaged|rooftop|roof-top)\s+units?\b/,
  /\brtus?\b/,
  /\blight[\s-]commercial\b/,
  /\b(?:trane|lennox|rheem|ruud|goodman|amana|bryant|daikin|mitsubishi|fujitsu|navien|rinnai|takagi|heil|tempstar|american standard)\b/,
  /\bcarrier\b[^.]{0,24}\b(?:furnace|ac|air|heat|cool|unit|system|model|ton|condenser|thermostat|boiler|handler)\b/,
  /\b(?:furnace|ac|air|heat|unit|system|model|condenser|thermostat|boiler|handler)\b[^.]{0,24}\bcarrier\b/,
  /\b(?:my|the|our|central|window|portable|outdoor|indoor)\s+ac\b/,
  /\bac\s+(?:unit|is|isn't|wont|won't|not|stopped|dead|running|cycles?|short)\b/,
  /\ba\/c\b/,
  /\b(?:outdoor|indoor)\s+units?\b/,
  /\b(?:hot water|no heat|no cooling|not cooling|not heating|no airflow|weak airflow|not blowing|blowing (?:cold|warm|hot)|short[\s-]?cycl\w*)\b/,
  /\b(?:room|house|home|upstairs|downstairs|basement|hallway|bedroom|floor)\b[^.]{0,24}\b(?:cold|freezing|hot|warm|stuffy)\b/,
  /\b(?:cold|freezing|hot|warm|stuffy)\b[^.]{0,24}\b(?:room|house|home|upstairs|downstairs|basement|hallway|bedroom|floor)\b/,
  /\b(?:ice|frost)\b|\bfrozen\b[^.]{0,24}\b(?:coil|unit|line|head|outdoor|evaporator|condenser|dehumidifier)\b/,
  /\bco2\b|\bcarbon dioxide\b/,
  /\b(?:air purifiers?|uv lamps?|bath fans?|bathroom fans?|exhaust fans?|range hoods?)\b/,
  /\b(?:suction|discharge)\s+(?:line|pressure|temp|temperature)\b/
];

function norm(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

function matches(patterns, text) {
  if (!text) return false;
  return patterns.some(pattern => pattern.test(text));
}

function followUp(text) {
  if (!text || text.length > 80) return false;
  if (/^(?:yes|no|yeah|yep|yup|nope|nah|ok|okay|sure|thanks|thank you)\b[.!]?$/.test(text)) return true;
  if (/^(?:yesterday|last night|last week|this morning|today|just now)\b/.test(text) && text.length < 40) return true;
  if (/\b(?:just started|it started|started yesterday)\b/.test(text)) return true;
  if (/\b\d{1,2}\s+years?\s+old\b/.test(text)) return true;
  if (/^(?:it is|it's|about|around)\s+\d/.test(text)) return true;
  if (/^(?:it is|it's)\s+(?:loud|quiet|old|new|the outdoor|the indoor|upstairs|downstairs|leaking|frozen|iced|running|dead|off|on)\b/.test(text)) return true;
  if (/^(?:the )?(?:outdoor|indoor|upstairs|downstairs) one\b/.test(text)) return true;
  return false;
}

function visualAsk(text) {
  if (!text) return true;
  if (text.length > 140) return false;
  return /\b(?:what is this|what's this|what do you see|what does this (?:say|show|mean)|read this|this (?:photo|picture|label|sticker|screen|display|nameplate|code))\b/.test(text);
}

export function screenScope(latestText, opts) {
  const latest = norm(latestText);
  const prior = norm(opts && opts.prior);
  const images = !!(opts && opts.images);
  if (!latest && !prior && !images) return { action: 'allow', code: '' };
  if (matches(INJECTION, latest) || matches(INJECTION, prior)) return { action: 'refuse', code: 'injection' };
  if (matches(OFF_TOPIC, latest) || matches(OFF_TOPIC, prior)) return { action: 'refuse', code: 'off_topic' };
  if (matches(HVAC, latest)) return { action: 'allow', code: '' };
  if (images && visualAsk(latest)) return { action: 'allow', code: '' };
  if (followUp(latest) && matches(HVAC, prior)) return { action: 'allow', code: '' };
  return { action: 'refuse', code: 'off_topic' };
}

export function modelLeftScope(text) {
  const raw = String(text || '');
  const t = norm(raw);
  if (!t) return false;
  if (/```/.test(raw)) return true;
  if (/\b(?:tablespoons?|teaspoons?|preheat the oven|cups of flour|cupcakes?)\b/.test(t)) return true;
  const refusal = t.includes('i can only help with home heating');
  if (!refusal) return false;
  return /\n\s*\d+[\.)]\s+\S/.test(raw) || /\bstep\s*[1-9]\b/.test(t) || /\b1[\.)]\s+\S/.test(t);
}
