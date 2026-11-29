import {
  DEVICE_TYPE_TOOLS,
  COLOR_PRESETS,
  KELVIN_MIN,
  KELVIN_MAX,
  kelvinToHex,
  hexToHsb,
} from "./tools.js";
import { validateToolCall } from "./validator.js";
import { runDemoParser } from "./llm/index.js";
import { HomeAssistantBackend } from "./backends/homeAssistant.js";

const STORAGE_KEY = "ukkei_skyshade_static_state_v2";
const PRIMARY_DEVICE_ID = "skyshade_bedroom";

function createInitialState() {
  const now = new Date().toISOString();
  return {
    devices: [
      {
        id: PRIMARY_DEVICE_ID,
        name: "Skyshade light",
        model: "Artika Skyshade",
        room: "Bedroom",
        type: "lights",
        ha_entity_id: "light.skyshade_bedroom",
        on: true,
        brightness_pct: 100,
        mode: "white",
        kelvin: 4000,
        color_hex: "#FFF4E4",
        color_label: "Neutral White",
        hue: 0,
        sat: 0,
        updated_at: now,
      },
    ],
    schedules: [],
    activity: [
      {
        id: "act_init",
        timestamp: now,
        text: "Skyshade light ready (Demo mode · static bundle)",
        source: "system",
      },
    ],
    audit_log: [],
  };
}

class BrowserMockBackend {
  constructor() {
    this.undoStack = [];
    this.state = this.load();
  }

  load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.devices) && parsed.devices.length > 0) {
          return parsed;
        }
      }
    } catch {
      // ignore storage errors
    }
    return createInitialState();
  }

  save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // ignore quota errors
    }
  }

  _pushUndoSnapshot() {
    const dev = this.state.devices[0];
    if (!dev) return;
    this.undoStack.push({
      on: dev.on,
      brightness_pct: dev.brightness_pct,
      mode: dev.mode,
      kelvin: dev.kelvin,
      color_hex: dev.color_hex,
      color_label: dev.color_label,
      hue: dev.hue,
      sat: dev.sat,
    });
    if (this.undoStack.length > 15) this.undoStack.shift();
  }

  canUndo() {
    return this.undoStack.length > 0;
  }

  undo() {
    const prev = this.undoStack.pop();
    if (!prev) return null;
    const device = this.state.devices[0];
    Object.assign(device, prev, { updated_at: new Date().toISOString() });
    const summary = device.on
      ? `Reverted Skyshade light (${device.room}) to ${device.brightness_pct}%, ${
          device.mode === "white" ? `${device.kelvin} K` : device.color_label
        }.`
      : `Reverted Skyshade light (${device.room}) to Off.`;
    this.recordActivity(summary, "undo");
    return { backend: "mock", summary, device: { ...device } };
  }

  reset() {
    this.undoStack = [];
    this.state = createInitialState();
    this.save();
    return this.getSnapshot();
  }

  getSnapshot() {
    return {
      devices: this.state.devices.map((d) => ({ ...d })),
      schedules: this.state.schedules.map((s) => ({ ...s })),
      activity: this.state.activity.slice(0, 30),
      audit_log: this.state.audit_log.slice(0, 40),
      canUndo: this.canUndo(),
    };
  }

  recordActivity(text, source = "assistant") {
    this.state.activity.unshift({
      id: "act_" + Math.random().toString(36).slice(2, 10),
      timestamp: new Date().toISOString(),
      text,
      source,
    });
    this.state.activity = this.state.activity.slice(0, 50);
    this.save();
  }

  recordAudit(entry) {
    this.state.audit_log.unshift({
      id: "aud_" + Math.random().toString(36).slice(2, 10),
      timestamp: new Date().toISOString(),
      ...entry,
    });
    this.state.audit_log = this.state.audit_log.slice(0, 80);
    this.save();
  }

  execute(validatedCall) {
    const { tool, args } = validatedCall;
    const device = this.state.devices.find((d) => d.id === args.device_id);
    if (!device) throw new Error(`Device '${args.device_id}' not found.`);

    const now = new Date().toISOString();
    let summary = "";

    switch (tool) {
      case "light_turn_on":
        this._pushUndoSnapshot();
        device.on = true;
        if (device.brightness_pct < 5) device.brightness_pct = 50;
        device.updated_at = now;
        summary = `Turned on ${device.name} (${device.room}) at ${device.brightness_pct}%.`;
        break;
      case "light_turn_off":
        this._pushUndoSnapshot();
        device.on = false;
        device.updated_at = now;
        summary = `Turned off ${device.name} (${device.room}).`;
        break;
      case "light_set_brightness":
        this._pushUndoSnapshot();
        device.on = true;
        device.brightness_pct = args.brightness_pct;
        device.updated_at = now;
        summary = `Set ${device.name} brightness to ${device.brightness_pct}%.`;
        break;
      case "light_set_color_temp":
        this._pushUndoSnapshot();
        device.on = true;
        device.mode = "white";
        device.kelvin = args.kelvin;
        device.color_hex = args.hex || kelvinToHex(args.kelvin);
        device.color_label =
          args.kelvin <= 3100 ? "Warm White" : args.kelvin >= 5200 ? "Cool White" : "Neutral White";
        device.hue = 0;
        device.sat = 0;
        device.updated_at = now;
        summary = `Set ${device.name} white temperature to ${device.kelvin} K (${device.color_label}).`;
        break;
      case "light_set_color": {
        this._pushUndoSnapshot();
        device.on = true;
        device.mode = "color";
        device.color_hex = args.hex;
        device.color_label = args.label || args.color;
        const hsb = hexToHsb(args.hex);
        device.hue = hsb.h;
        device.sat = hsb.s;
        device.updated_at = now;
        summary = `Set ${device.name} colour to ${device.color_label} (${device.color_hex}).`;
        break;
      }
      case "light_schedule": {
        const schedule = {
          id: "sch_" + Math.random().toString(36).slice(2, 10),
          device_id: device.id,
          device_name: device.name,
          room: device.room,
          action: args.action,
          time: args.time,
          brightness_pct: args.brightness_pct ?? null,
          color: args.color_label ?? args.color ?? null,
          color_hex: args.color_hex ?? null,
          kelvin: args.kelvin ?? null,
          created_at: now,
          status: "scheduled",
        };
        this.state.schedules.push(schedule);
        this.state.schedules.sort((a, b) => a.time.localeCompare(b.time));
        const actionDesc =
          args.action === "dim"
            ? `dim to ${args.brightness_pct}%`
            : args.action === "color"
              ? `change to ${schedule.color}`
              : args.action === "color_temp"
                ? `set to ${args.kelvin} K`
                : `turn ${args.action}`;
        summary = `Scheduled ${device.name} (${device.room}) to ${actionDesc} at ${args.time}.`;
        this.recordActivity(summary, "schedule");
        return { backend: "mock", summary, schedule, device: { ...device } };
      }
      case "light_cancel_schedule": {
        const beforeCount = this.state.schedules.length;
        if (args.all) {
          this.state.schedules = [];
          summary = beforeCount
            ? `Cancelled all ${beforeCount} scheduled action${beforeCount === 1 ? "" : "s"} for ${device.name}.`
            : `There were no active schedules to cancel for ${device.name}.`;
        } else {
          this.state.schedules = this.state.schedules.filter((s) => s.time !== args.time);
          const removed = beforeCount - this.state.schedules.length;
          summary = removed
            ? `Cancelled ${removed} schedule${removed === 1 ? "" : "s"} at ${args.time} for ${device.name}.`
            : `No schedule found at ${args.time} for ${device.name}.`;
        }
        this.recordActivity(summary, "schedule");
        return { backend: "mock", summary, device: { ...device } };
      }
      default:
        throw new Error(`Unsupported tool: ${tool}`);
    }

    this.recordActivity(summary, "assistant");
    return { backend: "mock", summary, device: { ...device } };
  }

  deleteSchedule(id) {
    const idx = this.state.schedules.findIndex((s) => s.id === id);
    if (idx === -1) return false;
    const [removed] = this.state.schedules.splice(idx, 1);
    this.recordActivity(`Removed schedule (${removed.action} at ${removed.time})`, "manual");
    return true;
  }

  runScheduleNow(id) {
    const sched = this.state.schedules.find((s) => s.id === id);
    if (!sched) return null;
    if (sched.action === "off") {
      return this.execute({ tool: "light_turn_off", args: { device_id: sched.device_id } });
    }
    if (sched.action === "on") {
      return this.execute({ tool: "light_turn_on", args: { device_id: sched.device_id } });
    }
    if (sched.action === "dim") {
      return this.execute({
        tool: "light_set_brightness",
        args: { device_id: sched.device_id, brightness_pct: sched.brightness_pct ?? 25 },
      });
    }
    if (sched.action === "color") {
      return this.execute({
        tool: "light_set_color",
        args: {
          device_id: sched.device_id,
          color: sched.color,
          hex: sched.color_hex || "#FF8C3B",
          label: sched.color,
        },
      });
    }
    if (sched.action === "color_temp") {
      return this.execute({
        tool: "light_set_color_temp",
        args: { device_id: sched.device_id, kelvin: sched.kelvin ?? 2700 },
      });
    }
    return null;
  }
}

const mock = new BrowserMockBackend();
const haPreviewer = new HomeAssistantBackend({
  baseUrl: "",
  token: "",
  entityId: "light.skyshade_bedroom",
});

const publicConfig = () => ({
  backendMode: "mock",
  llmProvider: "demo",
  haBaseUrl: "",
  haEntityId: "light.skyshade_bedroom",
  haTokenSet: false,
  hasAnthropicKey: false,
  hasOpenAiKey: false,
  staticDemo: true,
});

window.__UKKEI_STATIC_API__ = async function handleStaticApi(path, options = {}) {
  const method = (options.method || "GET").toUpperCase();
  const body = options.body ? JSON.parse(options.body) : {};

  if (path === "/api/state" && method === "GET") {
    return {
      status: 200,
      data: {
        ...mock.getSnapshot(),
        config: publicConfig(),
        tools: DEVICE_TYPE_TOOLS,
        colorPresets: COLOR_PRESETS,
        kelvinRange: { min: KELVIN_MIN, max: KELVIN_MAX },
      },
    };
  }

  if (path === "/api/config" && method === "POST") {
    return { status: 200, data: { ok: true, config: publicConfig() } };
  }

  if (path === "/api/reset" && method === "POST") {
    return { status: 200, data: { ok: true, state: mock.reset() } };
  }

  if (path === "/api/undo" && method === "POST") {
    const result = mock.undo();
    if (!result) {
      return { status: 400, data: { ok: false, error: "Nothing to undo yet.", state: mock.getSnapshot() } };
    }
    return { status: 200, data: { ok: true, execution: result, state: mock.getSnapshot() } };
  }

  if (path === "/api/control" && method === "POST") {
    const validation = validateToolCall(
      { name: body.tool, arguments: body.arguments || {} },
      mock.state.devices
    );
    if (!validation.ok) {
      mock.recordAudit({
        source: "manual",
        tool: body.tool || "unknown",
        arguments: body.arguments || {},
        status: "rejected",
        code: validation.code,
        reason: validation.reason,
      });
      return { status: 400, data: { ok: false, validation } };
    }
    const execution = mock.execute(validation);
    mock.recordAudit({
      source: "manual",
      tool: validation.tool,
      arguments: validation.args,
      status: "executed",
      backend: "mock",
      summary: execution.summary,
    });
    return { status: 200, data: { ok: true, validation, execution, state: mock.getSnapshot() } };
  }

  if (path === "/api/chat" && method === "POST") {
    const message = String(body.message || "").trim();
    if (!message) return { status: 400, data: { ok: false, error: "Message is required." } };

    if (/^(undo|revert|go\s+back|change\s+it\s+back|put\s+it\s+back)$/i.test(message)) {
      const undone = mock.undo();
      return {
        status: 200,
        data: {
          ok: true,
          provider: "demo",
          model: "ukkei-local-parser",
          reply: undone ? undone.summary : "Nothing to undo yet — change Skyshade first.",
          refused: false,
          toolResults: [],
          state: mock.getSnapshot(),
          config: publicConfig(),
        },
      };
    }

    const plan = runDemoParser({
      message,
      devices: mock.state.devices,
      schedules: mock.state.schedules,
    });

    const toolResults = [];
    const summaries = [];
    let anyBlocked = false;

    for (const proposed of plan.toolCalls || []) {
      const validation = validateToolCall(proposed, mock.state.devices);
      if (!validation.ok) {
        anyBlocked = true;
        mock.recordAudit({
          source: "chat",
          provider: "demo",
          tool: proposed?.name || "unknown",
          arguments: proposed?.arguments || {},
          status: "rejected",
          code: validation.code,
          reason: validation.reason,
        });
        toolResults.push({ proposed, validation, executed: false });
        continue;
      }

      const execution = mock.execute(validation);
      const haPreview = haPreviewer.buildServiceRequest(validation, mock.state.devices[0]);
      summaries.push(execution.summary);
      mock.recordAudit({
        source: "chat",
        provider: "demo",
        tool: validation.tool,
        arguments: validation.args,
        status: "executed",
        backend: "mock",
        summary: execution.summary,
      });
      toolResults.push({ proposed, validation, executed: true, execution, haPreview });
    }

    const reply =
      plan.reply ||
      (summaries.length > 0
        ? summaries.join(" ")
        : anyBlocked
          ? "That request was blocked by the Skyshade tool validator."
          : "Done.");

    return {
      status: 200,
      data: {
        ok: true,
        provider: "demo",
        model: "ukkei-local-parser",
        reply,
        refused: Boolean(plan.refused || anyBlocked),
        toolResults,
        state: mock.getSnapshot(),
        config: publicConfig(),
      },
    };
  }

  const delMatch = /^\/api\/schedules\/([^/]+)$/.exec(path);
  if (delMatch && method === "DELETE") {
    mock.deleteSchedule(delMatch[1]);
    return { status: 200, data: { ok: true, state: mock.getSnapshot() } };
  }

  const runMatch = /^\/api\/schedules\/([^/]+)\/run$/.exec(path);
  if (runMatch && method === "POST") {
    mock.runScheduleNow(runMatch[1]);
    return { status: 200, data: { ok: true, state: mock.getSnapshot() } };
  }

  return { status: 404, data: { ok: false, error: `Unknown static route: ${path}` } };
};

await import("../app.js");
