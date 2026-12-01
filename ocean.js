// Deep-sea scene: sprite animals by depth zone + the shrimp/predator chase. Exposes window.Ocean.
// depth 0 (surface) -> 1 (abyss) darkens the water and changes which animals appear.
// gap 1 = predator far above, 0 = predator has reached the shrimp.
// Needs sprites.js (SPRITE_SRC, SPRITE_RECTS) loaded first.
(() => {
  const P = 2; // screen px per canvas pixel (chunky but keeps sprite detail)
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  const rgb = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function layer(z) {
    const c = document.createElement("canvas");
    Object.assign(c.style, { position: "fixed", left: "0", top: "0", width: "100vw", zIndex: z, pointerEvents: "none", imageRendering: "pixelated" });
    c.setAttribute("aria-hidden", "true");
    document.body.prepend(c);
    return c;
  }
  const bg = layer(0), fx = layer(3), b = bg.getContext("2d"), f = fx.getContext("2d");
  const atlas = new Image(); atlas.src = SPRITE_SRC;

  let W = 0, H = 0, depth = 0.08, target = 0.08, t = 0, lastMeters = -1;
  let stage = { left: 0, top: 0, width: innerWidth, height: innerHeight };

  // Draw a sprite centred at (x, y); len = its longest side in canvas px.
  function spr(name, x, y, len, o = {}) {
    if (!atlas.complete) return;
    const [ax, ay, aw, ah] = SPRITE_RECTS[name], k = len / Math.max(aw, ah);
    b.save();
    b.globalAlpha = o.alpha ?? 1;
    b.translate(Math.round(x), Math.round(y));
    if (o.rot) b.rotate(o.rot);
    b.scale((o.flip ? -1 : 1) * (o.sx ?? 1) * k, (o.sy ?? 1) * k);
    b.drawImage(atlas, ax, ay, aw, ah, -aw / 2, -ah / 2, aw, ah);
    b.restore();
  }

  // ---------- who lives where ----------
  // side: swims sideways, sprite faces left. top: seen from above, head up, swims up.
  // d: depth range it appears in. len: size in canvas px. n: school size.
  const SPECIES = [
    { name: "otter", kind: "top", d: [0, 0.14], len: 30, sp: 0.15 },
    { name: "clownfish", kind: "side", d: [0, 0.35], len: 20, sp: 0.35, n: [1, 3] },
    { name: "bluetang", kind: "side", d: [0, 0.35], len: 22, sp: 0.4, n: [1, 3] },
    { name: "butterflyfish", kind: "side", d: [0, 0.3], len: 18, sp: 0.3, n: [1, 2] },
    { name: "moorishidol", kind: "side", d: [0, 0.3], len: 22, sp: 0.3 },
    { name: "seahorse", kind: "bob", d: [0, 0.25], len: 20, sp: 0.1 },
    { name: "sardine", kind: "side", d: [0.05, 0.45], len: 14, sp: 0.7, n: [6, 12] },
    { name: "greenturtle", kind: "top", d: [0, 0.4], len: 40, sp: 0.3 },
    { name: "grayturtle", kind: "top", d: [0.05, 0.4], len: 36, sp: 0.3 },
    { name: "seal", kind: "top", d: [0, 0.3], len: 36, sp: 0.5 },
    { name: "dolphin", kind: "top", d: [0, 0.4], len: 44, sp: 0.8, n: [1, 3] },
    { name: "tuna", kind: "side", d: [0.1, 0.5], len: 40, sp: 0.8 },
    { name: "mahimahi", kind: "side", d: [0.05, 0.4], len: 42, sp: 0.7 },
    { name: "manatee", kind: "top", d: [0, 0.2], len: 46, sp: 0.15 },
    { name: "eagleray", kind: "ray", d: [0.15, 0.6], len: 50, sp: 0.4 },
    { name: "manta", kind: "ray", d: [0.2, 0.7], len: 72, sp: 0.3 },
    { name: "leatherback", kind: "top", d: [0.2, 0.6], len: 42, sp: 0.3 },
    { name: "beluga", kind: "top", d: [0.25, 0.65], len: 50, sp: 0.4 },
    { name: "narwhal", kind: "top", d: [0.3, 0.7], len: 60, sp: 0.4 },
    { name: "whaleshark", kind: "big", d: [0.15, 0.6], len: 150, sp: 0.15 },
    { name: "humpback", kind: "big", d: [0.2, 0.7], len: 140, sp: 0.18 },
    { name: "squid", kind: "jet", d: [0.4, 1], len: 34, sp: 0.6, glow: [122, 247, 255] },
    { name: "cuttlefish", kind: "side", d: [0.35, 0.8], len: 30, sp: 0.2 },
    { name: "nautilus", kind: "side", d: [0.45, 1], len: 20, sp: 0.15, glow: [255, 214, 150] },
    { name: "jellyblue", kind: "jelly", d: [0.35, 1], len: 30, sp: 0.25, glow: [111, 195, 255] },
    { name: "jellypink", kind: "jelly", d: [0.3, 1], len: 30, sp: 0.25, glow: [255, 122, 217] },
    { name: "octopus", kind: "octo", d: [0.5, 1], len: 40, sp: 0.15 },
    { name: "seasnake", kind: "side", d: [0.3, 0.7], len: 30, sp: 0.3 },
  ];
  const PREDATORS = {
    shark: { name: "shark", rot: Math.PI, len: 1 },
    hammerhead: { name: "hammerhead", rot: Math.PI, len: 1 },
    orca: { name: "orca", rot: Math.PI, len: 1.05 },
    moray: { name: "moray", rot: -Math.PI / 2, len: 0.95 },
  };

  let bubbles = [], snow = [], krill = [], plankton = [], sparks = [], critters = [];
  let drift = 0.1, boost = 0, predator = PREDATORS.shark;

  function populate() {
    const area = W * H;
    bubbles = Array.from({ length: Math.round(area / 1400) }, () => ({ x: rnd(0, W), y: rnd(0, H), v: rnd(0.2, 0.6), s: Math.random() < 0.25 ? 2 : 1, ph: rnd(0, 6) }));
    snow = Array.from({ length: Math.round(area / 900) }, () => ({ x: rnd(0, W), y: rnd(0, H), v: rnd(0.04, 0.15) }));
    plankton = Array.from({ length: Math.round(area / 1200) }, () => ({ x: rnd(0, W), y: rnd(0, H), ph: rnd(0, 6), sp: rnd(0.01, 0.04), c: pick(["#2de2e6", "#3cff7a", "#7af7ff"]) }));
    if (!krill.length) krill = Array.from({ length: 50 }, () => ({ x: W / 2 + rnd(-20, 20), y: H / 3 + rnd(-20, 20), vx: 0, vy: 0 }));
  }
  function resize() {
    // Size from the full physical screen (+ margin), not viewport units: iPhone home-screen apps
    // report a viewport shorter than the screen, which left an unpainted strip at the bottom.
    W = Math.ceil(innerWidth / P); H = Math.ceil((Math.max(innerHeight, screen.height || 0, screen.width || 0) + 120) / P);
    for (const c of [bg, fx]) { c.width = W; c.height = H; c.style.height = H * P + "px"; }
    b.imageSmoothingEnabled = true; b.imageSmoothingQuality = "high";
    populate();
  }

  function spawn() {
    const ok = SPECIES.filter(s => depth >= s.d[0] && depth <= s.d[1] && (s.kind !== "big" || !critters.some(c => c.s.kind === "big")));
    if (!ok.length) return;
    const s = pick(ok), n = s.n ? Math.floor(rnd(s.n[0], s.n[1] + 1)) : 1;
    const len = s.len * rnd(0.85, 1.15);
    if (s.kind === "side" || s.kind === "bob") {
      const dir = Math.random() < 0.5 ? 1 : -1, y = rnd(H * 0.1, H * 0.85);
      for (let k = 0; k < n; k++) critters.push({ s, len, dir, x: dir > 0 ? -len - k * len * 1.3 : W + len + k * len * 1.3, y: y + rnd(-len, len), ph: rnd(0, 6) });
    } else { // enters from below and swims up past you
      for (let k = 0; k < n; k++) critters.push({ s, len, dir: 0, x: rnd(W * 0.1, W * 0.9), y: H + len + k * len * 0.9, ph: rnd(0, 6) });
    }
  }

  // ---------- chase ----------
  const chase = { gap: 0.55, shown: 0.55, awake: false, chomping: false, eaten: false, onDone: null };
  function chasePos() {
    const sTop = stage.top / P, sH = stage.height / P;
    const shrimpLen = clamp(sH * 0.24, 20, 52), predLen = clamp(sH * 0.46, 34, 110) * predator.len;
    const cx = (stage.left + stage.width / 2) / P;
    const y = Math.min(sTop + sH - shrimpLen - 3, sTop + sH * 0.64);   // shrimp top
    const run = Math.max(14, y - (sTop + predLen * 0.55));             // keep over half the hunter in view
    const nose = y + 2 - chase.shown * run;                            // predator's snout
    return { cx, y, cy: y + shrimpLen / 2, shrimpLen, nose, predLen };
  }

  // ---------- update ----------
  function update() {
    t++;
    depth += (target - depth) * 0.02;
    const calm = reduce ? 0.15 : 1;
    boost *= 0.96;
    const v = (drift + boost) * calm; // how fast the world scrolls up as we dive

    const wrapY = p => { if (p.y < -3) { p.y += H + 6; p.x = rnd(0, W); } };
    for (const p of bubbles) { p.y -= p.v * calm + v; p.ph += 0.05; if (p.y < -2) { if (p.tmp) p.dead = true; else { p.y = H + 2; p.x = rnd(0, W); } } }
    if (bubbles.some(p => p.dead)) bubbles = bubbles.filter(p => !p.dead);
    for (const p of snow) { p.y += p.v * calm - v * 0.8; if (p.y > H) { p.y = -1; p.x = rnd(0, W); } wrapY(p); }
    for (const p of plankton) { p.ph += p.sp; p.y -= v * 0.6; wrapY(p); }

    const tx = W / 2 + Math.sin(t * 0.004) * W * 0.38, ty = H * 0.3 + Math.sin(t * 0.0057) * H * 0.2;
    for (const k of krill) {
      k.vx += (tx - k.x) * 0.0009 + rnd(-0.06, 0.06); k.vy += (ty - k.y) * 0.0009 + rnd(-0.06, 0.06);
      k.vx *= 0.97; k.vy *= 0.97; k.x += k.vx * calm; k.y += k.vy * calm;
    }

    if (critters.length < 7 && Math.random() < 0.015) spawn();
    critters = critters.filter(c => {
      c.ph += 0.08 * calm;
      const sp = c.s.sp * calm;
      switch (c.s.kind) {
        case "side": c.x += c.dir * sp; c.y += Math.sin(c.ph * 0.5) * 0.08 - v * 0.6; break;
        case "bob": c.x += c.dir * sp; c.y += Math.sin(c.ph * 0.6) * 0.3 - v * 0.6; break;
        case "jelly": case "octo": c.y -= (Math.max(0, Math.cos(c.ph * 0.6)) * sp * 2 + v * 0.6); c.x += Math.sin(c.ph * 0.2) * 0.1; break;
        case "jet": c.y -= (Math.max(0, Math.sin(c.ph * 0.4)) ** 4 * sp * 4 + v * 0.6); break;
        default: c.y -= sp + v * 0.6; c.x += Math.sin(c.ph * 0.3) * 0.1;
      }
      return c.x > -c.len * 3 && c.x < W + c.len * 3 && c.y > -c.len * 2 && c.y < H + c.len * 6;
    });

    if (chase.chomping) {
      chase.shown -= 0.03;
      if (chase.shown <= 0 && !chase.eaten) {
        chase.eaten = true;
        const p = chasePos();
        burstArt(p.cx, p.cy, "zero", 70); burstArt(p.cx, p.cy, "shrimp", 40);
        setTimeout(() => { const cb = chase.onDone; chase.onDone = null; cb && cb(); }, 700);
      }
      if (chase.shown < -0.05) chase.shown = -0.05;
    } else chase.shown += (chase.gap - chase.shown) * (reduce ? 1 : 0.06);

    if (!reduce && boost > 0.4 && t % 2 === 0) { // speed streaks above the diving shrimp
      const p = chasePos();
      sparks.push({ x: p.cx + rnd(-p.shrimpLen * 0.3, p.shrimpLen * 0.3), y: p.y - 2, vx: 0, vy: -rnd(3, 5), g: 0, life: 16, c: "#e8fbff", s: 1, h: 6 });
    }
    sparks = sparks.filter(s => { s.vy += s.g ?? 0.08; s.vx *= 0.98; s.x += s.vx; s.y += s.vy; return --s.life > 0; });
  }

  // ---------- draw ----------
  const TOP = [[52, 150, 196], [22, 66, 122], [10, 10, 34]], BOT = [[20, 78, 136], [10, 26, 66], [3, 3, 12]];
  const water = (stops, d) => d < 0.5 ? mix(stops[0], stops[1], d * 2) : mix(stops[1], stops[2], (d - 0.5) * 2);

  function drawCritter(c, alpha) {
    const k = c.s.kind, w = Math.sin(c.ph);
    const o = { alpha: alpha ?? (k === "big" ? 0.75 : 1) };
    if (k === "side" || k === "bob") { o.flip = c.dir > 0; o.rot = w * 0.05; }
    else if (k === "ray") o.sx = 1 - Math.abs(w) * 0.22;                // wings flap
    else if (k === "jelly") { o.sy = 1 + w * 0.12; o.sx = 1 - w * 0.08; } // bell pulses
    else if (k === "octo") { o.sy = 1 + w * 0.1; o.sx = 1 - w * 0.12; o.rot = Math.sin(c.ph * 0.5) * 0.1; }
    else if (k === "jet") o.sy = 1 + Math.max(0, Math.sin(c.ph * 0.4)) * 0.15;
    else o.rot = w * 0.06;                                              // tails sway
    spr(c.s.name, c.x, c.y, c.len, o);
  }

  // depth marks: a ruler down the left edge plus dashed lines at the ocean zones, scrolling as you dive
  const ZONES = [[0, "SUNLIGHT ZONE"], [200, "TWILIGHT ZONE"], [1000, "MIDNIGHT ZONE"], [3000, "ABYSS"]];
  const PPM = 0.5; // canvas px per meter
  function drawRuler() {
    const m = depth * 3800, refY = chasePos().cy;
    const y = M => Math.round(refY + (M - m) * PPM);
    b.font = "8px \"Press Start 2P\", monospace"; b.textBaseline = "middle";
    for (let M = Math.max(0, Math.ceil((m - refY / PPM) / 50) * 50); M <= m + (H - refY) / PPM; M += 50) {
      const major = M % 250 === 0;
      b.fillStyle = `rgba(200,240,255,${major ? 0.6 : 0.35})`;
      b.fillRect(0, y(M), major ? 8 : 4, 1);
      if (major) { b.textAlign = "left"; b.fillText(M + "m", 10, y(M)); }
    }
    for (const [M, label] of ZONES) {
      const zy = y(M); if (zy < -10 || zy > H + 10) continue;
      b.fillStyle = "rgba(200,240,255,0.3)";
      for (let x = 30; x < W; x += 6) b.fillRect(x, zy, 3, 1);
      b.fillStyle = "rgba(200,240,255,0.7)"; b.textAlign = "right";
      b.fillText(label + " · " + M + "m", W - 4, zy - 6);
    }
  }

  function draw() {
    const shallow = 1 - depth, top = water(TOP, depth), bot = water(BOT, depth);
    const g = b.createLinearGradient(0, 0, 0, H); g.addColorStop(0, rgb(top)); g.addColorStop(1, rgb(bot));
    b.fillStyle = g; b.fillRect(0, 0, W, H);

    if (shallow > 0.2) for (let i = 0; i < 5; i++) {
      const x = (i + 0.5) * W / 5 + Math.sin(t * 0.006 + i * 2) * 16, w = 10 + (i % 3) * 6;
      const rg = b.createLinearGradient(0, 0, 0, H * 0.8);
      rg.addColorStop(0, `rgba(220,255,255,${0.12 * shallow})`); rg.addColorStop(1, "rgba(220,255,255,0)");
      b.fillStyle = rg; b.beginPath(); b.moveTo(x, 0); b.lineTo(x + w, 0); b.lineTo(x + w + H * 0.35, H * 0.8); b.lineTo(x + H * 0.35, H * 0.8); b.fill();
    }

    b.fillStyle = `rgba(220,230,255,${0.12 + depth * 0.35})`;
    for (const p of snow) b.fillRect(Math.round(p.x), Math.round(p.y), 1, 1);
    if (depth > 0.35) for (const p of plankton) {
      const a = Math.max(0, Math.sin(p.ph)) * (depth - 0.35) * 1.6; if (a < 0.05) continue;
      b.globalAlpha = Math.min(1, a); b.fillStyle = p.c; b.fillRect(Math.round(p.x), Math.round(p.y), 1, 1);
    }
    b.globalAlpha = 1;

    for (const c of critters) if (c.s.kind === "big") drawCritter(c);
    for (const c of critters) if (c.s.kind !== "big") drawCritter(c);
    // deep-water haze pushes the background animals back
    b.fillStyle = rgb(bot, 0.12 + depth * 0.25); b.fillRect(0, 0, W, H);

    // bioluminescence: deep animals glow brighter the deeper you are
    const deepGlow = clamp((depth - 0.25) * 1.6, 0, 1);
    if (deepGlow > 0) for (const c of critters) if (c.s.glow) {
      const g2 = deepGlow * (0.65 + 0.35 * Math.sin(c.ph * 0.7)), r = c.len * 1.1;
      const halo = b.createRadialGradient(c.x, c.y, 0, c.x, c.y, r);
      halo.addColorStop(0, rgb(c.s.glow, 0.45 * g2)); halo.addColorStop(1, rgb(c.s.glow, 0));
      b.globalCompositeOperation = "lighter";
      b.fillStyle = halo; b.fillRect(c.x - r, c.y - r, r * 2, r * 2);
      drawCritter(c, 0.35 * g2);                 // lit body
      b.globalCompositeOperation = "source-over";
      drawCritter(c, 0.8 * g2);                  // pull it out of the haze
    }

    drawRuler();

    b.fillStyle = "#ff8f70";
    for (const k of krill) b.fillRect(Math.round(k.x), Math.round(k.y), Math.abs(k.vx) > Math.abs(k.vy) ? 2 : 1, 1);

    // the chase: predator comes down from above, snout first; shrimp dives head-first
    const p = chasePos(), sway = reduce ? 0 : Math.sin(t * 0.06);
    spr(predator.name, p.cx + sway * 1.5, p.nose - p.predLen / 2, p.predLen, { rot: predator.rot + sway * 0.05 });
    if (!chase.awake) { // sleeping z's
      b.fillStyle = "#e8fbff";
      for (let i = 0; i < 3; i++) {
        const k = (t * 0.01 + i / 3) % 1, zs = 3 + i * 2, zx = p.cx + p.predLen * 0.25 + k * 10, zy = p.nose - 10 - k * 22;
        b.globalAlpha = 1 - k; b.fillRect(zx, zy, zs, 1); b.fillRect(zx + Math.floor(zs / 2), zy + 1, 1, Math.max(1, zs - 2)); b.fillRect(zx, zy + zs - 1, zs, 1);
      }
      b.globalAlpha = 1;
    }
    if (!chase.eaten) spr("shrimp", p.cx + sway * 2, p.cy, p.shrimpLen, { rot: -Math.PI / 2 + Math.sin(t * 0.15) * 0.06 });

    for (const q of bubbles) {
      b.fillStyle = `rgba(210,245,255,${0.35 + shallow * 0.3})`;
      b.fillRect(Math.round(q.x + Math.sin(q.ph) * 1.2), Math.round(q.y), q.s, q.s);
    }

    f.clearRect(0, 0, W, H);
    for (const s of sparks) { f.globalAlpha = Math.min(1, s.life / 20); f.fillStyle = s.c; f.fillRect(Math.round(s.x), Math.round(s.y), s.w || s.s, s.h || s.s); }
    f.globalAlpha = 1;

    const m = Math.round(depth * 3800), el = document.getElementById("depth");
    if (el && (m !== lastMeters || !el.textContent)) { lastMeters = m; el.textContent = "▼" + m + "M"; }
  }

  let paused = false;
  function loop() { if (!paused) update(); draw(); requestAnimationFrame(loop); }

  const TIERS = {
    hi: ["#3cff7a", "#2de2e6", "#ffd23f", "#ffffff", "#ff3ea5"], mid: ["#ffd23f", "#3cff7a", "#ffffff"],
    lo: ["#2de2e6", "#7af7ff"], zero: ["#ff4b4b", "#8f2d2d"], shrimp: ["#ff8f70", "#ffb59e", "#d9604a"],
  };
  function burstArt(x, y, tier, n) {
    if (reduce) return;
    const cols = TIERS[tier] || TIERS.mid;
    for (let i = 0; i < n; i++) {
      const a = rnd(0, Math.PI * 2), sp = rnd(0.7, tier === "zero" ? 2.6 : 4.2);
      sparks.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 1.3, life: Math.floor(rnd(30, 70)), c: pick(cols), s: Math.random() < 0.5 ? 2 : 3 });
    }
    for (const k of krill) { const dx = k.x - x, dy = k.y - y, d = Math.hypot(dx, dy) || 1; if (d < 80) { k.vx += dx / d * 3; k.vy += dy / d * 3; } }
    for (let i = 0; i < n / 4; i++) bubbles.push({ x: x + rnd(-14, 14), y: y + rnd(-6, 6), v: rnd(0.5, 1.2), s: 1, ph: rnd(0, 6), tmp: true });
  }

  window.Ocean = {
    reduce,
    PREDATORS: Object.keys(PREDATORS),
    setDepth(d) { target = clamp(d, 0, 1); if (reduce) depth = target; },
    setStage(r) { stage = { left: r.left, top: r.top, width: r.width, height: r.height }; },
    setPaused(v) { paused = v; },
    setPredator(key) { predator = PREDATORS[key] || PREDATORS.shark; },
    burst(cx, cy, tier, n) { burstArt(cx / P, cy / P, tier, n); },
    reset(gap = 0.55) { Object.assign(chase, { gap, shown: gap, awake: false, chomping: false, eaten: false, onDone: null }); drift = 0.1; },
    wake(speed = 4) { chase.awake = true; drift = 0.2 + speed * 0.04; }, // faster hunter, faster dive
    setGap(g) { chase.gap = g; },
    dash(power) { boost = Math.max(boost, power * 3); },
    chomp() { return new Promise(res => { chase.chomping = true; chase.onDone = res; }); },
  };

  addEventListener("resize", resize);
  resize();
  for (let i = 0; i < 5; i++) { spawn(); for (const c of critters) if (c.y > H) c.y = rnd(H * 0.1, H * 0.9); } // start with some life on screen
  requestAnimationFrame(loop);
})();
