// Fixed tool registry for Ukkei's Skyshade light (lights device type).
// Only tools listed here are exposed to the LLM and accepted by the server validator.

export const COLOR_PRESETS = {
  "warm white": { hex: "#FFD7A8", kelvin: 2700, hue: 32, sat: 34, label: "Warm White", mode: "white" },
  "soft white": { hex: "#FFE6C4", kelvin: 3000, hue: 35, sat: 23, label: "Soft White", mode: "white" },
  "neutral white": { hex: "#FFF4E4", kelvin: 4000, hue: 36, sat: 11, label: "Neutral White", mode: "white" },
  "white": { hex: "#FFF4E4", kelvin: 4000, hue: 36, sat: 11, label: "Neutral White", mode: "white" },
  "cool white": { hex: "#EBF4FF", kelvin: 5500, hue: 213, sat: 8, label: "Cool White", mode: "white" },
  "daylight": { hex: "#F0F6FF", kelvin: 6500, hue: 216, sat: 6, label: "Daylight", mode: "white" },
  "warm orange": { hex: "#FF8C3B", kelvin: null, hue: 25, sat: 77, label: "Warm Orange", mode: "color" },
  "warm amber": { hex: "#FFA940", kelvin: null, hue: 33, sat: 75, label: "Warm Amber", mode: "color" },
  "orange": { hex: "#FF7A1A", kelvin: null, hue: 25, sat: 90, label: "Orange", mode: "color" },
  "peach": { hex: "#FFAD87", kelvin: null, hue: 19, sat: 47, label: "Peach", mode: "color" },
  "amber": { hex: "#FFB347", kelvin: null, hue: 35, sat: 72, label: "Amber", mode: "color" },
  "sunset": { hex: "#FF6B4A", kelvin: null, hue: 11, sat: 71, label: "Sunset", mode: "color" },
  "candlelight": { hex: "#FF9E44", kelvin: null, hue: 29, sat: 73, label: "Candlelight", mode: "color" },
  "red": { hex: "#FF3B30", kelvin: null, hue: 3, sat: 81, label: "Red", mode: "color" },
  "crimson": { hex: "#DC2626", kelvin: null, hue: 0, sat: 83, label: "Crimson", mode: "color" },
  "coral": { hex: "#FF6F61", kelvin: null, hue: 5, sat: 62, label: "Coral", mode: "color" },
  "rose": { hex: "#FB7185", kelvin: null, hue: 351, sat: 55, label: "Rose", mode: "color" },
  "pink": { hex: "#FF66B3", kelvin: null, hue: 330, sat: 60, label: "Pink", mode: "color" },
  "magenta": { hex: "#E838A8", kelvin: null, hue: 322, sat: 76, label: "Magenta", mode: "color" },
  "purple": { hex: "#A259FF", kelvin: null, hue: 266, sat: 65, label: "Purple", mode: "color" },
  "violet": { hex: "#8B5CF6", kelvin: null, hue: 258, sat: 63, label: "Violet", mode: "color" },
  "indigo": { hex: "#6366F1", kelvin: null, hue: 239, sat: 59, label: "Indigo", mode: "color" },
  "lavender": { hex: "#B99BFF", kelvin: null, hue: 258, sat: 39, label: "Lavender", mode: "color" },
  "deep blue": { hex: "#1D4ED8", kelvin: null, hue: 224, sat: 86, label: "Deep Blue", mode: "color" },
  "soft blue": { hex: "#93C5FD", kelvin: null, hue: 212, sat: 42, label: "Soft Blue", mode: "color" },
  "blue": { hex: "#3B82F6", kelvin: null, hue: 217, sat: 76, label: "Blue", mode: "color" },
  "cool blue": { hex: "#60A5FA", kelvin: null, hue: 213, sat: 61, label: "Cool Blue", mode: "color" },
  "sky blue": { hex: "#38BDF8", kelvin: null, hue: 199, sat: 77, label: "Sky Blue", mode: "color" },
  "cyan": { hex: "#22D3EE", kelvin: null, hue: 188, sat: 86, label: "Cyan", mode: "color" },
  "turquoise": { hex: "#2DD4BF", kelvin: null, hue: 173, sat: 79, label: "Turquoise", mode: "color" },
  "teal": { hex: "#14B8A6", kelvin: null, hue: 173, sat: 89, label: "Teal", mode: "color" },
  "emerald": { hex: "#10B981", kelvin: null, hue: 160, sat: 91, label: "Emerald", mode: "color" },
  "green": { hex: "#22C55E", kelvin: null, hue: 142, sat: 83, label: "Green", mode: "color" },
  "mint": { hex: "#6EE7B7", kelvin: null, hue: 156, sat: 52, label: "Mint", mode: "color" },
  "warm yellow": { hex: "#FDE047", kelvin: null, hue: 50, sat: 72, label: "Warm Yellow", mode: "color" },
  "yellow": { hex: "#FACC15", kelvin: null, hue: 48, sat: 92, label: "Yellow", mode: "color" },
  "gold": { hex: "#F59E0B", kelvin: null, hue: 38, sat: 96, label: "Gold", mode: "color" },
};

export const KELVIN_MIN = 2700;
export const KELVIN_MAX = 6500;

export const DEVICE_TYPE_TOOLS = {
  lights: [
    {
      name: "light_turn_on",
      shortLabel: "On",
      description: "Turn the Skyshade light on.",
      parameters: {
        type: "object",
        additionalProperties: false,
        required: ["device_id"],
        properties: {
          device_id: {
            type: "string",
            description: "Target light device ID (skyshade_bedroom).",
          },
        },
      },
    },
    {
      name: "light_turn_off",
      shortLabel: "Off",
      description: "Turn the Skyshade light off.",
      parameters: {
        type: "object",
        additionalProperties: false,
        required: ["device_id"],
        properties: {
          device_id: {
            type: "string",
            description: "Target light device ID (skyshade_bedroom).",
          },
        },
      },
    },
    {
      name: "light_set_brightness",
      shortLabel: "Dim",
      description:
        "Set the Skyshade light brightness percentage (1 to 100). Turns the light on if off.",
      parameters: {
        type: "object",
        additionalProperties: false,
        required: ["device_id", "brightness_pct"],
        properties: {
          device_id: {
            type: "string",
            description: "Target light device ID (skyshade_bedroom).",
          },
          brightness_pct: {
            type: "integer",
            minimum: 1,
            maximum: 100,
            description: "Brightness percentage from 1 (dimmest) to 100 (full).",
          },
        },
      },
    },
    {
      name: "light_set_color_temp",
      shortLabel: "Warm/Cool",
      description:
        "Set the Skyshade light white colour temperature in Kelvin (2700 warm to 6500 cool daylight).",
      parameters: {
        type: "object",
        additionalProperties: false,
        required: ["device_id", "kelvin"],
        properties: {
          device_id: {
            type: "string",
            description: "Target light device ID (skyshade_bedroom).",
          },
          kelvin: {
            type: "integer",
            minimum: KELVIN_MIN,
            maximum: KELVIN_MAX,
            description: "Colour temperature in Kelvin (2700 = warm, 4000 = neutral, 6500 = cool).",
          },
        },
      },
    },
    {
      name: "light_set_color",
      shortLabel: "Colour",
      description:
        "Set the Skyshade light colour using a named colour (e.g. 'warm orange', 'blue', 'sunset') or a #RRGGBB hex code.",
      parameters: {
        type: "object",
        additionalProperties: false,
        required: ["device_id", "color"],
        properties: {
          device_id: {
            type: "string",
            description: "Target light device ID (skyshade_bedroom).",
          },
          color: {
            type: "string",
            description: "Named colour (e.g. 'warm orange', 'amber', 'lavender') or #RRGGBB hex.",
          },
        },
      },
    },
    {
      name: "light_schedule",
      shortLabel: "Schedule",
      description:
        "Schedule a future action (on, off, dim, color, or color_temp) for the Skyshade light at a 24-hour HH:MM time.",
      parameters: {
        type: "object",
        additionalProperties: false,
        required: ["device_id", "action", "time"],
        properties: {
          device_id: {
            type: "string",
            description: "Target light device ID (skyshade_bedroom).",
          },
          action: {
            type: "string",
            enum: ["on", "off", "dim", "color", "color_temp"],
            description: "Action to execute at the scheduled time.",
          },
          time: {
            type: "string",
            description: "24-hour time in HH:MM format (e.g. '22:00' for 10pm).",
          },
          brightness_pct: {
            type: "integer",
            minimum: 1,
            maximum: 100,
            description: "Optional brightness percentage when action is 'dim' (default 25).",
          },
          color: {
            type: "string",
            description: "Optional colour name or #RRGGBB hex when action is 'color'.",
          },
          kelvin: {
            type: "integer",
            minimum: KELVIN_MIN,
            maximum: KELVIN_MAX,
            description: "Optional Kelvin value (2700-6500) when action is 'color_temp'.",
          },
        },
      },
    },
    {
      name: "light_cancel_schedule",
      shortLabel: "Cancel schedule",
      description:
        "Cancel scheduled Skyshade light actions by 24-hour HH:MM time or clear all schedules.",
      parameters: {
        type: "object",
        additionalProperties: false,
        required: ["device_id"],
        properties: {
          device_id: {
            type: "string",
            description: "Target light device ID (skyshade_bedroom).",
          },
          time: {
            type: "string",
            description: "Optional 24-hour HH:MM time of the schedule to cancel.",
          },
          all: {
            type: "boolean",
            description: "Set true to cancel all scheduled actions for this light.",
          },
        },
      },
    },
  ],
};

export function getAllAllowedTools() {
  return Object.values(DEVICE_TYPE_TOOLS).flat();
}

export function getAnthropicTools() {
  return getAllAllowedTools().map((t) => ({
    name: t.name,
    description: t.description,
    input_schema: t.parameters,
  }));
}

export function getOpenAITools() {
  return getAllAllowedTools().map((t) => ({
    type: "function",
    function: {
      name: t.name,
      description: t.description,
      parameters: t.parameters,
    },
  }));
}

export function kelvinToHex(kelvin) {
  const k = Math.max(KELVIN_MIN, Math.min(KELVIN_MAX, Number(kelvin) || 4000));
  const t = (k - KELVIN_MIN) / (KELVIN_MAX - KELVIN_MIN);
  // Smooth interpolation from warm amber-white (#FFCE96) through neutral (#FFF4E4) to cool (#E4F0FF)
  const r = Math.round(255 - t * 27);
  const g = Math.round(206 + (t < 0.5 ? t * 2 * 38 : (1 - (t - 0.5) * 2) * 4));
  const b = Math.round(150 + t * 105);
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function toHex(n) {
  return Math.max(0, Math.min(255, Math.round(n)))
    .toString(16)
    .padStart(2, "0")
    .toUpperCase();
}

export function hexToRgb(hex) {
  const clean = hex.replace("#", "");
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

export function hexToHsb(hex) {
  const [r0, g0, b0] = hexToRgb(hex).map((v) => v / 255);
  const max = Math.max(r0, g0, b0);
  const min = Math.min(r0, g0, b0);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === r0) h = ((g0 - b0) / d) % 6;
    else if (max === g0) h = (b0 - r0) / d + 2;
    else h = (r0 - g0) / d + 4;
    h = Math.round(h * 60);
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : Math.round((d / max) * 100);
  return { hue: h, sat: s };
}

export function resolveColor(rawColor) {
  if (typeof rawColor !== "string") return null;
  const trimmed = rawColor.trim();
  if (!trimmed) return null;

  const lower = trimmed.toLowerCase();
  if (COLOR_PRESETS[lower]) {
    const p = COLOR_PRESETS[lower];
    return {
      hex: p.hex,
      kelvin: p.kelvin,
      hue: p.hue,
      sat: p.sat,
      label: p.label,
      mode: p.mode,
    };
  }

  const hexMatch = /^#([0-9a-fA-F]{6})$/.exec(trimmed);
  if (hexMatch) {
    const hex = `#${hexMatch[1].toUpperCase()}`;
    const { hue, sat } = hexToHsb(hex);
    return {
      hex,
      kelvin: null,
      hue,
      sat,
      label: hex,
      mode: "color",
    };
  }

  return null;
}
