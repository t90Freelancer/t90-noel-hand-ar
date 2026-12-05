// 100 món quà 3D dựng bằng code (không cần file model), mỗi món một lời chúc Noel riêng
import * as THREE from './lib/three.module.js';

/* ------------------------------------------------------------------ */
/* Công cụ dựng hình                                                   */
/* ------------------------------------------------------------------ */
const V2 = (x, y) => new THREE.Vector2(x, y);
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2;

function mat(color, o = {}) {
  const m = new THREE.MeshStandardMaterial({
    color, roughness: o.r ?? 0.45, metalness: o.m ?? 0.05,
    emissive: o.e ?? 0x000000, emissiveIntensity: o.ei ?? 1,
    flatShading: !!o.flat, side: o.side ?? THREE.FrontSide,
  });
  if (o.map) { m.map = o.map; }
  if (o.op !== undefined) { m.transparent = true; m.opacity = o.op; m.depthWrite = o.op > 0.6; }
  return m;
}
const gold = (c = 0xf3c252) => mat(c, { m: 1, r: 0.22 });
const silver = (c = 0xe6ebf2) => mat(c, { m: 1, r: 0.2 });
const glow = (c, ei = 1.6) => mat(c, { e: c, ei, r: 0.3 });
const basicGlow = (c) => new THREE.MeshBasicMaterial({ color: c, toneMapped: false });

function add(parent, geo, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s) {
  const o = new THREE.Mesh(geo, m);
  o.position.set(x, y, z); o.rotation.set(rx, ry, rz);
  if (s !== undefined) Array.isArray(s) ? o.scale.set(s[0], s[1], s[2]) : o.scale.setScalar(s);
  parent.add(o); return o;
}
const grp = (parent, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); if (parent) parent.add(g); return g; };
const sph = (r, w = 28, h = 18, ...rest) => new THREE.SphereGeometry(r, w, h, ...rest);
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt, rb, h, s = 28, open = false) => new THREE.CylinderGeometry(rt, rb, h, s, 1, open);
const cone = (r, h, s = 28) => new THREE.ConeGeometry(r, h, s);
const tor = (r, t, arc = TAU, rs = 14, ts = 40) => new THREE.TorusGeometry(r, t, rs, ts, arc);
const cap = (r, l, rs = 16) => new THREE.CapsuleGeometry(r, l, 6, rs);
const lathe = (pts, seg = 40) => new THREE.LatheGeometry(pts.map(([x, y]) => V2(x, y)), seg);
function extrude(shape, depth = 0.2, bevel = 0.04, curve = 24) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4, curveSegments: curve });
  g.translate(0, 0, -depth / 2); return g;
}
function tube(points, r, seg = 64, closed = false) {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, closed), seg, r, 12, closed);
}
function starShape(n = 5, R = 1, r = 0.45) {
  const s = new THREE.Shape();
  for (let i = 0; i <= n * 2; i++) {
    const a = Math.PI / 2 + i * Math.PI / n, rr = i % 2 ? r : R;
    i ? s.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : s.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  return s;
}
function heartShape(k = 1) {
  const s = new THREE.Shape();
  s.moveTo(0, -0.9 * k);
  s.bezierCurveTo(-0.3 * k, -0.6 * k, -1.0 * k, -0.2 * k, -1.0 * k, 0.3 * k);
  s.bezierCurveTo(-1.0 * k, 0.8 * k, -0.45 * k, 1.0 * k, 0, 0.55 * k);
  s.bezierCurveTo(0.45 * k, 1.0 * k, 1.0 * k, 0.8 * k, 1.0 * k, 0.3 * k);
  s.bezierCurveTo(1.0 * k, -0.2 * k, 0.3 * k, -0.6 * k, 0, -0.9 * k);
  return s;
}
function roundRect(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
function circleShape(r) { const s = new THREE.Shape(); s.absarc(0, 0, r, 0, TAU, false); return s; }

// Họa tiết vẽ bằng canvas
function canvasTex(w, h, draw, rx = 1, ry = 1) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 4;
  return t;
}
const css = (c) => '#' + new THREE.Color(c).getHexString();
const stripeTex = (a, b, n = 8, diag = false, rx = 1, ry = 1) => canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = css(a); g.fillRect(0, 0, w, h); g.fillStyle = css(b);
  if (diag) {
    const step = w / n;
    for (let i = -n; i < n * 2; i++) { g.beginPath(); g.moveTo(i * step, 0); g.lineTo(i * step + step / 2, 0); g.lineTo(i * step + step / 2 + w, h); g.lineTo(i * step + w, h); g.fill(); }
  } else for (let i = 0; i < n; i++) g.fillRect(0, (i + 0.25) * h / n, w, h / n / 2);
}, rx, ry);
const dotTex = (a, b, n = 6, rx = 1, ry = 1) => canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = css(a); g.fillRect(0, 0, w, h); g.fillStyle = css(b);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { g.beginPath(); g.arc((i + (j % 2) * 0.5) * w / n, (j + 0.5) * h / n, w / n / 5, 0, TAU); g.fill(); }
}, rx, ry);
const zigTex = (a, b, rx = 1) => canvasTex(256, 128, (g, w, h) => {
  g.fillStyle = css(a); g.fillRect(0, 0, w, h); g.strokeStyle = css(b); g.lineWidth = 10; g.lineJoin = 'round';
  g.beginPath(); for (let i = 0; i <= 8; i++) g.lineTo(i * w / 8, i % 2 ? h * 0.3 : h * 0.7); g.stroke();
  g.fillStyle = css(b); g.fillRect(0, 4, w, 8); g.fillRect(0, h - 12, w, 8);
}, rx, 1);
function textTex(text, opt = {}) {
  const { w = 512, h = 256, bg = null, color = '#fff', font = '700 150px "T90R", sans-serif', y = 0.56 } = opt;
  return canvasTex(w, h, (g) => {
    if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); }
    g.fillStyle = color; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, w / 2, h * y);
  });
}

/* ------------------------------------------------------------------ */
/* Chi tiết dùng chung                                                 */
/* ------------------------------------------------------------------ */
function bow(parent, c, x, y, z, s = 1) {
  const g = grp(parent, x, y, z); g.scale.setScalar(s);
  const m = mat(c, { r: 0.35 });
  add(g, tor(0.22, 0.07), m, -0.2, 0.05, 0, 0, 0, 0.5, [1, 0.65, 1]);
  add(g, tor(0.22, 0.07), m, 0.2, 0.05, 0, 0, 0, -0.5, [1, 0.65, 1]);
  add(g, sph(0.1), m);
  add(g, box(0.1, 0.32, 0.04), m, -0.1, -0.18, 0, 0, 0, -0.35);
  add(g, box(0.1, 0.32, 0.04), m, 0.1, -0.18, 0, 0, 0, 0.35);
  return g;
}
function miniGift(parent, w, h, d, c, rc, x = 0, y = 0, z = 0, ry = 0) {
  const g = grp(parent, x, y, z); g.rotation.y = ry;
  add(g, box(w, h, d), mat(c, { r: 0.5 }), 0, h / 2, 0);
  const rm = mat(rc, { m: 0.6, r: 0.3 });
  add(g, box(w * 0.16, h * 1.01, d * 1.01), rm, 0, h / 2, 0);
  add(g, box(w * 1.01, h * 1.01, d * 0.16), rm, 0, h / 2, 0);
  const b = bow(g, rc, 0, h + 0.06 * w, 0, w * 0.9); b.rotation.x = -0.25;
  return g;
}
function eyes(parent, y, z, dx = 0.12, r = 0.045) {
  const m = mat(0x111111, { r: 0.2 });
  add(parent, sph(r, 12, 10), m, -dx, y, z); add(parent, sph(r, 12, 10), m, dx, y, z);
}
function berries(parent, x, y, z, n = 3, c = 0xd61f2c) {
  const m = mat(c, { r: 0.25 });
  for (let i = 0; i < n; i++) add(parent, sph(0.06, 14, 10), m, x + Math.cos(i * TAU / n) * 0.06, y + Math.sin(i * TAU / n) * 0.06, z);
}
function hollyLeaf(len = 0.5) {
  const s = new THREE.Shape(); s.moveTo(0, 0);
  const n = 4;
  for (let i = 1; i <= n; i++) s.quadraticCurveTo(len * (i - 0.5) / n, 0.22 * len * (i % 2 ? 0.6 : 1) + 0.05, len * i / n, 0.16 * len);
  for (let i = n; i >= 1; i--) s.quadraticCurveTo(len * (i - 0.5) / n, -0.22 * len * (i % 2 ? 0.6 : 1) - 0.05 + 0.16 * len, len * (i - 1) / n, i === 1 ? 0 : 0.0);
  return s;
}
function hollySprig(parent, x, y, z, s = 1) {
  const g = grp(parent, x, y, z); g.scale.setScalar(s);
  const lm = mat(0x1f7a3a, { r: 0.35 });
  const l1 = add(g, extrude(hollyLeaf(0.55), 0.03, 0.01), lm, 0, 0, 0, 0, 0, 0.3);
  const l2 = add(g, extrude(hollyLeaf(0.55), 0.03, 0.01), lm, 0, 0, 0, 0, Math.PI, 0.3);
  berries(g, 0, 0.06, 0.05);
  return g;
}
function flame(parent, x, y, z, s = 1) {
  const g = grp(parent, x, y, z); g.scale.setScalar(s);
  add(g, sph(0.07, 14, 10), basicGlow(0xffd36b), 0, 0.05, 0, 0, 0, 0, [1, 1.8, 1]);
  add(g, sph(0.04, 12, 8), basicGlow(0xffffff), 0, 0.03, 0.01, 0, 0, 0, [1, 1.6, 1]);
  g.userData.flame = true;
  return g;
}

/* ------------------------------------------------------------------ */
/* Các mẫu quà                                                         */
/* ------------------------------------------------------------------ */
const B = {};

B.tree = (p) => {
  const g = grp();
  const leaf = p.gold ? gold(0xe0b24a) : mat(p.leaf ?? 0x1e7a3e, { r: 0.6, flat: true });
  add(g, cyl(0.12, 0.15, 0.35), mat(0x6b3d1f, { r: 0.8 }), 0, 0.17, 0);
  if (p.pot) add(g, cyl(0.3, 0.22, 0.35), mat(p.pot, { r: 0.4 }), 0, 0.17, 0);
  const tiers = [[0.75, 0.75, 0.6], [0.6, 0.65, 1.0], [0.42, 0.6, 1.38]];
  tiers.forEach(([r, h, y]) => {
    add(g, cone(r, h, 12), leaf, 0, y, 0);
    if (p.snow) add(g, cone(r * 0.55, h * 0.45, 12), mat(0xffffff, { r: 0.7, flat: true }), 0, y + h * 0.28, 0);
  });
  const cols = p.balls ?? [0xd61f2c, 0xf3c252, 0x2a6fdb, 0xffffff];
  let k = 0;
  tiers.forEach(([r, h, y], ti) => {
    const n = 7 - ti;
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU + ti, rr = r * 0.82;
      const c = cols[k++ % cols.length];
      const m = p.lights ? glow(c, 2) : mat(c, { m: 0.6, r: 0.2 });
      add(g, sph(p.lights ? 0.045 : 0.07, 14, 10), m, Math.cos(a) * rr, y - h * 0.38, Math.sin(a) * rr);
    }
  });
  const star = add(g, extrude(starShape(5, 0.18, 0.08), 0.05, 0.02), p.starMat ?? glow(0xffd34d, 0.9), 0, 1.82, 0);
  return g;
};

B.star = (p) => {
  const g = grp();
  const m = p.m === 'silver' ? silver() : p.m === 'ruby' ? mat(0xd0162b, { m: 0.5, r: 0.15 }) : gold(0xffc94a);
  add(g, extrude(starShape(5, 1, 0.45), 0.3, 0.1), m, 0, 1, 0);
  if (p.m === 'ruby') add(g, extrude(starShape(5, 0.5, 0.22), 0.36, 0.05), gold(), 0, 1, 0.05);
  else add(g, extrude(starShape(5, 0.45, 0.2), 0.4, 0.03), mat(0xffffff, { m: 0.8, r: 0.1, e: 0xfff1c0, ei: 0.4 }), 0, 1, 0.04);
  return g;
};

B.ornament = (p) => {
  const g = grp();
  const tex = p.pat === 'dots' ? dotTex(p.c, p.c2, 6, 3, 1.5) : p.pat === 'zig' ? zigTex(p.c, p.c2, 3) : p.pat === 'plain' ? null : stripeTex(p.c, p.c2, 6);
  add(g, sph(0.8, 40, 28), mat(tex ? 0xffffff : p.c, { map: tex, m: p.metal ?? 0.5, r: 0.18 }), 0, 0.8, 0);
  add(g, cyl(0.18, 0.2, 0.18), gold(), 0, 1.65, 0);
  add(g, tor(0.1, 0.025), gold(), 0, 1.82, 0);
  if (p.snowflake) {
    const sm = mat(0xffffff, { e: 0xffffff, ei: 0.3 });
    for (let i = 0; i < 3; i++) add(g, box(0.5, 0.05, 0.05), sm, 0, 0.8, 0.79, 0, 0, i * Math.PI / 3);
  }
  return g;
};

B.bell = (p) => {
  const g = grp();
  const m = p.m === 'silver' ? silver() : gold(0xf0b93a);
  const prof = [[0.02, 0], [0.75, 0], [0.8, 0.08], [0.62, 0.3], [0.48, 0.7], [0.42, 1.0], [0.3, 1.18], [0.02, 1.22]];
  const one = (x, rz) => {
    const b = grp(g, x, 0.25, 0); b.rotation.z = rz;
    add(b, lathe(prof), m);
    add(b, sph(0.16), m, 0, -0.05, 0);
    add(b, tor(0.1, 0.03), m, 0, 1.3, 0);
  };
  if (p.double) { one(-0.5, 0.35); one(0.5, -0.35); bow(g, 0xd61f2c, 0, 1.62, 0.1, 1.4); hollySprig(g, 0, 1.45, 0.2, 0.9); }
  else { one(0, 0); bow(g, p.bow ?? 0xd61f2c, 0, 1.6, 0.05, 1.2); }
  return g;
};

B.snowman = (p) => {
  const g = grp();
  const w = mat(0xffffff, { r: 0.85 });
  const tiers = p.tiny ? [[0.55, 0.5], [0.4, 1.25], [0.28, 1.8]] : [[0.62, 0.55], [0.44, 1.38]];
  tiers.forEach(([r, y]) => add(g, sph(r, 32, 20), w, 0, y, 0));
  const [hr, hy] = tiers[tiers.length - 1];
  eyes(g, hy + 0.08, hr * 0.88, 0.12, 0.045);
  add(g, cone(0.06, 0.35, 12), mat(0xff7a1a), 0, hy - 0.02, hr + 0.15, Math.PI / 2, 0, 0);
  const bm = mat(0x222222);
  for (let i = 0; i < 3; i++) add(g, sph(0.05, 10, 8), bm, 0, tiers[tiers.length - 2][1] + 0.2 - i * 0.18, tiers[tiers.length - 2][0] * 0.95 - Math.abs(i - 1) * 0.04);
  if (p.hat === 'top') {
    add(g, cyl(0.4, 0.4, 0.05), mat(0x1a1a1a), 0, hy + hr * 0.85, 0);
    add(g, cyl(0.26, 0.26, 0.45), mat(0x1a1a1a), 0, hy + hr * 0.85 + 0.24, 0);
    add(g, cyl(0.265, 0.265, 0.08), mat(0xd61f2c), 0, hy + hr * 0.85 + 0.08, 0);
  } else {
    add(g, sph(hr * 0.98, 24, 12, 0, TAU, 0, Math.PI / 2), mat(p.hatC ?? 0xd61f2c), 0, hy + 0.06, 0, 0, 0, 0, [1, 0.9, 1]);
    add(g, tor(hr * 0.9, 0.07), mat(0xffffff, { r: 0.9 }), 0, hy + 0.1, 0, Math.PI / 2, 0, 0);
    add(g, sph(0.12), mat(0xffffff, { r: 0.9 }), 0, hy + hr + 0.12, 0);
  }
  add(g, tor(hr * 0.95, 0.09), mat(p.scarf ?? 0xd61f2c, { r: 0.7 }), 0, hy - hr * 0.62, 0, Math.PI / 2, 0, 0);
  add(g, box(0.16, 0.45, 0.06), mat(p.scarf ?? 0xd61f2c, { r: 0.7 }), 0.25, hy - hr * 0.9, hr * 0.7, 0.2, 0, 0.2);
  if (p.tiny) {
    const sm = mat(0x6b3d1f);
    add(g, cyl(0.025, 0.025, 0.7), sm, -0.65, 1.4, 0, 0, 0, 1.0);
    add(g, cyl(0.025, 0.025, 0.7), sm, 0.65, 1.4, 0, 0, 0, -1.0);
  }
  return g;
};

B.candyCane = (p) => {
  const g = grp();
  const make = (x, rz, a = p.a ?? 0xd61f2c, b = p.b ?? 0xffffff) => {
    const pts = [V3(0, 0, 0), V3(0, 0.8, 0), V3(0, 1.4, 0), V3(0.08, 1.7, 0), V3(0.3, 1.85, 0), V3(0.52, 1.72, 0), V3(0.58, 1.5, 0)];
    const t = stripeTex(a, b, 8, true, 6, 1);
    const c = grp(g, x, 0.1, 0); c.rotation.z = rz;
    add(c, tube(pts, 0.11, 80), mat(0xffffff, { map: t, r: 0.25 }));
    add(c, sph(0.11), mat(b, { r: 0.25 }), 0, 0, 0);
    add(c, sph(0.11), mat(a, { r: 0.25 }), 0.58, 1.5, 0);
  };
  if (p.pair) { make(-0.3, 0.15); const c2 = g.children.length; make(0.3, -0.15, 0x1e8a45, 0xffffff); g.children[c2].scale.x = -1; bow(g, 0xd61f2c, 0, 0.8, 0.15, 1.1); }
  else { make(-0.25, 0); }
  return g;
};

B.gingerbread = (p) => {
  const g = grp();
  const m = mat(0xb5652b, { r: 0.75 });
  const ic = mat(0xffffff, { r: 0.6 });
  const flat = [1, 1, 0.45];
  add(g, sph(0.36), m, 0, 1.55, 0, 0, 0, 0, flat);
  add(g, cap(0.36, 0.45), m, 0, 0.95, 0, 0, 0, 0, flat);
  add(g, cap(0.13, 0.4), m, -0.48, 1.08, 0, 0, 0, 1.1, flat);
  add(g, cap(0.13, 0.4), m, 0.48, 1.08, 0, 0, 0, -1.1, flat);
  add(g, cap(0.15, 0.45), m, -0.22, 0.38, 0, 0, 0, 0.3, flat);
  add(g, cap(0.15, 0.45), m, 0.22, 0.38, 0, 0, 0, -0.3, flat);
  eyes(g, 1.62, 0.17, 0.11, 0.04);
  add(g, tor(0.12, 0.02, Math.PI), ic, 0, 1.5, 0.16, 0, 0, Math.PI);
  const bc = [0xd61f2c, 0x1e8a45, 0xd61f2c];
  for (let i = 0; i < 3; i++) add(g, sph(0.055, 12, 8), mat(bc[i], { r: 0.3 }), 0, 1.1 - i * 0.2, 0.17);
  add(g, tor(0.06, 0.02), ic, -0.75, 1.24, 0.06, 0, 0, 0, [1, 1, 1]);
  add(g, tor(0.06, 0.02), ic, 0.75, 1.24, 0.06);
  if (p.girl) {
    add(g, cone(0.55, 0.65, 28), mat(0xff7eb6, { r: 0.5 }), 0, 0.8, 0, 0, 0, 0, [1, 1, 0.5]);
    bow(g, 0xff3b8d, 0.25, 1.85, 0.1, 0.7);
  } else bow(g, 0xd61f2c, 0, 1.28, 0.17, 0.5);
  return g;
};

B.stocking = (p) => {
  const g = grp();
  const s = new THREE.Shape();
  s.moveTo(-0.35, 1.5); s.lineTo(0.3, 1.5); s.lineTo(0.3, 0.55);
  s.quadraticCurveTo(0.3, 0.32, 0.55, 0.3); s.quadraticCurveTo(0.95, 0.28, 0.95, 0.0);
  s.quadraticCurveTo(0.95, -0.3, 0.45, -0.3); s.lineTo(-0.05, -0.3);
  s.quadraticCurveTo(-0.35, -0.3, -0.35, 0.05); s.lineTo(-0.35, 1.5);
  const t = p.pat ? stripeTex(p.c, 0xffffff, 6, false, 1.2, 1.2) : null;
  add(g, extrude(s, 0.35, 0.1), mat(t ? 0xffffff : p.c, { map: t, r: 0.7 }), 0, 0.3, 0);
  if (t) t.repeat.set(1.2, 1.2);
  add(g, extrude(roundRect(0.85, 0.4, 0.14), 0.5, 0.06), mat(0xffffff, { r: 0.95 }), -0.02, 1.8, 0);
  add(g, tor(0.1, 0.03), mat(0xffffff), -0.38, 2.05, 0);
  hollySprig(g, 0.15, 1.8, 0.32, 0.6);
  add(g, extrude(starShape(5, 0.2, 0.09), 0.05, 0.02), gold(), 0.25, 0.75, 0.24);
  return g;
};

B.santaHat = (p) => {
  const g = grp();
  const m = mat(p.c ?? 0xd61f2c, { r: 0.75 });
  let r = 0.62, y = 0.1, x = 0, ang = 0;
  for (let i = 0; i < 6; i++) {
    const h = 0.32, r2 = r * 0.72;
    const seg = add(g, cyl(r2, r, h, 28), m, x, y + h / 2, 0, 0, 0, ang);
    x += -Math.sin(ang) * h; y += Math.cos(ang) * h; r = r2; ang -= 0.22;
  }
  add(g, sph(0.2), mat(0xffffff, { r: 0.95 }), x - 0.05, y, 0);
  add(g, tor(0.62, 0.17, TAU, 16, 48), mat(0xffffff, { r: 0.95 }), 0, 0.12, 0, Math.PI / 2, 0, 0);
  if (p.star) add(g, extrude(starShape(5, 0.15, 0.07), 0.04, 0.02), gold(), 0, 0.6, 0.48, -0.25, 0, 0);
  return g;
};

B.giftStack = (p) => {
  const g = grp();
  if (p.tower) {
    miniGift(g, 1.2, 0.7, 1.2, 0xd61f2c, 0xf3c252, 0, 0, 0, 0.2);
    miniGift(g, 0.85, 0.55, 0.85, 0x1e8a45, 0xffffff, 0, 0.72, 0, -0.3);
    miniGift(g, 0.55, 0.4, 0.55, 0xf3c252, 0xd61f2c, 0, 1.3, 0, 0.5);
  } else {
    miniGift(g, 1.0, 0.9, 1.0, 0xf3c252, 0xd61f2c, -0.25, 0, 0, 0.3);
    miniGift(g, 0.6, 0.5, 0.6, 0x2a6fdb, 0xffffff, 0.55, 0, 0.35, -0.4);
  }
  return g;
};

B.snowflake = (p) => {
  const g = grp(null);
  const m = mat(p.c ?? 0xdff3ff, { m: 0.3, r: 0.1, e: p.c ?? 0xbfe6ff, ei: 0.35 });
  const c = grp(g, 0, 1, 0);
  for (let i = 0; i < 6; i++) {
    const arm = grp(c); arm.rotation.z = i * TAU / 6;
    add(arm, box(0.09, 0.95, 0.06), m, 0, 0.47, 0);
    [0.4, 0.68].forEach((y, k) => {
      const l = k ? 0.22 : 0.32;
      add(arm, box(0.07, l, 0.05), m, -l * 0.33, y + l * 0.33, 0, 0, 0, 0.8);
      add(arm, box(0.07, l, 0.05), m, l * 0.33, y + l * 0.33, 0, 0, 0, -0.8);
    });
    add(arm, extrude(starShape(4, 0.08, 0.03), 0.04, 0.01), m, 0, 0.98, 0);
  }
  add(c, new THREE.CylinderGeometry(0.16, 0.16, 0.08, 6), m, 0, 0, 0, Math.PI / 2, 0, 0);
  return g;
};

B.candle = (p) => {
  const g = grp();
  add(g, cyl(0.85, 0.75, 0.12, 40), gold(), 0, 0.06, 0);
  const hs = p.triple ? [[-0.35, 0.9], [0, 1.25], [0.35, 0.75]] : [[-0.22, 1.1], [0.25, 0.8]];
  const wax = mat(p.c ?? 0xd61f2c, { r: 0.4 });
  hs.forEach(([x, h]) => {
    add(g, cyl(0.15, 0.15, h, 28), wax, x, 0.12 + h / 2, 0);
    add(g, cyl(0.012, 0.012, 0.08), mat(0x222222), x, 0.16 + h, 0);
    flame(g, x, 0.22 + h, 0, 1.1);
  });
  hollySprig(g, 0.45, 0.2, 0.55, 0.7);
  return g;
};

B.wreath = (p) => {
  const g = grp();
  const c = grp(g, 0, 1, 0);
  add(c, tor(0.75, 0.2, TAU, 16, 64), p.gold ? gold() : mat(0x175e30, { r: 0.7 }));
  const lm = p.gold ? gold(0xe7c66c) : mat(0x1f7a3a, { r: 0.6, flat: true });
  for (let i = 0; i < 36; i++) {
    const a = i / 36 * TAU, r = 0.75 + (i % 3 - 1) * 0.12;
    add(c, cone(0.07, 0.3, 6), lm, Math.cos(a) * r, Math.sin(a) * r, 0.12, 0, 0, a + (i % 2 ? 0.6 : -0.6));
  }
  for (let i = 0; i < 9; i++) { const a = i / 9 * TAU + 0.3; berries(c, Math.cos(a) * 0.78, Math.sin(a) * 0.78, 0.2, 3, p.gold ? 0xd61f2c : 0xd61f2c); }
  bow(c, p.gold ? 0x1e8a45 : 0xd61f2c, 0, -0.75, 0.25, 1.6);
  return g;
};

B.teddy = (p) => {
  const g = grp();
  const fur = mat(p.c ?? 0x9a6234, { r: 0.95 });
  const light = mat(p.c2 ?? 0xe0b48a, { r: 0.95 });
  add(g, sph(0.55), fur, 0, 0.62, 0, 0, 0, 0, [1, 1.05, 0.9]);
  add(g, sph(0.32), light, 0, 0.6, 0.3, 0, 0, 0, [1, 1.1, 0.6]);
  add(g, sph(0.42), fur, 0, 1.4, 0);
  add(g, sph(0.15), fur, -0.32, 1.72, 0); add(g, sph(0.15), fur, 0.32, 1.72, 0);
  add(g, sph(0.08), light, -0.32, 1.72, 0.08); add(g, sph(0.08), light, 0.32, 1.72, 0.08);
  add(g, sph(0.17), light, 0, 1.32, 0.33, 0, 0, 0, [1, 0.8, 0.8]);
  add(g, sph(0.06, 12, 8), mat(0x2a1a10, { r: 0.2 }), 0, 1.37, 0.47);
  eyes(g, 1.5, 0.36, 0.14, 0.045);
  add(g, cap(0.15, 0.3), fur, -0.55, 0.85, 0.1, 0, 0, 0.9);
  add(g, cap(0.15, 0.3), fur, 0.55, 0.85, 0.1, 0, 0, -0.9);
  add(g, cap(0.17, 0.2), fur, -0.3, 0.2, 0.3, Math.PI / 2.3, 0, 0);
  add(g, cap(0.17, 0.2), fur, 0.3, 0.2, 0.3, Math.PI / 2.3, 0, 0);
  bow(g, p.bow ?? 0xd61f2c, 0, 1.03, 0.3, 0.6);
  if (p.hat) { const h = B.santaHat({}); h.scale.setScalar(0.45); h.position.set(0.05, 1.68, 0); h.rotation.z = -0.2; g.add(h); }
  return g;
};

B.mug = (p) => {
  const g = grp();
  const t = p.c === 0xffffff ? stripeTex(0xffffff, 0xd61f2c, 5, true, 3, 1) : null;
  const m = mat(t ? 0xffffff : p.c, { map: t, r: 0.3 });
  add(g, cyl(0.55, 0.5, 1.1, 40, true), mat(t ? 0xffffff : p.c, { map: t, r: 0.3, side: THREE.DoubleSide }), 0, 0.55, 0);
  add(g, cyl(0.5, 0.5, 0.04, 40), m, 0, 0.02, 0);
  add(g, cyl(0.52, 0.52, 0.04, 40), mat(0x5a2e17, { r: 0.4 }), 0, 0.98, 0);
  add(g, tor(0.28, 0.07, Math.PI, 12, 24), m, 0.55, 0.55, 0, 0, 0, -Math.PI / 2);
  if (p.cream) {
    [0.4, 0.3, 0.18].forEach((r, i) => add(g, tor(r, 0.13, TAU, 12, 32), mat(0xfff8ee, { r: 0.8 }), 0, 1.05 + i * 0.16, 0, Math.PI / 2, 0, 0));
    add(g, sph(0.1), mat(0xd61f2c, { r: 0.2 }), 0, 1.55, 0);
  } else {
    const mm = [mat(0xffffff, { r: 0.9 }), mat(0xffc6dd, { r: 0.9 })];
    for (let i = 0; i < 6; i++) add(g, box(0.16, 0.14, 0.16), mm[i % 2], Math.cos(i) * 0.25, 1.04, Math.sin(i) * 0.25, i, i * 2, 0);
  }
  const cc = grp(g, -0.25, 1.0, 0.1); cc.rotation.z = 0.35;
  add(cc, cyl(0.04, 0.04, 0.9), mat(0xffffff, { map: stripeTex(0xffffff, 0xd61f2c, 6, true, 1, 3) }), 0, 0.2, 0);
  return g;
};

B.cookie = (p) => {
  const g = grp();
  const dough = mat(0xd49a55, { r: 0.85 });
  if (p.star) {
    add(g, extrude(starShape(5, 0.9, 0.48), 0.18, 0.05), dough, 0, 1, 0);
    add(g, extrude(starShape(5, 0.75, 0.38), 0.06, 0.03), mat(0xffffff, { r: 0.6 }), 0, 1, 0.12);
    const cs = [0xd61f2c, 0x1e8a45, 0xf3c252, 0x2a6fdb];
    for (let i = 0; i < 10; i++) add(g, sph(0.035, 8, 6), mat(cs[i % 4]), Math.cos(i * 2.4) * 0.4 * (i % 3 / 3 + 0.3), 1 + Math.sin(i * 2.4) * 0.4 * (i % 3 / 3 + 0.3), 0.17);
  } else {
    const c = grp(g, 0, 0.9, 0); c.rotation.x = 0.3;
    add(c, cyl(0.85, 0.85, 0.2, 40), dough, 0, 0, 0, Math.PI / 2, 0, 0);
    const ch = mat(0x3b1d0e, { r: 0.6 });
    for (let i = 0; i < 14; i++) { const a = i * 2.39, r = 0.7 * Math.sqrt((i + 0.5) / 14); add(c, sph(0.07, 8, 6), ch, Math.cos(a) * r, Math.sin(a) * r, 0.1); }
    const c2 = grp(g, 0.35, 0.3, -0.4); add(c2, cyl(0.6, 0.6, 0.18, 36), dough);
    for (let i = 0; i < 8; i++) { const a = i * 2.39, r = 0.5 * Math.sqrt((i + 0.5) / 8); add(c2, sph(0.06, 8, 6), ch, Math.cos(a) * r, 0.1, Math.sin(a) * r); }
  }
  return g;
};

B.lantern = (p) => {
  const g = grp();
  const fm = p.c === 'gold' ? gold() : mat(p.c ?? 0xb3121f, { m: 0.4, r: 0.35 });
  add(g, cyl(0.55, 0.6, 0.12, 6), fm, 0, 0.06, 0);
  add(g, cyl(0.45, 0.45, 1.0, 6), mat(0xfff0c0, { e: 0xffb84d, ei: 1.4, op: 0.85 }), 0, 0.62, 0);
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + Math.PI / 6; add(g, box(0.06, 1.05, 0.06), fm, Math.cos(a) * 0.48, 0.62, Math.sin(a) * 0.48); }
  add(g, cyl(0.6, 0.55, 0.12, 6), fm, 0, 1.18, 0);
  add(g, cone(0.5, 0.35, 6), fm, 0, 1.4, 0);
  add(g, tor(0.13, 0.035), fm, 0, 1.66, 0);
  flame(g, 0, 0.55, 0, 1.6);
  hollySprig(g, 0.3, 1.3, 0.35, 0.6);
  return g;
};

B.sleigh = () => {
  const g = grp();
  const red = mat(0xc4151f, { r: 0.35 });
  const s = new THREE.Shape();
  s.moveTo(-0.9, 0.2); s.lineTo(0.55, 0.2); s.quadraticCurveTo(1.0, 0.25, 1.0, 0.75); s.quadraticCurveTo(1.0, 0.95, 0.85, 0.95);
  s.lineTo(0.6, 0.6); s.lineTo(-0.5, 0.6); s.lineTo(-0.75, 1.0); s.lineTo(-0.95, 1.0); s.lineTo(-0.9, 0.2);
  [-0.4, 0.4].forEach((z) => add(g, extrude(s, 0.06, 0.03), red, 0, 0, z));
  add(g, box(1.5, 0.08, 0.8), red, -0.15, 0.24, 0);
  add(g, box(0.1, 0.5, 0.8), red, -0.85, 0.65, 0, 0, 0, -0.2);
  const gm = gold();
  [-0.42, 0.42].forEach((z) => {
    add(g, tube([V3(-1.0, 0.0, z), V3(0.6, 0.0, z), V3(1.15, 0.1, z), V3(1.25, 0.4, z), V3(1.05, 0.5, z)], 0.035), gm);
    add(g, cyl(0.025, 0.025, 0.22), gm, -0.6, 0.1, z); add(g, cyl(0.025, 0.025, 0.22), gm, 0.4, 0.1, z);
  });
  miniGift(g, 0.4, 0.35, 0.4, 0x1e8a45, 0xf3c252, -0.4, 0.28, 0, 0.3);
  miniGift(g, 0.3, 0.45, 0.3, 0xf3c252, 0xd61f2c, 0.05, 0.28, 0.1, -0.4);
  miniGift(g, 0.28, 0.25, 0.28, 0x2a6fdb, 0xffffff, -0.2, 0.68, -0.05, 0.2);
  return g;
};

B.house = (p) => {
  const g = grp();
  const wall = p.ginger ? mat(0xb5652b, { r: 0.8 }) : mat(0xe9d3b0, { r: 0.8 });
  add(g, box(1.3, 0.9, 1.0), wall, 0, 0.45, 0);
  const tri = new THREE.Shape(); tri.moveTo(-0.8, 0); tri.lineTo(0.8, 0); tri.lineTo(0, 0.65); tri.lineTo(-0.8, 0);
  const roof = add(g, extrude(tri, 1.2, 0.02), p.ginger ? mat(0x7a3b17, { r: 0.8 }) : mat(0x9e2a2a, { r: 0.6 }), 0, 0.9, 0);
  const snow = mat(0xffffff, { r: 0.9 });
  add(g, box(1.02, 0.08, 1.25), snow, -0.4, 1.23, 0, 0, 0, Math.atan2(0.65, 0.8));
  add(g, box(1.02, 0.08, 1.25), snow, 0.4, 1.23, 0, 0, 0, -Math.atan2(0.65, 0.8));
  add(g, box(0.2, 0.45, 0.2), mat(0x8a4b2f, { r: 0.8 }), 0.38, 1.35, -0.2);
  const win = glow(0xffc95a, 1.6);
  add(g, box(0.3, 0.3, 0.02), win, -0.35, 0.55, 0.51); add(g, box(0.3, 0.3, 0.02), win, 0.35, 0.55, 0.51);
  add(g, box(0.28, 0.5, 0.02), mat(p.ginger ? 0xffffff : 0x6b2a17), 0, 0.25, 0.51);
  if (p.ginger) {
    const cs = [0xd61f2c, 0x1e8a45, 0xf3c252, 0xff7eb6];
    for (let i = 0; i < 10; i++) add(g, sph(0.05, 10, 8), mat(cs[i % 4], { r: 0.3 }), -0.6 + i * 0.133, 0.88, 0.52);
    for (let i = 0; i < 6; i++) add(g, sph(0.06, 10, 8), mat(cs[(i + 1) % 4], { r: 0.3 }), -0.6 + i * 0.24, 1.0 - Math.abs(i - 2.5) * 0.02, 0.62);
  } else {
    const t = B.tree({ snow: true }); t.scale.setScalar(0.35); t.position.set(0.85, 0, 0.45); g.add(t);
  }
  return g;
};

B.mitten = (p) => {
  const g = grp();
  const s = new THREE.Shape();
  s.moveTo(-0.4, 0); s.lineTo(0.4, 0); s.lineTo(0.42, 0.9); s.quadraticCurveTo(0.42, 1.35, 0.0, 1.35);
  s.quadraticCurveTo(-0.42, 1.35, -0.42, 0.9); s.lineTo(-0.48, 0.75); s.quadraticCurveTo(-0.8, 0.85, -0.78, 0.6);
  s.quadraticCurveTo(-0.76, 0.42, -0.42, 0.45); s.lineTo(-0.4, 0);
  const t = canvasTex(256, 256, (cx, w, h) => {
    cx.fillStyle = css(p.c); cx.fillRect(0, 0, w, h); cx.fillStyle = '#fff';
    for (let i = 0; i < 8; i++) { cx.beginPath(); const x = i * 32 + 16; cx.moveTo(x, 110); cx.lineTo(x + 12, 128); cx.lineTo(x, 146); cx.lineTo(x - 12, 128); cx.fill(); }
  }, 2.2, 1.6);
  add(g, extrude(s, 0.3, 0.12), mat(0xffffff, { map: t, r: 0.95 }), 0, 0.35, 0);
  add(g, extrude(roundRect(0.95, 0.35, 0.12), 0.45, 0.06), mat(0xffffff, { r: 0.95 }), 0, 0.2, 0);
  add(g, sph(0.13), mat(0xffffff, { r: 0.95 }), 0.0, 0.05, 0.3);
  return g;
};

B.reindeer = () => {
  const g = grp();
  const fur = mat(0x8b5a33, { r: 0.85 }), light = mat(0xd9b48a, { r: 0.9 });
  add(g, cap(0.32, 0.7), fur, 0, 0.85, 0, 0, 0, Math.PI / 2);
  [[-0.4, 0.2], [0.4, 0.2], [-0.4, -0.2], [0.4, -0.2]].forEach(([x, z]) => add(g, cyl(0.07, 0.06, 0.6), fur, x, 0.3, z));
  add(g, cap(0.15, 0.35), fur, 0.62, 1.2, 0, 0, 0, -0.6);
  add(g, sph(0.25), fur, 0.82, 1.45, 0);
  add(g, sph(0.15), light, 1.0, 1.4, 0, 0, 0, 0, [1.2, 0.9, 1]);
  add(g, sph(0.08), glow(0xff2a2a, 1.8), 1.17, 1.43, 0);
  add(g, sph(0.035, 10, 8), mat(0x111111), 0.92, 1.55, -0.13); add(g, sph(0.035, 10, 8), mat(0x111111), 0.92, 1.55, 0.13);
  const am = mat(0x5a3a1f, { r: 0.7 });
  [-1, 1].forEach((sd) => {
    const a = grp(g, 0.75, 1.65, sd * 0.12); a.rotation.x = sd * 0.35;
    add(a, cyl(0.03, 0.035, 0.45), am, 0, 0.22, 0);
    add(a, cyl(0.025, 0.03, 0.22), am, -0.1, 0.32, 0, 0, 0, 0.8);
    add(a, cyl(0.025, 0.03, 0.2), am, 0.08, 0.38, 0, 0, 0, -0.8);
    add(a, cyl(0.02, 0.025, 0.16), am, -0.05, 0.48, 0, 0, 0, 0.5);
  });
  add(g, sph(0.1), light, -0.55, 1.0, 0);
  add(g, tor(0.17, 0.04), mat(0xd61f2c), 0.6, 1.12, 0, Math.PI / 2, 0.6, 0);
  add(g, sph(0.06, 10, 8), gold(), 0.72, 1.0, 0);
  return g;
};

B.heart = (p) => {
  const g = grp();
  const m = p.m === 'gold' ? gold() : mat(p.c, { m: 0.25, r: 0.15 });
  add(g, extrude(heartShape(0.9), 0.35, 0.18), m, 0, 1.0, 0);
  if (p.bow) bow(g, 0xffffff, 0, 1.45, 0.35, 0.9);
  if (p.arrow) { add(g, cyl(0.04, 0.04, 3.0), mat(0xfff3dc, { r: 0.4 }), 0, 1.0, 0, 0, 0, 1.0); add(g, cone(0.11, 0.3), mat(0xc8101e, { r: 0.3 }), -1.33, 1.86, 0, 0, 0, 1.0); add(g, box(0.25, 0.3, 0.02), mat(0xc8101e, { r: 0.4 }), 1.2, 0.2, 0, 0, 0, 1.0); }
  return g;
};

B.donut = (p) => {
  const g = grp();
  const d = grp(g, 0, 0.9, 0); d.rotation.x = 0.55;
  add(d, tor(0.5, 0.3, TAU, 24, 48), mat(0xd9a05b, { r: 0.8 }));
  add(d, tor(0.5, 0.31, TAU, 24, 48), mat(p.c, { r: 0.3 }), 0, 0, 0.06, 0, 0, 0, [1.02, 1.02, 0.75]);
  const cs = [0xffffff, 0xd61f2c, 0x1e8a45, 0xf3c252, 0x2a6fdb];
  for (let i = 0; i < 26; i++) {
    const a = i / 26 * TAU + (i % 3) * 0.1, r = 0.5 + ((i * 7) % 5 - 2) * 0.07;
    add(d, cap(0.022, 0.07, 6), mat(cs[i % 5]), Math.cos(a) * r, Math.sin(a) * r, 0.31, 0, 0, i);
  }
  return g;
};

B.snowGlobe = (p) => {
  const g = grp();
  add(g, cyl(0.6, 0.72, 0.35, 40), mat(0x6b3d1f, { r: 0.5 }), 0, 0.17, 0);
  add(g, cyl(0.62, 0.62, 0.06, 40), gold(), 0, 0.36, 0);
  const inner = p.inner === 'snowman' ? B.snowman({ hat: 'top' }) : B.tree({ snow: true, lights: true });
  inner.scale.setScalar(0.42); inner.position.set(0, 0.39, 0); g.add(inner);
  const sm = mat(0xffffff, { e: 0xffffff, ei: 0.4 });
  for (let i = 0; i < 30; i++) { const a = i * 2.4, r = 0.6 * Math.sqrt(((i * 13) % 30) / 30); add(g, sph(0.025, 6, 4), sm, Math.cos(a) * r, 0.5 + ((i * 7) % 10) / 10 * 0.95, Math.sin(a) * r); }
  const glass = new THREE.MeshStandardMaterial({ color: 0xdff4ff, roughness: 0.03, metalness: 0.1, transparent: true, opacity: 0.22, depthWrite: false });
  add(g, sph(0.75, 40, 28), glass, 0, 1.0, 0);
  return g;
};

// tay cầm game t90 (theo logo mèo tay cầm)
function controllerShape() {
  const s = new THREE.Shape();
  s.moveTo(-0.6, 0.45); s.lineTo(0.6, 0.45);
  s.bezierCurveTo(1.0, 0.45, 1.15, 0.2, 1.15, -0.1);
  s.bezierCurveTo(1.15, -0.45, 0.95, -0.6, 0.78, -0.6);
  s.bezierCurveTo(0.6, -0.6, 0.5, -0.35, 0.35, -0.3); s.lineTo(-0.35, -0.3);
  s.bezierCurveTo(-0.5, -0.35, -0.6, -0.6, -0.78, -0.6);
  s.bezierCurveTo(-0.95, -0.6, -1.15, -0.45, -1.15, -0.1);
  s.bezierCurveTo(-1.15, 0.2, -1.0, 0.45, -0.6, 0.45);
  return s;
}
B.gamepad = (p) => {
  const g = grp();
  const c = grp(g, 0, 0.95, 0); c.rotation.x = 0.35;
  const body = p.c === 'dark' ? mat(0x2a1a10, { r: 0.35 }) : p.c === 'cream' ? mat(0xfff3dc, { r: 0.35 }) : mat(0xe8a33d, { r: 0.3, m: 0.2 });
  const acc = p.c === 'amber' || !p.c ? mat(0x24150c, { r: 0.4 }) : mat(0xe8a33d, { r: 0.3, m: 0.3 });
  add(c, extrude(controllerShape(), 0.3, 0.1), body);
  add(c, box(0.32, 0.1, 0.06), acc, -0.65, -0.02, 0.26); add(c, box(0.1, 0.32, 0.06), acc, -0.65, -0.02, 0.26);
  [[0.62, 0.12], [0.62, -0.16], [0.48, -0.02], [0.76, -0.02]].forEach(([x, y]) => add(c, sph(0.065, 14, 10), acc, x, y, 0.25));
  // tai mèo
  add(c, cone(0.16, 0.3, 4), body, -0.55, 0.6, 0, 0, Math.PI / 4, 0.15);
  add(c, cone(0.16, 0.3, 4), body, 0.55, 0.6, 0, 0, Math.PI / 4, -0.15);
  const t = textTex('t90', { color: p.c === 'cream' ? '#c47f1e' : '#fff3dc' });
  add(c, new THREE.PlaneGeometry(0.8, 0.4), new THREE.MeshBasicMaterial({ map: t, transparent: true }), 0, 0.12, 0.256);
  return g;
};

B.cat = (p) => {
  const g = grp();
  const fur = mat(p.c ?? 0xe8a33d, { r: 0.7 }), cream = mat(0xfff3dc, { r: 0.8 });
  add(g, sph(0.55), fur, 0, 0.55, 0, 0, 0, 0, [1, 1, 0.85]);
  add(g, sph(0.3), cream, 0, 0.5, 0.3, 0, 0, 0, [1, 1.2, 0.6]);
  add(g, sph(0.45), fur, 0, 1.3, 0.05, 0, 0, 0, [1.1, 0.95, 0.95]);
  add(g, cone(0.17, 0.32, 4), fur, -0.3, 1.7, 0, 0, Math.PI / 4, 0.25);
  add(g, cone(0.17, 0.32, 4), fur, 0.3, 1.7, 0, 0, Math.PI / 4, -0.25);
  const dark = mat(0x24150c, { r: 0.3 });
  add(g, sph(0.06, 12, 8), dark, -0.16, 1.36, 0.45, 0, 0, 0, [1, 1.3, 1]);
  add(g, sph(0.06, 12, 8), dark, 0.16, 1.36, 0.45, 0, 0, 0, [1, 1.3, 1]);
  add(g, cone(0.04, 0.05, 3), mat(0xff8aa0), 0, 1.25, 0.48, Math.PI, 0, 0);
  for (const s of [-1, 1]) for (const k of [0, 1]) add(g, box(0.3, 0.012, 0.012), dark, s * 0.4, 1.22 + k * 0.06, 0.38, 0, 0, s * (k ? -0.1 : 0.1));
  add(g, tube([V3(-0.4, 0.2, -0.3), V3(-0.8, 0.3, -0.2), V3(-0.9, 0.7, 0), V3(-0.7, 0.9, 0.1)], 0.07), fur);
  add(g, sph(0.13), cream, -0.25, 0.08, 0.35); add(g, sph(0.13), cream, 0.25, 0.08, 0.35);
  if (p.hat) { const h = B.santaHat({}); h.scale.setScalar(0.5); h.position.set(0, 1.62, 0.02); h.rotation.z = -0.15; g.add(h); }
  else { const gp = B.gamepad({}); gp.scale.setScalar(0.32); gp.position.set(0, 0.25, 0.45); g.add(gp); }
  return g;
};

B.penguin = (p) => {
  const g = grp();
  const blk = mat(0x1d2433, { r: 0.4 }), wht = mat(0xffffff, { r: 0.6 }), org = mat(0xff9a1f, { r: 0.4 });
  add(g, sph(0.55), blk, 0, 0.7, 0, 0, 0, 0, [1, 1.3, 0.95]);
  add(g, sph(0.45), wht, 0, 0.65, 0.18, 0, 0, 0, [1, 1.3, 0.8]);
  add(g, sph(0.38), blk, 0, 1.5, 0);
  add(g, sph(0.28), wht, 0, 1.45, 0.16, 0, 0, 0, [1.1, 0.9, 0.8]);
  eyes(g, 1.55, 0.35, 0.11, 0.045);
  add(g, cone(0.07, 0.18, 12), org, 0, 1.45, 0.42, Math.PI / 2, 0, 0);
  add(g, sph(0.15), org, -0.18, 0.05, 0.2, 0, 0, 0, [1, 0.4, 1.5]); add(g, sph(0.15), org, 0.18, 0.05, 0.2, 0, 0, 0, [1, 0.4, 1.5]);
  add(g, sph(0.2), blk, -0.55, 0.8, 0, 0, 0, 0.35, [0.35, 1.2, 0.8]); add(g, sph(0.2), blk, 0.55, 0.8, 0, 0, 0, -0.35, [0.35, 1.2, 0.8]);
  if (p.hat) {
    const h = B.santaHat({ c: 0x1e8a45 }); h.scale.setScalar(0.5); h.position.set(0, 1.72, 0); g.add(h);
    add(g, tor(0.33, 0.08), mat(0xd61f2c, { r: 0.8 }), 0, 1.2, 0, Math.PI / 2, 0, 0);
  } else bow(g, 0xd61f2c, 0, 1.15, 0.38, 0.55);
  return g;
};

B.trophy = () => {
  const g = grp();
  const m = gold();
  add(g, box(0.9, 0.2, 0.9), mat(0x24150c, { r: 0.4 }), 0, 0.1, 0);
  add(g, box(0.7, 0.18, 0.7), mat(0x24150c, { r: 0.4 }), 0, 0.29, 0);
  add(g, lathe([[0, 0], [0.12, 0], [0.1, 0.25], [0.08, 0.45], [0.2, 0.55], [0.45, 0.75], [0.58, 1.1], [0.62, 1.3], [0.58, 1.32], [0.5, 1.15], [0.0, 1.1]]), m, 0, 0.38, 0);
  add(g, tor(0.22, 0.05, Math.PI * 1.2), m, -0.6, 1.35, 0, 0, 0, Math.PI * 0.4);
  add(g, tor(0.22, 0.05, Math.PI * 1.2), m, 0.6, 1.35, 0, 0, Math.PI, Math.PI * 0.4);
  const t = textTex('2027', { color: '#f3c252', font: '700 120px "T90R", sans-serif' });
  add(g, new THREE.PlaneGeometry(0.6, 0.3), new THREE.MeshBasicMaterial({ map: t, transparent: true }), 0, 0.29, 0.352);
  add(g, extrude(starShape(5, 0.15, 0.07), 0.04, 0.02), m, 0, 1.15, 0.45);
  return g;
};

B.crown = (p) => {
  const g = grp();
  const m = p.m === 'silver' ? silver() : gold();
  add(g, cyl(0.7, 0.65, 0.35, 48, true), new THREE.MeshStandardMaterial({ color: m.color, metalness: 1, roughness: 0.22, side: THREE.DoubleSide }), 0, 0.4, 0);
  add(g, tor(0.67, 0.05, TAU, 10, 48), m, 0, 0.24, 0, Math.PI / 2, 0, 0);
  const gems = [0xd61f2c, 0x1e8a45, 0x2a6fdb];
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * TAU;
    add(g, cone(0.15, 0.45, 4), m, Math.cos(a) * 0.68, 0.8, Math.sin(a) * 0.68, 0, -a, 0);
    add(g, sph(0.06, 12, 8), m, Math.cos(a) * 0.68, 1.06, Math.sin(a) * 0.68);
    add(g, sph(0.07, 12, 8), mat(gems[i % 3], { m: 0.3, r: 0.1 }), Math.cos(a) * 0.71, 0.4, Math.sin(a) * 0.71);
  }
  add(g, sph(0.62, 32, 16, 0, TAU, 0, Math.PI / 2), mat(0x9c1020, { r: 0.9 }), 0, 0.42, 0, 0, 0, 0, [1, 0.6, 1]);
  return g;
};

B.diamond = (p) => {
  const g = grp();
  const m = new THREE.MeshStandardMaterial({ color: p.c, metalness: 0.35, roughness: 0.04, flatShading: true, emissive: p.c, emissiveIntensity: 0.15 });
  add(g, lathe([[0, 0], [0.9, 1.0], [0.75, 1.3], [0.0, 1.38]], 10), m, 0, 0.15, 0);
  add(g, cyl(1.0, 0.85, 0.05, 40), gold(), 0, 0.05, 0);
  return g;
};

B.lollipop = (p) => {
  const g = grp();
  const t = canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = css(p.a); c.fillRect(0, 0, w, h); c.strokeStyle = css(p.b); c.lineWidth = 16;
    c.beginPath(); for (let a = 0; a < 6 * TAU; a += 0.05) { const r = a / (6 * TAU) * 125; c.lineTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); } c.stroke();
  });
  add(g, cyl(0.04, 0.04, 1.1), mat(0xffffff, { r: 0.6 }), 0, 0.55, 0);
  const d = add(g, cyl(0.6, 0.6, 0.2, 48), [mat(p.a, { r: 0.2 }), mat(0xffffff, { map: t, r: 0.15 }), mat(0xffffff, { map: t, r: 0.15 })], 0, 1.6, 0, Math.PI / 2, 0, 0);
  bow(g, 0xd61f2c, 0, 1.0, 0.05, 0.6);
  return g;
};

B.cupcake = (p) => {
  const g = grp();
  add(g, cyl(0.55, 0.42, 0.55, 16, false), mat(p.liner ?? 0xff7eb6, { r: 0.5, flat: true }), 0, 0.28, 0);
  [[0.58, 0.62], [0.46, 0.8], [0.32, 0.97], [0.18, 1.1]].forEach(([r, y]) => add(g, tor(r, 0.14, TAU, 12, 36), mat(p.cream ?? 0xfff8ee, { r: 0.7 }), 0, y, 0, Math.PI / 2, 0, 0));
  add(g, sph(0.13), mat(0xd61f2c, { r: 0.15 }), 0, 1.3, 0);
  add(g, cyl(0.01, 0.01, 0.2), mat(0x3b6e22), 0.05, 1.47, 0, 0, 0, -0.3);
  const cs = [0xd61f2c, 0x1e8a45, 0xf3c252];
  for (let i = 0; i < 12; i++) { const a = i * 2.1; add(g, cap(0.02, 0.06, 6), mat(cs[i % 3]), Math.cos(a) * 0.45, 0.72 + (i % 3) * 0.1, Math.sin(a) * 0.45, i, i, 0); }
  return g;
};

B.balloon = (p) => {
  const g = grp();
  const m = mat(p.c, { r: 0.15, m: p.c === 0xf3c252 ? 0.7 : 0.1 });
  add(g, lathe([[0, 0], [0.12, 0.05], [0.45, 0.35], [0.6, 0.75], [0.55, 1.15], [0.3, 1.42], [0, 1.5]]), m, 0, 0.5, 0);
  add(g, cone(0.08, 0.1, 12), m, 0, 0.47, 0, Math.PI, 0, 0);
  add(g, tube([V3(0, 0.45, 0), V3(0.1, 0.3, 0), V3(-0.08, 0.15, 0), V3(0.05, 0, 0)], 0.01), mat(0xffffff));
  const t = textTex('2027', { color: p.c === 0xf3c252 ? '#24150c' : '#ffffff', font: '700 110px "T90R", sans-serif' });
  add(g, new THREE.PlaneGeometry(0.6, 0.3), new THREE.MeshBasicMaterial({ map: t, transparent: true }), 0, 1.25, 0.6, -0.1, 0, 0);
  return g;
};

B.moon = () => {
  const g = grp();
  const s = new THREE.Shape(); s.absarc(0, 0, 0.8, Math.PI * 0.3, Math.PI * 1.7, false);
  s.absarc(0.35, 0, 0.62, Math.PI * 1.55, Math.PI * 0.45, true);
  add(g, extrude(s, 0.3, 0.08), mat(0xffe08a, { e: 0xffc94a, ei: 0.35, r: 0.4 }), 0, 1, 0);
  add(g, cyl(0.008, 0.008, 0.5), mat(0xffffff), 0.45, 1.05, 0);
  add(g, extrude(starShape(5, 0.15, 0.07), 0.05, 0.02), glow(0xfff2b0, 0.9), 0.45, 0.75, 0);
  add(g, sph(0.08, 12, 8), glow(0xfff2b0, 0.9), -0.15, 1.65, 0.1);
  return g;
};

B.envelope = () => {
  const g = grp();
  const t = canvasTex(256, 384, (c, w, h) => {
    c.fillStyle = '#c8101e'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#f3c252'; c.beginPath(); c.arc(w / 2, h * 0.45, 70, 0, TAU); c.fill();
    c.fillStyle = '#c8101e'; c.font = '700 64px "T90R", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('Lộc', w / 2, h * 0.46);
    c.strokeStyle = '#f3c252'; c.lineWidth = 6; c.strokeRect(14, 14, w - 28, h - 28);
    c.fillStyle = '#f3c252'; c.font = '700 30px "T90R", sans-serif'; c.fillText('t90 · 2027', w / 2, h * 0.82);
  });
  const red = mat(0xc8101e, { r: 0.5 });
  add(g, box(0.9, 1.35, 0.06), [red, red, red, red, mat(0xffffff, { map: t, r: 0.5 }), red], 0, 0.85, 0, 0, 0, 0.08);
  add(g, box(0.8, 1.25, 0.04), red, 0.3, 0.8, -0.15, 0, 0, -0.15);
  return g;
};

B.coins = () => {
  const g = grp();
  const m = gold(0xf0c040);
  const t = textTex('t90', { color: '#a87414', bg: '#f0c040', w: 256, h: 256, font: '700 100px "T90R", sans-serif' });
  const face = mat(0xffffff, { map: t, m: 1, r: 0.25 });
  for (let i = 0; i < 7; i++) add(g, cyl(0.45, 0.45, 0.1, 36), [m, face, face], Math.sin(i * 1.7) * 0.04, 0.05 + i * 0.105, Math.cos(i * 1.3) * 0.04);
  for (let i = 0; i < 4; i++) add(g, cyl(0.45, 0.45, 0.1, 36), [m, face, face], 0.75, 0.05 + i * 0.105, 0.2);
  const c = add(g, cyl(0.45, 0.45, 0.1, 36), [m, face, face], -0.6, 0.48, 0.35, Math.PI / 2, 0, 0.4);
  return g;
};

B.pineCone = () => {
  const g = grp();
  const m = mat(0x7a4a26, { r: 0.85, flat: true });
  add(g, sph(0.4), m, 0, 0.8, 0, 0, 0, 0, [1, 1.6, 1]);
  for (let i = 0; i < 70; i++) {
    const t = i / 70, y = 0.2 + t * 1.25, r = Math.sin(t * Math.PI) * 0.45 + 0.05, a = i * 2.4;
    add(g, sph(0.12, 8, 6), m, Math.cos(a) * r, y, Math.sin(a) * r, 0, -a, 0.5, [1, 0.45, 0.8]);
  }
  add(g, sph(0.06, 10, 8), mat(0xffffff, { r: 0.9 }), 0.1, 1.55, 0.1);
  hollySprig(g, 0, 1.55, 0, 1.0);
  return g;
};

B.holly = () => {
  const g = grp();
  const lm = mat(0x1f7a3a, { r: 0.35 });
  for (let i = 0; i < 5; i++) add(g, extrude(hollyLeaf(1.0), 0.05, 0.02), lm, 0, 0.9, 0, 0, 0, i * TAU / 5 + 0.3);
  const bm = mat(0xd61f2c, { r: 0.2 });
  for (let i = 0; i < 5; i++) add(g, sph(0.13), bm, Math.cos(i * 1.26) * 0.15, 0.9 + Math.sin(i * 1.26) * 0.15, 0.12);
  return g;
};

B.mushroom = () => {
  const g = grp();
  add(g, cyl(0.25, 0.32, 0.8, 24), mat(0xfff5e6, { r: 0.8 }), 0, 0.4, 0);
  add(g, sph(0.7, 32, 16, 0, TAU, 0, Math.PI / 2), mat(0xd61f2c, { r: 0.35 }), 0, 0.75, 0, 0, 0, 0, [1, 0.75, 1]);
  add(g, cyl(0.7, 0.7, 0.04, 32), mat(0xfff0dc, { r: 0.8 }), 0, 0.76, 0);
  const wm = mat(0xffffff, { r: 0.7 });
  for (let i = 0; i < 9; i++) { const a = i * 2.4, el = 0.3 + (i % 3) * 0.35; add(g, sph(0.08, 12, 8), wm, Math.cos(a) * Math.cos(el) * 0.69, 0.75 + Math.sin(el) * 0.52, Math.sin(a) * Math.cos(el) * 0.69, 0, 0, 0, [1, 0.5, 1]); }
  add(g, sph(0.07, 10, 8), mat(0x24150c), -0.1, 0.5, 0.27); add(g, sph(0.07, 10, 8), mat(0x24150c), 0.1, 0.5, 0.27);
  return g;
};

B.note = () => {
  const g = grp();
  const m = gold();
  add(g, sph(0.22), m, -0.4, 0.3, 0, 0, 0, 0.4, [1.3, 0.9, 0.8]);
  add(g, sph(0.22), m, 0.4, 0.45, 0, 0, 0, 0.4, [1.3, 0.9, 0.8]);
  add(g, cyl(0.04, 0.04, 1.2), m, -0.14, 0.9, 0);
  add(g, cyl(0.04, 0.04, 1.2), m, 0.66, 1.05, 0);
  add(g, box(0.86, 0.14, 0.08), m, 0.26, 1.55, 0, 0, 0, 0.18);
  add(g, box(0.86, 0.14, 0.08), m, 0.26, 1.33, 0, 0, 0, 0.18);
  return g;
};

B.dice = () => {
  const g = grp();
  const pips = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, 1], [-1, 1], [1, -1]], 5: [[-1, -1], [1, 1], [-1, 1], [1, -1], [0, 0]], 6: [[-1, -1], [1, 1], [-1, 1], [1, -1], [-1, 0], [1, 0]] };
  const faceTex = (n, bg, fg) => canvasTex(128, 128, (c, w) => { c.fillStyle = bg; c.fillRect(0, 0, w, w); c.fillStyle = fg; pips[n].forEach(([x, y]) => { c.beginPath(); c.arc(64 + x * 32, 64 + y * 32, 12, 0, TAU); c.fill(); }); });
  const mk = (x, y, z, ry, bg, fg, s) => {
    const ms = [1, 6, 2, 5, 3, 4].map((n) => mat(0xffffff, { map: faceTex(n, bg, fg), r: 0.3 }));
    add(g, box(s, s, s), ms, x, y, z, 0.2, ry, 0.15);
  };
  mk(-0.35, 0.45, 0, 0.5, '#d61f2c', '#ffffff', 0.85);
  mk(0.5, 0.35, 0.3, -0.4, '#fff3dc', '#24150c', 0.65);
  return g;
};

B.clock = () => {
  const g = grp();
  const t = canvasTex(256, 256, (c, w) => {
    c.fillStyle = '#fff8ea'; c.fillRect(0, 0, w, w); c.fillStyle = '#24150c'; c.font = '700 26px "T90R", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    for (let i = 1; i <= 12; i++) { const a = i / 12 * TAU - Math.PI / 2; c.fillText(String(i), 128 + Math.cos(a) * 98, 128 + Math.sin(a) * 98); }
    c.strokeStyle = '#24150c'; c.lineCap = 'round';
    c.lineWidth = 9; c.beginPath(); c.moveTo(128, 128); c.lineTo(128 + Math.cos(-Math.PI / 2 - 0.05) * 60, 128 + Math.sin(-Math.PI / 2 - 0.05) * 60); c.stroke();
    c.lineWidth = 6; c.beginPath(); c.moveTo(128, 128); c.lineTo(128 + Math.cos(-Math.PI / 2 - 0.1) * 84, 128 + Math.sin(-Math.PI / 2 - 0.1) * 84); c.stroke();
    c.fillStyle = '#d61f2c'; c.beginPath(); c.arc(128, 128, 9, 0, TAU); c.fill();
  });
  const red = mat(0xd61f2c, { r: 0.3, m: 0.3 });
  add(g, cyl(0.62, 0.62, 0.35, 48), [red, mat(0xffffff, { map: t, r: 0.4 }), red], 0, 0.95, 0, Math.PI / 2, -Math.PI / 2, 0).rotation.set(Math.PI / 2, 0, 0);
  g.children[0].rotation.set(Math.PI / 2, Math.PI / 2, 0);
  add(g, sph(0.25, 24, 12, 0, TAU, 0, Math.PI / 2), gold(), -0.42, 1.48, 0, 0, 0, 0.5);
  add(g, sph(0.25, 24, 12, 0, TAU, 0, Math.PI / 2), gold(), 0.42, 1.48, 0, 0, 0, -0.5);
  add(g, cyl(0.05, 0.05, 0.4), gold(), -0.38, 0.28, 0, 0, 0, -0.5);
  add(g, cyl(0.05, 0.05, 0.4), gold(), 0.38, 0.28, 0, 0, 0, 0.5);
  return g;
};

B.firework = () => {
  const g = grp();
  const c = grp(g, 0, 1, 0);
  const cs = [0xff4d6d, 0xffd34d, 0x4dd8ff, 0x7dff8a, 0xff9a3d, 0xd88bff];
  add(c, sph(0.14), basicGlow(0xffffff));
  for (let i = 0; i < 40; i++) {
    const y = 1 - (i + 0.5) / 40 * 2, r = Math.sqrt(1 - y * y), a = i * 2.39996;
    const dir = V3(Math.cos(a) * r, y, Math.sin(a) * r);
    const len = 0.75 + (i % 3) * 0.08;
    const s = add(c, cyl(0.012, 0.025, len, 6), glow(cs[i % 6], 1.4), dir.x * len / 2, dir.y * len / 2, dir.z * len / 2);
    s.quaternion.setFromUnitVectors(V3(0, 1, 0), dir);
    add(c, sph(0.05, 10, 8), basicGlow(cs[i % 6]), dir.x * len, dir.y * len, dir.z * len);
  }
  return g;
};

B.apple = () => {
  const g = grp();
  add(g, lathe([[0, 0.08], [0.3, 0], [0.62, 0.25], [0.72, 0.6], [0.62, 1.0], [0.35, 1.12], [0.1, 1.02], [0, 0.95]]), mat(0xc8101e, { r: 0.18, m: 0.1 }), 0, 0.1, 0);
  add(g, cyl(0.03, 0.04, 0.3), mat(0x5a3a1f), 0.02, 1.2, 0, 0, 0, -0.2);
  add(g, extrude(hollyLeaf(0.4), 0.02, 0.01), mat(0x3b9a3a, { r: 0.4 }), 0.05, 1.25, 0, 0, 0, 0.5);
  const t = textTex('Bình An', { color: '#f3c252', font: '700 100px "T90R", sans-serif' });
  add(g, new THREE.PlaneGeometry(0.75, 0.38), new THREE.MeshBasicMaterial({ map: t, transparent: true }), 0, 0.65, 0.73);
  bow(g, 0xf3c252, 0, 1.05, 0.5, 0.5);
  return g;
};

B.yuleLog = () => {
  const g = grp();
  const bark = mat(0x5a2e17, { r: 0.85, flat: true });
  const swirl = canvasTex(256, 256, (c, w) => { c.fillStyle = '#7a4424'; c.fillRect(0, 0, w, w); c.strokeStyle = '#f3e2c8'; c.lineWidth = 9; c.beginPath(); for (let a = 0; a < 4 * TAU; a += 0.05) { const r = a / (4 * TAU) * 120; c.lineTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); } c.stroke(); });
  const end = mat(0xffffff, { map: swirl, r: 0.7 });
  add(g, cyl(0.45, 0.45, 1.8, 14), [bark, end, end], 0, 0.45, 0, 0, 0, Math.PI / 2);
  add(g, cyl(0.25, 0.25, 0.35, 12), [bark, end, end], 0.3, 0.95, 0.1);
  const snow = mat(0xffffff, { r: 0.9 });
  for (let i = 0; i < 12; i++) add(g, sph(0.08, 8, 6), snow, -0.8 + i * 0.15, 0.88, (i % 3 - 1) * 0.1, 0, 0, 0, [1.5, 0.4, 1.5]);
  hollySprig(g, -0.4, 0.95, 0.15, 0.9);
  const m = B.mushroom(); m.scale.setScalar(0.25); m.position.set(0.65, 0.85, 0.2); g.add(m);
  return g;
};

B.pudding = () => {
  const g = grp();
  add(g, sph(0.75, 36, 24), mat(0x4a2414, { r: 0.75 }), 0, 0.75, 0, 0, 0, 0, [1, 0.95, 1]);
  add(g, sph(0.77, 36, 16, 0, TAU, 0, Math.PI * 0.32), mat(0xfff8ee, { r: 0.5 }), 0, 0.75, 0);
  const ic = mat(0xfff8ee, { r: 0.5 });
  for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; add(g, cap(0.07, 0.12 + (i % 3) * 0.08, 8), ic, Math.cos(a) * 0.66, 1.08 - (i % 3) * 0.04, Math.sin(a) * 0.66); }
  const rm = mat(0x2a120a, { r: 0.6 });
  for (let i = 0; i < 18; i++) { const a = i * 2.4, el = -0.6 + (i % 5) * 0.2; add(g, sph(0.04, 8, 6), rm, Math.cos(a) * Math.cos(el) * 0.75, 0.75 + Math.sin(el) * 0.72, Math.sin(a) * Math.cos(el) * 0.75); }
  add(g, cyl(0.9, 0.85, 0.06, 40), mat(0xffffff, { r: 0.2 }), 0, 0.03, 0);
  hollySprig(g, 0, 1.5, 0, 1.0);
  return g;
};

B.rubik = () => {
  const g = grp();
  const c = grp(g, 0, 0.9, 0); c.rotation.set(0.5, 0.7, 0);
  const cols = [0xd61f2c, 0xff8a1f, 0xffffff, 0xf3d22c, 0x1e8a45, 0x2a6fdb];
  const blk = mat(0x111111, { r: 0.4 });
  const cm = cols.map((x) => mat(x, { r: 0.25 }));
  const s = 0.36;
  for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
    const ms = [x === 1 ? cm[0] : blk, x === -1 ? cm[1] : blk, y === 1 ? cm[2] : blk, y === -1 ? cm[3] : blk, z === 1 ? cm[4] : blk, z === -1 ? cm[5] : blk];
    add(c, box(s * 0.94, s * 0.94, s * 0.94), ms, x * s, y * s, z * s);
  }
  return g;
};

B.plane = (p) => {
  const g = grp();
  const geo = new THREE.BufferGeometry();
  const v = [0, 0, 1.2, -0.9, 0, -0.6, 0, 0, -0.4, 0, 0, 1.2, 0, 0, -0.4, 0.9, 0, -0.6, 0, 0, 1.2, 0, 0, -0.4, 0, -0.3, -0.5];
  geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); geo.computeVertexNormals();
  const m = mat(p.c ?? 0xffffff, { r: 0.7, side: THREE.DoubleSide, flat: true });
  add(g, geo, m, 0, 1, 0, 0.75, 0.5, -0.25);
  const t = add(g, tube([V3(-0.4, 0.4, -0.8), V3(0, 0.6, -0.5), V3(0.2, 0.5, -0.1), V3(-0.1, 0.8, 0.0)], 0.02), mat(0xf3c252, { e: 0xf3c252, ei: 0.4 }));
  return g;
};

B.angel = () => {
  const g = grp();
  add(g, cone(0.55, 1.2, 32), mat(0xfff8ee, { r: 0.5 }), 0, 0.6, 0);
  add(g, tor(0.5, 0.04, TAU, 8, 40), gold(), 0, 0.08, 0, Math.PI / 2, 0, 0);
  add(g, sph(0.25), mat(0xffd8b8, { r: 0.7 }), 0, 1.38, 0);
  add(g, sph(0.27, 24, 12, 0, TAU, 0, Math.PI / 2), mat(0xf3c252, { r: 0.6 }), 0, 1.42, -0.02);
  eyes(g, 1.38, 0.23, 0.08, 0.03);
  add(g, tor(0.22, 0.03, TAU, 10, 40), basicGlow(0xffe08a), 0, 1.78, 0, Math.PI / 2 - 0.2, 0, 0);
  const wing = new THREE.Shape(); wing.moveTo(0, 0); wing.bezierCurveTo(0.3, 0.5, 0.8, 0.6, 0.85, 0.3); wing.bezierCurveTo(0.7, 0.2, 0.75, 0.0, 0.55, -0.05); wing.bezierCurveTo(0.45, -0.25, 0.2, -0.2, 0, 0);
  const wm = mat(0xffffff, { r: 0.4, e: 0xffffff, ei: 0.15 });
  add(g, extrude(wing, 0.04, 0.02), wm, 0.05, 0.95, -0.25, 0, -0.4, 0);
  const w2 = add(g, extrude(wing, 0.04, 0.02), wm, -0.05, 0.95, -0.25, 0, 0.4, 0); w2.scale.x = -1;
  add(g, extrude(starShape(5, 0.1, 0.045), 0.03, 0.01), gold(), 0, 0.85, 0.32);
  return g;
};

B.robot = () => {
  const g = grp();
  const body = mat(0xcfd6df, { m: 0.8, r: 0.3 }), red = mat(0xd61f2c, { r: 0.3 });
  add(g, box(0.8, 0.8, 0.55), body, 0, 0.75, 0);
  add(g, box(0.62, 0.5, 0.5), body, 0, 1.45, 0);
  add(g, box(0.45, 0.14, 0.02), glow(0x4dd8ff, 1.5), 0, 1.48, 0.26);
  add(g, cyl(0.02, 0.02, 0.3), body, 0, 1.85, 0); add(g, sph(0.06, 12, 8), glow(0xff3b3b, 1.6), 0, 2.02, 0);
  add(g, cyl(0.07, 0.07, 0.6), body, -0.5, 0.75, 0, 0, 0, 0.3); add(g, cyl(0.07, 0.07, 0.6), body, 0.5, 0.75, 0, 0, 0, -0.3);
  add(g, box(0.22, 0.35, 0.3), red, -0.2, 0.18, 0); add(g, box(0.22, 0.35, 0.3), red, 0.2, 0.18, 0);
  add(g, cyl(0.12, 0.12, 0.04, 20), red, 0, 0.85, 0.28, Math.PI / 2, 0, 0);
  const h = B.santaHat({}); h.scale.setScalar(0.4); h.position.set(0, 1.68, 0); g.add(h);
  return g;
};

B.car = () => {
  const g = grp();
  const red = mat(0xd61f2c, { r: 0.25, m: 0.4 });
  add(g, extrude(roundRect(1.6, 0.45, 0.15), 0.8, 0.05), red, 0, 0.45, 0);
  add(g, extrude(roundRect(0.9, 0.45, 0.15), 0.72, 0.04), red, -0.1, 0.85, 0);
  add(g, box(0.78, 0.32, 0.76), mat(0x9fd8ff, { r: 0.05, m: 0.3 }), -0.1, 0.87, 0);
  const tm = mat(0x1a1a1a, { r: 0.7 }), hm = silver();
  [[-0.5, 0.42], [0.5, 0.42], [-0.5, -0.42], [0.5, -0.42]].forEach(([x, z]) => { add(g, cyl(0.2, 0.2, 0.14, 24), tm, x, 0.22, z, Math.PI / 2, 0, 0); add(g, cyl(0.1, 0.1, 0.15, 16), hm, x, 0.22, z, Math.PI / 2, 0, 0); });
  add(g, sph(0.07, 12, 8), glow(0xfff2b0, 1.5), 0.82, 0.5, 0.25); add(g, sph(0.07, 12, 8), glow(0xfff2b0, 1.5), 0.82, 0.5, -0.25);
  const t = B.tree({}); t.scale.setScalar(0.38); t.position.set(-0.1, 1.08, 0); t.rotation.z = Math.PI / 2; t.rotation.y = Math.PI / 2; g.add(t);
  t.rotation.set(0, 0, Math.PI / 2); t.position.set(0.25, 1.15, 0);
  return g;
};

B.train = () => {
  const g = grp();
  const red = mat(0xd61f2c, { r: 0.3, m: 0.3 }), grn = mat(0x1e8a45, { r: 0.3, m: 0.3 }), blk = mat(0x1a1a1a, { r: 0.5 }), gm = gold();
  add(g, cyl(0.28, 0.28, 0.85, 28), red, 0.25, 0.6, 0, 0, 0, Math.PI / 2);
  add(g, box(0.5, 0.75, 0.6), grn, -0.35, 0.72, 0);
  add(g, box(0.62, 0.08, 0.7), red, -0.35, 1.12, 0);
  add(g, cyl(0.09, 0.13, 0.3, 16), blk, 0.45, 1.0, 0);
  add(g, box(1.3, 0.12, 0.62), blk, 0, 0.3, 0);
  add(g, cone(0.25, 0.25, 4), gm, 0.75, 0.32, 0, 0, Math.PI / 4, -Math.PI / 2);
  [[-0.4, 0.33], [0, 0.33], [0.4, 0.33], [-0.4, -0.33], [0, -0.33], [0.4, -0.33]].forEach(([x, z]) => add(g, cyl(0.15, 0.15, 0.06, 20), gm, x, 0.2, z, Math.PI / 2, 0, 0));
  add(g, sph(0.08, 12, 8), glow(0xfff2b0, 1.5), 0.7, 0.62, 0);
  add(g, box(0.25, 0.25, 0.02), glow(0xffc95a, 1.2), -0.35, 0.82, 0.31);
  const s = grp(g, 0.45, 1.3, 0);
  [0, 0.15, 0.32].forEach((y, i) => add(s, sph(0.1 + i * 0.03, 12, 8), mat(0xffffff, { r: 1, op: 0.85 }), -i * 0.08, y, 0));
  return g;
};

B.drum = () => {
  const g = grp();
  const t = zigTex(0xd61f2c, 0xf3c252, 4);
  add(g, cyl(0.6, 0.6, 0.8, 40, true), mat(0xffffff, { map: t, r: 0.4, side: THREE.DoubleSide }), 0, 0.55, 0);
  add(g, cyl(0.6, 0.6, 0.02, 40), mat(0xfff8ee, { r: 0.7 }), 0, 0.95, 0);
  add(g, tor(0.6, 0.05, TAU, 10, 48), gold(), 0, 0.95, 0, Math.PI / 2, 0, 0);
  add(g, tor(0.6, 0.05, TAU, 10, 48), gold(), 0, 0.15, 0, Math.PI / 2, 0, 0);
  const sm = mat(0xc89b6a, { r: 0.6 });
  [[-0.2, 0.5], [0.2, -0.5]].forEach(([x, rz]) => { const s = grp(g, x, 1.2, 0.1); s.rotation.set(0.3, 0, rz); add(s, cyl(0.03, 0.03, 0.9), sm); add(s, sph(0.06, 10, 8), mat(0xffffff), 0, 0.45, 0); });
  return g;
};

B.matryoshka = () => {
  const g = grp();
  const t = canvasTex(512, 256, (c, w, h) => {
    c.fillStyle = '#d61f2c'; c.fillRect(0, 0, w, h);
    const cx = w * 0.5; // mặt trước (lathe bắt đầu từ trục +z, xem offset bên dưới)
    c.fillStyle = '#ffe2c8'; c.beginPath(); c.ellipse(cx, h * 0.24, 46, 40, 0, 0, TAU); c.fill();
    c.fillStyle = '#24150c'; c.beginPath(); c.arc(cx - 16, h * 0.22, 6, 0, TAU); c.arc(cx + 16, h * 0.22, 6, 0, TAU); c.fill();
    c.fillStyle = '#ff7a8a'; c.beginPath(); c.arc(cx - 26, h * 0.3, 8, 0, TAU); c.arc(cx + 26, h * 0.3, 8, 0, TAU); c.fill();
    c.fillStyle = '#c8101e'; c.beginPath(); c.arc(cx, h * 0.31, 6, 0, TAU); c.fill();
    c.fillStyle = '#fff8ee'; c.beginPath(); c.ellipse(cx, h * 0.7, 60, 55, 0, 0, TAU); c.fill();
    c.fillStyle = '#f3c252'; for (let i = 0; i < 5; i++) { c.beginPath(); c.arc(cx + Math.cos(i * 1.256) * 28, h * 0.7 + Math.sin(i * 1.256) * 28, 13, 0, TAU); c.fill(); }
    c.fillStyle = '#1e8a45'; c.beginPath(); c.arc(cx, h * 0.7, 12, 0, TAU); c.fill();
  });
  t.offset.x = 0.5;
  const prof = [[0, 0], [0.5, 0], [0.58, 0.3], [0.52, 0.7], [0.36, 0.95], [0.42, 1.2], [0.4, 1.45], [0.25, 1.62], [0, 1.66]];
  add(g, lathe(prof, 48), mat(0xffffff, { map: t, r: 0.3 }));
  add(g, lathe(prof, 32), mat(0xffffff, { map: t, r: 0.3 }), 0.75, 0, 0.1, 0, -0.3, 0, 0.5);
  return g;
};

B.lights = () => {
  const g = grp();
  const pts = [];
  for (let i = 0; i <= 40; i++) { const a = i / 40 * TAU * 1.5; pts.push(V3(Math.cos(a) * 0.75, 0.25 + i / 40 * 1.5, Math.sin(a) * 0.75)); }
  add(g, tube(pts, 0.018, 160), mat(0x174d2a, { r: 0.6 }));
  const curve = new THREE.CatmullRomCurve3(pts);
  const cs = [0xff3b3b, 0xffd34d, 0x4dd8ff, 0x7dff8a, 0xff7eb6];
  for (let i = 0; i < 18; i++) {
    const p = curve.getPoint((i + 0.5) / 18);
    add(g, cap(0.05, 0.08, 10), glow(cs[i % 5], 2.2), p.x, p.y - 0.08, p.z);
    add(g, cyl(0.04, 0.04, 0.05, 10), mat(0x174d2a), p.x, p.y - 0.01, p.z);
  }
  add(g, extrude(starShape(5, 0.18, 0.08), 0.05, 0.02), glow(0xffd34d, 1), 0, 1.95, 0);
  return g;
};

B.beanie = (p) => {
  const g = grp();
  const t = stripeTex(p.c, 0xffffff, 4, false, 1, 1);
  add(g, sph(0.65, 36, 18, 0, TAU, 0, Math.PI / 2), mat(0xffffff, { map: t, r: 0.95 }), 0, 0.35, 0, 0, 0, 0, [1, 1.1, 1]);
  add(g, cyl(0.68, 0.68, 0.38, 40), mat(p.c, { r: 0.95, map: canvasTex(256, 64, (c, w, h) => { c.fillStyle = css(p.c); c.fillRect(0, 0, w, h); c.fillStyle = 'rgba(0,0,0,.18)'; for (let i = 0; i < 32; i++) c.fillRect(i * 8, 0, 3, h); }, 4, 1) }), 0, 0.2, 0);
  const pm = mat(0xffffff, { r: 1 });
  add(g, sph(0.25, 16, 12), pm, 0, 1.12, 0);
  for (let i = 0; i < 10; i++) add(g, sph(0.1, 8, 6), pm, Math.cos(i * 2.4) * 0.17, 1.12 + Math.sin(i * 1.3) * 0.17, Math.sin(i * 2.4) * 0.17);
  return g;
};

B.poinsettia = () => {
  const g = grp();
  add(g, cyl(0.45, 0.35, 0.5, 32), gold(0xd9a63c), 0, 0.25, 0);
  add(g, cyl(0.42, 0.42, 0.04, 32), mat(0x3b2414), 0, 0.48, 0);
  const petal = new THREE.Shape(); petal.moveTo(0, 0); petal.quadraticCurveTo(0.22, 0.35, 0, 0.75); petal.quadraticCurveTo(-0.22, 0.35, 0, 0);
  const red = mat(0xd0162b, { r: 0.55 }), grn = mat(0x1f7a3a, { r: 0.55 });
  const top = grp(g, 0, 0.62, 0);
  for (let i = 0; i < 6; i++) { const l = add(top, extrude(petal, 0.02, 0.01), grn, 0, -0.05, 0, 0, 0, 0); l.rotation.set(-Math.PI / 2 + 0.25, 0, 0); const h = grp(top); h.rotation.y = i * TAU / 6 + 0.3; h.add(l); l.scale.setScalar(1.25); }
  for (let i = 0; i < 7; i++) { const l = new THREE.Mesh(extrude(petal, 0.02, 0.01), red); l.rotation.set(-Math.PI / 2 + 0.5, 0, 0); const h = grp(top); h.rotation.y = i * TAU / 7; h.add(l); }
  for (let i = 0; i < 5; i++) { const l = new THREE.Mesh(extrude(petal, 0.02, 0.01), red); l.rotation.set(-Math.PI / 2 + 0.95, 0, 0); l.scale.setScalar(0.7); const h = grp(top, 0, 0.04, 0); h.rotation.y = i * TAU / 5 + 0.4; h.add(l); }
  for (let i = 0; i < 7; i++) add(top, sph(0.04, 10, 8), mat(0xf3d22c, { e: 0xf3c22c, ei: 0.3 }), Math.cos(i * 0.9) * 0.06 * (i ? 1 : 0), 0.1, Math.sin(i * 0.9) * 0.06 * (i ? 1 : 0));
  return g;
};

B.wrappedCandy = (p) => {
  const g = grp();
  const c = grp(g, 0, 0.8, 0); c.rotation.z = 0.35;
  const t = stripeTex(p.a, p.b, 6, true, 2, 1);
  add(c, sph(0.45, 32, 20), mat(0xffffff, { map: t, r: 0.15, m: 0.2 }), 0, 0, 0, 0, 0, 0, [1.3, 1, 1]);
  const wm = mat(p.a, { r: 0.2, m: 0.3, flat: true });
  add(c, cone(0.3, 0.45, 8), wm, -0.75, 0, 0, 0, 0, -Math.PI / 2);
  add(c, cone(0.3, 0.45, 8), wm, 0.75, 0, 0, 0, 0, Math.PI / 2);
  return g;
};

B.macaron = () => {
  const g = grp();
  const cs = [0xffb3c7, 0xb8e6c1, 0xfff0a8, 0xc9b8ff, 0xffc9a0, 0xa8dcff];
  const one = (x, y, z, c, ry) => {
    const m = grp(g, x, y, z); m.rotation.set(0, ry, 0);
    const sm = mat(c, { r: 0.6 });
    add(m, sph(0.25, 24, 12), sm, 0, 0.17, 0, 0, 0, 0, [1, 0.42, 1]);
    add(m, sph(0.25, 24, 12), sm, 0, 0.05, 0, 0, 0, 0, [1, 0.42, 1]);
    add(m, cyl(0.22, 0.22, 0.07, 24), mat(0xfff8ee, { r: 0.8 }), 0, 0.11, 0);
  };
  let k = 0;
  [[0, 3, 0.5], [0.26, 2, 0.28], [0.52, 1, 0]].forEach(([y, n, r]) => {
    for (let i = 0; i < n; i++) { const a = i / n * TAU; one(Math.cos(a) * r, y, Math.sin(a) * r, cs[k++ % 6], a); }
  });
  for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + 0.6; one(Math.cos(a) * 0.62, 0, Math.sin(a) * 0.62, cs[k++ % 6], a); }
  add(g, cyl(0.95, 0.9, 0.05, 40), silver(), 0, -0.03, 0);
  add(g, extrude(starShape(5, 0.12, 0.055), 0.04, 0.015), gold(), 0, 0.85, 0);
  return g;
};

/* ------------------------------------------------------------------ */
/* Danh sách 100 món quà + lời chúc                                    */
/* ------------------------------------------------------------------ */
const R = 0xd61f2c, GR = 0x1e8a45, GO = 0xf3c252, BL = 0x2a6fdb, W = 0xffffff, PK = 0xff7eb6, PU = 0x8a4fd8, TE = 0x16a3a3;

export const GIFTS = [
  { n: 'Cây thông đêm Noel', b: 'tree', p: {}, g: 'Chúc bạn một mùa Giáng sinh ấm áp, nhà lúc nào cũng sáng đèn và đầy tiếng cười.' },
  { n: 'Cây thông phủ tuyết', b: 'tree', p: { snow: true }, g: 'Mong tuyết trắng mang đi mọi muộn phiền, để lại cho bạn một trái tim thật nhẹ nhõm.' },
  { n: 'Cây thông vàng kim', b: 'tree', p: { gold: true, balls: [R, W, GR] }, g: 'Chúc năm mới làm ăn phát đạt, việc gì cũng sáng như cây thông vàng kim này.' },
  { n: 'Cây thông đèn nháy', b: 'tree', p: { lights: true, leaf: 0x16603a, balls: [0xff3b3b, 0xffd34d, 0x4dd8ff, 0x7dff8a] }, g: 'Chúc mỗi ngày của bạn đều lấp lánh như những ngọn đèn nhỏ trên cây thông.' },
  { n: 'Ngôi sao vàng', b: 'star', p: {}, g: 'Bạn là ngôi sao sáng nhất đêm nay. Giáng sinh rực rỡ nhé!' },
  { n: 'Ngôi sao bạc', b: 'star', p: { m: 'silver' }, g: 'Chúc ước mơ của bạn sáng như sao và gần hơn mỗi ngày.' },
  { n: 'Ngôi sao hồng ngọc', b: 'star', p: { m: 'ruby' }, g: 'Chúc bạn luôn quý giá và được yêu thương như viên hồng ngọc giữa mùa đông.' },
  { n: 'Quả châu sọc đỏ', b: 'ornament', p: { c: R, c2: GO }, g: 'Treo một quả châu, treo luôn một điều ước: mong bạn bình an cả năm.' },
  { n: 'Quả châu chấm bi', b: 'ornament', p: { c: GR, c2: W, pat: 'dots' }, g: 'Chúc niềm vui đến với bạn nhiều như những chấm bi trên quả châu này.' },
  { n: 'Quả châu bạc tuyết', b: 'ornament', p: { c: 0xdfe6ef, metal: 1, pat: 'plain', snowflake: true }, g: 'Chúc bạn một mùa đông dịu dàng, ngoài trời lạnh nhưng lòng luôn ấm.' },
  { n: 'Quả châu tím lấp lánh', b: 'ornament', p: { c: PU, c2: GO, pat: 'zig' }, g: 'Chúc năm mới của bạn nhiều màu sắc và đầy bất ngờ thú vị.' },
  { n: 'Quả châu xanh ngọc', b: 'ornament', p: { c: TE, c2: W }, g: 'Mong bạn luôn tươi mới, khoẻ mạnh và tràn đầy năng lượng.' },
  { n: 'Chuông vàng', b: 'bell', p: {}, g: 'Leng keng! Chuông reo báo tin vui: một năm thật nhiều may mắn đang tới với bạn.' },
  { n: 'Đôi chuông Giáng sinh', b: 'bell', p: { double: true }, g: 'Chúc bạn và người thương luôn có đôi, luôn cùng nhau vui mỗi mùa Noel.' },
  { n: 'Chuông bạc nơ xanh', b: 'bell', p: { m: 'silver', bow: GR }, g: 'Mong tiếng chuông đêm nay ngân lên mọi điều tốt lành cho gia đình bạn.' },
  { n: 'Người tuyết mũ chóp', b: 'snowman', p: { hat: 'top' }, g: 'Chúc bạn luôn tươi cười như người tuyết, kể cả những ngày lạnh nhất.' },
  { n: 'Người tuyết khăn xanh', b: 'snowman', p: { hatC: GR, scarf: GR }, g: 'Một chiếc khăn ấm gửi bạn: mong mùa đông này có thật nhiều cái ôm.' },
  { n: 'Người tuyết tí hon', b: 'snowman', p: { tiny: true, hatC: R, scarf: GO }, g: 'Nhỏ mà có võ! Chúc bạn từng bước nhỏ thành công thật lớn.' },
  { n: 'Gậy kẹo đỏ trắng', b: 'candyCane', p: {}, g: 'Chúc cuộc sống của bạn ngọt ngào như kẹo, vui vẻ như sọc đỏ trắng.' },
  { n: 'Gậy kẹo bạc hà', b: 'candyCane', p: { a: GR }, g: 'The mát như bạc hà: mong đầu óc bạn luôn thoải mái, công việc luôn trôi chảy.' },
  { n: 'Đôi gậy kẹo', b: 'candyCane', p: { pair: true }, g: 'Chúc bạn có thêm thật nhiều người bạn đồng hành ngọt ngào trong năm mới.' },
  { n: 'Bánh gừng anh chàng', b: 'gingerbread', p: {}, g: 'Chúc bạn có một mùa lễ thơm mùi bánh, ấm mùi quế và đầy ắp yêu thương.' },
  { n: 'Bánh gừng cô nàng', b: 'gingerbread', p: { girl: true }, g: 'Chúc bạn xinh hơn, vui hơn và được nhiều người quý mến hơn trong năm mới.' },
  { n: 'Tất Noel đỏ', b: 'stocking', p: { c: R }, g: 'Mở chiếc tất này ra nhé: bên trong là một năm đầy ắp niềm vui dành cho bạn.' },
  { n: 'Tất Noel sọc xanh', b: 'stocking', p: { c: GR, pat: true }, g: 'Ông già Noel đã ghé qua, để lại sức khoẻ, bình an và rất nhiều tiếng cười.' },
  { n: 'Mũ ông già Noel', b: 'santaHat', p: {}, g: 'Đội mũ lên nào! Hôm nay bạn chính là ông già Noel mang niềm vui cho mọi người.' },
  { n: 'Mũ Noel xanh lá', b: 'santaHat', p: { c: GR, star: true }, g: 'Chúc bạn luôn khác biệt theo cách đáng yêu nhất của riêng mình.' },
  { n: 'Tháp hộp quà', b: 'giftStack', p: { tower: true }, g: 'Quà chồng quà, vui chồng vui. Chúc năm mới của bạn nhân đôi mọi điều tốt đẹp.' },
  { n: 'Cặp hộp quà vàng', b: 'giftStack', p: {}, g: 'Món quà lớn nhất là có nhau. Giáng sinh an lành bên những người bạn thương.' },
  { n: 'Bông tuyết pha lê', b: 'snowflake', p: {}, g: 'Không bông tuyết nào giống nhau, cũng như bạn: độc nhất và đặc biệt.' },
  { n: 'Bông tuyết xanh băng', b: 'snowflake', p: { c: 0x9fd8ff }, g: 'Chúc bạn giữ được cái đầu lạnh và trái tim ấm trước mọi thử thách năm mới.' },
  { n: 'Đôi nến đỏ', b: 'candle', p: {}, g: 'Thắp một ngọn nến cho bình an, một ngọn cho hạnh phúc. Cả hai đều dành cho bạn.' },
  { n: 'Ba ngọn nến trắng', b: 'candle', p: { triple: true, c: 0xfff4e0 }, g: 'Chúc ánh sáng luôn dẫn đường cho bạn, kể cả trong những đêm dài nhất.' },
  { n: 'Vòng nguyệt quế', b: 'wreath', p: {}, g: 'Treo vòng nguyệt quế trước cửa, đón may mắn và bạn bè ghé nhà suốt mùa lễ.' },
  { n: 'Vòng nguyệt quế vàng', b: 'wreath', p: { gold: true }, g: 'Vòng nguyệt quế của người chiến thắng: chúc bạn về đích mọi mục tiêu năm 2027.' },
  { n: 'Gấu bông nơ đỏ', b: 'teddy', p: {}, g: 'Gửi bạn một cái ôm thật chặt. Giáng sinh này bạn không hề cô đơn đâu.' },
  { n: 'Gấu bắc cực', b: 'teddy', p: { c: 0xf5f1ea, c2: 0xffffff, bow: BL, hat: true }, g: 'Chúc bạn ấm áp từ trong tim, dù ngoài kia có lạnh đến đâu.' },
  { n: 'Ly ca cao kẹo dẻo', b: 'mug', p: { c: R }, g: 'Một ly ca cao nóng cho buổi tối thong thả. Chúc bạn có những phút giây thật chill.' },
  { n: 'Ly sữa kem tuyết', b: 'mug', p: { c: W, cream: true }, g: 'Chúc bạn ngọt ngào, béo ngậy niềm vui và không tăng cân sau mùa lễ!' },
  { n: 'Bánh quy sô cô la', b: 'cookie', p: {}, g: 'Chúc bạn giòn tan tiếng cười, đậm đà hạnh phúc như bánh quy mới ra lò.' },
  { n: 'Bánh quy ngôi sao', b: 'cookie', p: { star: true }, g: 'Chúc bạn được thưởng thật to vì đã cố gắng rất nhiều trong năm qua.' },
  { n: 'Đèn lồng đỏ', b: 'lantern', p: {}, g: 'Chúc ngọn đèn nhỏ này sưởi ấm góc nhà bạn và soi sáng mọi lối đi.' },
  { n: 'Đèn lồng vàng', b: 'lantern', p: { c: 'gold' }, g: 'Rạng rỡ như ánh đèn vàng: chúc năm mới của bạn thật thịnh vượng.' },
  { n: 'Xe trượt tuyết', b: 'sleigh', p: {}, g: 'Lên xe nào! Chúc bạn lướt qua năm mới thật nhanh, thật êm và thật xa.' },
  { n: 'Ngôi nhà tuyết', b: 'house', p: {}, g: 'Chúc nhà bạn luôn ấm cúng, cửa luôn mở đón người thân trở về.' },
  { n: 'Nhà bánh gừng', b: 'house', p: { ginger: true }, g: 'Chúc tổ ấm của bạn ngọt ngào như căn nhà bánh gừng phủ đầy kẹo.' },
  { n: 'Găng tay len đỏ', b: 'mitten', p: { c: R }, g: 'Nắm tay thật chặt những người bạn thương. Giáng sinh ấm áp nhé!' },
  { n: 'Găng tay len xanh', b: 'mitten', p: { c: GR }, g: 'Chúc đôi tay bạn làm nên thật nhiều điều tuyệt vời trong năm mới.' },
  { n: 'Tuần lộc mũi đỏ', b: 'reindeer', p: {}, g: 'Đừng ngại khác biệt, chính điều đó sẽ dẫn đường cho bạn tỏa sáng.' },
  { n: 'Trái tim đỏ', b: 'heart', p: { c: 0xe0142e }, g: 'Gửi bạn cả trái tim ấm áp. Chúc bạn yêu và được yêu thật nhiều.' },
  { n: 'Trái tim hồng nơ trắng', b: 'heart', p: { c: PK, bow: true }, g: 'Chúc bạn sớm gặp được người khiến tim mình rung rinh mùa Noel này.' },
  { n: 'Trái tim vàng', b: 'heart', p: { m: 'gold', arrow: true }, g: 'Bạn có một trái tim vàng. Chúc lòng tốt của bạn luôn được đáp lại xứng đáng.' },
  { n: 'Bánh donut hồng', b: 'donut', p: { c: 0xff8fb8 }, g: 'Cuộc sống tròn trịa như chiếc donut: chúc bạn đủ đầy và trọn vẹn.' },
  { n: 'Bánh donut sô cô la', b: 'donut', p: { c: 0x4a2414 }, g: 'Chúc bạn nạp đủ năng lượng ngọt ngào để chinh phục năm 2027.' },
  { n: 'Quả cầu tuyết cây thông', b: 'snowGlobe', p: {}, g: 'Lắc nhẹ quả cầu, để tuyết rơi và ước một điều. Mong điều ước của bạn thành sự thật.' },
  { n: 'Quả cầu tuyết người tuyết', b: 'snowGlobe', p: { inner: 'snowman' }, g: 'Chúc bạn giữ trọn những khoảnh khắc đẹp nhất của mùa lễ này.' },
  { n: 'Tay cầm game t90 hổ phách', b: 'gamepad', p: {}, g: 'Tap. Play. Done. Chúc năm mới của bạn nhẹ như một cú chạm và vui như một ván game.' },
  { n: 'Tay cầm game t90 kem sữa', b: 'gamepad', p: { c: 'cream' }, g: 'Chúc bạn qua màn mọi thử thách năm 2027 và mở khóa thật nhiều thành tựu mới.' },
  { n: 'Tay cầm game t90 nâu đêm', b: 'gamepad', p: { c: 'dark' }, g: 'Mạng đầy, máu đầy, năng lượng đầy. Chúc bạn chơi hết mình và thắng thật đẹp.' },
  { n: 'Mèo t90 chơi game', b: 'cat', p: {}, g: 'Mèo t90 chúc bạn một mùa lễ vừa chơi vừa nghỉ, nạp đầy pin cho năm mới.' },
  { n: 'Mèo t90 đội mũ Noel', b: 'cat', p: { hat: true }, g: 'Meo! Chúc bạn chín cái may mắn cho chín tháng đầu năm và thêm ba cái nữa cho đủ.' },
  { n: 'Chim cánh cụt nơ đỏ', b: 'penguin', p: {}, g: 'Chúc bạn lạch bạch mà chắc chắn, đi đâu cũng có bạn bè bên cạnh.' },
  { n: 'Chim cánh cụt mũ len', b: 'penguin', p: { hat: true }, g: 'Lạnh mấy cũng không sợ khi có nhau. Giáng sinh thật ấm nhé!' },
  { n: 'Cúp vàng 2027', b: 'trophy', p: {}, g: 'Chiếc cúp dành cho bạn, người đã kiên trì cả năm qua. Năm 2027 thắng tiếp nhé!' },
  { n: 'Vương miện vàng', b: 'crown', p: {}, g: 'Chúc bạn làm chủ cuộc chơi và là vua của chính mình trong năm mới.' },
  { n: 'Vương miện bạc', b: 'crown', p: { m: 'silver' }, g: 'Chúc bạn luôn tự tin, ngẩng cao đầu và tỏa sáng theo cách của mình.' },
  { n: 'Kim cương xanh', b: 'diamond', p: { c: 0x7fdcff }, g: 'Áp lực tạo nên kim cương. Chúc mọi cố gắng của bạn đều kết tinh thành quả ngọt.' },
  { n: 'Kim cương hồng', b: 'diamond', p: { c: 0xff9ec9 }, g: 'Chúc bạn luôn lấp lánh, rắn rỏi và quý giá theo cách riêng.' },
  { n: 'Kẹo mút xoắn đỏ', b: 'lollipop', p: { a: R, b: W }, g: 'Chúc ngày nào của bạn cũng có một chút ngọt ngào bất ngờ.' },
  { n: 'Kẹo mút cầu vồng', b: 'lollipop', p: { a: PU, b: 0xffd34d }, g: 'Xoay vòng niềm vui! Chúc bạn có một năm mới thật nhiều màu sắc.' },
  { n: 'Bánh cupcake kem dâu', b: 'cupcake', p: {}, g: 'Chúc bạn tiệc tùng vui vẻ, ăn ngon ngủ kỹ suốt mùa lễ hội.' },
  { n: 'Bánh cupcake bạc hà', b: 'cupcake', p: { liner: GR, cream: 0xd8f5e3 }, g: 'Chúc mọi điều tươi mới và thơm mát đến với bạn trong năm 2027.' },
  { n: 'Bóng bay đỏ 2027', b: 'balloon', p: { c: 0xe0142e }, g: 'Thả bay mọi lo âu của năm cũ. Chúc năm 2027 của bạn bay thật cao.' },
  { n: 'Bóng bay vàng 2027', b: 'balloon', p: { c: GO }, g: 'Chúc sự nghiệp của bạn bay cao, bay xa như quả bóng vàng này.' },
  { n: 'Vầng trăng và sao', b: 'moon', p: {}, g: 'Chúc bạn những giấc ngủ thật ngon và những giấc mơ thật đẹp đêm Giáng sinh.' },
  { n: 'Bao lì xì sớm', b: 'envelope', p: {}, g: 'Noel xong là Tết! Gửi trước bao lì xì: chúc bạn tiền vào như nước.' },
  { n: 'Chồng xu vàng t90', b: 'coins', p: {}, g: 'Chúc ví bạn luôn dày, tài khoản luôn tăng và tiêu tiền không phải nghĩ.' },
  { n: 'Quả thông tuyết', b: 'pineCone', p: {}, g: 'Chúc bạn kiên nhẫn như cây thông, qua mùa đông nào cũng vẫn xanh tươi.' },
  { n: 'Cành nhựa ruồi', b: 'holly', p: {}, g: 'Chúc bạn một mùa lễ đỏ thắm niềm vui và xanh mướt hy vọng.' },
  { n: 'Nấm đỏ chấm bi', b: 'mushroom', p: {}, g: 'Chúc niềm vui mọc lên khắp nơi quanh bạn như nấm sau mưa.' },
  { n: 'Nốt nhạc vàng', b: 'note', p: {}, g: 'Chúc cuộc sống của bạn luôn có nhạc: lúc sôi động, lúc êm đềm, lúc nào cũng hay.' },
  { n: 'Cặp xúc xắc may mắn', b: 'dice', p: {}, g: 'Gieo đâu trúng đó! Chúc bạn may mắn trong mọi quyết định năm mới.' },
  { n: 'Đồng hồ đếm ngược', b: 'clock', p: {}, g: 'Tích tắc, năm mới sắp tới rồi. Chúc bạn sẵn sàng cho những điều tuyệt vời nhất.' },
  { n: 'Pháo hoa năm mới', b: 'firework', p: {}, g: 'Bùm! Chúc năm 2027 của bạn bùng nổ niềm vui và thành công.' },
  { n: 'Táo bình an', b: 'apple', p: {}, g: 'Tặng bạn quả táo đêm Giáng sinh: chúc bạn bình an, khoẻ mạnh cả năm.' },
  { n: 'Bánh khúc cây', b: 'yuleLog', p: {}, g: 'Chúc gia đình bạn quây quần bên bàn tiệc, chia nhau miếng bánh và thật nhiều chuyện vui.' },
  { n: 'Bánh pudding Noel', b: 'pudding', p: {}, g: 'Chúc bạn có một bữa tối Giáng sinh thật no, thật ngon và thật đông vui.' },
  { n: 'Khối Rubik', b: 'rubik', p: {}, g: 'Rối mấy rồi cũng giải được. Chúc bạn xoay chuyển mọi khó khăn thật khéo.' },
  { n: 'Máy bay giấy', b: 'plane', p: {}, g: 'Gấp một chiếc máy bay chở ước mơ của bạn bay đến năm 2027.' },
  { n: 'Thiên thần nhỏ', b: 'angel', p: {}, g: 'Có một thiên thần luôn dõi theo bạn. Chúc bạn bình an trong mọi hành trình.' },
  { n: 'Robot đồ chơi', b: 'robot', p: {}, g: 'Chúc bạn làm việc hiệu quả như robot nhưng nghỉ ngơi thong thả như con người.' },
  { n: 'Xe chở cây thông', b: 'car', p: {}, g: 'Chở cây thông về nhà thôi! Chúc bạn một mùa lễ sum vầy, đường nào cũng thuận.' },
  { n: 'Tàu hoả Giáng sinh', b: 'train', p: {}, g: 'Tu tu! Chuyến tàu năm mới sắp chạy, chúc bạn có vé hạng nhất tới mọi ước mơ.' },
  { n: 'Trống đồ chơi', b: 'drum', p: {}, g: 'Gõ nhịp thật vang cho năm mới: chúc bạn luôn tràn đầy nhiệt huyết.' },
  { n: 'Búp bê gỗ lồng nhau', b: 'matryoshka', p: {}, g: 'Niềm vui lồng niềm vui. Chúc bạn mở ra thêm một điều hay mỗi ngày.' },
  { n: 'Dây đèn nhấp nháy', b: 'lights', p: {}, g: 'Chúc những người bạn yêu luôn kết nối với nhau như dây đèn nhỏ đêm Noel.' },
  { n: 'Mũ len quả bông', b: 'beanie', p: { c: R }, g: 'Giữ ấm cái đầu để nghĩ ra thật nhiều ý tưởng hay. Giáng sinh vui vẻ!' },
  { n: 'Hoa trạng nguyên', b: 'poinsettia', p: {}, g: 'Hoa trạng nguyên đỏ thắm chúc bạn đỗ đạt, thăng tiến và hanh thông.' },
  { n: 'Kẹo bọc giấy đỏ', b: 'wrappedCandy', p: { a: R, b: W }, g: 'Bóc kẹo ra là thấy vui. Chúc bạn có nhiều bất ngờ ngọt ngào năm mới.' },
  { n: 'Tháp bánh macaron', b: 'macaron', p: {}, g: 'Chúc năm mới của bạn nhiều tầng hạnh phúc, mỗi tầng một hương vị.' },
];

export function buildGift(i) {
  const d = GIFTS[i];
  const g = B[d.b](d.p || {});
  // chuẩn hoá: cao nhất 1 đơn vị, đáy ở y = 0, tâm ở giữa
  const bb = new THREE.Box3().setFromObject(g);
  const size = bb.getSize(new THREE.Vector3());
  const k = 1 / Math.max(size.x, size.y, size.z);
  const root = new THREE.Group();
  const c = bb.getCenter(new THREE.Vector3());
  g.position.sub(new THREE.Vector3(c.x, bb.min.y, c.z));
  const inner = new THREE.Group(); inner.add(g); inner.scale.setScalar(k);
  root.add(inner);
  root.userData.height = size.y * k;
  root.traverse((o) => { if (o.userData.flame) root.userData.flames = (root.userData.flames || []).concat(o); });
  return root;
}

export function disposeGift(root) {
  root.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    ms.forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); });
  });
}
