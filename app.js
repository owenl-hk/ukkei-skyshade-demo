const els = {
  modeDemoBtn: document.getElementById("modeDemoBtn"),
  modeLiveBtn: document.getElementById("modeLiveBtn"),
  openSettingsBtn: document.getElementById("openSettingsBtn"),
  closeSettingsBtn: document.getElementById("closeSettingsBtn"),
  settingsModal: document.getElementById("settingsModal"),
  settingsForm: document.getElementById("settingsForm"),
  haFields: document.getElementById("haFields"),
  haBaseUrl: document.getElementById("haBaseUrl"),
  haToken: document.getElementById("haToken"),
  haEntityId: document.getElementById("haEntityId"),
  testHaBtn: document.getElementById("testHaBtn"),
  haTestResult: document.getElementById("haTestResult"),
  llmProvider: document.getElementById("llmProvider"),
  sessionApiKey: document.getElementById("sessionApiKey"),
  apiKeyField: document.getElementById("apiKeyField"),
  resetDemoBtn: document.getElementById("resetDemoBtn"),

  statusBannerText: document.getElementById("statusBannerText"),
  providerPill: document.getElementById("providerPill"),

  lampAmbient: document.getElementById("lampAmbient"),
  lampDiffuser: document.getElementById("lampDiffuser"),
  deviceName: document.getElementById("deviceName"),
  deviceMeta: document.getElementById("deviceMeta"),
  undoBtn: document.getElementById("undoBtn"),
  powerToggle: document.getElementById("powerToggle"),
  brightnessSlider: document.getElementById("brightnessSlider"),
  brightnessReadout: document.getElementById("brightnessReadout"),
  kelvinSlider: document.getElementById("kelvinSlider"),
  kelvinReadout: document.getElementById("kelvinReadout"),
  colorReadout: document.getElementById("colorReadout"),
  colorSpectrum: document.getElementById("colorSpectrum"),
  spectrumThumb: document.getElementById("spectrumThumb"),
  colorSwatches: document.getElementById("colorSwatches"),
  customColorInput: document.getElementById("customColorInput"),
  rogueTestBtn: document.getElementById("rogueTestBtn"),
  rogueTestOutput: document.getElementById("rogueTestOutput"),

  scheduleCount: document.getElementById("scheduleCount"),
  scheduleList: document.getElementById("scheduleList"),
  activityList: document.getElementById("activityList"),
  toolRegistryList: document.getElementById("toolRegistryList"),
  auditList: document.getElementById("auditList"),

  chatMessages: document.getElementById("chatMessages"),
  chatForm: document.getElementById("chatForm"),
  chatInput: document.getElementById("chatInput"),
  sendBtn: document.getElementById("sendBtn"),
  clearChatBtn: document.getElementById("clearChatBtn"),
};

let appState = null;
let chatHistory = [];
let busy = false;

async function apiRaw(path, options = {}) {
  if (typeof window.__UKKEI_STATIC_API__ === "function") {
    return await window.__UKKEI_STATIC_API__(path, options);
  }
  const res = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function api(path, options = {}) {
  const { status, data } = await apiRaw(path, options);
  if (status >= 400) {
    throw new Error(data.error || data.validation?.reason || `Request failed (${status})`);
  }
  return data;
}

function formatClock(iso) {
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
  } catch {
    return "--:--";
  }
}

function hexToRgba(hex, alpha) {
  const clean = (hex || "#FFF4E4").replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16) || 255;
  const g = parseInt(clean.slice(2, 4), 16) || 244;
  const b = parseInt(clean.slice(4, 6), 16) || 228;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function renderDevice(device) {
  if (!device) return;

  els.deviceName.textContent = device.name;
  const modeSummary = device.mode === "white" ? `${device.kelvin} K` : device.color_label;
  els.deviceMeta.textContent = device.on
    ? `${device.room} · ${device.model} · ${device.brightness_pct}% · ${modeSummary}`
    : `${device.room} · ${device.model} · Off`;

  els.powerToggle.classList.toggle("on", Boolean(device.on));
  els.powerToggle.setAttribute("aria-checked", String(Boolean(device.on)));

  els.brightnessSlider.value = device.brightness_pct;
  els.brightnessReadout.textContent = `${device.brightness_pct}%`;

  els.kelvinSlider.value = device.kelvin || 4000;
  els.kelvinReadout.textContent = `${device.kelvin || 4000} K`;

  els.colorReadout.textContent =
    device.mode === "white"
      ? `${device.color_label} · 0°, 0%`
      : `${device.color_label} · ${device.hue}°, ${device.sat}%`;

  if (els.spectrumThumb) {
    const xPct = Math.max(0, Math.min(100, ((device.hue || 0) / 360) * 100));
    const yPct = Math.max(0, Math.min(100, 100 - (device.mode === "white" ? 8 : device.sat || 0)));
    els.spectrumThumb.style.left = `${xPct}%`;
    els.spectrumThumb.style.top = `${yPct}%`;
    els.spectrumThumb.style.background = device.color_hex || "#FFF4E4";
  }

  // Update visual Skyshade fixture glow
  const hex = device.color_hex || "#FFF4E4";
  if (device.on) {
    const intensity = Math.max(0.18, device.brightness_pct / 100);
    els.lampDiffuser.style.backgroundColor = hex;
    els.lampDiffuser.style.opacity = String(0.45 + intensity * 0.55);
    els.lampDiffuser.style.boxShadow = `0 10px ${24 + intensity * 38}px ${hexToRgba(hex, 0.75 * intensity)}`;
    els.lampAmbient.style.background = `radial-gradient(circle at 50% 44%, ${hexToRgba(
      hex,
      0.55 * intensity
    )} 0%, ${hexToRgba(hex, 0.16 * intensity)} 45%, rgba(35,41,37,0) 76%)`;
    els.lampAmbient.style.opacity = "1";
  } else {
    els.lampDiffuser.style.backgroundColor = "#4C514E";
    els.lampDiffuser.style.opacity = "0.55";
    els.lampDiffuser.style.boxShadow = "none";
    els.lampAmbient.style.opacity = "0";
  }
}

function formatScheduleCountdown(hhmm) {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm || "");
  if (!m) return "";
  const now = new Date();
  const target = new Date(now);
  target.setHours(parseInt(m[1], 10), parseInt(m[2], 10), 0, 0);
  if (target <= now) target.setDate(target.getDate() + 1);
  const diffMin = Math.max(1, Math.round((target - now) / 60000));
  const hrs = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  if (hrs === 0) return `in ${mins}m`;
  return mins === 0 ? `in ${hrs}h` : `in ${hrs}h ${mins}m`;
}

function buildHaYaml(haPreview) {
  if (!haPreview) return "";
  if (haPreview.endpoint && haPreview.body) {
    const service = haPreview.endpoint.includes("turn_off") ? "light.turn_off" : "light.turn_on";
    const lines = [`service: ${service}`, "data:"];
    for (const [k, v] of Object.entries(haPreview.body)) {
      lines.push(`  ${k}: ${JSON.stringify(v)}`);
    }
    return lines.join("\n");
  }
  if (haPreview.ha_automation_preview) {
    const a = haPreview.ha_automation_preview;
    return [
      `alias: ${a.alias}`,
      "trigger:",
      `  - platform: time`,
      `    at: "${a.trigger.at}"`,
      "action:",
      `  - service: ${a.action.service}`,
      "    data:",
      ...Object.entries(a.action.data || {}).map(([k, v]) => `      ${k}: ${JSON.stringify(v)}`),
    ].join("\n");
  }
  return "";
}

function renderSchedules(schedules = []) {
  els.scheduleCount.textContent = String(schedules.length);
  if (!schedules.length) {
    els.scheduleList.innerHTML =
      '<p class="empty-hint">No schedules yet. Try asking “dim the bedroom at 10”.</p>';
    return;
  }

  els.scheduleList.innerHTML = "";
  for (const s of schedules) {
    const detail =
      s.action === "dim"
        ? `Dim to ${s.brightness_pct}%`
        : s.action === "color"
          ? `Set colour to ${s.color}`
          : s.action === "color_temp"
            ? `Set white to ${s.kelvin} K`
            : `Turn ${s.action}`;
    const countdown = formatScheduleCountdown(s.time);

    const row = document.createElement("div");
    row.className = "schedule-item";
    row.innerHTML = `
      <div>
        <div class="schedule-time">${escapeHtml(s.time)}${
          countdown ? `<span class="schedule-countdown">${escapeHtml(countdown)}</span>` : ""
        }</div>
        <div class="schedule-desc">${escapeHtml(detail)}</div>
      </div>
      <div class="schedule-actions">
        <button type="button" class="mini-btn" data-run="${escapeHtml(s.id)}">Run now</button>
        <button type="button" class="mini-btn" data-del="${escapeHtml(s.id)}">Remove</button>
      </div>
    `;
    els.scheduleList.appendChild(row);
  }
}

function renderActivity(activity = []) {
  els.activityList.innerHTML = "";
  if (!activity.length) {
    els.activityList.innerHTML = '<li class="empty-hint">No activity yet.</li>';
    return;
  }
  for (const item of activity) {
    const li = document.createElement("li");
    li.innerHTML = `
      <span class="activity-time">${formatClock(item.timestamp)}</span>
      <span>${escapeHtml(item.text)}</span>
    `;
    els.activityList.appendChild(li);
  }
}

function renderTools(tools = {}) {
  const list = tools.lights || [];
  els.toolRegistryList.innerHTML = "";
  for (const t of list) {
    const li = document.createElement("li");
    li.innerHTML = `
      <div><code>${escapeHtml(t.name)}</code> — ${escapeHtml(t.shortLabel)}</div>
      <div style="color:var(--text-muted);margin-top:2px;">${escapeHtml(t.description)}</div>
    `;
    els.toolRegistryList.appendChild(li);
  }
}

function renderAudit(auditLog = []) {
  if (!auditLog.length) {
    els.auditList.innerHTML = '<p class="empty-hint">No validated tool calls yet.</p>';
    return;
  }
  els.auditList.innerHTML = "";
  for (const entry of auditLog) {
    const isRejected = entry.status === "rejected";
    const div = document.createElement("div");
    div.className = `audit-entry${isRejected ? " rejected" : ""}`;
    div.innerHTML = `
      <div style="display:flex;justify-content:space-between;gap:8px;">
        <strong><code>${escapeHtml(entry.tool)}</code></strong>
        <span style="font-family:var(--font-mono);font-size:11px;">${escapeHtml(
          isRejected ? `BLOCKED (${entry.code})` : `OK · ${entry.backend || "mock"}`
        )}</span>
      </div>
      <div style="margin-top:3px;color:var(--text-muted);">
        ${escapeHtml(isRejected ? entry.reason : entry.summary || "")}
      </div>
    `;
    els.auditList.appendChild(div);
  }
}

function renderConfig(config) {
  if (!config) return;
  const isLive = config.backendMode === "home_assistant";
  els.modeDemoBtn.classList.toggle("active", !isLive);
  els.modeLiveBtn.classList.toggle("active", isLive);

  els.statusBannerText.textContent = isLive
    ? `Live mode: Home Assistant (${config.haBaseUrl || "not configured"}) · server validation active`
    : "Demo mode: mock Skyshade light · server tool validation active";

  const providerLabels = {
    demo: "Built-in Demo",
    claude: "Claude (Anthropic)",
    openai: "GPT (OpenAI)",
  };
  els.providerPill.textContent = providerLabels[config.llmProvider] || config.llmProvider;

  // Sync modal fields
  const radio = els.settingsForm.querySelector(
    `input[name="backendMode"][value="${config.backendMode}"]`
  );
  if (radio) radio.checked = true;
  els.haBaseUrl.value = config.haBaseUrl || "";
  els.haEntityId.value = config.haEntityId || "light.skyshade_bedroom";
  els.llmProvider.value = config.llmProvider || "demo";
  toggleSettingsVisibility();
}

function toggleSettingsVisibility() {
  const mode = els.settingsForm.querySelector('input[name="backendMode"]:checked')?.value;
  els.haFields.style.display = mode === "home_assistant" ? "flex" : "none";
  els.apiKeyField.style.display = els.llmProvider.value === "demo" ? "none" : "flex";
}

function appendMessage({ role, text, refused = false, toolResults = [] }) {
  const wrapper = document.createElement("div");
  wrapper.className = `msg ${role}${refused ? " refused" : ""}`;

  const bubble = document.createElement("div");
  bubble.className = "msg-bubble";
  bubble.textContent = text;
  wrapper.appendChild(bubble);

  if (toolResults && toolResults.length > 0) {
    const traceList = document.createElement("div");
    traceList.className = "trace-list";

    for (const tr of toolResults) {
      const blocked = !tr.validation?.ok;
      const details = document.createElement("details");
      details.className = `trace-card${blocked ? " blocked" : ""}`;

      const toolName = tr.proposed?.name || "unknown";
      const badgeText = blocked ? `BLOCKED · ${tr.validation.code}` : "VALIDATED";

      const detailPayload = blocked
        ? `Reason: ${tr.validation.reason}\nProposed call: ${JSON.stringify(tr.proposed, null, 2)}`
        : `Validated args: ${JSON.stringify(tr.validation.args, null, 2)}${
            tr.haPreview
              ? `\nHA payload: ${JSON.stringify(tr.haPreview, null, 2)}`
              : ""
          }`;

      details.innerHTML = `
        <summary class="trace-summary">
          <span class="trace-badge">${escapeHtml(badgeText)}</span>
          <span>${escapeHtml(toolName)}</span>
        </summary>
        <div class="trace-details">${escapeHtml(detailPayload)}</div>
      `;
      if (!blocked && tr.haPreview) {
        const yaml = buildHaYaml(tr.haPreview);
        if (yaml) {
          const copyBtn = document.createElement("button");
          copyBtn.type = "button";
          copyBtn.className = "mini-btn copy-yaml-btn";
          copyBtn.textContent = "Copy HA YAML";
          copyBtn.addEventListener("click", async () => {
            try {
              await navigator.clipboard.writeText(yaml);
              copyBtn.textContent = "Copied YAML";
              setTimeout(() => (copyBtn.textContent = "Copy HA YAML"), 1600);
            } catch {
              copyBtn.textContent = "Copy failed";
            }
          });
          details.querySelector(".trace-details")?.appendChild(document.createElement("br"));
          details.querySelector(".trace-details")?.appendChild(copyBtn);
        }
      }
      traceList.appendChild(details);
    }

    wrapper.appendChild(traceList);
  }

  els.chatMessages.appendChild(wrapper);
  els.chatMessages.scrollTop = els.chatMessages.scrollHeight;
}

function renderWelcome() {
  els.chatMessages.innerHTML = "";
  appendMessage({
    role: "assistant",
    text: 'Hi Owen — I\'m connected to your Bedroom Skyshade light. Ask me to switch it on or off, dim it, adjust warm-to-cool Kelvin, pick a colour, or schedule a time. Anything outside Skyshade\'s fixed tool list is blocked by the server.',
  });
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function applySnapshot(snapshot, config) {
  appState = snapshot;
  renderDevice(snapshot.devices?.[0]);
  renderSchedules(snapshot.schedules);
  renderActivity(snapshot.activity);
  renderAudit(snapshot.audit_log);
  if (els.undoBtn) {
    els.undoBtn.disabled = !snapshot.canUndo;
  }
  if (config) renderConfig(config);
}

async function sendChatMessage(text) {
  if (!text.trim() || busy) return;
  busy = true;
  els.sendBtn.disabled = true;

  appendMessage({ role: "user", text: text.trim() });
  chatHistory.push({ role: "user", content: text.trim() });

  try {
    const data = await api("/api/chat", {
      method: "POST",
      body: JSON.stringify({ message: text.trim(), history: chatHistory.slice(-8) }),
    });
    appendMessage({
      role: "assistant",
      text: data.reply,
      refused: data.refused,
      toolResults: data.toolResults,
    });
    chatHistory.push({ role: "assistant", content: data.reply });
    applySnapshot(data.state, data.config);
  } catch (err) {
    appendMessage({
      role: "assistant",
      text: `Error: ${err.message}`,
      refused: true,
    });
  } finally {
    busy = false;
    els.sendBtn.disabled = false;
    els.chatInput.focus();
  }
}

async function sendManualControl(tool, args) {
  try {
    const data = await api("/api/control", {
      method: "POST",
      body: JSON.stringify({ tool, arguments: { device_id: "skyshade_bedroom", ...args } }),
    });
    applySnapshot(data.state);
  } catch (err) {
    appendMessage({ role: "assistant", text: `Control error: ${err.message}`, refused: true });
  }
}

// Event wiring
els.chatForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const val = els.chatInput.value;
  els.chatInput.value = "";
  sendChatMessage(val);
});

els.clearChatBtn.addEventListener("click", () => {
  chatHistory = [];
  renderWelcome();
});

document.querySelectorAll(".chip, .scene-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const prompt = btn.getAttribute("data-prompt");
    if (prompt) sendChatMessage(prompt);
  });
});

els.powerToggle.addEventListener("click", () => {
  const isOn = appState?.devices?.[0]?.on;
  sendManualControl(isOn ? "light_turn_off" : "light_turn_on", {});
});

let sliderTimer = null;
els.brightnessSlider.addEventListener("input", (e) => {
  els.brightnessReadout.textContent = `${e.target.value}%`;
  clearTimeout(sliderTimer);
  sliderTimer = setTimeout(() => {
    sendManualControl("light_set_brightness", { brightness_pct: Number(e.target.value) });
  }, 120);
});

let kelvinTimer = null;
els.kelvinSlider.addEventListener("input", (e) => {
  els.kelvinReadout.textContent = `${e.target.value} K`;
  clearTimeout(kelvinTimer);
  kelvinTimer = setTimeout(() => {
    sendManualControl("light_set_color_temp", { kelvin: Number(e.target.value) });
  }, 120);
});

els.colorSwatches.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-color]");
  if (!btn) return;
  sendManualControl("light_set_color", { color: btn.getAttribute("data-color") });
});

els.customColorInput.addEventListener("change", (e) => {
  sendManualControl("light_set_color", { color: e.target.value });
});

els.scheduleList.addEventListener("click", async (e) => {
  const runId = e.target.getAttribute("data-run");
  const delId = e.target.getAttribute("data-del");
  if (runId) {
    const data = await api(`/api/schedules/${runId}/run`, { method: "POST" });
    applySnapshot(data.state);
  } else if (delId) {
    const data = await api(`/api/schedules/${delId}`, { method: "DELETE" });
    applySnapshot(data.state);
  }
});

// Tabs
document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const target = btn.getAttribute("data-tab");
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById(`tab-${target}`)?.classList.add("active");
  });
});

// Topbar Demo/Live quick switch
els.modeDemoBtn.addEventListener("click", async () => {
  const data = await api("/api/config", {
    method: "POST",
    body: JSON.stringify({ backendMode: "mock" }),
  });
  renderConfig(data.config);
});

els.modeLiveBtn.addEventListener("click", () => {
  els.settingsModal.classList.remove("hidden");
  const liveRadio = els.settingsForm.querySelector('input[name="backendMode"][value="home_assistant"]');
  if (liveRadio) liveRadio.checked = true;
  toggleSettingsVisibility();
});

// Settings modal
els.openSettingsBtn.addEventListener("click", () => {
  els.settingsModal.classList.remove("hidden");
  toggleSettingsVisibility();
});

els.closeSettingsBtn.addEventListener("click", () => {
  els.settingsModal.classList.add("hidden");
});

els.settingsModal.addEventListener("click", (e) => {
  if (e.target === els.settingsModal) els.settingsModal.classList.add("hidden");
});

els.settingsForm.addEventListener("change", toggleSettingsVisibility);

els.testHaBtn.addEventListener("click", async () => {
  els.haTestResult.textContent = "Testing…";
  try {
    await api("/api/config", {
      method: "POST",
      body: JSON.stringify({
        haBaseUrl: els.haBaseUrl.value,
        haToken: els.haToken.value || undefined,
        haEntityId: els.haEntityId.value,
      }),
    });
    const res = await api("/api/ha/test", { method: "POST" });
    els.haTestResult.textContent = res.message || "Connected!";
  } catch (err) {
    els.haTestResult.textContent = err.message;
  }
});

els.settingsForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const mode = els.settingsForm.querySelector('input[name="backendMode"]:checked')?.value || "mock";
  const payload = {
    backendMode: mode,
    llmProvider: els.llmProvider.value,
    haBaseUrl: els.haBaseUrl.value,
    haEntityId: els.haEntityId.value,
  };
  if (els.haToken.value.trim()) payload.haToken = els.haToken.value.trim();
  if (els.sessionApiKey.value.trim()) payload.sessionApiKey = els.sessionApiKey.value.trim();

  const data = await api("/api/config", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  renderConfig(data.config);
  els.settingsModal.classList.add("hidden");
});

els.resetDemoBtn.addEventListener("click", async () => {
  const data = await api("/api/reset", { method: "POST" });
  applySnapshot(data.state);
  chatHistory = [];
  renderWelcome();
  els.settingsModal.classList.add("hidden");
});

// Undo button
if (els.undoBtn) {
  els.undoBtn.addEventListener("click", async () => {
    try {
      const data = await api("/api/undo", { method: "POST" });
      applySnapshot(data.state);
    } catch (err) {
      appendMessage({ role: "assistant", text: `Undo: ${err.message}`, refused: true });
    }
  });
}

// 2D Hue/Saturation colour spectrum picker (matching ukkei.lovable.app)
function hsvToHex(h, s, v = 100) {
  const sat = s / 100;
  const val = v / 100;
  const c = val * sat;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = val - c;
  let r = 0, g = 0, b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const toHex = (n) => Math.round((n + m) * 255).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

if (els.colorSpectrum) {
  let draggingSpectrum = false;
  let lastPickedHex = null;

  const updateSpectrumPreview = (clientX, clientY) => {
    const rect = els.colorSpectrum.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    const hue = Math.round(x * 360);
    const sat = Math.round((1 - y) * 100);
    const hex = hsvToHex(hue, Math.max(8, sat), 100);
    lastPickedHex = hex;
    els.spectrumThumb.style.left = `${x * 100}%`;
    els.spectrumThumb.style.top = `${y * 100}%`;
    els.spectrumThumb.style.background = hex;
    els.colorReadout.textContent = `${hex} · ${hue}°, ${sat}%`;
    return hex;
  };

  els.colorSpectrum.addEventListener("pointerdown", (e) => {
    draggingSpectrum = true;
    els.colorSpectrum.setPointerCapture?.(e.pointerId);
    updateSpectrumPreview(e.clientX, e.clientY);
  });

  els.colorSpectrum.addEventListener("pointermove", (e) => {
    if (!draggingSpectrum) return;
    updateSpectrumPreview(e.clientX, e.clientY);
  });

  const commitSpectrum = () => {
    if (!draggingSpectrum) return;
    draggingSpectrum = false;
    if (lastPickedHex) {
      sendManualControl("light_set_color", { color: lastPickedHex });
    }
  };

  els.colorSpectrum.addEventListener("pointerup", commitSpectrum);
  els.colorSpectrum.addEventListener("pointercancel", commitSpectrum);
}

// Rogue tool call validator tester
if (els.rogueTestBtn) {
  els.rogueTestBtn.addEventListener("click", async () => {
    const roguePayload = { tool: "door_unlock", arguments: { device_id: "front_door" } };
    try {
      const { status, data } = await apiRaw("/api/control", {
        method: "POST",
        body: JSON.stringify(roguePayload),
      });
      els.rogueTestOutput.classList.remove("hidden");
      els.rogueTestOutput.textContent =
        `POST /api/control ${JSON.stringify(roguePayload)}\n` +
        `→ HTTP ${status} BLOCKED (${data.validation?.code || "REJECTED"}): ${data.validation?.reason || data.error}`;
      const fresh = await api("/api/state");
      applySnapshot(fresh, fresh.config);
    } catch (err) {
      els.rogueTestOutput.classList.remove("hidden");
      els.rogueTestOutput.textContent = `Test error: ${err.message}`;
    }
  });
}

// Init
async function init() {
  renderWelcome();
  const data = await api("/api/state");
  renderTools(data.tools);
  applySnapshot(data, data.config);
}

init().catch((err) => {
  appendMessage({ role: "assistant", text: `Failed to load state: ${err.message}`, refused: true });
});
