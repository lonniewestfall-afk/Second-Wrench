'use strict';
/* Legal D-046 Hitachi wall-unit TIMER-light and indicator copy. Homeowner strings are the cleared text. */
module.exports = {
  heading: "Hitachi wall units: RAS-PH18PHLAE and RAS-PH24PHLAE (TIMER-light codes) and RAS-PH09PHLAE and RAS-PH12PHLAE (indicator lights)",
  caption: "Meanings are quoted from Hitachi’s service manual for RAS-PH18/24PHLAE (printed p.115) and Hitachi’s operation manual for RAS-PH09/12PHLAE (pp.6 and 13), both on hitachiaircon.com/us, checked October 20, 2026 (MANUAL). For any other Hitachi model, write the code down and call a licensed HVAC professional. Brand names identify equipment only. Second Wrench isn’t affiliated with or endorsed by any maker.",
  howToRead: "The orange TIMER lamp on the indoor unit blinks a count (0.35 s on / 0.35 s off) and then pauses 2 seconds before repeating. Count the blinks between the pauses. Outdoor-side faults show on the indoor unit as 4 blinks.",
  hitS0: "A TIMER light that stays on without blinking usually means a timer is set (Hitachi operation manual, p.6). A code is a TIMER light that blinks a count with a 2-second pause between counts (service manual, p.115).",
  msUb51: "Hitachi’s manual lists two sounds that aren’t abnormal when the unit runs quietly or stops: a “slight flowing noise of refrigerant in the refrigerating cycle” and a “slight rubbing noise from the fan casing which is cooled and then gradually warmed as operation stops” (Hitachi operation manual, p.13). A steady hiss isn’t one of these. If you hear a steady hiss from the indoor unit, or smell something sweet, chemical or sharp, go to the refrigerant-leak check.",
  timerTitle: "Hitachi RAS-PH18PHLAE / RAS-PH24PHLAE: TIMER-light blinks",
  lightsTitle: "Hitachi RAS-PH09PHLAE / RAS-PH12PHLAE: indicator lights",
  entry: {
    id: "brand_hitachi",
    label: "Hitachi wall unit",
    hint: "Next: pick the model. The list only covers the models it names.",
    fact: "Hitachi wall unit reported for the light check.",
    next: "ms.error.hitachi_model"
  },
  modelOptions: [
    {
      id: "hitachi_ph18_24",
      label: "RAS-PH18PHLAE or RAS-PH24PHLAE",
      hint: "",
      fact: "Hitachi model RAS-PH18PHLAE or RAS-PH24PHLAE reported.",
      next: "ms.error.hitachi_timer_codes"
    },
    {
      id: "hitachi_ph09_12",
      label: "RAS-PH09PHLAE or RAS-PH12PHLAE",
      hint: "",
      fact: "Hitachi model RAS-PH09PHLAE or RAS-PH12PHLAE reported.",
      next: "ms.error.hitachi_lights"
    },
    {
      id: "hitachi_other_or_unsure",
      label: "Another Hitachi model, or I’m not sure",
      hint: "",
      fact: "Hitachi model not listed, or not sure of the model.",
      next: "@ms_error_code_wave1"
    }
  ],
  timerRows: [
    {
      id: "hit_t1",
      label: "1 blink",
      hint: "Problem on the refrigerant side\n\nCall.",
      fact: "Hitachi RAS-PH18/24PHLAE TIMER light: 1 blink (homeowner reported).",
      next: "@ms_error_code_serious_pro"
    },
    {
      id: "hit_t2",
      label: "2 blinks",
      hint: "The maker lists this as forced operation of the outdoor unit. A technician needs to check it.",
      fact: "Hitachi RAS-PH18/24PHLAE TIMER light: 2 blinks (homeowner reported).",
      next: "@ms_error_code_wave1"
    },
    {
      id: "hit_t3",
      label: "3 blinks",
      hint: "Indoor and outdoor units aren’t talking (indoor side)\n\nWrite it down. No resets",
      fact: "Hitachi RAS-PH18/24PHLAE TIMER light: 3 blinks (homeowner reported).",
      next: "@ms_error_code_wave1"
    },
    {
      id: "hit_t4",
      label: "4 blinks",
      hint: "Outdoor fault. The outdoor board has the detail\n\nCall",
      fact: "Hitachi RAS-PH18/24PHLAE TIMER light: 4 blinks (homeowner reported).",
      next: "@ms_error_code_serious_pro"
    },
    {
      id: "hit_t9",
      label: "9 blinks",
      hint: "Indoor sensor reads wrong\n\nWrite it down",
      fact: "Hitachi RAS-PH18/24PHLAE TIMER light: 9 blinks (homeowner reported).",
      next: "@ms_error_code_wave1"
    },
    {
      id: "hit_t10",
      label: "10 blinks",
      hint: "Indoor fan fault\n\nLook-only: louver or air path blocked? Don’t reach in",
      fact: "Hitachi RAS-PH18/24PHLAE TIMER light: 10 blinks (homeowner reported).",
      next: "@ms_error_code_wave1"
    },
    {
      id: "hit_t12",
      label: "12 blinks",
      hint: "Indoor and outdoor units aren’t talking (outdoor side). Hitachi’s service manual says strong electrical noise can also cause 12 blinks\n\nWrite it down. No breaker or unplug",
      fact: "Hitachi RAS-PH18/24PHLAE TIMER light: 12 blinks (homeowner reported).",
      next: "@ms_error_code_wave1"
    },
    {
      id: "hit_t13",
      label: "13 blinks",
      hint: "Indoor board memory fault\n\nWrite it down",
      fact: "Hitachi RAS-PH18/24PHLAE TIMER light: 13 blinks (homeowner reported).",
      next: "@ms_error_code_wave1"
    },
    {
      id: "hit_tx",
      label: "Any other blink count",
      hint: "Your TIMER light is blinking a count that isn’t in this list. Write down how many blinks come between the 2-second pauses, and call a licensed HVAC professional. Don’t try to clear it.",
      fact: "Hitachi RAS-PH18/24PHLAE TIMER light: a blink count not in the list (homeowner reported).",
      next: "@ms_error_code_wave1"
    }
  ],
  lightRows: [
    {
      id: "hit_s1",
      label: "OPERATION LED flashes after starting in Heat",
      hint: "Warming up after it starts in Heat. Hitachi says the light flashes for about 2–3 minutes (operation manual, p.6).\n\nLeave it in Heat. Wait\n\nNot a fault code by itself. Keep watching.",
      fact: "Hitachi RAS-PH09/12PHLAE indicator: OPERATION LED flashes after starting in Heat (homeowner reported).",
      next: "ms.heat.defrost_indoor"
    },
    {
      id: "hit_s2",
      label: "OPERATION LED flashes in Heat",
      hint: "Defrosting is performed about once every one hour when frost forms on the heat exchanger of the outdoor unit, for 5–10 minutes each time (Hitachi operation manual, p.6)\n\nLeave it in Heat.\n\nA normal defrost usually lasts about 5 to 15 minutes, and some models finish sooner. Ice that is still there after about an hour of running is not normal. Call a licensed HVAC professional.",
      fact: "Hitachi RAS-PH09/12PHLAE indicator: OPERATION LED flashes in Heat (homeowner reported).",
      next: "ms.heat.defrost_indoor"
    },
    {
      id: "hit_frost_wash",
      label: "FROST WASH LED blinks",
      hint: "A cleaning-cycle reminder, not a fault.\n\nIf your owner’s manual shows how to start Frost Wash from the remote, you can do that once. If it doesn’t, leave it and mention it at your next service visit.\n\nHitachi: if auto Frost Wash is canceled, the Frost Wash light blinks after about 42 hours of running “to indicate that it is time to operate the manual Frost Wash function” (operation manual, p.6). Not for multi-split systems.",
      fact: "Hitachi RAS-PH09/12PHLAE indicator: FROST WASH LED blinks (homeowner reported).",
      next: "@ms_code_status_basic"
    },
    {
      id: "hit_timer_steady",
      label: "TIMER light stays on without blinking",
      hint: "A TIMER light that stays on without blinking usually means a timer is set (Hitachi operation manual, p.6). A code is a TIMER light that blinks a count with a 2-second pause between counts (service manual, p.115).",
      fact: "Hitachi RAS-PH09/12PHLAE indicator: TIMER light stays on without blinking (homeowner reported).",
      next: "@ms_code_status_basic"
    }
  ]
};
