const startupTimeout = 30000;
const stallTimeout = 20000;
const playerPath = "/api/live/camera/player.js";

export function playCameraHls({
  video, source, onPlaying, onFailure,
  hasMse = Boolean(globalThis.MediaSource || globalThis.ManagedMediaSource || globalThis.WebKitMediaSource),
  loadHls = () => import(playerPath),
}) {
  let player;
  let native = false;
  let stopped = false;
  let timer;
  let started = false;
  let lastTime;
  let recovered = false;
  let reloaded = false;

  function stop() {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    video.removeEventListener("playing", playing);
    video.removeEventListener("timeupdate", progress);
    const active = player;
    player = undefined;
    active?.destroy();
    if (native) {
      video.removeAttribute("src");
      video.load();
    }
  }

  function fail(type, details) {
    if (stopped) return;
    stop();
    console.warn("[Ukkei camera] HLS failed", { type, details, fatal: true });
    onFailure();
  }

  function watchStall() {
    clearTimeout(timer);
    timer = setTimeout(() => fail("timeout", "playbackStall"), stallTimeout);
  }

  function playing() {
    if (video.readyState < 2 || started) return;
    started = true;
    lastTime = video.currentTime;
    watchStall();
    onPlaying();
  }

  function progress() {
    if (!started || video.paused || video.readyState < 2 || lastTime === video.currentTime)
      return;
    lastTime = video.currentTime;
    watchStall();
  }

  function startNative() {
    if (!video.canPlayType("application/vnd.apple.mpegurl"))
      return fail("setup", "hlsUnsupported");
    native = true;
    video.src = source;
  }

  async function start() {
    if (stopped) return;
    try {
      if (!hasMse) return startNative();
      const { default: Hls } = await loadHls();
      if (stopped) return;
      if (!Hls.isMSESupported()) return startNative();
      const active = new Hls({
        enableWorker: false,
        pLoader: class extends Hls.DefaultConfig.loader {
          load(context, config, callbacks) {
            if (context.type === "level") {
              // hls.js can shorten blocking reload timeouts based on part duration.
              const loadPolicy = {
                ...config.loadPolicy,
                maxTimeToFirstByteMs: 17000,
                maxLoadTimeMs: 20000,
              };
              config = { ...config, loadPolicy, timeout: loadPolicy.maxLoadTimeMs };
            }
            super.load(context, config, callbacks);
          }
        },
      });
      player = active;
      active.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal || stopped) return;
        const type = Object.values(Hls.ErrorTypes).includes(data.type) ? data.type : "unknown";
        const details = Object.values(Hls.ErrorDetails).includes(data.details) ? data.details : "unknown";
        try {
          if (type === Hls.ErrorTypes.MEDIA_ERROR && !recovered && !reloaded) {
            recovered = true;
            active.recoverMediaError();
            if (!stopped && !reloaded) active.startLoad();
          } else if (!reloaded) {
            reloaded = true;
            active.loadSource(source);
          } else {
            fail(type, details);
          }
        } catch {
          fail(type, details);
        }
      });
      active.attachMedia(video);
      if (!stopped) active.loadSource(source);
    } catch {
      fail("setup", "playerSetupFailed");
    }
  }

  video.addEventListener("playing", playing);
  video.addEventListener("timeupdate", progress);
  timer = setTimeout(() => fail("timeout", "startupTimeout"), startupTimeout);
  void Promise.resolve().then(start);
  return stop;
}
