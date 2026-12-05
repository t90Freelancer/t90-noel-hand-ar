// Ông già Noel 3D (dựng bằng khối, không cần file mô hình) — đứng trong khung lời chúc, vẫy tay
import * as THREE from './lib/three.module.js';

export function buildSanta(clip) {
  const mats = [];
  const M = (color, o = {}) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0, ...o });
    if (clip) m.clippingPlanes = [clip];
    mats.push(m); return m;
  };
  const red = M(0xd8233a, { roughness: 0.55 }), redDk = M(0xa3162a, { roughness: 0.6 });
  const fur = M(0xfbfbf6, { roughness: 0.95 }), skin = M(0xffc8a6, { roughness: 0.55 });
  const nose = M(0xff9c8a, { roughness: 0.4 }), cheek = M(0xff8f95, { roughness: 0.7 });
  const black = M(0x161616, { roughness: 0.35 }), gold = M(0xf5c451, { roughness: 0.25, metalness: 0.85 });
  const mouth = M(0x7a1420, { roughness: 0.6 });

  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const add = (geo, mat, x, y, z, sx = 1, sy = 1, sz = 1, parent = body) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); parent.add(m); return m;
  };
  const S = (r, w = 28, h = 20) => new THREE.SphereGeometry(r, w, h);

  // thân áo đỏ + viền lông trắng giữa áo + thắt lưng
  add(S(0.44), red, 0, 0.22, 0, 1, 1.12, 0.82);
  add(new THREE.CylinderGeometry(0.07, 0.09, 0.7, 16), fur, 0, 0.3, 0.33, 1, 1, 0.6).rotation.x = -0.18;
  const belt = add(new THREE.TorusGeometry(0.41, 0.065, 12, 40), black, 0, 0.02, 0, 1, 1, 0.8); belt.rotation.x = Math.PI / 2;
  add(new THREE.BoxGeometry(0.17, 0.15, 0.05), gold, 0, 0.02, 0.35);
  add(new THREE.BoxGeometry(0.09, 0.07, 0.06), black, 0, 0.02, 0.36);
  [0.42, 0.56].forEach((y) => add(S(0.03, 12, 8), black, 0, y, 0.37));
  const collar = add(new THREE.TorusGeometry(0.25, 0.075, 12, 32), fur, 0, 0.64, 0, 1, 1, 0.85); collar.rotation.x = Math.PI / 2;

  // đầu
  const head = new THREE.Group(); head.position.set(0, 0.9, 0.02); body.add(head);
  add(S(0.27), skin, 0, 0, 0, 1, 1, 0.95, head);
  // râu: nhiều cục lông trắng
  add(S(0.25), fur, 0, -0.14, 0.09, 1.05, 1.05, 0.75, head);
  [[-0.17, -0.06], [0.17, -0.06], [-0.1, -0.27], [0.1, -0.27], [0, -0.33]].forEach(([x, y]) => add(S(0.12, 16, 12), fur, x, y, 0.12, 1, 1, 0.8, head));
  [-1, 1].forEach((s) => add(S(0.09, 16, 12), fur, s * 0.085, -0.03, 0.24, 1.25, 0.6, 0.7, head).rotation.z = s * -0.25); // ria mép
  add(S(0.045, 12, 10), mouth, 0, -0.1, 0.26, 1.3, 0.7, 0.5, head);
  add(S(0.06, 16, 12), nose, 0, 0.02, 0.27, 1, 0.9, 1, head);
  const eyes = [-1, 1].map((s) => add(S(0.042, 12, 10), black, s * 0.09, 0.07, 0.235, 1, 1.15, 0.6, head));
  [-1, 1].forEach((s) => add(S(0.05, 12, 10), fur, s * 0.1, 0.15, 0.22, 1.4, 0.5, 0.6, head).rotation.z = s * 0.2); // lông mày
  [-1, 1].forEach((s) => add(S(0.055, 12, 10), cheek, s * 0.16, 0.0, 0.19, 1, 0.8, 0.5, head));
  // mũ Noel
  const hat = new THREE.Group(); hat.position.set(0, 0.16, -0.01); hat.rotation.z = 0.12; head.add(hat);
  const trim = add(new THREE.TorusGeometry(0.255, 0.075, 12, 36), fur, 0, 0, 0, 1, 1, 1, hat); trim.rotation.x = Math.PI / 2 - 0.12;
  const cone = new THREE.Group(); hat.add(cone);
  add(new THREE.ConeGeometry(0.25, 0.32, 28, 1, true), red, 0, 0.16, 0, 1, 1, 1, cone);
  const tipG = new THREE.Group(); tipG.position.y = 0.3; tipG.rotation.z = -0.9; cone.add(tipG);
  add(new THREE.ConeGeometry(0.13, 0.32, 20), red, 0, 0.14, 0, 1, 1, 1, tipG);
  const pom = add(S(0.075, 16, 12), fur, 0, 0.3, 0, 1, 1, 1, tipG);

  // tay phải đang vẫy (khớp vai)
  const arm = new THREE.Group(); arm.position.set(0.36, 0.5, 0.02); body.add(arm);
  add(new THREE.CapsuleGeometry(0.09, 0.3, 6, 14), red, 0, 0.2, 0, 1, 1, 1, arm);
  const cuff = add(new THREE.TorusGeometry(0.085, 0.045, 10, 24), fur, 0, 0.39, 0, 1, 1, 1, arm); cuff.rotation.x = Math.PI / 2;
  const hand = new THREE.Group(); hand.position.y = 0.48; arm.add(hand);
  add(S(0.085, 16, 12), fur, 0, 0, 0, 1, 1.15, 0.8, hand);
  add(S(0.04, 12, 10), fur, -0.075, 0.02, 0.02, 1, 1.3, 1, hand);
  // tay trái ôm bụng
  const armL = new THREE.Group(); armL.position.set(-0.36, 0.48, 0.04); armL.rotation.set(-0.6, 0, 0.5); body.add(armL);
  add(new THREE.CapsuleGeometry(0.09, 0.3, 6, 14), red, 0, -0.2, 0, 1, 1, 1, armL);
  add(S(0.085, 16, 12), fur, 0, -0.42, 0, 1, 1, 0.8, armL);

  // túi quà nhỏ sau lưng cho vui
  add(S(0.26, 20, 14), redDk, -0.3, 0.55, -0.32, 1, 1.1, 0.9).rotation.z = 0.4;
  add(new THREE.TorusGeometry(0.06, 0.025, 8, 20), gold, -0.42, 0.83, -0.32);

  root.userData = { body, head, arm, hand, eyes, pom, tipG, mats };
  return root;
}

// cập nhật động tác: t = thời gian (s)
export function animateSanta(santa, t) {
  const u = santa.userData;
  u.arm.rotation.z = -0.55 + Math.sin(t * 7.5) * 0.42;
  u.arm.rotation.x = -0.25;
  u.hand.rotation.z = Math.sin(t * 7.5 + 0.8) * 0.35;
  u.head.rotation.z = Math.sin(t * 2.2) * 0.08;
  u.head.rotation.y = 0.15 + Math.sin(t * 1.3) * 0.12;
  u.body.position.y = Math.abs(Math.sin(t * 3.2)) * 0.03;
  u.body.rotation.z = Math.sin(t * 2.2 + 1) * 0.035;
  u.tipG.rotation.z = -0.9 + Math.sin(t * 3.4) * 0.15;
  const blink = (t % 3.4) < 0.12;
  u.eyes.forEach((e) => (e.scale.y = blink ? 0.15 : 1.15));
}
