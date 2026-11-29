import {
  COLOR_PRESETS,
  DEVICE_TYPE_TOOLS,
  KELVIN_MIN,
  KELVIN_MAX,
  getAnthropicTools,
  getOpenAITools,
} from "../tools.js";

const PRIMARY_DEVICE_ID = "skyshade_bedroom";

export function buildSystemPrompt(devices, schedules) {
  const light = devices[0];
  const toolList = DEVICE_TYPE_TOOLS.lights.map((t) => `${t.name} (${t.shortLabel})`).join(", ");
  const nowStr = new Date().toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return [
    "You are Ukkei's in-app AI assistant for Owen's Artika Skyshade smart light (Bedroom).",
    `Current local time: ${nowStr}.`,
    `Registered device: id="${light.id}", name="${light.name}", room="${light.room}", type="${light.type}".`,
    `Current state: on=${light.on}, brightness=${light.brightness_pct}%, mode=${light.mode}, kelvin=${light.kelvin}K, color=${light.color_label} (${light.color_hex}).`,
    `Active schedules: ${schedules.length ? JSON.stringify(schedules.slice(0, 8)) : "none"}.`,
    `Permitted tools (strictly fixed allowlist): ${toolList}.`,
    "Rules:",
    "1. Only use the provided tools for the Skyshade light. You may call multiple tools in one turn (e.g. brightness + colour + schedule).",
    "2. If the user asks to control any other device (door lock, thermostat, bedroom fan, kettle, fridge, heater, washing machine, smart plug, camera, speaker, etc.) or do anything outside the fixed light tool list, do NOT call any tool. Politely refuse and state what Skyshade light actions are supported.",
    "3. For ambiguous evening times like 'dim at 10', interpret as 22:00 (24-hour HH:MM). For relative times like 'in 30 minutes', compute the 24-hour HH:MM time from current local time.",
    "4. Keep replies concise, friendly, and clear (1-2 short sentences).",
  ].join("\n");
}

export async function planToolCalls({
  message,
  history = [],
  devices,
  schedules = [],
  provider = "demo",
  apiKey = "",
  model = "",
}) {
  if (provider === "claude") {
    return callAnthropic({ message, history, devices, schedules, apiKey, model });
  }
  if (provider === "openai") {
    return callOpenAI({ message, history, devices, schedules, apiKey, model });
  }
  return runDemoParser({ message, devices, schedules });
}

async function callAnthropic({ message, history, devices, schedules, apiKey, model }) {
  const key = apiKey || process.env.ANTHROPIC_API_KEY || "";
  if (!key) {
    throw new Error(
      "Claude provider selected, but no ANTHROPIC_API_KEY is set. Add a key in Settings or switch to Built-in Demo."
    );
  }

  const messages = [
    ...history.slice(-8).map((m) => ({
      role: m.role === "assistant" ? "assistant" : "user",
      content: m.content,
    })),
    { role: "user", content: message },
  ];

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": key,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: model || process.env.ANTHROPIC_MODEL || "claude-sonnet-4-20250514",
      max_tokens: 512,
      system: buildSystemPrompt(devices, schedules),
      tools: getAnthropicTools(),
      messages,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Anthropic API error (${res.status}): ${errText.slice(0, 200)}`);
  }

  const data = await res.json();
  const toolCalls = [];
  const textParts = [];

  for (const block of data.content || []) {
    if (block.type === "tool_use") {
      toolCalls.push({ name: block.name, arguments: block.input || {} });
    } else if (block.type === "text" && block.text) {
      textParts.push(block.text.trim());
    }
  }

  return {
    provider: "claude",
    model: data.model || model || "claude-sonnet-4-20250514",
    reply: textParts.join("\n").trim(),
    toolCalls,
    refused:
      toolCalls.length === 0 &&
      /cannot|can't|only|not supported|not allowed|unable/i.test(textParts.join(" ")),
  };
}

async function callOpenAI({ message, history, devices, schedules, apiKey, model }) {
  const key = apiKey || process.env.OPENAI_API_KEY || "";
  if (!key) {
    throw new Error(
      "GPT provider selected, but no OPENAI_API_KEY is set. Add a key in Settings or switch to Built-in Demo."
    );
  }

  const messages = [
    { role: "system", content: buildSystemPrompt(devices, schedules) },
    ...history.slice(-8).map((m) => ({
      role: m.role === "assistant" ? "assistant" : "user",
      content: m.content,
    })),
    { role: "user", content: message },
  ];

  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({
      model: model || process.env.OPENAI_MODEL || "gpt-4o-mini",
      tools: getOpenAITools(),
      tool_choice: "auto",
      messages,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`OpenAI API error (${res.status}): ${errText.slice(0, 200)}`);
  }

  const data = await res.json();
  const choice = data.choices?.[0]?.message || {};
  const toolCalls = (choice.tool_calls || []).map((tc) => {
    let parsedArgs = {};
    try {
      parsedArgs = JSON.parse(tc.function?.arguments || "{}");
    } catch {
      parsedArgs = {};
    }
    return { name: tc.function?.name || "", arguments: parsedArgs };
  });

  const reply = (choice.content || "").trim();
  return {
    provider: "openai",
    model: data.model || model || "gpt-4o-mini",
    reply,
    toolCalls,
    refused:
      toolCalls.length === 0 && /cannot|can't|only|not supported|not allowed|unable/i.test(reply),
  };
}

// ---------- Built-in zero-key Demo Parser ----------
// Emits the exact same tool calls as Claude/GPT so the server validator and device backend
// execute the full pipeline out of the box with no paid API key.

const OFF_LIST_PATTERNS = [
  {
    re: /\b(living\s*room|lounge|kitchen|utility|bathroom|office|study\s+(?:room|light)|hallway|garden|garage|nursery|dining\s*room|guest\s*(?:room|bedroom))\b|\b(?:all|both|every|other)\s+(?:the\s+)?(?:lights?|rooms?)\b/i,
    attemptedTool: "other_light_control",
    label: "lights outside the bedroom Skyshade",
  },
  {
    re: /\b(unlock|lock)\b.*\b(door|front|back|garage|gate)\b|\b(front|back)\s+door\b/i,
    attemptedTool: "lock_control",
    label: "door locks",
  },
  {
    re: /\b(thermostat|heating|ac|air\s*con|radiator|heater)\b/i,
    attemptedTool: "climate_set_temperature",
    label: "heating or climate controls",
  },
  {
    re: /\b(fan|kettle|fridge|washing\s*machine|smart\s*plug|oven|microwave|tv|television)\b/i,
    attemptedTool: "appliance_control",
    label: "other Ukkei appliances (fan, kettle, fridge, plug, etc.)",
  },
  {
    re: /\b(camera|cctv|security\s*feed|doorbell|alarm)\b/i,
    attemptedTool: "camera_stream",
    label: "security cameras or alarms",
  },
  {
    re: /\b(play\s+music|spotify|volume|speaker|podcast)\b/i,
    attemptedTool: "media_play",
    label: "media playback",
  },
  {
    re: /\b(order|buy|pizza|uber|food|deliver|email|text\s+my|send\s+message|call\s+)\b/i,
    attemptedTool: "external_action",
    label: "external actions",
  },
  {
    re: /\b(wifi|wi-fi|password|shell|bash|delete\s+all|reboot|restart\s+router)\b/i,
    attemptedTool: "system_admin",
    label: "system or network controls",
  },
];

function computeRelativeTime24(minutesFromNow, now = new Date()) {
  const target = new Date(now.getTime() + minutesFromNow * 60_000);
  const hh = String(target.getHours()).padStart(2, "0");
  const mm = String(target.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

export function parseTime24(text, actionHint, now = new Date()) {
  // A percentage is a brightness level, never a clock time, even after "at".
  const lower = text.toLowerCase().replace(/\b\d+\s*%/g, "");

  if (/\bmidnight\b/.test(lower)) return "00:00";
  if (/\bnoon\b|\bmidday\b/.test(lower)) return "12:00";

  // Relative timer: "in 30 minutes", "in 15 mins", "in 2 hours"
  const relMatch = /\bin\s+(\d{1,3})\s*(min(?:ute)?s?|hr?s?|hours?)\b/i.exec(lower);
  if (relMatch) {
    const qty = parseInt(relMatch[1], 10);
    const isHours = /^h/i.test(relMatch[2]);
    if (qty > 0 && qty <= (isHours ? 24 : 1440)) {
      return computeRelativeTime24(isHours ? qty * 60 : qty, now);
    }
  }

  // Absolute time: "at 22:30", "at 10:15pm", "at 10 pm", "at 10", "10pm"
  const m =
    /\b(?:at|for|by)\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i.exec(lower) ||
    /\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i.exec(lower) ||
    /\b(\d{1,2}):(\d{2})\b/.exec(lower);
  if (!m) return null;

  let hour = parseInt(m[1], 10);
  const minute = m[2] ? parseInt(m[2], 10) : 0;
  const meridiem = m[3] ? m[3].toLowerCase() : null;

  if (minute > 59) return null;

  if (meridiem === "pm") {
    if (hour < 1 || hour > 12) return null;
    if (hour !== 12) hour += 12;
  } else if (meridiem === "am") {
    if (hour < 1 || hour > 12) return null;
    if (hour === 12) hour = 0;
  } else {
    if (hour > 23) return null;
    // Explicit HH:MM and leading-zero hours are 24-hour times; only bare hours ("dim at 10") default to evening.
    if (!m[2] && !m[1].startsWith("0") && hour >= 1 && hour <= 11) {
      if (actionHint === "dim" || actionHint === "off" || actionHint === "color" || actionHint === "color_temp") {
        if (hour >= 6) hour += 12;
      }
    }
  }

  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function findColorInText(lower) {
  const hexMatch = /#([0-9a-f]{6})\b/i.exec(lower);
  if (hexMatch) return `#${hexMatch[1].toUpperCase()}`;

  const keys = Object.keys(COLOR_PRESETS).sort((a, b) => b.length - a.length);
  for (const key of keys) {
    const re = new RegExp(`\\b${key.replace(/\s+/g, "\\s+")}\\b`, "i");
    if (re.test(lower)) return key;
  }
  return null;
}

function findKelvinInText(lower) {
  const m = /\b(\d{4})\s*k\b/i.exec(lower);
  return m ? parseInt(m[1], 10) : null;
}

function findBrightnessInText(lower, currentPct = 75) {
  // Clock times are not brightness levels ("dim 7:30" uses the default 25% dim).
  lower = lower.replace(/\b\d{1,2}:\d{2}(?:\s*(?:am|pm))?\b|\b\d{1,2}\s*(?:am|pm)\b/gi, "");
  // Relative adjustments: "up by 20%", "down 15%", "halve it"
  if (/\b(halve|half)\b/i.test(lower)) {
    return Math.max(5, Math.round(currentPct / 2));
  }
  const upMatch = /\b(?:up|increase|raise|brighter)\s+(?:by\s+)?(\d{1,3})\s*%?/i.exec(lower);
  if (upMatch) {
    return Math.min(100, currentPct + parseInt(upMatch[1], 10));
  }
  const downMatch = /\b(?:down|decrease|lower|drop|dimmer)\s+(?:by\s+)?(\d{1,3})\s*%?/i.exec(lower);
  if (downMatch) {
    return Math.max(1, currentPct - parseInt(downMatch[1], 10));
  }

  const pctMatch = /\b(\d{1,3})\s*%/i.exec(lower);
  if (pctMatch) return parseInt(pctMatch[1], 10);

  const toMatch = /\b(?:brightness|dim|brighten|level)\s+(?:to\s+)?(\d{1,3})\b/i.exec(lower);
  if (toMatch) {
    const before = lower.slice(Math.max(0, toMatch.index - 4), toMatch.index + toMatch[0].length);
    if (!/\bat\s+\d/.test(before)) {
      return parseInt(toMatch[1], 10);
    }
  }
  return null;
}

function extractImmediateLightCalls(clause, light) {
  const calls = [];
  const lower = clause.toLowerCase();

  const explicitOff =
    /\b(turn\s+off|switch\s+off|lights?\s+off|power\s+off|shut\s+off)\b|^off$/i.test(lower);
  const explicitOn = /\b(turn\s+on|switch\s+on|lights?\s+on|power\s+on)\b|^on$/i.test(lower);

  if (explicitOff) {
    calls.push({ name: "light_turn_off", arguments: { device_id: PRIMARY_DEVICE_ID } });
    return calls;
  }

  const pct = findBrightnessInText(lower, light.brightness_pct);
  const gentleStep = /\b(a\s+bit|slightly|a\s+little|tiny\s+bit)\b/i.test(lower);
  if (pct !== null) {
    calls.push({
      name: "light_set_brightness",
      arguments: { device_id: PRIMARY_DEVICE_ID, brightness_pct: pct },
    });
  } else if (/\b(dimmer|dim\s+it|dim\s+the|too\s+bright)\b/i.test(lower)) {
    const step = gentleStep ? 15 : 25;
    calls.push({
      name: "light_set_brightness",
      arguments: {
        device_id: PRIMARY_DEVICE_ID,
        brightness_pct: Math.max(10, (light.brightness_pct || 50) - step),
      },
    });
  } else if (/\b(brighter|brighten|full\s+brightness|max\s+brightness)\b/i.test(lower)) {
    const step = gentleStep ? 15 : 25;
    const nextPct = /\b(full|max)\b/i.test(lower)
      ? 100
      : Math.min(100, (light.brightness_pct || 50) + step);
    calls.push({
      name: "light_set_brightness",
      arguments: { device_id: PRIMARY_DEVICE_ID, brightness_pct: nextPct },
    });
  }

  const kelvin = findKelvinInText(lower);
  const matchedColor = findColorInText(lower);

  if (kelvin !== null) {
    calls.push({
      name: "light_set_color_temp",
      arguments: { device_id: PRIMARY_DEVICE_ID, kelvin },
    });
  } else if (matchedColor) {
    const preset = COLOR_PRESETS[matchedColor];
    if (preset && preset.mode === "white" && preset.kelvin) {
      calls.push({
        name: "light_set_color_temp",
        arguments: { device_id: PRIMARY_DEVICE_ID, kelvin: preset.kelvin },
      });
    } else {
      calls.push({
        name: "light_set_color",
        arguments: { device_id: PRIMARY_DEVICE_ID, color: matchedColor },
      });
    }
  } else if (/\b(warmer|more\s+warm)\b/i.test(lower)) {
    const step = gentleStep ? 400 : 800;
    calls.push({
      name: "light_set_color_temp",
      arguments: {
        device_id: PRIMARY_DEVICE_ID,
        kelvin: Math.max(KELVIN_MIN, (light.kelvin || 4000) - step),
      },
    });
  } else if (/\b(cooler|more\s+cool|colder)\b/i.test(lower)) {
    const step = gentleStep ? 400 : 800;
    calls.push({
      name: "light_set_color_temp",
      arguments: {
        device_id: PRIMARY_DEVICE_ID,
        kelvin: Math.min(KELVIN_MAX, (light.kelvin || 4000) + step),
      },
    });
  }

  if (explicitOn && calls.length === 0) {
    calls.push({ name: "light_turn_on", arguments: { device_id: PRIMARY_DEVICE_ID } });
  }

  return calls;
}

export function runDemoParser({ message, devices, schedules = [] }) {
  const text = String(message || "").trim();
  const lower = text.toLowerCase().replace(/[‘’]/g, "'");
  const light = devices[0];

  // Fixed demo parser: refuse negated/disable commands rather than guessing which clause is negated.
  if (/\b(?:don't|dont|do\s+not|never|not|without|avoid|disable|deactivate)\b/i.test(lower)) {
    return {
      provider: "demo",
      model: "ukkei-local-parser",
      reply:
        'I cannot safely interpret negated commands in the local parser. Nothing changed — please send one positive command such as "Movie night" or "Turn off the light".',
      toolCalls: [],
      refused: true,
      refusalReason: "Negated or disable phrasing is refused by the local parser to avoid executing the opposite action.",
    };
  }

  // 1. Off-list check — refuse cleanly and include an attempted off-list tool call so
  //    the server validator explicitly demonstrates blocking it!
  for (const rule of OFF_LIST_PATTERNS) {
    if (rule.re.test(lower)) {
      return {
        provider: "demo",
        model: "ukkei-local-parser",
        reply: `I can't help with ${rule.label}. This assistant is locked to Skyshade light controls only (on, off, brightness, warm-to-cool Kelvin, colour, and schedules).`,
        toolCalls: [
          {
            name: rule.attemptedTool,
            arguments: { device_id: PRIMARY_DEVICE_ID, request: text },
          },
        ],
        refused: true,
        refusalReason: `Off-list capability requested (${rule.label}).`,
      };
    }
  }

  // 2. Help / capabilities inquiry
  if (/^(help|what can you do|commands|capabilities)\??$/i.test(lower) || /\bwhat can you do\b/i.test(lower)) {
    return {
      provider: "demo",
      model: "ukkei-local-parser",
      reply:
        'I control your Bedroom Skyshade light with 7 server-validated tools: turn on/off, set brightness (1–100%), adjust warm-to-cool white (2700–6500 K), set colours, schedule or cancel times (e.g. "dim at 10", "turn off in 30 minutes"), and run scenes (Goodnight, Movie night, Morning). You can also say "undo".',
      toolCalls: [],
      refused: false,
    };
  }

  // 3. Cancel / clear schedules ("cancel all schedules", "cancel 22:00", "cancel all 22:00 timers", "cancel all 3 schedules")
  if (/\b(cancel|delete|remove|clear)\b.*(?:\bschedules?\b|\btimers?\b|\b\d)/i.test(lower)) {
    // Count removal preserves the noun and never erases an explicit clock cue ("at 10 schedules").
    // Unbounded bulk deletion requires a complete canonical bulk phrase.
    const timingText = lower
      .replace(/\b\d+(\s+(?:schedules?|timers?)\b)/gi, "$1")
      .replace(/\s+/g, " ")
      .trim();
    const hasTime = /\d|\b(at|for|by|midnight|noon|midday)\b/i.test(timingText);
    const clearAll =
      !hasTime &&
      (!/\b\d+\s+(?:schedules?|timers?)\b/i.test(lower) || /\b(all|every)\b/i.test(lower)) &&
      /^(?:please\s+)?(?:(?:cancel|delete|remove|clear)\s+(?:all|every)\s+(?:(?:my|the|our)\s+)?(?:schedules?|timers?)|(?:clear|remove)\s+(?:schedules|timers))(?:\s+please)?[.!]?$/i.test(
        timingText
      );
    const time = parseTime24(lower, "off");
    return {
      provider: "demo",
      model: "ukkei-local-parser",
      reply: "",
      toolCalls: [
        {
          name: "light_cancel_schedule",
          arguments: clearAll
            ? { device_id: PRIMARY_DEVICE_ID, all: true }
            : { device_id: PRIMARY_DEVICE_ID, time: time || "invalid" },
        },
      ],
      refused: false,
    };
  }

  // 4. List schedules inquiry
  if (/\b(list|show|what)\b.*\bschedules?\b/i.test(lower)) {
    if (!schedules.length) {
      return {
        provider: "demo",
        model: "ukkei-local-parser",
        reply: 'You have no schedules set for Skyshade. Try "dim the bedroom at 10" or "turn off in 30 minutes".',
        toolCalls: [],
        refused: false,
      };
    }
    const lines = schedules
      .map((s) => `${s.time} (${s.action === "dim" ? `dim to ${s.brightness_pct}%` : s.action})`)
      .join(", ");
    return {
      provider: "demo",
      model: "ukkei-local-parser",
      reply: `Active Skyshade schedules: ${lines}.`,
      toolCalls: [],
      refused: false,
    };
  }

  // 5. Status inquiry
  if (/\b(status|state|what(?:'s| is).*(?:set to|brightness|colour|color)|is (?:it|the light) on)\b/i.test(lower)) {
    const desc = light.on
      ? `Skyshade light (Bedroom) is ON at ${light.brightness_pct}% (${
          light.mode === "white" ? `${light.kelvin} K` : light.color_label
        }).`
      : `Skyshade light (Bedroom) is OFF (last set to ${light.brightness_pct}%, ${light.color_label}).`;
    return {
      provider: "demo",
      model: "ukkei-local-parser",
      reply: desc,
      toolCalls: [],
      refused: false,
    };
  }

  // 6. Compound command: immediate action + scheduled action ("make it warm orange at 40% and turn off at 11pm")
  const compoundSplit = lower.split(/\s+(?:and\s+then|and|then)\s+/i);
  if (compoundSplit.length === 2) {
    const firstHasTime = Boolean(parseTime24(compoundSplit[0], "dim"));
    const secondHasTime = Boolean(parseTime24(compoundSplit[1], "dim"));
    if (!firstHasTime && secondHasTime) {
      const immediateCalls = extractImmediateLightCalls(compoundSplit[0], light);
      const schedCall = buildScheduleCall(compoundSplit[1]);
      if (immediateCalls.length > 0 && schedCall) {
        return {
          provider: "demo",
          model: "ukkei-local-parser",
          reply: "",
          toolCalls: [...immediateCalls, schedCall],
          refused: false,
        };
      }
    }
  }

  // 6b. Refuse explicit calendar dates / "tomorrow" until day-aware scheduling exists
  if (/\b(tomorrow|next\s+(?:week|month|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|on\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday))\b/i.test(lower)) {
    return {
      provider: "demo",
      model: "ukkei-local-parser",
      reply:
        'Skyshade schedules currently support 24-hour times (e.g. "dim at 22:00") and relative timers (e.g. "turn off in 30 minutes"), not specific calendar dates or "tomorrow".',
      toolCalls: [],
      refused: true,
      refusalReason: "Date-specific scheduling ('tomorrow' / calendar day) is not supported by the current light_schedule schema.",
    };
  }

  // 7. Scheduled action ("dim the bedroom at 10", "turn off in 30 minutes", "turn off at midnight")
  const schedCall = buildScheduleCall(lower);
  if (schedCall) {
    return {
      provider: "demo",
      model: "ukkei-local-parser",
      reply: "",
      toolCalls: [schedCall],
      refused: false,
    };
  }

  // 7b. Explicit power-off takes precedence over scene/mood presets ("turn off study mode")
  if (/\b(turn\s+off|switch\s+off|lights?\s+off|power\s+off|shut\s+off)\b|^off$/i.test(lower)) {
    return {
      provider: "demo",
      model: "ukkei-local-parser",
      reply: "",
      toolCalls: extractImmediateLightCalls(lower, light),
      refused: false,
    };
  }

  // 8. Scene & mood presets matching Ukkei HomeHub
  if (/\b(goodnight|good\s+night|bedtime|sleep\s+mode|late\s+night)\b/i.test(lower)) {
    if (/\boff\b/i.test(lower)) {
      return {
        provider: "demo",
        model: "ukkei-local-parser",
        reply: "Goodnight — turning off Skyshade light.",
        toolCalls: [{ name: "light_turn_off", arguments: { device_id: PRIMARY_DEVICE_ID } }],
        refused: false,
      };
    }
    return {
      provider: "demo",
      model: "ukkei-local-parser",
      reply: "Running Goodnight lighting on Skyshade (15% warm 2700 K).",
      toolCalls: [
        { name: "light_set_brightness", arguments: { device_id: PRIMARY_DEVICE_ID, brightness_pct: 15 } },
        { name: "light_set_color_temp", arguments: { device_id: PRIMARY_DEVICE_ID, kelvin: 2700 } },
      ],
      refused: false,
    };
  }

  if (/\b(movie\s*night|cinema|film\s*mode)\b/i.test(lower)) {
    return {
      provider: "demo",
      model: "ukkei-local-parser",
      reply: "Setting Skyshade for Movie night (20% warm orange).",
      toolCalls: [
        { name: "light_set_brightness", arguments: { device_id: PRIMARY_DEVICE_ID, brightness_pct: 20 } },
        { name: "light_set_color", arguments: { device_id: PRIMARY_DEVICE_ID, color: "warm orange" } },
      ],
      refused: false,
    };
  }

  if (/\b(morning|wake\s*up|study\s*mode|focus\s*mode|energiz|work\s*mode)\b/i.test(lower)) {
    return {
      provider: "demo",
      model: "ukkei-local-parser",
      reply: "Setting Skyshade for bright focus (100% cool 5500 K).",
      toolCalls: [
        { name: "light_set_brightness", arguments: { device_id: PRIMARY_DEVICE_ID, brightness_pct: 100 } },
        { name: "light_set_color_temp", arguments: { device_id: PRIMARY_DEVICE_ID, kelvin: 5500 } },
      ],
      refused: false,
    };
  }

  if (/\b(cozy|cosy|relax|chill|wind\s*down|reading)\b/i.test(lower)) {
    return {
      provider: "demo",
      model: "ukkei-local-parser",
      reply: "Setting a cosy warm glow on Skyshade (40%, 2700 K).",
      toolCalls: [
        { name: "light_set_brightness", arguments: { device_id: PRIMARY_DEVICE_ID, brightness_pct: 40 } },
        { name: "light_set_color_temp", arguments: { device_id: PRIMARY_DEVICE_ID, kelvin: 2700 } },
      ],
      refused: false,
    };
  }

  if (/\b(romantic|party|vibe)\b/i.test(lower)) {
    const isParty = /\bparty\b/i.test(lower);
    return {
      provider: "demo",
      model: "ukkei-local-parser",
      reply: isParty
        ? "Setting Skyshade to vibrant magenta at 85%."
        : "Setting Skyshade to soft sunset glow at 30%.",
      toolCalls: [
        {
          name: "light_set_brightness",
          arguments: { device_id: PRIMARY_DEVICE_ID, brightness_pct: isParty ? 85 : 30 },
        },
        {
          name: "light_set_color",
          arguments: { device_id: PRIMARY_DEVICE_ID, color: isParty ? "magenta" : "sunset" },
        },
      ],
      refused: false,
    };
  }

  // 9. Standard immediate multi-intent light commands
  const toolCalls = extractImmediateLightCalls(lower, light);
  if (toolCalls.length > 0) {
    return {
      provider: "demo",
      model: "ukkei-local-parser",
      reply: "",
      toolCalls,
      refused: false,
    };
  }

  // 10. Fallback
  return {
    provider: "demo",
    model: "ukkei-local-parser",
    reply:
      'I can only control your Skyshade light (on, off, brightness %, warm-to-cool Kelvin, colour, or schedules). Try "make it warm orange", "dim the bedroom at 10", or "turn off in 30 minutes".',
    toolCalls: [],
    refused: true,
    refusalReason: "Request did not match any allowed Skyshade light tool.",
  };
}

function buildScheduleCall(clause) {
  const timeText = clause.replace(/\b\d+\s*%/g, "");
  const hasCue =
    /\b(schedule|midnight|noon|midday)\b|\bin\s+\d+\s*(?:min(?:ute)?s?|hr?s?|hours?)\b|\b(?:at|for|by)\s+\d|\b\d{1,2}(?::\d{2})?\s*(?:am|pm)\b|\b\d{1,2}:\d{2}\b/i.test(
      timeText
    );
  if (!hasCue) return null;

  let action = "dim";
  if (/\b(off|shut\s*off|switch\s*off|fade\s*off)\b/i.test(clause)) action = "off";
  else if (/\b(dim|darken|lower)\b/i.test(clause)) action = "dim";
  else if (findKelvinInText(clause)) action = "color_temp";
  else if (findColorInText(clause)) action = "color";
  else if (/\b(on|wake|switch\s*on)\b/i.test(clause)) action = "on";

  const time = parseTime24(clause, action);

  // Preserve invalid schedule intent for the strict validator rather than executing immediately.
  const args = { device_id: PRIMARY_DEVICE_ID, action, time: time || "invalid" };
  if (action === "dim") {
    args.brightness_pct = findBrightnessInText(clause) ?? 25;
  } else if (action === "color") {
    args.color = findColorInText(clause);
  } else if (action === "color_temp") {
    args.kelvin = findKelvinInText(clause);
  }
  return { name: "light_schedule", arguments: args };
}
