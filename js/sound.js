(function (root) {
  let ctx = null;
  let muted = false;

  function setMuted(flag) {
    muted = Boolean(flag);
  }

  function isMuted() {
    return muted;
  }

  function context() {
    if (muted) return null;
    const AudioCtx = root.AudioContext || root.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!ctx) ctx = new AudioCtx();
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }

  function stamp() {
    const audio = context();
    if (!audio) return;
    const now = audio.currentTime;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(70, now + 0.12);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.18, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  root.MDASound = { stamp: stamp, setMuted: setMuted, isMuted: isMuted };
})(typeof globalThis !== "undefined" ? globalThis : this);
