import { hexToRgb } from "../tools.js";

/**
 * Home Assistant REST API adapter (behind the Demo / Live switch).
 * Translates already-validated Skyshade tool calls into HA service calls.
 */
export class HomeAssistantBackend {
  constructor({ baseUrl = "", token = "", entityMap = {}, mockMirror = null } = {}) {
    this.baseUrl = (baseUrl || "").replace(/\/+$/, "");
    this.token = token || "";
    this.entityMap = entityMap;
    this.mockMirror = mockMirror;
  }

  configure({ baseUrl, token, entityMap }) {
    if (baseUrl !== undefined) this.baseUrl = String(baseUrl).trim().replace(/\/+$/, "");
    if (token !== undefined) this.token = String(token).trim();
    if (entityMap && typeof entityMap === "object") {
      this.entityMap = { ...this.entityMap, ...entityMap };
    }
  }

  isConfigured() {
    return Boolean(this.baseUrl && this.token);
  }

  getEntityId(deviceId, fallback) {
    return this.entityMap[deviceId] || fallback || "light.skyshade_bedroom";
  }

  buildServiceRequest(validatedCall, device) {
    const { tool, args } = validatedCall;
    const entityId = this.getEntityId(args.device_id, device?.ha_entity_id);

    switch (tool) {
      case "light_turn_on":
        return {
          endpoint: "/api/services/light/turn_on",
          body: { entity_id: entityId },
        };

      case "light_turn_off":
        return {
          endpoint: "/api/services/light/turn_off",
          body: { entity_id: entityId },
        };

      case "light_set_brightness":
        return {
          endpoint: "/api/services/light/turn_on",
          body: {
            entity_id: entityId,
            brightness_pct: args.brightness_pct,
          },
        };

      case "light_set_color_temp":
        return {
          endpoint: "/api/services/light/turn_on",
          body: {
            entity_id: entityId,
            color_temp_kelvin: args.kelvin,
          },
        };

      case "light_set_color": {
        const body = { entity_id: entityId };
        if (args.kelvin && args.mode === "white") {
          body.color_temp_kelvin = args.kelvin;
        } else {
          body.rgb_color = hexToRgb(args.hex);
        }
        return {
          endpoint: "/api/services/light/turn_on",
          body,
        };
      }

      case "light_schedule": {
        const service = args.action === "off" ? "light.turn_off" : "light.turn_on";
        const data = {};
        if (args.action === "dim") data.brightness_pct = args.brightness_pct;
        if (args.action === "color") data.rgb_color = hexToRgb(args.hex);
        if (args.action === "color_temp") data.color_temp_kelvin = args.kelvin;
        return {
          endpoint: null,
          ha_automation_payload: {
            alias: `Ukkei: ${device?.name || args.device_id} ${args.action} at ${args.time}`,
            trigger: [{ platform: "time", at: `${args.time}:00` }],
            action: [{ service, target: { entity_id: entityId }, data }],
          },
        };
      }

      case "light_cancel_schedule":
        return {
          endpoint: null,
          ha_automation_cancel: args.all ? { all: true } : { time: args.time },
        };

      default:
        throw new Error(`Unsupported tool for Home Assistant: ${tool}`);
    }
  }

  async testConnection() {
    if (!this.isConfigured()) {
      return {
        ok: false,
        error: "Home Assistant URL and Long-Lived Access Token are required.",
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
      const res = await fetch(`${this.baseUrl}/api/`, {
        headers: {
          Authorization: `Bearer ${this.token}`,
          "Content-Type": "application/json",
        },
        signal: controller.signal,
      });
      if (!res.ok) {
        return { ok: false, error: `Home Assistant returned HTTP ${res.status}.` };
      }
      const data = await res.json();
      return { ok: true, message: data.message || "Connected to Home Assistant." };
    } catch (err) {
      return {
        ok: false,
        error:
          err.name === "AbortError"
            ? "Connection timed out after 6s (check Tailscale reachability)."
            : err.message,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async execute(validatedCall, device) {
    if (!this.isConfigured()) {
      throw new Error(
        "Live (Home Assistant) mode is enabled, but HA URL or token is not configured. Add them in Settings or switch back to Demo mode."
      );
    }

    const reqSpec = this.buildServiceRequest(validatedCall, device);

    if (!reqSpec.endpoint) {
      const mirrored = this.mockMirror ? await this.mockMirror.execute(validatedCall) : null;
      return {
        backend: "home_assistant",
        summary: mirrored
          ? `${mirrored.summary} (HA automation payload ready)`
          : `Prepared Home Assistant schedule for ${validatedCall.args.time}.`,
        ha_request: reqSpec,
        schedule: mirrored?.schedule,
        device: mirrored?.device,
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(`${this.baseUrl}${reqSpec.endpoint}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(reqSpec.body),
        signal: controller.signal,
      });

      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new Error(`Home Assistant HTTP ${res.status}: ${text.slice(0, 160)}`);
      }

      const mirrored = this.mockMirror ? await this.mockMirror.execute(validatedCall) : null;
      return {
        backend: "home_assistant",
        summary: mirrored
          ? `${mirrored.summary} (sent to Home Assistant)`
          : `Sent ${reqSpec.endpoint} to Home Assistant.`,
        ha_request: reqSpec,
        device: mirrored?.device,
      };
    } finally {
      clearTimeout(timer);
    }
  }
}
