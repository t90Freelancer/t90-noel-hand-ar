// Hiệu ứng 2D cho màn chào và màn chờ: cây thông xoắn bằng hạt sáng (đèn sáng dần theo tiến độ tải) + tuyết + bụi sao
const COLORS = ['#ff3b4e', '#ffd166', '#3ddc84', '#9fe3ff', '#ffffff', '#ff8fb1'];

function sprite(color, size = 64) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'), r = size / 2;
  const gr = g.createRadialGradient(r, r, 0, r, r, r);
  gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.18, color); gr.addColorStop(0.45, color + '55'); gr.addColorStop(1, color + '00');
  g.fillStyle = gr; g.fillRect(0, 0, size, size);
  return c;
}

export class TreeFX {
  constructor(canvas, opt = {}) {
    this.cv = canvas; this.g = canvas.getContext('2d');
    this.opt = { lights: 150, turns: 6.5, snow: 70, tree: true, treeTop: 0.08, treeBottom: 0.92, ...opt };
    this.sprites = COLORS.map((c) => sprite(c));
    this.star = sprite('#ffd166', 128);
    this.progress = 0; this.shown = 0; this.t = 0; this.running = false;
    this.sparks = [];
    this.fit = this.fit.bind(this); this.tick = this.tick.bind(this);
    addEventListener('resize', this.fit); this.fit();
  }
  fit() {
    const r = Math.min(devicePixelRatio || 1, 2), b = this.cv.getBoundingClientRect();
    this.dpr = r; this.w = this.cv.width = Math.max(1, b.width * r); this.h = this.cv.height = Math.max(1, b.height * r);
    this.snow = Array.from({ length: this.opt.snow }, () => this.flake(true));
  }
  flake(any) {
    const n = Math.random();
    return { x: Math.random() * this.w, y: any ? Math.random() * this.h : -10, r: (0.8 + n * n * 2.6) * this.dpr, s: (0.25 + n * 0.9) * this.dpr, p: Math.random() * 6.28, a: 0.35 + n * 0.55 };
  }
  setProgress(p) { this.progress = Math.max(this.progress, Math.min(1, p)); }
  start() { if (this.running) return; this.running = true; this.fit(); this.last = performance.now(); requestAnimationFrame(this.tick); }
  stop() { this.running = false; }
  tick(now) {
    if (!this.running) return;
    requestAnimationFrame(this.tick);
    if (!this.cv.offsetParent && getComputedStyle(this.cv).position !== 'fixed') return; // đang ẩn
    const b = this.cv.getBoundingClientRect();
    if (Math.abs(b.width * this.dpr - this.w) > 2 || Math.abs(b.height * this.dpr - this.h) > 2) this.fit(); // khung đổi cỡ (vd. lúc màn hình vừa hiện)
    const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now; this.t += dt;
    this.shown += (this.progress - this.shown) * (1 - Math.pow(0.02, dt));
    const { g, w, h, dpr } = this;
    g.clearRect(0, 0, w, h);
    g.globalCompositeOperation = 'lighter';
    if (this.opt.tree) this.drawTree(g, w, h, dpr);
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#ffffff';
    for (const f of this.snow) {
      f.y += f.s * 60 * dt; f.x += Math.sin(this.t * 0.8 + f.p) * 0.4 * dpr;
      if (f.y > h + 5) Object.assign(f, this.flake(false));
      g.globalAlpha = f.a; g.beginPath(); g.arc(f.x, f.y, f.r, 0, 6.283); g.fill();
    }
    g.globalAlpha = 1;
  }
  drawTree(g, w, h, dpr) {
    const { lights, turns, treeTop, treeBottom } = this.opt;
    const top = h * treeTop, bot = h * treeBottom, th = bot - top;
    const R = Math.min(w * 0.36, th * 0.42), cx = w / 2, rot = this.t * 0.6;
    const pts = [];
    for (let i = 0; i < lights; i++) {
      const u = i / (lights - 1);              // 0 = gốc, 1 = ngọn
      const a = u * turns * Math.PI * 2 + rot;
      const r = R * (1 - u) * (0.95 + 0.05 * Math.sin(i));
      pts.push({ u, x: cx + Math.sin(a) * r, y: bot - u * th * 0.94, z: Math.cos(a), c: i % COLORS.length });
    }
    // dây kim tuyến mờ
    g.strokeStyle = 'rgba(255,214,120,.16)'; g.lineWidth = 1.2 * dpr; g.beginPath();
    pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.stroke();
    pts.sort((a, b) => a.z - b.z);
    const lit = this.shown;
    for (const p of pts) {
      const on = p.u <= lit + 0.001;
      const depth = 0.55 + 0.45 * (p.z + 1) / 2;
      const tw = 0.75 + 0.25 * Math.sin(this.t * 6 + p.u * 50);
      const s = (on ? 16 : 6) * dpr * depth * (on ? tw : 1);
      g.globalAlpha = on ? depth : 0.18 * depth;
      g.drawImage(this.sprites[on ? p.c : 4], p.x - s, p.y - s, s * 2, s * 2);
    }
    // ngôi sao trên ngọn
    const sk = Math.max(0, (lit - 0.9) / 0.1);
    const ss = (26 + 10 * Math.sin(this.t * 3)) * dpr * (0.35 + 0.65 * sk);
    g.globalAlpha = 0.35 + 0.65 * sk; g.drawImage(this.star, cx - ss * 1.6, top - ss * 1.6, ss * 3.2, ss * 3.2);
    g.save(); g.translate(cx, top); g.rotate(this.t * 0.4); g.fillStyle = `rgba(255,236,170,${0.5 + 0.5 * sk})`;
    g.beginPath(); for (let i = 0; i <= 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = (i % 2 ? 0.42 : 1) * ss * 0.7; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.fill(); g.restore();
    // tia lấp lánh bay lên từ đèn đã sáng
    if (Math.random() < 0.6 && lit > 0.02) {
      const p = pts[(Math.random() * pts.length) | 0];
      if (p.u <= lit) this.sparks.push({ x: p.x, y: p.y, vy: -(20 + Math.random() * 40) * dpr, life: 1, c: p.c });
    }
    this.sparks = this.sparks.filter((s) => (s.life -= 0.016) > 0);
    for (const s of this.sparks) { s.y += s.vy * 0.016; const z = 5 * dpr * s.life; g.globalAlpha = s.life * 0.8; g.drawImage(this.sprites[s.c], s.x - z, s.y - z, z * 2, z * 2); }
    g.globalAlpha = 1;
  }
}
