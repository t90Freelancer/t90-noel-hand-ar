// Intro: hạt sáng Noel xoáy quanh màn hình, chạm vào thì bay về ghép thành chú mèo t90, kèm tiếng vút, chuông và tiếng "meo"
const FLY = ['#ff3b4e', '#ffd166', '#3ddc84', '#9fe3ff', '#ffffff', '#ff8fb1'];

function sprite(color, size = 48) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'), r = size / 2;
  const gr = g.createRadialGradient(r, r, 0, r, r, r);
  gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.2, color); gr.addColorStop(0.5, color + '55'); gr.addColorStop(1, color + '00');
  g.fillStyle = gr; g.fillRect(0, 0, size, size);
  return c;
}
const loadImg = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
const outCubic = (t) => 1 - Math.pow(1 - t, 3);
const clamp01 = (x) => Math.min(1, Math.max(0, x));

export async function runIntro({ root, sfx, onExit }) {
  const cv = root.querySelector('canvas'), g = cv.getContext('2d');
  const tap = root.querySelector('.intro-tap'), cap = root.querySelector('.intro-cap');
  const [logo, glow] = await Promise.all([loadImg('assets/logo.png'), loadImg('assets/logo-glow.png')]).catch(() => [null, null]);
  if (!logo) { onExit(); root.remove(); return; }
  const flySpr = FLY.map((c) => sprite(c));
  const sprCache = new Map();
  const sprOf = (hex) => { if (!sprCache.has(hex)) sprCache.set(hex, sprite(hex)); return sprCache.get(hex); };
  const star = sprite('#ffd166', 128);

  let W, H, dpr, pts = [], rect;
  function layout() {
    dpr = Math.min(devicePixelRatio || 1, 2);
    W = cv.width = Math.max(1, innerWidth * dpr); H = cv.height = Math.max(1, innerHeight * dpr);
    const lw = Math.min(innerWidth * 0.74, 360) * dpr, lh = lw * logo.height / logo.width;
    rect = { x: (W - lw) / 2, y: H * 0.42 - lh / 2, w: lw, h: lh };
    // lấy mẫu điểm ảnh của logo làm đích cho hạt
    const sc = document.createElement('canvas'), sw = Math.round(lw / dpr), sh = Math.round(lh / dpr);
    sc.width = sw; sc.height = sh; const sg = sc.getContext('2d'); sg.drawImage(logo, 0, 0, sw, sh);
    const d = sg.getImageData(0, 0, sw, sh).data, step = Math.max(3, Math.round(Math.sqrt(sw * sh / 4200)));
    const targets = [];
    for (let y = 0; y < sh; y += step) for (let x = 0; x < sw; x += step) {
      const k = (y * sw + x) * 4; if (d[k + 3] < 140) continue;
      const hex = '#' + [d[k], d[k + 1], d[k + 2]].map((v) => Math.min(255, v + 25).toString(16).padStart(2, '0')).join('');
      targets.push({ x: rect.x + x / sw * lw, y: rect.y + y / sh * lh, hex });
    }
    const old = pts; const R = Math.min(W, H);
    pts = targets.map((t, i) => old[i] ? Object.assign(old[i], { tx: t.x, ty: t.y, spr: sprOf(t.hex) }) : {
      tx: t.x, ty: t.y, spr: sprOf(t.hex), fly: flySpr[i % flySpr.length],
      a: Math.random() * Math.PI * 2, r: R * (0.18 + Math.pow(Math.random(), 0.7) * 0.62), w: (0.15 + Math.random() * 0.35) * (Math.random() < 0.5 ? -1 : 1),
      z: Math.random(), s: (1.4 + Math.random() * 2.4), delay: Math.random() * 1.0, dur: 0.8 + Math.random() * 0.5, landed: false,
    });
  }
  layout(); addEventListener('resize', layout);

  let t = 0, last = performance.now(), phase = 'idle', pt = 0, running = true, sparks = [], ring = 0;
  const T_FORM = 2.0, T_EXIT = 4.3, T_END = 5.0;
  const orbit = (p) => ({ x: W / 2 + Math.cos(p.a) * p.r, y: H * 0.45 + Math.sin(p.a) * p.r * 0.75 });

  function go() {
    if (phase !== 'idle') return;
    phase = 'fly'; pt = 0;
    tap.classList.add('hide');
    try { sfx.init(); if (sfx.ctx?.state === 'suspended') sfx.ctx.resume(); } catch (e) {}
    sfx.whoosh(1.7, 0.4, 0, 250, 3200); sfx.shimmer(1.8);
    pts.forEach((p) => { const o = orbit(p); p.sx = o.x; p.sy = o.y; const m = Math.hypot(o.x - p.tx, o.y - p.ty); p.cx = (o.x + p.tx) / 2 + Math.sin(p.a) * m * 0.5; p.cy = (o.y + p.ty) / 2 - Math.cos(p.a) * m * 0.5; });
  }
  root.addEventListener('pointerdown', go);
  // ?introauto : tự chạy (dùng khi kiểm tra)
  if (new URLSearchParams(location.search).has('introauto')) setTimeout(go, 400);

  function tick(now) {
    if (!running) return;
    requestAnimationFrame(tick);
    const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt; pt += dt;
    step(dt);
  }
  function step(dt) {
    g.clearRect(0, 0, W, H);
    g.globalCompositeOperation = 'lighter';
    const formed = phase === 'fly' && pt > T_FORM;
    if (phase === 'fly' && pt >= T_FORM && !step.chimed) {
      step.chimed = true; sfx.chord(0); sfx.meow(0.18, 1, 0.55); ring = 0.001;
      for (let i = 0; i < 160; i++) { const a = Math.random() * 6.283, v = (200 + Math.random() * 500) * dpr; sparks.push({ x: W / 2, y: rect.y + rect.h * 0.55, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, c: flySpr[i % 6], s: (4 + Math.random() * 6) * dpr }); }
      cap.classList.add('show');
    }
    if (phase === 'fly' && pt >= T_EXIT && !step.exited) {
      step.exited = true; sfx.whoosh(0.8, 0.25, 0, 3000, 400);
      pts.forEach((p) => { const a = Math.atan2(p.ty - H * 0.45, p.tx - W / 2) + (Math.random() - 0.5) * 0.6, v = (300 + Math.random() * 900) * dpr; p.vx = Math.cos(a) * v; p.vy = Math.sin(a) * v; p.ex = p.tx; p.ey = p.ty; });
      root.classList.add('out'); onExit();
    }
    if (phase === 'fly' && pt >= T_END) { running = false; removeEventListener('resize', layout); root.remove(); return; }
    // cú nảy của chú mèo khi kêu "meo"
    const mt = pt - T_FORM - 0.18, bounce = mt > 0 && mt < 0.6 ? Math.sin(mt / 0.6 * Math.PI) * 0.07 : 0;
    const cx = W / 2, cy = rect.y + rect.h;
    for (const p of pts) {
      let x, y, spr = p.fly, s = p.s * dpr, al = 0.35 + 0.65 * p.z;
      if (phase === 'idle') {
        p.a += p.w * dt; const o = orbit(p); x = o.x; y = o.y; al *= 0.55 + 0.45 * Math.sin(t * 3 + p.a * 5);
      } else if (step.exited) {
        p.ex += p.vx * dt; p.ey += p.vy * dt; p.vx *= 0.97; p.vy = p.vy * 0.97 + 300 * dpr * dt; x = p.ex; y = p.ey; spr = p.spr;
        al = 1 - clamp01((pt - T_EXIT) / 0.6);
      } else {
        const u = clamp01((pt - p.delay) / p.dur);
        if (u >= 1 && !p.landed) { p.landed = true; if (Math.random() < 0.25) sparks.push({ x: p.tx, y: p.ty, vx: 0, vy: -40 * dpr, life: 0.5, c: p.fly, s: 6 * dpr }); }
        const e = outCubic(u), a = 1 - e;
        x = a * a * p.sx + 2 * a * e * p.cx + e * e * p.tx; y = a * a * p.sy + 2 * a * e * p.cy + e * e * p.ty;
        if (p.landed) { spr = p.spr; s = (1.6 + 0.5 * Math.sin(t * 8 + p.a * 9)) * dpr * 1.3; al = 1; }
        else { s *= 1.4; al = 1; if (u > 0 && Math.random() < 0.15) sparks.push({ x, y, vx: 0, vy: 0, life: 0.35, c: p.fly, s: s * 0.6 }); }
        if (bounce) { x = cx + (x - cx) * (1 + bounce); y = cy + (y - cy) * (1 + bounce * 1.4); }
      }
      g.globalAlpha = al; g.drawImage(spr, x - s * 2, y - s * 2, s * 4, s * 4);
    }
    // logo phát sáng hiện dần sau khi hạt đã ghép xong
    if (formed || step.exited) {
      const k = step.exited ? 1 - clamp01((pt - T_EXIT) / 0.4) : clamp01((pt - T_FORM) / 0.5);
      const gw = rect.w * (1 + bounce), gh = gw * glow.height / glow.width, gcy = cy + (rect.y + rect.h / 2 - cy) * (1 + bounce * 1.4);
      g.globalCompositeOperation = 'source-over'; g.globalAlpha = k * 0.92;
      g.drawImage(glow, cx - gw / 2, gcy - gh / 2, gw, gh);
      g.globalCompositeOperation = 'lighter';
    }
    // vòng sáng lan ra
    if (ring > 0) {
      ring += dt; const u = clamp01(ring / 0.8);
      g.globalAlpha = (1 - u) * 0.9; g.strokeStyle = '#ffd166'; g.lineWidth = (10 * (1 - u) + 1) * dpr;
      g.beginPath(); g.arc(W / 2, rect.y + rect.h * 0.55, Math.max(W, H) * 0.6 * outCubic(u), 0, 6.283); g.stroke();
      g.globalAlpha = (1 - u) * 0.5; g.drawImage(star, W / 2 - rect.w, rect.y + rect.h * 0.55 - rect.w, rect.w * 2, rect.w * 2);
      if (u >= 1) ring = 0;
    }
    sparks = sparks.filter((p) => (p.life -= dt) > 0);
    for (const p of sparks) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.94; p.vy *= 0.94; g.globalAlpha = Math.min(1, p.life * 2); g.drawImage(p.c, p.x - p.s, p.y - p.s, p.s * 2, p.s * 2); }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  }
  requestAnimationFrame(tick);
  return { advance(sec) { for (let x = 0; x < sec; x += 1 / 30) { t += 1 / 30; pt += 1 / 30; step(1 / 30); } return phase + ' ' + pt.toFixed(2); }, go };
}
