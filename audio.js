// Sound for DEEP CUT: every note is synthesized with Web Audio (no audio files).
// Music has two moods: "menu" (slow, dreamy deep-sea arpeggio) and "chase"
// (bass, drums and a lead that speed up as the hunter closes in).
window.Sfx = (() => {
  let ctx = null, master, musicBus, sfxBus, noiseBuf;
  let on = localStorage.getItem("deepcut:sound") !== "off";
  let mood = null, danger = 0, ducked = false, step = 0, nextAt = 0, timer = null;

  // A minor, deep and a bit spooky: Am - F - Dm - E
  const CHORDS = [[57, 60, 64], [53, 57, 60], [50, 53, 57], [52, 56, 59]];
  const BASS = [45, 41, 38, 40];
  const hz = m => 440 * 2 ** ((m - 69) / 12);

  function init() {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    // iPhone: play even when the ring/silent switch is on silent (the in-game toggle mutes instead)
    try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch {}
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = on ? 1 : 0; master.connect(ctx.destination);
    musicBus = ctx.createGain(); musicBus.gain.value = 0.32; musicBus.connect(master);
    sfxBus = ctx.createGain(); sfxBus.gain.value = 0.55; sfxBus.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  // Browsers only allow sound after the first tap, so start on any tap or key.
  function unlock() {
    init(); if (!ctx) return;
    if (ctx.state !== "running") ctx.resume().catch(() => {});
    if (mood && !timer) startClock();
  }
  addEventListener("pointerdown", unlock, true);
  addEventListener("keydown", unlock, true);
  document.addEventListener("visibilitychange", () => {
    if (!ctx) return;
    if (document.hidden) ctx.suspend().catch(() => {}); else ctx.resume().catch(() => {});
  });

  // ---------- building blocks ----------
  function tone(f, t, dur, { type = "square", vol = 0.2, to = null, bus = sfxBus, attack = 0.005, cutoff = 0 } = {}) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let out = g;
    if (cutoff) { const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = cutoff; g.connect(lp); out = lp; }
    o.connect(g); out.connect(bus); o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(t, dur, { vol = 0.2, freq = 6000, type = "highpass", bus = sfxBus } = {}) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; f.type = type; f.frequency.value = freq;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(bus); s.start(t); s.stop(t + dur + 0.02);
  }
  const ready = () => ctx && on && ctx.state === "running";

  // ---------- music ----------
  function startClock() {
    clearInterval(timer);
    nextAt = ctx.currentTime + 0.05;
    timer = setInterval(schedule, 25);
  }
  function schedule() {
    if (!ctx || !mood) return;
    while (nextAt < ctx.currentTime + 0.12) { if (!ducked) playStep(step, nextAt); nextAt += stepLen(); step++; }
  }
  // 16th-note length: the chase speeds up from 112 to 160 bpm as the hunter gets close
  const stepLen = () => 60 / (mood === "chase" ? 112 + 48 * danger : 76) / 4;

  function playStep(s, t) {
    const bar = Math.floor(s / 16) % 4, i = s % 16, ch = CHORDS[bar], L = stepLen();
    if (mood === "menu") {
      // slow sparkling arpeggio over a deep pad
      if (i % 2 === 0) { const n = ch[(i / 2) % 3] + (i >= 8 ? 12 : 0); tone(hz(n), t, L * 3.5, { type: "triangle", vol: 0.12, bus: musicBus, attack: 0.02 }); }
      if (i === 0) { tone(hz(BASS[bar] - 12), t, L * 15, { type: "triangle", vol: 0.22, bus: musicBus, attack: 0.3 });
        tone(hz(ch[2] + 12), t, L * 15, { type: "sine", vol: 0.04, bus: musicBus, attack: 0.6 }); }
      if (i === 6 && bar % 2) tone(hz(ch[1] + 24), t, L * 4, { type: "sine", vol: 0.05, bus: musicBus });
      return;
    }
    // chase: driving bass on 8ths, fast arpeggio lead, kick + hi-hats, snare when it gets tense
    if (i % 2 === 0) tone(hz(BASS[bar] + (i % 8 === 6 ? 12 : 0)), t, L * 1.6, { type: "square", vol: 0.13, bus: musicBus, cutoff: 900 });
    const arp = [0, 1, 2, 1, 0, 2, 1, 2];
    tone(hz(ch[arp[i % 8]] + 12), t, L * 0.9, { type: "square", vol: 0.05 + 0.03 * danger, bus: musicBus, cutoff: 2500 + 3000 * danger });
    if (i % 4 === 0) tone(150, t, 0.18, { type: "sine", vol: 0.5, to: 40, bus: musicBus });
    if (i % 4 === 2) noise(t, 0.04, { vol: 0.12, freq: 7000, bus: musicBus });
    if (danger > 0.45 && (i === 4 || i === 12)) noise(t, 0.12, { vol: 0.18 * danger, freq: 1800, type: "bandpass", bus: musicBus });
    // warning siren when the hunter is very close
    if (danger > 0.75 && i === 0 && bar % 2 === 0) tone(hz(81), t, L * 7, { type: "sawtooth", vol: 0.04, to: hz(76), bus: musicBus, cutoff: 3000 });
  }

  function music(m) {
    if (m === mood) return;
    mood = m; step = 0; ducked = false;
    if (!m) { clearInterval(timer); timer = null; return; }
    if (ctx && ctx.state === "running") startClock();
  }

  // ---------- effects ----------
  const notes = (seq, t0, gap, opts) => seq.forEach((m, k) => tone(hz(m), t0 + k * gap, opts.dur || gap * 1.5, opts));
  const FX = {
    click() { tone(880, ctx.currentTime, 0.05, { vol: 0.08 }); },
    wrong() { const t = ctx.currentTime; tone(160, t, 0.18, { type: "sawtooth", vol: 0.14, to: 90, cutoff: 1200 }); },
    tick() { tone(1400, ctx.currentTime, 0.04, { type: "square", vol: 0.07 }); },
    wake() {
      const t = ctx.currentTime;
      for (let k = 0; k < 3; k++) { tone(hz(76), t + k * 0.22, 0.11, { type: "sawtooth", vol: 0.12, cutoff: 3000 }); tone(hz(72), t + k * 0.22 + 0.11, 0.11, { type: "sawtooth", vol: 0.12, cutoff: 3000 }); }
      tone(70, t, 0.6, { type: "sine", vol: 0.4, to: 35 });
    },
    // answer sounds, by rarity tier
    zero() { notes([64, 60, 57, 52], ctx.currentTime, 0.12, { type: "triangle", vol: 0.18 }); },
    lo() { notes([69, 72], ctx.currentTime, 0.07, { vol: 0.1 }); },
    mid() { notes([69, 73, 76, 81], ctx.currentTime, 0.06, { vol: 0.11 }); },
    hi() {
      const t = ctx.currentTime;
      notes([69, 73, 76, 81, 85, 88, 93], t, 0.05, { vol: 0.11 });
      tone(hz(57), t, 0.5, { type: "triangle", vol: 0.25 }); noise(t + 0.3, 0.5, { vol: 0.08, freq: 8000 });
    },
    deep() {
      const t = ctx.currentTime;
      notes([69, 73, 76, 81, 85, 88, 93, 97], t, 0.045, { vol: 0.12 });
      notes([93, 97, 100, 105], t + 0.42, 0.07, { type: "triangle", vol: 0.1, dur: 0.4 });
      tone(hz(45), t, 0.8, { type: "triangle", vol: 0.3 }); noise(t + 0.35, 0.8, { vol: 0.1, freq: 9000 });
    },
    chomp() {
      const t = ctx.currentTime;
      noise(t, 0.25, { vol: 0.5, freq: 900, type: "lowpass" }); tone(120, t, 0.4, { type: "square", vol: 0.3, to: 30, cutoff: 600 });
      noise(t + 0.18, 0.2, { vol: 0.4, freq: 700, type: "lowpass" });
      notes([57, 56, 55, 54, 53], t + 0.5, 0.16, { type: "triangle", vol: 0.2 });
    },
    escape() {
      const t = ctx.currentTime;
      notes([69, 72, 76, 81], t, 0.1, { vol: 0.12 });
      notes([79, 83, 86, 91], t + 0.45, 0.1, { vol: 0.12 });
      tone(hz(93), t + 0.9, 0.7, { vol: 0.12 }); tone(hz(88), t + 0.9, 0.7, { type: "triangle", vol: 0.12 });
      tone(hz(45), t + 0.9, 0.7, { type: "triangle", vol: 0.25 });
    },
    pause() { notes([76, 69], ctx.currentTime, 0.07, { vol: 0.09 }); },
    resume() { notes([69, 76], ctx.currentTime, 0.07, { vol: 0.09 }); },
  };
  function play(name) { if (ready() && FX[name]) FX[name](); }

  return {
    play, music,
    setDanger(x) { danger = Math.max(0, Math.min(1, x)); },
    duck(d) { ducked = d; },
    get on() { return on; },
    toggle() {
      on = !on; localStorage.setItem("deepcut:sound", on ? "on" : "off");
      unlock(); if (master) master.gain.setTargetAtTime(on ? 1 : 0, ctx.currentTime, 0.02);
      return on;
    },
  };
})();
