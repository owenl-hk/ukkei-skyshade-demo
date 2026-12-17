const stateEl = document.querySelector("#state");
const detailEl = document.querySelector("#detail");
const messageEl = document.querySelector("#message");
const glowEl = document.querySelector("#glow");
const buttons = [...document.querySelectorAll("button")];

function describe(light) {
  if (!light?.on) return ["SkyShade is off", "Pick a scene or turn it on"];
  const mode = light.mode === "color" ? light.color : `${light.kelvin}K white`;
  return ["SkyShade is on", `${light.brightness}% brightness · ${mode}`];
}

function render(light) {
  const [state, detail] = describe(light);
  stateEl.textContent = state;
  detailEl.textContent = detail;
  const brightness = light?.on ? Math.max(light.brightness || 1, 8) / 100 : 0;
  glowEl.style.opacity = String(light?.on ? 0.2 + brightness * 0.65 : 0.1);
  glowEl.style.transform = `scale(${light?.on ? 0.75 + brightness * 0.55 : 0.7})`;
  glowEl.style.background = light?.mode === "color" ? light.color : "#ffd493";
}

function say(text, error = false) {
  messageEl.textContent = text;
  messageEl.classList.toggle("error", error);
}

async function request(body) {
  const options = body
    ? {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }
    : {};
  const response = await fetch("/api/public/skyshade", options);
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 429)
      throw new Error("Too many people are trying it. Wait a minute and try again.");
    throw new Error(payload.error || "SkyShade did not answer.");
  }
  return payload.light;
}

async function refresh() {
  try {
    render(await request());
    say("");
  } catch (error) {
    stateEl.textContent = "SkyShade is unavailable";
    detailEl.textContent = "The demo may be paused";
    say(error.message, true);
  }
}

async function send(body) {
  buttons.forEach((button) => (button.disabled = true));
  say("Sending to SkyShade…");
  try {
    render(await request(body));
    say("Done — look at the lamp.");
  } catch (error) {
    say(error.message, true);
  } finally {
    buttons.forEach((button) => (button.disabled = false));
  }
}

for (const button of buttons) {
  button.addEventListener("click", () => {
    if (button.dataset.action) send({ action: button.dataset.action });
    else send({ action: "scene", scene: button.dataset.scene });
  });
}

refresh();
