import { DEVICE_TYPE_TOOLS, KELVIN_MIN, KELVIN_MAX, resolveColor, kelvinToHex } from "./tools.js";

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function parseStrictInt(val) {
  if (typeof val === "boolean" || val === null || val === undefined || val === "") {
    return NaN;
  }
  if (typeof val === "number") {
    return Number.isInteger(val) ? val : NaN;
  }
  if (typeof val === "string" && /^\d+$/.test(val.trim())) {
    return parseInt(val.trim(), 10);
  }
  return NaN;
}

/**
 * Strictly validates every proposed tool call before anything touches Mock or Home Assistant.
 * Enforces: fixed allowlist, registered device, matching device type, strict parameter schemas & bounds.
 */
export function validateToolCall(toolCall, devices) {
  if (!toolCall || typeof toolCall !== "object" || Array.isArray(toolCall)) {
    return reject("INVALID_PAYLOAD", "Tool call payload must be a JSON object.");
  }

  const { name, arguments: rawArgs } = toolCall;
  if (typeof name !== "string" || !name.trim()) {
    return reject("MISSING_TOOL_NAME", "Tool call is missing a tool name.");
  }

  // 1. Strict allowlist lookup
  let matchedDeviceType = null;
  let toolDef = null;
  for (const [deviceType, tools] of Object.entries(DEVICE_TYPE_TOOLS)) {
    const found = tools.find((t) => t.name === name);
    if (found) {
      matchedDeviceType = deviceType;
      toolDef = found;
      break;
    }
  }

  if (!toolDef) {
    return reject(
      "TOOL_NOT_ALLOWED",
      `Tool "${name}" is not on the fixed Skyshade allowlist. Permitted tools: ${DEVICE_TYPE_TOOLS.lights
        .map((t) => t.name)
        .join(", ")}.`
    );
  }

  // 2. Arguments object + reject prototype pollution & unexpected properties
  if (!rawArgs || typeof rawArgs !== "object" || Array.isArray(rawArgs)) {
    return reject("INVALID_ARGUMENTS", `Arguments for "${name}" must be a JSON object.`);
  }

  const allowedKeys = new Set(Object.keys(toolDef.parameters.properties));
  for (const key of Object.keys(rawArgs)) {
    if (FORBIDDEN_KEYS.has(key) || !allowedKeys.has(key)) {
      return reject(
        "UNKNOWN_ARGUMENT",
        `Unexpected argument "${key}" for "${name}". Allowed: ${[...allowedKeys].join(", ")}.`
      );
    }
  }

  for (const reqKey of toolDef.parameters.required || []) {
    if (rawArgs[reqKey] === undefined || rawArgs[reqKey] === null || rawArgs[reqKey] === "") {
      return reject("MISSING_ARGUMENT", `Missing required argument "${reqKey}" for "${name}".`);
    }
  }

  // 3. Target device check
  const device = devices.find((d) => d.id === rawArgs.device_id);
  if (!device) {
    return reject(
      "UNKNOWN_DEVICE",
      `Device "${rawArgs.device_id}" is not registered. Only "${devices
        .map((d) => d.id)
        .join(", ")}" can be controlled.`
    );
  }

  if (device.type !== matchedDeviceType) {
    return reject(
      "DEVICE_TYPE_MISMATCH",
      `Tool "${name}" only applies to "${matchedDeviceType}" devices, not "${device.type}".`
    );
  }

  // 4. Per-tool parameter validation
  const normalized = { device_id: device.id };

  if (name === "light_set_brightness") {
    const val = parseStrictInt(rawArgs.brightness_pct);
    if (!Number.isInteger(val) || val < 1 || val > 100) {
      return reject(
        "INVALID_BRIGHTNESS",
        `brightness_pct must be an integer between 1 and 100 (received ${JSON.stringify(
          rawArgs.brightness_pct
        )}).`
      );
    }
    normalized.brightness_pct = val;
  }

  if (name === "light_set_color_temp") {
    const k = parseStrictInt(rawArgs.kelvin);
    if (!Number.isInteger(k) || k < KELVIN_MIN || k > KELVIN_MAX) {
      return reject(
        "INVALID_KELVIN",
        `kelvin must be an integer between ${KELVIN_MIN} and ${KELVIN_MAX} (received ${JSON.stringify(
          rawArgs.kelvin
        )}).`
      );
    }
    normalized.kelvin = k;
    normalized.hex = kelvinToHex(k);
  }

  if (name === "light_set_color") {
    const resolved = resolveColor(rawArgs.color);
    if (!resolved) {
      return reject(
        "INVALID_COLOR",
        `Unsupported colour "${rawArgs.color}". Use a named colour (e.g. "warm orange", "lavender") or #RRGGBB hex.`
      );
    }
    normalized.color = resolved.label;
    normalized.hex = resolved.hex;
    normalized.hue = resolved.hue;
    normalized.sat = resolved.sat;
    normalized.kelvin = resolved.kelvin;
    normalized.mode = resolved.mode;
  }

  if (name === "light_schedule") {
    const allowedActions = ["on", "off", "dim", "color", "color_temp"];
    if (!allowedActions.includes(rawArgs.action)) {
      return reject(
        "INVALID_SCHEDULE_ACTION",
        `Schedule action must be one of: ${allowedActions.join(", ")}.`
      );
    }
    if (typeof rawArgs.time !== "string" || !TIME_RE.test(rawArgs.time.trim())) {
      return reject(
        "INVALID_TIME",
        `Schedule time must be 24-hour HH:MM (e.g. "22:00"), received ${JSON.stringify(rawArgs.time)}.`
      );
    }
    normalized.action = rawArgs.action;
    normalized.time = rawArgs.time.trim();

    if (rawArgs.action === "dim") {
      const pct =
        rawArgs.brightness_pct === undefined ? 25 : parseStrictInt(rawArgs.brightness_pct);
      if (!Number.isInteger(pct) || pct < 1 || pct > 100) {
        return reject("INVALID_BRIGHTNESS", "Scheduled dim brightness_pct must be 1-100.");
      }
      normalized.brightness_pct = pct;
    }

    if (rawArgs.action === "color") {
      if (!rawArgs.color) {
        return reject("MISSING_COLOR", 'Schedule action "color" requires a valid colour.');
      }
      const resolved = resolveColor(rawArgs.color);
      if (!resolved) {
        return reject("INVALID_COLOR", `Unsupported scheduled colour "${rawArgs.color}".`);
      }
      normalized.color = resolved.label;
      normalized.hex = resolved.hex;
      normalized.hue = resolved.hue;
      normalized.sat = resolved.sat;
    }

    if (rawArgs.action === "color_temp") {
      const k = parseStrictInt(rawArgs.kelvin);
      if (!Number.isInteger(k) || k < KELVIN_MIN || k > KELVIN_MAX) {
        return reject(
          "INVALID_KELVIN",
          `Scheduled kelvin must be an integer between ${KELVIN_MIN} and ${KELVIN_MAX}.`
        );
      }
      normalized.kelvin = k;
      normalized.hex = kelvinToHex(k);
    }
  }

  if (name === "light_cancel_schedule") {
    if (rawArgs.all !== undefined && typeof rawArgs.all !== "boolean") {
      return reject("INVALID_ARGUMENT", '"all" must be a boolean.');
    }
    if (rawArgs.time !== undefined) {
      if (typeof rawArgs.time !== "string" || !TIME_RE.test(rawArgs.time.trim())) {
        return reject(
          "INVALID_TIME",
          `Cancel time must be 24-hour HH:MM, received ${JSON.stringify(rawArgs.time)}.`
        );
      }
      normalized.time = rawArgs.time.trim();
    }
    normalized.all = Boolean(rawArgs.all);
    if (!normalized.all && !normalized.time) {
      return reject(
        "MISSING_ARGUMENT",
        'Specify either a 24-hour "time" (HH:MM) or "all": true to cancel schedules.'
      );
    }
  }

  return {
    ok: true,
    tool: name,
    deviceType: matchedDeviceType,
    args: normalized,
  };
}

function reject(code, reason) {
  return { ok: false, code, reason };
}
