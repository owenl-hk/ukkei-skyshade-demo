const endpoint = "/api/live/camera/webrtc";
const frameTimeout = 6000;

export function playCameraWebRtc({
  video, view, onPlaying, onFailure,
  Peer = globalThis.RTCPeerConnection, Events = globalThis.EventSource,
  Observer = globalThis.IntersectionObserver,
  fetchImpl = fetch,
}) {
  const lifetime = new AbortController();
  const document = video.ownerDocument;
  let peer, events, frame, timeout, observer, receiver, poll;
  let inViewport = !Observer;
  let session = false;
  let playing = false;
  let decodedFrames = 0;
  const local = [];
  const remote = [];
  let handling = Promise.resolve();

  function stop() {
    if (lifetime.signal.aborted) return;
    lifetime.abort();
    clearTimeout(timeout);
    clearInterval(poll);
    observer?.disconnect();
    document?.removeEventListener("visibilitychange", watchFrames);
    events?.close();
    peer?.close();
    if (frame !== undefined) video.cancelVideoFrameCallback(frame);
    video.removeEventListener("playing", onFrame);
    video.srcObject = null;
  }

  function fail(reason) {
    if (lifetime.signal.aborted) return;
    stop();
    console.warn("[Ukkei camera] WebRTC unavailable; trying HLS", { reason });
    onFailure();
  }

  function watchFrames() {
    clearTimeout(timeout);
    if (!lifetime.signal.aborted && inViewport && !document?.hidden)
      timeout = setTimeout(() => fail(playing ? "stalled" : "firstFrameTimeout"), frameTimeout);
  }

  function onFrame() {
    if (lifetime.signal.aborted || video.readyState < 2) return;
    watchFrames();
    if (playing) return;
    playing = true;
    onPlaying();
  }

  function onPresentedFrame() {
    frame = undefined;
    onFrame();
    if (!lifetime.signal.aborted) frame = video.requestVideoFrameCallback(onPresentedFrame);
  }

  // Without frame callbacks, media time can advance on a frozen track (Firefox),
  // so count decoded inbound frames instead.
  async function checkDecodedFrames() {
    if (!playing || !receiver) return;
    try {
      const stats = await receiver.getStats();
      if (lifetime.signal.aborted) return;
      stats.forEach((report) => {
        if (report.type !== "inbound-rtp" || report.kind !== "video") return;
        if (report.framesDecoded > decodedFrames) {
          decodedFrames = report.framesDecoded;
          onFrame();
        }
      });
    } catch {}
  }

  async function send(path, data) {
    if (lifetime.signal.aborted) return;
    try {
      const response = await fetchImpl(`${endpoint}/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ view, ...data }),
        signal: lifetime.signal,
      });
      if (!response.ok) fail("signalingRejected");
    } catch {
      fail("signalingUnavailable");
    }
  }

  async function handle(message) {
    if (lifetime.signal.aborted) return;
    switch (message.type) {
      case "config": {
        if (peer) return;
        peer = new Peer(message.configuration);
        peer.onicecandidate = ({ candidate }) => {
          if (!candidate?.candidate || lifetime.signal.aborted) return;
          const value = candidate.toJSON();
          if (session) void send("candidate", { candidate: value });
          else local.push(value);
        };
        peer.oniceconnectionstatechange = () => {
          const state = peer.iceConnectionState;
          if (state === "failed") fail("iceFailed");
          if (state === "disconnected") fail("iceDisconnected");
        };
        peer.ontrack = ({ track, streams, receiver: trackReceiver }) => {
          if (lifetime.signal.aborted || track.kind !== "video") return;
          receiver = trackReceiver;
          video.srcObject = streams[0] ?? new MediaStream([track]);
          if (video.requestVideoFrameCallback) {
            if (frame === undefined) frame = video.requestVideoFrameCallback(onPresentedFrame);
          } else {
            video.addEventListener("playing", onFrame, { once: true });
            clearInterval(poll);
            poll = setInterval(checkDecodedFrames, 1000);
          }
        };
        peer.addTransceiver("video", { direction: "recvonly" });
        const offer = await peer.createOffer();
        if (lifetime.signal.aborted) return;
        await peer.setLocalDescription(offer);
        await send("offer", { sdp: offer.sdp });
        break;
      }
      case "session":
        session = true;
        for (const candidate of local.splice(0)) void send("candidate", { candidate });
        break;
      case "answer":
        await peer.setRemoteDescription({ type: "answer", sdp: message.answer });
        for (const candidate of remote.splice(0)) {
          if (lifetime.signal.aborted) return;
          await peer.addIceCandidate(candidate);
        }
        break;
      case "candidate": {
        const candidate = message.candidate;
        if (candidate.sdpMid == null && candidate.sdpMLineIndex == null) candidate.sdpMid = "0";
        if (peer.remoteDescription) await peer.addIceCandidate(candidate);
        else remote.push(candidate);
        break;
      }
    }
  }

  // Safari pauses autoplay/frame callbacks offscreen. Only measure stalls while
  // visible, with a fresh playback deadline when the owner scrolls back.
  if (Observer) {
    observer = new Observer(([entry]) => {
      if (inViewport === entry.isIntersecting) return;
      inViewport = entry.isIntersecting;
      watchFrames();
    });
    observer.observe(video);
  }
  document?.addEventListener("visibilitychange", watchFrames);
  watchFrames();
  queueMicrotask(() => {
    if (lifetime.signal.aborted) return;
    if (!Peer || !Events) return fail("unsupported");
    try {
      events = new Events(`${endpoint}/events?view=${encodeURIComponent(view)}`);
      events.onerror = () => fail("signalingDisconnected");
      events.onmessage = ({ data }) => {
        handling = handling.then(() => handle(JSON.parse(data))).catch(() => fail("negotiationFailed"));
      };
    } catch {
      fail("signalingUnavailable");
    }
  });
  return stop;
}
