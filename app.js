// Hộp quà Noel AR · t90 — hand tracking (MediaPipe) + three.js
import * as THREE from './lib/three.module.js';
import { GIFTS, buildGift, disposeGift } from './gifts.js';
import { TreeFX } from './fx.js';
import { buildSanta, animateSanta } from './santa.js';
import { runIntro } from './intro.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const DEMO = params.has('demo');              // ?demo : tay giả lập, không cần camera (xem trên máy tính)
const FORCE = params.has('gift') ? Math.max(1, Math.min(GIFTS.length, +params.get('gift') || 1)) - 1 : -1; // ?gift=37
const GALLERY = params.has('gallery');
const SPEED = Math.max(0.05, +(params.get('speed') || 1)); // ?speed=0.25 : chạy chậm để kiểm tra hiệu ứng        // ?gallery&page=0 : xem 20 món quà một lúc để kiểm tra

/* ------------------------------------------------------------------ */
/* Bộ nhận diện bàn tay                                                */
/* ------------------------------------------------------------------ */
let modelReady = false, modelProgress = 0, modelError = false;
const detector = { mode: null, worker: null, busy: false, landmarker: null, busySince: 0 };
const loadText = $('loadText');

// cây thông hạt sáng ở màn chào: đèn sáng dần theo tiến độ tải bộ nhận diện
const heroFx = new TreeFX($('heroTree'), { snow: 0, lights: 130 });
const bgFx = new TreeFX($('landSnow'), { tree: false, snow: 90 });
heroFx.start(); bgFx.start();
const loadFx = new TreeFX($('loadTree'), { snow: 50, lights: 120, treeTop: 0.1, treeBottom: 0.9 });
function setModelProgress(p, text) {
  modelProgress = p; heroFx.setProgress(p);
  if (text) loadText.textContent = text;
}
function modelDone(mode) {
  detector.mode = mode; modelReady = true;
  setModelProgress(1, 'Cây thông đã sáng đèn, sẵn sàng mở quà!');
  $('loadBox').classList.add('done');
}
function modelFail(e) {
  console.error(e); modelError = true;
  loadText.textContent = 'Không tải được bộ nhận diện. Kiểm tra mạng rồi tải lại trang.';
}
async function fetchWithProgress(url, onProgress) {
  const res = await fetch(url);
  const total = +res.headers.get('content-length') || 0;
  if (!res.body || !total) { const b = await res.arrayBuffer(); onProgress(1); return new Uint8Array(b); }
  const reader = res.body.getReader();
  const chunks = []; let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value); got += value.length; onProgress(got / total);
  }
  const out = new Uint8Array(got); let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}
async function loadModelMain() {
  try {
    const { FilesetResolver, HandLandmarker } = await import('./lib/vision_bundle.mjs');
    const modelBuf = await fetchWithProgress('lib/hand_landmarker.task', (p) => setModelProgress(p * 0.8));
    setModelProgress(0.85, 'Đang khởi động AR…');
    const fileset = await FilesetResolver.forVisionTasks(new URL('lib/wasm', location.href).href);
    const opts = (delegate) => ({
      baseOptions: { modelAssetBuffer: modelBuf, delegate },
      runningMode: 'VIDEO', numHands: 1,
      minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5,
    });
    try { detector.landmarker = await HandLandmarker.createFromOptions(fileset, opts('GPU')); }
    catch (e) { detector.landmarker = await HandLandmarker.createFromOptions(fileset, opts('CPU')); }
    try { const c = document.createElement('canvas'); c.width = 320; c.height = 240; c.getContext('2d').fillRect(0, 0, 320, 240); detector.landmarker.detectForVideo(c, 1); } catch (e) {}
    modelDone('main');
  } catch (e) { modelFail(e); }
}
function loadModel() {
  if (DEMO || GALLERY) { modelDone('demo'); return; }
  if (!window.Worker || !window.createImageBitmap || params.has('noworker')) return loadModelMain();
  let w, fellBack = false, wasmTimer = null;
  const fallback = (why) => {
    if (fellBack || modelReady) return; fellBack = true;
    console.warn('Worker không dùng được, chuyển sang luồng chính:', why);
    clearTimeout(wasmTimer); try { w.terminate(); } catch (e) {}
    detector.worker = null; loadModelMain();
  };
  try { w = new Worker(new URL('detector.worker.js', import.meta.url), { type: 'module' }); }
  catch (e) { return loadModelMain(); }
  detector.worker = w;
  w.onmessage = (e) => {
    const d = e.data;
    if (d.type === 'progress') {
      setModelProgress(d.p * 0.8);
      if (d.stage === 'wasm') { setModelProgress(0.85, 'Đang khởi động AR…'); wasmTimer = setTimeout(() => fallback('timeout'), 20000); }
    } else if (d.type === 'ready') { clearTimeout(wasmTimer); modelDone('worker'); }
    else if (d.type === 'error') fallback(d.message);
    else if (d.type === 'result') { detector.busy = false; handleResult(d.lm, d.world); }
  };
  w.onerror = (e) => fallback(e.message || 'worker error');
  w.postMessage({ type: 'init', base: new URL('./', location.href).href });
}
loadModel();

/* ------------------------------------------------------------------ */
/* Âm thanh (tự tổng hợp, không cần file)                              */
/* ------------------------------------------------------------------ */
const sfx = {
  ctx: null, on: true, master: null,
  init() {
    if (this.ctx) return;
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.master = this.ctx.createGain(); this.master.gain.value = 0.5; this.master.connect(this.ctx.destination);
    } catch (e) { this.ctx = null; }
  },
  bell(freq, when = 0, dur = 1.6, vol = 0.18) {
    if (!this.ctx || !this.on) return;
    const t = this.ctx.currentTime + when;
    [1, 2.76, 5.4].forEach((h, i) => {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = 'sine'; o.frequency.value = freq * h;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol / (i * 1.8 + 1), t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur / (i + 1));
      o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur);
    });
  },
  shimmer(len = 1.8) { // hạt sáng bay vào
    const notes = [1318, 1568, 1760, 2093, 2349, 2637, 3136];
    for (let i = 0; i < 14; i++) this.bell(notes[(i * 3) % notes.length], (i / 14) * len, 0.6, 0.05 + i * 0.004);
  },
  pop() {
    if (!this.ctx || !this.on) return;
    const t = this.ctx.currentTime;
    const n = this.ctx.createBufferSource(), buf = this.ctx.createBuffer(1, this.ctx.sampleRate * 0.4, this.ctx.sampleRate);
    const d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
    n.buffer = buf;
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1800;
    const g = this.ctx.createGain(); g.gain.value = 0.5;
    n.connect(f); f.connect(g); g.connect(this.master); n.start(t);
    const o = this.ctx.createOscillator(), og = this.ctx.createGain();
    o.frequency.setValueAtTime(180, t); o.frequency.exponentialRampToValueAtTime(50, t + 0.25);
    og.gain.setValueAtTime(0.5, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    o.connect(og); og.connect(this.master); o.start(t); o.stop(t + 0.35);
  },
  reveal() { [784, 988, 1175, 1568].forEach((f, i) => this.bell(f, 0.05 + i * 0.09, 2.2, 0.16)); },
  stow() { [1568, 1175, 784].forEach((f, i) => this.bell(f, i * 0.07, 0.8, 0.08)); },
  noise(len) {
    const c = this.ctx, b = c.createBuffer(1, Math.max(1, c.sampleRate * len) | 0, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const n = c.createBufferSource(); n.buffer = b; return n;
  },
  // tiếng vút gió (hạt bay vào)
  whoosh(dur = 1.2, vol = 0.35, when = 0, f0 = 300, f1 = 2600) {
    if (!this.ctx || !this.on) return;
    const c = this.ctx, t = c.currentTime + when, n = this.noise(dur);
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.4;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.8);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    n.connect(f); f.connect(g); g.connect(this.master); n.start(t); n.stop(t + dur);
  },
  // pháo hoa lách tách
  crackle(vol = 0.12) {
    if (!this.ctx || !this.on) return;
    const c = this.ctx, t0 = c.currentTime;
    for (let i = 0; i < 9; i++) {
      const t = t0 + 0.05 + Math.random() * 0.5, n = this.noise(0.03);
      const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 2500 + Math.random() * 3000;
      const g = c.createGain(); g.gain.setValueAtTime(vol * (0.4 + Math.random() * 0.6), t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
      n.connect(f); f.connect(g); g.connect(this.master); n.start(t); n.stop(t + 0.04);
    }
  },
  // tiếng "meo" tổng hợp: dao động răng cưa + 2 formant trượt từ "i" sang "a" rồi "o"
  meow(when = 0, pitch = 1, vol = 0.5) {
    if (!this.ctx || !this.on) return;
    const c = this.ctx, t = c.currentTime + when, L = 0.72;
    const o = c.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(560 * pitch, t);
    o.frequency.linearRampToValueAtTime(820 * pitch, t + 0.14);
    o.frequency.linearRampToValueAtTime(760 * pitch, t + 0.34);
    o.frequency.exponentialRampToValueAtTime(420 * pitch, t + L);
    const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 7; lg.gain.value = 14 * pitch; lfo.connect(lg); lg.connect(o.frequency);
    const mk = (pts, q, gv) => {
      const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = q;
      f.frequency.setValueAtTime(pts[0][1], t); pts.slice(1).forEach(([tt, v]) => f.frequency.linearRampToValueAtTime(v, t + tt));
      const g = c.createGain(); g.gain.value = gv; o.connect(f); f.connect(g); return g;
    };
    const f1 = mk([[0, 500], [0.12, 1150], [0.4, 950], [L, 520]], 5, 1.0);
    const f2 = mk([[0, 2300], [0.12, 2700], [0.4, 1500], [L, 950]], 7, 0.55);
    const env = c.createGain(), lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 4200;
    env.gain.setValueAtTime(0.0001, t); env.gain.exponentialRampToValueAtTime(vol, t + 0.07);
    env.gain.setValueAtTime(vol, t + 0.42); env.gain.exponentialRampToValueAtTime(0.0001, t + L);
    f1.connect(env); f2.connect(env); env.connect(lp); lp.connect(this.master);
    o.start(t); lfo.start(t); o.stop(t + L + 0.05); lfo.stop(t + L + 0.05);
  },
  // chuỗi chuông ngân khi logo hiện ra
  chord(when = 0) { [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => this.bell(f, when + i * 0.06, 2.6, 0.12)); },
};

/* ------------------------------------------------------------------ */
/* Camera                                                              */
/* ------------------------------------------------------------------ */
const video = document.createElement('video');
video.setAttribute('playsinline', ''); video.muted = true; video.autoplay = true;
let facing = params.get('cam') === 'back' ? 'environment' : 'user'; // mặc định camera trước để quay cả mình và món quà
let stream = null;

async function startCamera() {
  if (stream) stream.getTracks().forEach((t) => t.stop());
  const tries = [
    { video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false },
    { video: true, audio: false },
  ];
  let lastErr;
  for (const c of tries) {
    try { stream = await navigator.mediaDevices.getUserMedia(c); break; } catch (e) { lastErr = e; }
  }
  if (!stream) throw lastErr;
  const s = stream.getVideoTracks()[0].getSettings();
  if (s.facingMode) facing = s.facingMode === 'user' ? 'user' : 'environment';
  else facing = /Mobi|Android|iPhone/i.test(navigator.userAgent) ? facing : 'user';
  video.srcObject = stream;
  await video.play();
  await new Promise((r) => (video.videoWidth ? r() : video.addEventListener('loadedmetadata', r, { once: true })));
  layoutVideo();
}

function show(id) { document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === id)); }

$('startBtn').addEventListener('click', async () => {
  $('startBtn').disabled = true;
  sfx.init(); if (sfx.ctx?.state === 'suspended') sfx.ctx.resume();
  show('ar');
  arLoading.cam = true; updateArLoad(true);
  // dựng đồ họa song song với lúc chờ camera, để khi hiện camera là đã mượt
  const sceneP = initScene();
  try {
    if (!DEMO && !GALLERY) {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('nocam');
      await startCamera();
    }
    arLoading.cam = false;
    await sceneP;
  } catch (e) {
    $('arLoad').hidden = true;
    console.error(e);
    const err = $('err');
    err.hidden = false;
    err.textContent = location.protocol !== 'https:' && location.hostname !== 'localhost'
      ? 'Camera chỉ hoạt động khi mở trang bằng https.'
      : 'Không mở được camera. Hãy cho phép quyền camera cho trình duyệt rồi tải lại trang.';
  }
  $('startBtn').disabled = false;
});
$('backBtn').addEventListener('click', () => { show('landing'); });
$('flipBtn').addEventListener('click', async () => {
  if (DEMO) return;
  facing = facing === 'user' ? 'environment' : 'user';
  try { await startCamera(); } catch (e) { console.error(e); }
});
$('soundBtn').addEventListener('click', () => {
  sfx.on = !sfx.on; $('soundBtn').classList.toggle('off', !sfx.on);
  $('soundBtn').setAttribute('aria-label', sfx.on ? 'Tắt âm thanh' : 'Bật âm thanh');
});
$('nextBtn').addEventListener('click', () => { if (st.phase === 'show') { st.queueNext = true; goPhase('stow'); } });

/* ------------------------------------------------------------------ */
/* Tiện ích vẽ                                                         */
/* ------------------------------------------------------------------ */
function canvasTex(w, h, draw) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function radialTex(stops, size = 256) {
  return canvasTex(size, size, (g) => {
    const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    stops.forEach(([o, c]) => gr.addColorStop(o, c));
    g.fillStyle = gr; g.fillRect(0, 0, size, size);
  });
}
function raysTex() {
  return canvasTex(512, 512, (g, w) => {
    g.translate(w / 2, w / 2);
    for (let i = 0; i < 18; i++) {
      const a = i / 18 * Math.PI * 2, wd = 0.07 + (i % 3) * 0.03;
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, w / 2);
      gr.addColorStop(0, 'rgba(255,236,190,.9)'); gr.addColorStop(0.35, 'rgba(255,200,110,.35)'); gr.addColorStop(1, 'rgba(255,180,80,0)');
      g.fillStyle = gr;
      g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, w / 2, a - wd, a + wd); g.closePath(); g.fill();
    }
  });
}
function starPath(g, x, y, R, r, n = 5) {
  g.beginPath();
  for (let i = 0; i <= n * 2; i++) { const a = -Math.PI / 2 + i * Math.PI / n, rr = i % 2 ? r : R; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  g.closePath();
}
function rrect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function loadImg(url) { return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; }); }

const PALETTES = [
  { wrap: '#c8102e', pat: '#e23a52', rib: '#f3c252', rib2: '#b9851f' },
  { wrap: '#17663a', pat: '#23804b', rib: '#f3c252', rib2: '#b9851f' },
  { wrap: '#f7fbff', pat: '#dbe8f5', rib: '#d4243b', rib2: '#8c0a1f' },
  { wrap: '#f5c451', pat: '#ffd877', rib: '#d4243b', rib2: '#8c0a1f' },
  { wrap: '#7a1fa2', pat: '#9136bd', rib: '#f5c451', rib2: '#b9851f' },
  { wrap: '#1c3f8f', pat: '#2a55b0', rib: '#f3f6ff', rib2: '#aab4cc' },
];
function wrapTex(pal, cross) {
  return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = pal.wrap; g.fillRect(0, 0, w, h);
    g.fillStyle = pal.pat;
    for (let j = 0; j < 6; j++) for (let i = 0; i < 6; i++) {
      const x = (i + (j % 2) * 0.5) * w / 6 + 20, y = (j + 0.5) * h / 6;
      if ((i + j) % 2) { starPath(g, x, y, 16, 7); g.fill(); }
      else { g.beginPath(); g.arc(x, y, 5, 0, Math.PI * 2); g.fill(); }
    }
    const rw = w * 0.17;
    const band = (vertical) => {
      const gr = vertical ? g.createLinearGradient(w / 2 - rw / 2, 0, w / 2 + rw / 2, 0) : g.createLinearGradient(0, h / 2 - rw / 2, 0, h / 2 + rw / 2);
      gr.addColorStop(0, pal.rib2); gr.addColorStop(0.3, pal.rib); gr.addColorStop(0.5, '#fff8e0'); gr.addColorStop(0.7, pal.rib); gr.addColorStop(1, pal.rib2);
      g.fillStyle = gr;
      vertical ? g.fillRect(w / 2 - rw / 2, 0, rw, h) : g.fillRect(0, h / 2 - rw / 2, w, rw);
    };
    band(true); if (cross) band(false);
  });
}

/* ------------------------------------------------------------------ */
/* three.js                                                            */
/* ------------------------------------------------------------------ */
const canvas = $('stage');
let renderer, bgScene, bgCam, bgMat, scene, cam, ovScene, ovCam, W = 1, H = 1, PR = 1;
let particles, snow, giftBox, rays, halo, ring, card, logoSprite, flashMesh;
const shocks = [];
let started = false, sceneReady = false;
const arLoading = { cam: false };
let warmFrames = 0, arLoadShown = true;
let logoImg = null, logoGlowImg = null;

function makeEnv() {
  const pm = new THREE.PMREMGenerator(renderer);
  const s = new THREE.Scene(); s.background = new THREE.Color(0x1a2338);
  const panel = (c, k, x, y, z, w, h) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
  };
  panel(0xfff1d6, 5, 0, 9, 0, 12, 12);
  panel(0xffc27a, 3, -8, 3, 5, 6, 8);
  panel(0xbfd8ff, 2, 8, 2, -3, 6, 6);
  panel(0xffffff, 3, 2, 3, 9, 8, 4);
  panel(0xff6a4a, 1.2, 0, -2, -9, 10, 4);
  const rt = pm.fromScene(s, 0.035);
  pm.dispose();
  return rt.texture;
}

async function initScene() {
  if (started) return;
  started = true;
  [logoImg, logoGlowImg] = await Promise.all([loadImg('assets/logo.png'), loadImg('assets/logo-glow.png'),
    document.fonts.load('700 40px "T90R"', 'Quà Noel'), document.fonts.load('400 40px "T90R"', 'Chúc bạn')]).then((r) => r.slice(0, 2));

  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  renderer.autoClear = false;
  renderer.localClippingEnabled = true;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;

  bgScene = new THREE.Scene();
  bgCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  let bgTex;
  if (DEMO || GALLERY) {
    bgTex = canvasTex(512, 1024, (g, w, h) => {
      const gr = g.createRadialGradient(w / 2, h * 0.35, 20, w / 2, h * 0.45, h * 0.7);
      gr.addColorStop(0, '#1d4a6e'); gr.addColorStop(0.5, '#0d2340'); gr.addColorStop(1, '#050b1c');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    });
  } else { bgTex = new THREE.VideoTexture(video); bgTex.colorSpace = THREE.SRGBColorSpace; }
  bgMat = new THREE.MeshBasicMaterial({ map: bgTex, depthTest: false, depthWrite: false, toneMapped: false });
  bgScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bgMat));

  scene = new THREE.Scene();
  scene.environment = makeEnv();
  cam = new THREE.PerspectiveCamera(40, 1, 1, 10000);
  scene.add(new THREE.HemisphereLight(0xfff4e0, 0x3a2414, 0.6));
  const key = new THREE.DirectionalLight(0xfff0d8, 1.6); key.position.set(-0.5, 1, 0.8); scene.add(key);
  const rim = new THREE.DirectionalLight(0xffc27a, 0.8); rim.position.set(0.8, 0.3, -0.6); scene.add(rim);

  ovScene = new THREE.Scene();
  ovCam = new THREE.OrthographicCamera(-1, 1, 1, -1, -2000, 2000);
  ovScene.environment = scene.environment;
  ovScene.add(new THREE.HemisphereLight(0xfff6ea, 0x1d3550, 1.1));
  const ovKey = new THREE.DirectionalLight(0xffffff, 2.0); ovKey.position.set(-0.4, 0.8, 1); ovScene.add(ovKey);
  const ovRim = new THREE.DirectionalLight(0xffd58a, 1.2); ovRim.position.set(1, 0.4, -0.5); ovScene.add(ovRim);

  particles = new Particles(7000);
  scene.add(particles.points);
  snow = new Snow(160);
  ovScene.add(snow.points);

  rays = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: raysTex(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0, toneMapped: false }));
  rays.renderOrder = -1; scene.add(rays);
  halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: radialTex([[0, 'rgba(255,240,200,1)'], [0.25, 'rgba(255,200,110,.55)'], [0.6, 'rgba(255,160,60,.12)'], [1, 'rgba(0,0,0,0)']]), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0, toneMapped: false }));
  halo.renderOrder = -1; scene.add(halo);
  // sóng sáng lan ra khi hộp bung
  const shockTex = radialTex([[0, 'rgba(255,255,255,0)'], [0.62, 'rgba(255,255,255,0)'], [0.8, 'rgba(255,255,255,.9)'], [0.86, 'rgba(255,255,255,1)'], [1, 'rgba(255,255,255,0)']], 256);
  [0xffd58a, 0x9fe3ff, 0xff5a6e].forEach((c) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shockTex, color: c, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, opacity: 0, toneMapped: false }));
    m.renderOrder = 9; m.visible = false; m.userData = { t: 99, scale: 1 }; scene.add(m); shocks.push(m);
  });

  giftBox = new GiftBox();
  scene.add(giftBox.anchor);

  card = new GreetingCard();
  ovScene.add(card.root);

  const lt = new THREE.CanvasTexture(logoGlowImg); lt.colorSpace = THREE.SRGBColorSpace;
  logoSprite = new THREE.Mesh(new THREE.PlaneGeometry(1, logoGlowImg.height / logoGlowImg.width), new THREE.MeshBasicMaterial({ map: lt, transparent: true, depthTest: false, toneMapped: false, opacity: 0.95 }));
  ovScene.add(logoSprite);
  flashMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xfff1d0, transparent: true, opacity: 0, depthTest: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  ovScene.add(flashMesh);

  window.addEventListener('resize', resize);
  resize();
  warmUp();
  sceneReady = true;
  updateArLoad();
  if (GALLERY) { startGallery(); return; }
  requestAnimationFrame(loop);
}

// biên dịch sẵn shader của hộp quà, món quà, hạt sáng… trong lúc màn chờ còn hiện (tránh khựng ở lần đầu)
function warmUp() {
  const tmp = [0, 9, 30, 55, 57, 66, 83].map((i) => { const g = buildGift(i); g.position.set(0, -9999, 0); scene.add(g); return g; });
  giftBox.setGift(0); giftBox.gift.visible = true; giftBox.setOpacity(1); giftBox.lineMat.opacity = 1;
  [rays, halo].forEach((m) => (m.material.opacity = 1));
  card.draw(0, 0); card.root.visible = true; card.mesh.visible = true;
  try { renderer.compile(scene, cam); renderer.compile(ovScene, ovCam); renderer.render(scene, cam); } catch (e) { console.warn(e); }
  tmp.forEach((g) => { scene.remove(g); disposeGift(g); });
  giftBox.gift.visible = false; giftBox.setOpacity(0); giftBox.lineMat.opacity = 0;
  [rays, halo].forEach((m) => (m.material.opacity = 0));
  card.root.visible = false;
}

function resize() {
  W = window.innerWidth; H = window.innerHeight; PR = Math.min(window.devicePixelRatio || 1, 1.75);
  renderer.setPixelRatio(PR); renderer.setSize(W, H, false);
  cam.aspect = W / H;
  cam.position.set(0, 0, (H / 2) / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)));
  cam.near = 1; cam.far = cam.position.z * 4;
  cam.updateProjectionMatrix();
  ovCam.left = -W / 2; ovCam.right = W / 2; ovCam.top = H / 2; ovCam.bottom = -H / 2; ovCam.updateProjectionMatrix();
  if (particles) { particles.mat.uniforms.uScale.value = PR; particles.mat.uniforms.uCamZ.value = cam.position.z; }
  if (snow) snow.resize();
  if (logoSprite) {
    const lw = Math.min(110, W * 0.24);
    logoSprite.scale.setScalar(lw);
    logoSprite.position.set(-W / 2 + lw / 2 + 10, H / 2 - lw * 0.375 - 10 - safeTop(), 1);
  }
  if (flashMesh) flashMesh.scale.set(W, H, 1);
  if (card) card.layout();
  layoutVideo();
}
function safeTop() { return parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sat')) || 0; }

let vMap = { vw: 1280, vh: 720, scale: 1, ox: 0, oy: 0, mirror: false };
function layoutVideo() {
  if (!bgMat) return;
  const t = bgMat.map;
  const vw = DEMO || GALLERY ? 512 : video.videoWidth, vh = DEMO || GALLERY ? 1024 : video.videoHeight;
  if (!vw) return;
  const va = vw / vh, sa = W / H;
  let rx = 1, ry = 1;
  if (va > sa) rx = sa / va; else ry = va / sa;
  const ox = (1 - rx) / 2, oy = (1 - ry) / 2;
  const mirror = !DEMO && facing === 'user';
  t.repeat.set(mirror ? -rx : rx, ry);
  t.offset.set(mirror ? 1 - ox : ox, oy);
  const scale = Math.max(W / vw, H / vh);
  vMap = { vw, vh, scale, ox: (vw * scale - W) / 2, oy: (vh * scale - H) / 2, mirror };
}
function toWorld(p) {
  let sx = p.x * vMap.vw * vMap.scale - vMap.ox;
  const sy = p.y * vMap.vh * vMap.scale - vMap.oy;
  if (vMap.mirror) sx = W - sx;
  return new THREE.Vector2(sx - W / 2, H / 2 - sy);
}

/* ------------------------------------------------------------------ */
/* Hạt sáng                                                            */
/* ------------------------------------------------------------------ */
const PTEX = () => radialTex([[0, 'rgba(255,255,255,1)'], [0.12, 'rgba(255,255,255,.95)'], [0.3, 'rgba(255,255,255,.42)'], [0.6, 'rgba(255,255,255,.12)'], [1, 'rgba(255,255,255,0)']], 64);
class Particles {
  // mode: 0 tắt · 1 bay tự do · 2 bay theo đường cong tới điểm trên khung hộp · 3 bám trên khung hộp
  constructor(n) {
    this.n = n; this.i = 0;
    this.pos = new Float32Array(n * 3); this.vel = new Float32Array(n * 3); this.col = new Float32Array(n * 3);
    this.size = new Float32Array(n); this.alpha = new Float32Array(n); this.life = new Float32Array(n); this.max = new Float32Array(n);
    this.mode = new Uint8Array(n); this.grav = new Float32Array(n);
    this.start = new Float32Array(n * 3); this.ctrl = new Float32Array(n * 3); this.tgt = new Int32Array(n);
    this.t0 = new Float32Array(n); this.dur = new Float32Array(n); this.attract = new Float32Array(n); this.trail = new Float32Array(n);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    geo.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 1 }, uCamZ: { value: 1000 }, uTex: { value: PTEX() } },
      vertexShader: `attribute float size; attribute float alpha; varying vec3 vC; varying float vA; uniform float uScale; uniform float uCamZ;
        void main(){ vC = color; vA = alpha; vec4 mv = modelViewMatrix * vec4(position,1.0);
          gl_PointSize = size * uScale * (uCamZ / -mv.z); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D uTex; varying vec3 vC; varying float vA;
        void main(){ vec4 t = texture2D(uTex, gl_PointCoord); gl_FragColor = vec4(vC * t.rgb * 1.8, t.a * vA); }`,
      vertexColors: true, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false; this.points.renderOrder = 10;
    this.target = new THREE.Vector3();
    this.time = 0;
  }
  next() { // bỏ qua các hạt đang dựng khung hộp, để vệt sáng không ghi đè lên chúng
    for (let k = 0; k < this.n; k++) { const i = this.i; this.i = (this.i + 1) % this.n; if (this.mode[i] < 2) return i; }
    return this.i;
  }
  spawn(x, y, z, vx, vy, vz, life, size, color, opt = {}) {
    const i = this.next();
    this.pos.set([x, y, z], i * 3); this.vel.set([vx, vy, vz], i * 3); this.col.set(color, i * 3);
    this.size[i] = size; this.life[i] = life; this.max[i] = life; this.mode[i] = 1;
    this.grav[i] = opt.grav || 0; this.attract[i] = opt.attract || 0; this.trail[i] = opt.trail || 0;
    return i;
  }
  seek(sx, sy, sz, cx, cy, cz, tgt, delay, dur, size, color, trail = 0) {
    const i = this.next();
    this.start.set([sx, sy, sz], i * 3); this.ctrl.set([cx, cy, cz], i * 3); this.pos.set([sx, sy, sz], i * 3);
    this.tgt[i] = tgt; this.t0[i] = this.time + delay; this.dur[i] = dur;
    this.col.set(color, i * 3); this.size[i] = size; this.mode[i] = 2; this.life[i] = 99; this.max[i] = 99; this.trail[i] = trail;
    return i;
  }
  // thả các hạt đang bám khung ra (bay tản và tắt dần)
  release(spread) {
    for (let i = 0; i < this.n; i++) if (this.mode[i] === 2 || this.mode[i] === 3) {
      this.mode[i] = 1; this.life[i] = this.max[i] = 0.5 + Math.random() * 0.5;
      const a = Math.random() * Math.PI * 2;
      this.vel.set([Math.cos(a) * spread * Math.random(), Math.sin(a) * spread * Math.random(), 0], i * 3);
      this.grav[i] = 0; this.attract[i] = 0; this.trail[i] = 0;
    }
  }
  update(dt, targets) {
    this.time += dt;
    const { pos, vel, life, max, alpha, mode, target } = this;
    for (let i = 0; i < this.n; i++) {
      const k = i * 3;
      if (mode[i] === 0) { alpha[i] = 0; continue; }
      if (mode[i] === 2 || mode[i] === 3) {
        const tk = this.tgt[i] * 3;
        const tx = targets[tk], ty = targets[tk + 1], tz = targets[tk + 2];
        if (mode[i] === 2) {
          let u = (this.time - this.t0[i]) / this.dur[i];
          if (u < 0) { alpha[i] = 0; continue; }
          if (u >= 1) { mode[i] = 3; u = 1; }
          const e = 1 - Math.pow(1 - u, 3), a = 1 - e;
          const s = this.start, c = this.ctrl;
          // đường cong bậc 2: điểm đầu -> điểm điều khiển -> đích (đích đi theo tay)
          pos[k] = a * a * s[k] + 2 * a * e * c[k] + e * e * tx;
          pos[k + 1] = a * a * s[k + 1] + 2 * a * e * c[k + 1] + e * e * ty;
          pos[k + 2] = a * a * s[k + 2] + 2 * a * e * c[k + 2] + e * e * tz;
          alpha[i] = Math.min(1, u * 4);
          if (this.trail[i] && u < 0.97 && Math.random() < this.trail[i] * dt * 60) this.emitTrail(i);
        } else {
          pos[k] = tx; pos[k + 1] = ty; pos[k + 2] = tz;
          alpha[i] = 0.85 + 0.15 * Math.sin(this.time * 9 + i * 1.7);
        }
        continue;
      }
      if (life[i] <= 0) { mode[i] = 0; alpha[i] = 0; continue; }
      life[i] -= dt;
      if (this.attract[i] > 0) {
        vel[k] += (target.x - pos[k]) * this.attract[i] * dt; vel[k + 1] += (target.y - pos[k + 1]) * this.attract[i] * dt;
      }
      vel[k + 1] -= this.grav[i] * dt;
      const drag = Math.pow(0.4, dt);
      vel[k] *= drag; vel[k + 1] *= drag; vel[k + 2] *= drag;
      pos[k] += vel[k] * dt; pos[k + 1] += vel[k + 1] * dt; pos[k + 2] += vel[k + 2] * dt;
      if (this.trail[i] && Math.random() < this.trail[i] * dt * 60) this.emitTrail(i);
      const t = life[i] / max[i];
      alpha[i] = Math.min(1, t * 3) * Math.min(1, (1 - t) * 10) * (0.7 + 0.3 * Math.sin(life[i] * 22 + i));
    }
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = true; g.attributes.alpha.needsUpdate = true;
    g.attributes.color.needsUpdate = true; g.attributes.size.needsUpdate = true;
  }
  // vệt sáng mờ dần phía sau hạt (sao chổi)
  emitTrail(i) {
    const k = i * 3, c = this.col;
    const j = this.spawn(this.pos[k] + (Math.random() - 0.5) * 3, this.pos[k + 1] + (Math.random() - 0.5) * 3, this.pos[k + 2], 0, 0, 0,
      0.25 + Math.random() * 0.3, this.size[i] * (0.45 + Math.random() * 0.35), [c[k], c[k + 1], c[k + 2]]);
    this.trail[j] = 0;
  }
  clear() { this.mode.fill(0); this.alpha.fill(0); this.trail.fill(0); }
}
const C = { gold: [1, 0.8, 0.38], amber: [0.91, 0.6, 0.2], red: [1, 0.28, 0.3], green: [0.35, 1, 0.5], white: [1, 0.97, 0.9], ice: [0.7, 0.9, 1] };
const MIX = [C.gold, C.gold, C.amber, C.white, C.white, C.red, C.green];
const pick = (arr = MIX) => arr[(Math.random() * arr.length) | 0];

// tuyết rơi phủ khung hình (vẽ ở lớp phủ để có trong ảnh chụp)
class Snow {
  constructor(n) {
    this.n = n;
    this.pos = new Float32Array(n * 3); this.size = new Float32Array(n); this.alpha = new Float32Array(n); this.sp = new Float32Array(n); this.ph = new Float32Array(n);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    geo.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 1 }, uTex: { value: PTEX() } },
      vertexShader: `attribute float size; attribute float alpha; varying float vA; uniform float uScale;
        void main(){ vA = alpha; gl_PointSize = size * uScale; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform sampler2D uTex; varying float vA; void main(){ vec4 t = texture2D(uTex, gl_PointCoord); gl_FragColor = vec4(vec3(1.0), t.a * vA); }`,
      transparent: true, depthWrite: false, depthTest: false,
    });
    this.points = new THREE.Points(geo, this.mat); this.points.frustumCulled = false;
    for (let i = 0; i < n; i++) this.reset(i, true);
  }
  reset(i, any) {
    this.pos[i * 3] = (Math.random() - 0.5) * W; this.pos[i * 3 + 1] = any ? (Math.random() - 0.5) * H : H / 2 + 10;
    const near = Math.random();
    this.size[i] = 3 + near * near * 9; this.alpha[i] = 0.25 + near * 0.5; this.sp[i] = 25 + near * 70; this.ph[i] = Math.random() * 6.28;
  }
  resize() { this.mat.uniforms.uScale.value = PR; for (let i = 0; i < this.n; i++) this.reset(i, true); }
  update(dt, t) {
    for (let i = 0; i < this.n; i++) {
      this.pos[i * 3 + 1] -= this.sp[i] * dt;
      this.pos[i * 3] += Math.sin(t * 0.8 + this.ph[i]) * 12 * dt;
      if (this.pos[i * 3 + 1] < -H / 2 - 10) this.reset(i, false);
    }
    this.points.geometry.attributes.position.needsUpdate = true;
  }
}

/* ------------------------------------------------------------------ */
/* Hộp quà                                                             */
/* ------------------------------------------------------------------ */
const BOX_H = 0.78, LID_H = 0.2, LID_W = 1.08;
class GiftBox {
  constructor() {
    this.anchor = new THREE.Group();              // vị trí + xoay theo bàn tay (trục z)
    this.tilt = new THREE.Group(); this.anchor.add(this.tilt); // nghiêng để thấy nắp hộp
    this.yaw = new THREE.Group(); this.tilt.add(this.yaw);
    this.box = new THREE.Group(); this.yaw.add(this.box);
    this.giftHolder = new THREE.Group(); this.tilt.add(this.giftHolder);
    this.gift = null;
    this.mats = [];
    this.walls = [];
    // khung sáng (các cạnh hộp)
    const eg = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, BOX_H, 1)); eg.translate(0, BOX_H / 2, 0);
    const lg = new THREE.EdgesGeometry(new THREE.BoxGeometry(LID_W, LID_H, LID_W)); lg.translate(0, BOX_H + LID_H / 2 + 0.005, 0);
    this.lineMat = new THREE.LineBasicMaterial({ color: 0xffd58a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.lines = new THREE.Group();
    this.lines.add(new THREE.LineSegments(eg, this.lineMat), new THREE.LineSegments(lg, this.lineMat));
    this.yaw.add(this.lines);
    // ánh sáng lọt ra từ trong hộp
    this.inner = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTex([[0, 'rgba(255,245,210,1)'], [0.3, 'rgba(255,205,120,.6)'], [1, 'rgba(255,160,60,0)']]), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0, toneMapped: false }));
    this.inner.position.y = BOX_H * 0.8; this.inner.scale.setScalar(1.6); this.inner.renderOrder = 5;
    this.yaw.add(this.inner);
    // vòng sáng dưới món quà
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.5, 64), new THREE.MeshBasicMaterial({ color: 0xffd58a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
    this.ring.rotation.x = -Math.PI / 2; this.tilt.add(this.ring);
    this.targets = this.makeTargets(62);
    this.targetsWorld = new Float32Array(this.targets.length * 3);
    this.build(PALETTES[0]);
  }
  makeTargets(n) {
    const edges = [];
    const B = [[-.5, 0, -.5], [.5, 0, -.5], [.5, 0, .5], [-.5, 0, .5]];
    const T = B.map(([x, , z]) => [x, BOX_H, z]);
    for (let i = 0; i < 4; i++) { edges.push([B[i], B[(i + 1) % 4]], [T[i], T[(i + 1) % 4]], [B[i], T[i]]); }
    const L = LID_W / 2, ly = BOX_H + LID_H + 0.01;
    const LT = [[-L, ly, -L], [L, ly, -L], [L, ly, L], [-L, ly, L]];
    for (let i = 0; i < 4; i++) edges.push([LT[i], LT[(i + 1) % 4]]);
    edges.push([[0, ly, -L], [0, ly, L]], [[-L, ly, 0], [L, ly, 0]]); // dải ruy băng trên nắp
    // rải hạt đều dọc từng cạnh (dày ~60 hạt mỗi cạnh) + dồn thêm ở các góc để thấy rõ hình hộp
    const out = [], D = n;
    const line = (a, b, dens) => {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), c = Math.max(2, Math.round(len * dens));
      for (let k = 0; k < c; k++) {
        const u = (k + 0.5 + (Math.random() - 0.5) * 0.3) / c, j = 0.006;
        out.push(new THREE.Vector3(a[0] + (b[0] - a[0]) * u + (Math.random() - 0.5) * j, a[1] + (b[1] - a[1]) * u + (Math.random() - 0.5) * j, a[2] + (b[2] - a[2]) * u + (Math.random() - 0.5) * j));
      }
    };
    edges.forEach(([a, b], i) => line(a, b, i >= edges.length - 2 ? D * 0.55 : D));
    [...B, ...T, ...LT].forEach((c) => { for (let k = 0; k < 5; k++) out.push(new THREE.Vector3(c[0] + (Math.random() - 0.5) * 0.02, c[1] + (Math.random() - 0.5) * 0.02, c[2] + (Math.random() - 0.5) * 0.02)); });
    for (let k = 0; k < 70; k++) { // nơ: 2 vòng elip
      const s = k % 2 ? -1 : 1, a = (k / 70) * Math.PI * 4;
      out.push(new THREE.Vector3(s * (0.16 + Math.cos(a) * 0.14), ly + 0.12 + Math.sin(a) * 0.09, 0));
    }
    return out;
  }
  disposeBox() {
    this.box.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    this.mats.forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); });
    this.box.clear(); this.mats = []; this.walls = [];
  }
  build(pal) {
    this.disposeBox();
    const mk = (opt) => { const m = new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.05, transparent: true, ...opt }); this.mats.push(m); return m; };
    const wallM = mk({ map: wrapTex(pal, false) });
    const topM = mk({ map: wrapTex(pal, true) });
    const ribM = mk({ color: pal.rib, metalness: 0.55, roughness: 0.3 });
    const inM = mk({ color: new THREE.Color(pal.wrap).multiplyScalar(0.55), roughness: 0.8 });
    const T = 0.03;
    const base = new THREE.Mesh(new THREE.BoxGeometry(1, T, 1), inM); base.position.y = T / 2; this.box.add(base);
    // 4 thành hộp, bản lề ở mép dưới để bung ra
    const wall = (rotY) => {
      const piv = new THREE.Group(); piv.rotation.y = rotY;
      const hinge = new THREE.Group(); hinge.position.z = 0.5; piv.add(hinge);
      const m = new THREE.Mesh(new THREE.BoxGeometry(1, BOX_H, T), [wallM, wallM, wallM, wallM, wallM, inM]);
      m.position.set(0, BOX_H / 2, -T / 2); hinge.add(m);
      this.box.add(piv); this.walls.push(hinge);
    };
    [0, Math.PI / 2, Math.PI, -Math.PI / 2].forEach(wall);
    // nắp
    this.lid = new THREE.Group(); this.lid.position.y = BOX_H; this.box.add(this.lid);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(LID_W, LID_H, LID_W), [wallM, wallM, topM, inM, wallM, wallM]);
    lid.position.y = LID_H / 2; this.lid.add(lid);
    // nơ
    const bow = new THREE.Group(); bow.position.y = LID_H + 0.02; this.lid.add(bow);
    const loop = new THREE.TorusGeometry(0.15, 0.045, 12, 32);
    [-1, 1].forEach((s) => {
      const l = new THREE.Mesh(loop, ribM); l.position.set(s * 0.15, 0.1, 0); l.rotation.set(0, s * 0.35, s * -0.5); l.scale.set(1, 0.7, 1); bow.add(l);
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.02, 0.3), ribM); tail.position.set(s * 0.08, 0, 0.16); tail.rotation.set(0.2, s * 0.5, 0); bow.add(tail);
    });
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 12), ribM); knot.position.y = 0.06; bow.add(knot);
    // thẻ quà có logo t90
    const tagTex = canvasTex(256, 160, (g, w, h) => {
      g.fillStyle = '#0b1a3a'; rrect(g, 4, 4, w - 8, h - 8, 26); g.fill();
      g.strokeStyle = '#f5c451'; g.lineWidth = 5; rrect(g, 10, 10, w - 20, h - 20, 22); g.stroke();
      const lw = 150, lh = lw * logoImg.height / logoImg.width; g.drawImage(logoImg, (w - lw) / 2, (h - lh) / 2 - 4, lw, lh);
    });
    const tagM = mk({ map: tagTex, roughness: 0.6, side: THREE.DoubleSide });
    const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.21), tagM);
    tag.position.set(0.3, LID_H * 0.4, LID_W / 2 + 0.012); tag.rotation.z = -0.12; this.lid.add(tag);
    this.setOpacity(0);
  }
  setOpacity(o) {
    this.mats.forEach((m) => { m.opacity = o; m.depthWrite = o > 0.5; });
    this.box.visible = o > 0.01;
  }
  computeTargets() {
    this.yaw.updateWorldMatrix(true, false);
    const v = new THREE.Vector3(), mw = this.yaw.matrixWorld, a = this.targetsWorld;
    for (let i = 0; i < this.targets.length; i++) { v.copy(this.targets[i]).applyMatrix4(mw); a[i * 3] = v.x; a[i * 3 + 1] = v.y; a[i * 3 + 2] = v.z; }
    return a;
  }
  setGift(i) {
    if (this.gift) { this.giftHolder.remove(this.gift); disposeGift(this.gift); }
    this.gift = buildGift(i);
    this.gift.visible = false;
    this.giftHolder.add(this.gift);
  }
}

/* ------------------------------------------------------------------ */
/* Thiệp lời chúc (vẽ trong canvas để có trong ảnh/video)              */
/* ------------------------------------------------------------------ */
class GreetingCard {
  constructor() {
    this.cv = document.createElement('canvas');
    this.tex = new THREE.CanvasTexture(this.cv); this.tex.colorSpace = THREE.SRGBColorSpace;
    this.root = new THREE.Group(); this.root.visible = false;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthTest: true, depthWrite: false, toneMapped: false, opacity: 0 }));
    this.mesh.renderOrder = 20; this.root.add(this.mesh);
    // ông già Noel đứng trong khung thiệp (cắt phần dưới theo mép thiệp)
    this.clip = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.santa = buildSanta(this.clip);
    this.santa.traverse((o) => { if (o.isMesh) o.renderOrder = 21; });
    this.root.add(this.santa);
    this.k = 0; this.target = 0; this.age = 0;
  }
  wrap(g, text, maxW) {
    const words = text.split(' '); const lines = []; let line = '';
    for (const w of words) { const t = line ? line + ' ' + w : w; if (g.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; }
    if (line) lines.push(line); return lines;
  }
  draw(idx, opened) {
    const d = GIFTS[idx];
    const S = 2, CW = 460 * S, pad = 30 * S, SANTA_W = 128 * S; // chừa góc phải cho ông già Noel
    const tw = CW - pad * 2 - SANTA_W;
    const g = this.cv.getContext('2d');
    g.font = `400 ${20 * S}px "T90R", sans-serif`;
    const lines = this.wrap(g, d.g, tw);
    const CH = (132 + lines.length * 27) * S;
    // canvas đổi kích thước thì phải tạo lại texture trên GPU, nếu không sẽ bị lệch/chồng hình
    if (this.cv.width !== CW || this.cv.height !== CH) { this.cv.width = CW; this.cv.height = CH; this.tex.dispose(); }
    g.clearRect(0, 0, CW, CH);
    // nền
    const bg = g.createLinearGradient(0, 0, CW, CH); bg.addColorStop(0, 'rgba(18,84,60,.96)'); bg.addColorStop(1, 'rgba(8,40,30,.96)');
    g.fillStyle = bg; rrect(g, 3 * S, 3 * S, CW - 6 * S, CH - 6 * S, 26 * S); g.fill();
    // quầng sáng sau lưng ông già Noel
    const gl = g.createRadialGradient(CW - pad - SANTA_W / 2, CH * 0.55, 0, CW - pad - SANTA_W / 2, CH * 0.55, SANTA_W * 0.9);
    gl.addColorStop(0, 'rgba(255,214,120,.38)'); gl.addColorStop(1, 'rgba(255,214,120,0)');
    g.fillStyle = gl; g.fillRect(0, 0, CW, CH);
    g.strokeStyle = 'rgba(245,196,81,.95)'; g.lineWidth = 2.5 * S; rrect(g, 9 * S, 9 * S, CW - 18 * S, CH - 18 * S, 21 * S); g.stroke();
    // bông tuyết nhỏ trang trí
    g.fillStyle = 'rgba(255,255,255,.16)';
    for (let i = 0; i < 18; i++) { const x = ((i * 97) % 100) / 100 * CW, y = ((i * 53) % 100) / 100 * CH; starPath(g, x, y, (4 + (i % 3) * 2) * S, (2 + (i % 3)) * S); g.fill(); }
    g.textBaseline = 'alphabetic'; g.textAlign = 'left';
    g.fillStyle = '#f5c451'; g.font = `700 ${14 * S}px "T90R", sans-serif`;
    g.fillText(`MÓN QUÀ SỐ ${idx + 1}/${GIFTS.length}`, pad, 42 * S);
    g.fillStyle = '#ffffff'; g.font = `700 ${27 * S}px "T90R", sans-serif`;
    let ns = 27; while (ns > 17 && g.measureText(d.n).width > tw) { ns -= 1; g.font = `700 ${ns * S}px "T90R", sans-serif`; }
    g.fillText(d.n, pad, 76 * S);
    g.fillStyle = 'rgba(240,250,255,.94)'; g.font = `400 ${20 * S}px "T90R", sans-serif`;
    lines.forEach((l, i) => g.fillText(l, pad, (107 + i * 27) * S));
    // chân thiệp
    const fy = CH - 24 * S;
    g.fillStyle = 'rgba(245,196,81,.4)'; g.fillRect(pad, fy - 20 * S, tw, 1.5 * S);
    g.fillStyle = '#f5c451'; g.font = `700 ${14 * S}px "T90R", sans-serif`;
    g.fillText('Giáng sinh an lành · t90', pad, fy);
    const fw = g.measureText('Giáng sinh an lành · t90  ').width;
    g.fillStyle = 'rgba(240,250,255,.65)'; g.font = `400 ${13 * S}px "T90R", sans-serif`;
    if (fw + g.measureText(`đã mở ${opened}/${GIFTS.length}`).width < tw) { g.textAlign = 'right'; g.fillText(`đã mở ${opened}/${GIFTS.length}`, pad + tw, fy); }
    this.tex.needsUpdate = true;
    this.aspect = CH / CW;
    this.santaFrac = SANTA_W / CW;
    this.side = null;
    this.layout();
  }
  layout() {
    const w = Math.min(W - 32, 420);
    this.w = w; this.hgt = w * (this.aspect || 0.5);
    this.wide = W > H * 1.2 && W > 760; // màn ngang: thiệp ở góc phải, dưới nút âm thanh
    const head = this.hgt * 0.22; // đầu ông già Noel nhô lên khỏi mép trên
    this.topY = H / 2 - safeTop() - (W <= 420 ? 120 : 72) - head - this.hgt / 2;
    // đáy thiệp luôn nằm trên nút "Mở quà khác" và cụm nút chụp
    const nb = $('nextBtn').getBoundingClientRect(), hb = $('shutter').getBoundingClientRect();
    const clear = Math.max(nb.height ? H - nb.top : 0, hb.height ? H - hb.top : 0, 172 + safeBottom());
    this.botY = -H / 2 + clear + 12 + this.hgt / 2;
    if (this.y === undefined) this.y = this.botY;
  }
  // đặt thiệp ở phía (trên/dưới) còn nhiều chỗ trống hơn để không che món quà
  place(gy, gr) {
    if (this.wide) { this.side = 'corner'; return; }
    const spaceTop = (this.topY - this.hgt / 2) - (gy + gr), spaceBot = (gy - gr) - (this.botY + this.hgt / 2 + this.hgt * 0.22);
    if (!this.side) this.side = spaceBot >= spaceTop ? 'bot' : 'top';
    else if (this.side === 'bot' && spaceTop > spaceBot + 50) this.side = 'top';
    else if (this.side === 'top' && spaceBot > spaceTop + 50) this.side = 'bot';
  }
  update(dt, time) {
    const prevK = this.k;
    this.k += (this.target - this.k) * (1 - Math.pow(0.003, dt));
    if (prevK < 0.02 && this.target === 1) { this.y = this.side === 'top' ? this.topY : this.botY; this.age = 0; } // hiện ra tại chỗ, không trượt từ phía kia
    this.age += dt;
    const ty = this.wide ? H / 2 - safeTop() - 76 - this.hgt * 0.22 - this.hgt / 2 : this.side === 'top' ? this.topY : this.botY;
    this.y += (ty - this.y) * (1 - Math.pow(0.004, dt));
    const x = this.wide ? W / 2 - this.w / 2 - 20 : 0;
    const k = this.k, pop = 1 - Math.pow(1 - k, 3);
    this.root.visible = k > 0.01;
    this.mesh.material.opacity = Math.min(1, k * 1.3);
    const sc = 0.82 + 0.18 * pop + Math.sin(Math.min(1, k) * Math.PI) * 0.04;
    const yy = this.y + (1 - pop) * (this.side === 'top' ? 30 : -30);
    this.root.position.set(x, yy, 2);
    this.root.scale.setScalar(sc);
    this.root.rotation.z = (1 - pop) * (this.side === 'top' ? -0.06 : 0.06);
    this.mesh.scale.set(this.w, this.hgt, 1);
    // ông già Noel trồi lên từ đáy khung rồi vẫy tay
    const rise = this.target ? outBack(clamp01((this.age - 0.35) / 0.7)) : pop;
    const sz = this.hgt * 0.74, bottom = -this.hgt / 2 + 10;
    this.santa.scale.setScalar(sz);
    this.santa.position.set(this.w / 2 - this.w * (this.santaFrac || 0.28) * 0.5 - 12, bottom - 0.1 * sz - (1 - rise) * sz * 1.7, 400);
    this.santa.rotation.set(0.12, -0.38, 0);
    this.santa.visible = rise > 0.01;
    animateSanta(this.santa, time);
    this.clip.constant = -(yy + bottom * sc);
  }
}
function safeBottom() { return parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sab')) || 0; }

/* ------------------------------------------------------------------ */
/* Bàn tay                                                             */
/* ------------------------------------------------------------------ */
const hand = { present: false, lastSeen: -1e9, open: true, pos: new THREE.Vector2(), angle: 0, size: 160, tiltX: 0, tiltY: 0, palm: new THREE.Vector2(), init: false, closedSince: 0 };
if (params.has('debug')) window.__ar = { detector: () => detector, hand: () => hand, st: () => st };
let lastVideoTime = -1;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

class OneEuro {
  constructor(minCutoff = 1.0, beta = 0.015, dCutoff = 1.0) { Object.assign(this, { minCutoff, beta, dCutoff, x: null, dx: 0, t: 0 }); }
  static a(cutoff, dt) { const r = 2 * Math.PI * cutoff * dt; return r / (r + 1); }
  filter(x, t) {
    if (this.x === null || t - this.t > 0.6) { this.x = x; this.dx = 0; this.t = t; return x; }
    const dt = Math.max(1e-3, t - this.t); this.t = t;
    const dx = (x - this.x) / dt;
    this.dx += OneEuro.a(this.dCutoff, dt) * (dx - this.dx);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.dx);
    this.x += OneEuro.a(cutoff, dt) * (x - this.x);
    return this.x;
  }
}
const F = { cx: new OneEuro(1.2, 0.01), cy: new OneEuro(1.2, 0.01), px: new OneEuro(1.2, 0.01), py: new OneEuro(1.2, 0.01), w: new OneEuro(0.6, 0.004), ang: new OneEuro(0.8, 0.3), tx: new OneEuro(0.5, 0.2), ty: new OneEuro(0.5, 0.2) };

let frameId = 0;
function detect(now) {
  if (!modelReady || video.readyState < 2 || video.currentTime === lastVideoTime) return;
  if (detector.mode === 'worker') {
    if (detector.busy && now - detector.busySince < 1000) return;
    lastVideoTime = video.currentTime;
    detector.busy = true; detector.busySince = now;
    const vw = video.videoWidth, vh = video.videoHeight, sc = Math.min(1, 640 / Math.max(vw, vh));
    const opts = sc < 1 ? { resizeWidth: Math.round(vw * sc), resizeHeight: Math.round(vh * sc), resizeQuality: 'low' } : undefined;
    (opts ? createImageBitmap(video, opts).catch(() => createImageBitmap(video)) : createImageBitmap(video))
      .then((bm) => detector.worker.postMessage({ type: 'frame', bitmap: bm, ts: performance.now(), id: ++frameId }, [bm]))
      .catch(() => { detector.busy = false; });
    return;
  }
  lastVideoTime = video.currentTime;
  let res;
  try { res = detector.landmarker.detectForVideo(video, now); } catch (e) { return; }
  handleResult(res.landmarks?.[0], res.worldLandmarks?.[0]);
}

function handleResult(raw, wl) {
  if (!raw) { hand.present = false; return; }
  const lm = raw.map(toWorld);
  const p0 = lm[0], p5 = lm[5], p9 = lm[9], p13 = lm[13], p17 = lm[17];
  const palm = new THREE.Vector2().add(p0).add(p5).add(p9).add(p13).add(p17).multiplyScalar(1 / 5);
  const palmLen = Math.max(dist(p0, p9), dist(p5, p17) * 1.3);
  const tips = [8, 12, 16, 20].reduce((s, i) => s + dist(lm[i], p0), 0) / 4;
  const ratio = tips / dist(p0, p9);
  if (hand.open && ratio < 1.25) { hand.open = false; hand.closedSince = performance.now(); }
  else if (!hand.open && ratio > 1.55) hand.open = true;
  const up = new THREE.Vector2().subVectors(p9, p0).normalize();
  const ang = Math.atan2(-up.x, up.y);
  let tx = 0, ty = 0;
  if (wl) {
    const a = new THREE.Vector3(wl[5].x - wl[0].x, wl[5].y - wl[0].y, wl[5].z - wl[0].z);
    const b = new THREE.Vector3(wl[17].x - wl[0].x, wl[17].y - wl[0].y, wl[17].z - wl[0].z);
    const n = new THREE.Vector3().crossVectors(a, b).normalize();
    if (n.z > 0) n.negate();
    tx = THREE.MathUtils.clamp(n.y * 0.6, -0.3, 0.3);
    ty = THREE.MathUtils.clamp(-n.x * 0.6, -0.4, 0.4) * (vMap.mirror ? -1 : 1);
  }
  const boxW = THREE.MathUtils.clamp(palmLen * 1.35, 80, Math.min(W, H) * 0.42);
  const anchor = palm.clone().addScaledVector(up, palmLen * 0.45);
  const t = performance.now() / 1000;
  const fc = new THREE.Vector2(F.cx.filter(anchor.x, t), F.cy.filter(anchor.y, t));
  const fp = new THREE.Vector2(F.px.filter(palm.x, t), F.py.filter(palm.y, t));
  const fw = F.w.filter(boxW, t), fa = F.ang.filter(ang * 0.4, t);
  const ftx = F.tx.filter(tx, t), fty = F.ty.filter(ty, t);
  if (!hand.init || performance.now() - hand.lastSeen > 800) { hand.pos.copy(fc); hand.angle = fa; hand.size = fw; hand.palm.copy(fp); hand.init = true; }
  hand.target = { center: fc, ang: fa, size: fw, palm: fp, tx: ftx, ty: fty };
  hand.present = true; hand.lastSeen = performance.now();
}

// tay giả lập: mở quà, ngắm 5 giây, nắm tay, xoè ra mở món tiếp theo
function demoPose(t) {
  const size = Math.min(W * 0.4, H * 0.24);
  const center = new THREE.Vector2(Math.sin(t * 0.5) * W * 0.05, H * (+(params.get('handy') || 0.02)) + Math.sin(t * 0.7) * 10); // ?handy=-0.2 : tay thấp
  hand.target = { center, ang: Math.sin(t * 0.6) * 0.06, size, palm: center.clone().add(new THREE.Vector2(0, -size * 0.45)), tx: Math.sin(t * 0.7) * 0.1, ty: Math.sin(t * 0.5) * 0.2 };
  if (!hand.init) { hand.pos.copy(center); hand.size = size; hand.palm.copy(hand.target.palm); hand.init = true; }
  hand.present = true; hand.lastSeen = performance.now();
  const wantClosed = st.phase === 'show' && st.t > 6 && st.t < 7.2;
  if (wantClosed && hand.open) { hand.open = false; hand.closedSince = performance.now(); }
  else if (!wantClosed && !hand.open && st.phase !== 'show') hand.open = true;
}

/* ------------------------------------------------------------------ */
/* Kịch bản: hạt bay vào → thành hộp → rung → bung → món quà → lời chúc */
/* ------------------------------------------------------------------ */
const ease = (t) => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const outCubic = (t) => 1 - Math.pow(1 - t, 3);
const outBack = (t) => { const c = 1.7; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const DUR = { gather: 2.0, form: 0.7, shake: 1.1, stow: 0.75 };

const st = { phase: 'idle', t: 0, time: 0, appear: 0, gift: -1, queueNext: false, yaw: -0.6 };
const OPENED_KEY = 't90-noel-opened';
let opened = new Set();
try { opened = new Set(JSON.parse(localStorage.getItem(OPENED_KEY) || '[]')); } catch (e) {}

function chooseGift() {
  if (FORCE >= 0 && st.gift < 0) return FORCE;
  if (FORCE >= 0) return (st.gift + 1) % GIFTS.length;
  let pool = GIFTS.map((_, i) => i).filter((i) => !opened.has(i) && i !== st.gift);
  if (!pool.length) { opened.clear(); pool = GIFTS.map((_, i) => i).filter((i) => i !== st.gift); }
  return pool[(Math.random() * pool.length) | 0];
}

function goPhase(p) {
  st.phase = p; st.t = 0;
  if (p === 'gather') {
    st.gift = chooseGift();
    giftBox.build(PALETTES[(Math.random() * PALETTES.length) | 0]);
    giftBox.setGift(st.gift);
    giftBox.walls.forEach((w) => (w.rotation.x = 0));
    giftBox.lid.position.set(0, BOX_H, 0); giftBox.lid.rotation.set(0, 0, 0);
    st.yaw = -0.6;
    spawnGather();
    sfx.shimmer(DUR.gather * 0.9);
  } else if (p === 'form') {
    particles.release(hand.size * 0.6);
    formFlash(); sfx.whoosh(0.5, 0.25);
  } else if (p === 'show') {
    burst();
    sfx.pop(); sfx.reveal(); sfx.whoosh(0.9, 0.3, 0, 2400, 300);
    opened.add(st.gift);
    try { localStorage.setItem(OPENED_KEY, JSON.stringify([...opened])); } catch (e) {}
    card.draw(st.gift, opened.size);
  } else if (p === 'stow') {
    card.target = 0; sfx.stow();
  } else if (p === 'idle' || p === 'wait') {
    card.target = 0;
    giftBox.setOpacity(0); giftBox.lineMat.opacity = 0;
    if (giftBox.gift) giftBox.gift.visible = false;
    if (p === 'idle') particles.clear();
  }
}

function spawnGather() {
  giftBox.computeTargets();
  const n = giftBox.targets.length, R = Math.max(W, H) * 0.65, tw = giftBox.targetsWorld;
  const flight = (i, size, color, trail, dmax) => {
    const tk = i * 3;
    const a = Math.random() * Math.PI * 2;
    const sx = Math.cos(a) * R + (Math.random() - 0.5) * 80, sy = Math.sin(a) * R, sz = (Math.random() - 0.3) * 200;
    // điểm điều khiển lệch ngang để hạt bay xoáy
    const sw = (Math.random() < 0.5 ? -1 : 1) * R * (0.35 + Math.random() * 0.4);
    const mx = (sx + tw[tk]) / 2 - Math.sin(a) * sw, my = (sy + tw[tk + 1]) / 2 + Math.cos(a) * sw;
    const delay = Math.pow(Math.random(), 0.8) * dmax;
    particles.seek(sx, sy, sz, mx, my, 0, i, delay, 0.75 + Math.random() * 0.35, size, color, trail);
  };
  for (let i = 0; i < n; i++) flight(i, 9 + Math.random() * 8, pick([C.gold, C.gold, C.white, C.white, C.amber, C.red, C.green]), Math.random() < 0.35 ? 0.55 : 0, DUR.gather - 1.05);
  // sao chổi lớn kéo vệt dài
  for (let k = 0; k < 110; k++) flight((Math.random() * n) | 0, 22 + Math.random() * 16, pick([C.gold, C.white, C.red, C.green, C.ice]), 1, DUR.gather - 1.0);
}

// khung hạt vừa hoá thành hộp: vòng hạt toả ra
function formFlash() {
  const c = new THREE.Vector3(0, BOX_H * 0.5, 0); giftBox.yaw.localToWorld(c);
  const s = hand.size;
  for (let i = 0; i < 320; i++) {
    const a = (i / 320) * Math.PI * 2, sp = s * (1.6 + Math.random() * 1.2);
    particles.spawn(c.x, c.y, c.z, Math.cos(a) * sp, Math.sin(a) * sp, 0, 0.5 + Math.random() * 0.4, 8 + Math.random() * 10, pick([C.gold, C.white, C.ice]), { trail: 0.4 });
  }
  shockAt(c, 0, 0.7); flashMesh.material.opacity = Math.max(flashMesh.material.opacity, 0.35);
}

function shockAt(c, idx, scale = 1, delay = 0) {
  const m = shocks[idx]; m.position.copy(c); m.userData = { t: -delay, scale };
}

function burst() {
  const c = new THREE.Vector3(0, BOX_H * 0.7, 0); giftBox.yaw.localToWorld(c);
  const s = hand.size;
  for (let i = 0; i < 1100; i++) {
    const a = Math.random() * Math.PI * 2, sp = s * (0.9 + Math.random() * 3.6);
    particles.spawn(c.x, c.y, c.z, Math.cos(a) * sp, Math.sin(a) * sp * 0.85 + s * 1.2, (Math.random() - 0.5) * sp, 1.1 + Math.random() * 1.4, 10 + Math.random() * 26, pick(), { grav: s * 2.2, trail: Math.random() < 0.25 ? 0.7 : 0 });
  }
  // cột sao vàng phun lên
  for (let i = 0; i < 240; i++) {
    const sp = s * (2.4 + Math.random() * 3.4);
    particles.spawn(c.x + (Math.random() - 0.5) * s * 0.4, c.y, c.z, (Math.random() - 0.5) * s * 1.6, sp, 0, 1.5 + Math.random() * 1.2, 8 + Math.random() * 14, pick([C.gold, C.gold, C.white]), { grav: s * 1.3, trail: Math.random() < 0.4 ? 0.8 : 0 });
  }
  // lõi sáng rực
  for (let i = 0; i < 40; i++) particles.spawn(c.x, c.y, c.z + 10, (Math.random() - 0.5) * s * 0.3, (Math.random() - 0.5) * s * 0.3, 0, 0.35 + Math.random() * 0.3, 60 + Math.random() * 70, C.white);
  shockAt(c, 0, 1.6); shockAt(c, 1, 2.2, 0.08); shockAt(c, 2, 2.8, 0.18);
  flashMesh.material.opacity = 0.9;
}

// pháo hoa nhỏ quanh món quà (tránh vùng món quà)
function firework(gc, s) {
  let x, y, tries = 0;
  do { x = (Math.random() - 0.5) * W * 0.9; y = (Math.random() - 0.5) * H * 0.75; tries++; } while (Math.hypot(x - gc.x, y - gc.y) < s * 1.25 && tries < 8);
  const col = pick([C.gold, C.red, C.green, C.ice, C.white]), col2 = pick([C.gold, C.white]);
  const n = 90, sp = s * (0.9 + Math.random() * 0.6);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.1, r = sp * (0.85 + Math.random() * 0.3);
    particles.spawn(x, y, -20, Math.cos(a) * r, Math.sin(a) * r, 0, 0.9 + Math.random() * 0.6, 7 + Math.random() * 8, i % 4 ? col : col2, { grav: s * 0.6, trail: i % 3 ? 0 : 0.5 });
  }
  particles.spawn(x, y, -20, 0, 0, 0, 0.3, 70, C.white);
  sfx.crackle(0.06);
}

let lastT = performance.now();
let captureNext = false;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - lastT) / 1000) * SPEED; lastT = now;
  frame(dt, now, true);
}
// ?debug : __ar.advance(giây) chạy nhanh kịch bản theo bước cố định để kiểm tra
if (params.has('debug')) window.__ar.advance = (sec) => { for (let x = 0; x < sec; x += 1 / 30) frame(1 / 30, performance.now(), x + 1 / 30 >= sec); return st.phase + ' ' + st.t.toFixed(2); };
function frame(dt, now, draw) {
  st.time += dt; st.t += dt;
  if (DEMO) demoPose(st.time); else detect(now);

  const visible = hand.present || performance.now() - hand.lastSeen < 700;
  if (hand.target) {
    const k = 1 - Math.pow(1e-6, dt);
    hand.pos.lerp(hand.target.center, k); hand.palm.lerp(hand.target.palm, k);
    hand.angle += (hand.target.ang - hand.angle) * k; hand.size += (hand.target.size - hand.size) * k;
    hand.tiltX += (hand.target.tx - hand.tiltX) * k; hand.tiltY += (hand.target.ty - hand.tiltY) * k;
  }
  st.appear += ((visible ? 1 : 0) - st.appear) * (1 - Math.pow(0.003, dt));
  const lost = performance.now() - hand.lastSeen > 2500;
  const fist = !hand.open && performance.now() - hand.closedSince > 300;

  if (sceneReady && (modelReady || DEMO)) {
    switch (st.phase) {
      case 'idle': if (visible && hand.present && hand.open && hand.init) goPhase('gather'); break;
      case 'gather': if (st.t >= DUR.gather) goPhase('form'); break;
      case 'form': if (st.t >= DUR.form) goPhase('shake'); break;
      case 'shake': if (st.t >= DUR.shake) goPhase('show'); break;
      case 'show':
        if (st.t > 1.2) card.target = visible ? 1 : 0;
        if (visible && fist && st.t > 2) goPhase('stow');
        break;
      case 'stow': if (st.t >= DUR.stow) { if (st.queueNext) { st.queueNext = false; goPhase('gather'); } else goPhase('wait'); } break;
      case 'wait': if (visible && hand.open) goPhase('gather'); break;
    }
    if (lost && st.phase !== 'idle' && !DEMO) goPhase('idle');
    updateVisuals(dt, visible);
  }
  updateHud(visible);
  if (!draw) return;

  renderer.clear();
  renderer.render(bgScene, bgCam);
  renderer.clearDepth();
  renderer.render(scene, cam);
  renderer.clearDepth();
  renderer.render(ovScene, ovCam);
  if (DEMO || video.readyState >= 2) warmFrames++;
  if (captureNext) { captureNext = false; canvas.toBlob((blob) => { if (blob) openPreview(blob, 'image'); }, 'image/jpeg', 0.92); }
}

function updateVisuals(dt, visible) {
  const P = st.phase, t = st.t, a = st.appear, s = hand.size;
  const gb = giftBox;
  // đặt hộp theo bàn tay
  gb.anchor.position.set(hand.pos.x, hand.pos.y, 0);
  gb.anchor.rotation.z = hand.angle;
  gb.anchor.scale.setScalar(s * (0.85 + 0.15 * a));
  gb.anchor.visible = a > 0.02;
  gb.tilt.rotation.set(0.42 + hand.tiltX, hand.tiltY, 0);
  st.yaw += dt * (P === 'show' ? 0 : 0.35);
  gb.yaw.rotation.y = -0.6 + Math.sin(st.time * 0.6) * 0.28 + (P === 'gather' ? (1 - t / DUR.gather) * 0.8 : 0);

  // khung sáng
  let lineO = 0;
  if (P === 'gather') lineO = clamp01((t - 0.7) / (DUR.gather - 0.7));
  else if (P === 'form') lineO = 0.9 * (1 - t / DUR.form);
  gb.lineMat.opacity = lineO * a;
  gb.lines.visible = gb.lineMat.opacity > 0.01;

  // thân hộp
  let boxO = 0, wobble = 0, open = 0;
  if (P === 'form') boxO = outCubic(clamp01(t / DUR.form));
  else if (P === 'shake') { boxO = 1; wobble = clamp01(t / DUR.shake); }
  else if (P === 'show') { open = clamp01(t / 0.55); boxO = 1 - clamp01((t - 1.1) / 0.6); }
  gb.setOpacity(boxO * a);
  const formScale = P === 'form' ? 1.12 - 0.12 * outBack(clamp01(t / DUR.form)) : 1;
  gb.box.scale.setScalar(formScale);
  const w = wobble * wobble;
  gb.box.rotation.set(Math.sin(st.time * 31) * 0.05 * w, 0, Math.sin(st.time * 23) * 0.07 * w);
  gb.box.position.y = Math.abs(Math.sin(st.time * 14)) * 0.05 * w;
  // bung hộp
  const wo = outBack(open) * 1.9;
  gb.walls.forEach((h) => (h.rotation.x = wo));
  if (P === 'show') {
    const lu = outCubic(clamp01(t / 0.9));
    gb.lid.position.set(lu * 0.5, BOX_H + lu * 1.5 - Math.max(0, t - 0.5) * 0.6, lu * 0.2);
    gb.lid.rotation.set(-lu * 1.1, lu * 0.6, -lu * 0.9);
  }
  // ánh sáng trong hộp
  let innerO = 0;
  if (P === 'shake') innerO = wobble * (0.55 + 0.25 * Math.sin(st.time * 40));
  else if (P === 'show') innerO = 1 - clamp01(t / 0.9);
  gb.inner.material.opacity = innerO * a;
  gb.inner.scale.setScalar(1.2 + wobble * 0.6 + (P === 'show' ? t : 0));
  for (let q = P === 'shake' ? Math.floor(dt * 150 * wobble + Math.random()) : 0; q > 0; q--) { // tia lửa từ khe nắp
    const v = new THREE.Vector3((Math.random() - 0.5) * 1.05, BOX_H, (Math.random() < 0.5 ? -1 : 1) * 0.52); if (Math.random() < 0.5) [v.x, v.z] = [v.z, v.x];
    gb.yaw.localToWorld(v);
    particles.spawn(v.x, v.y, v.z, (Math.random() - 0.5) * s, s * (0.4 + Math.random() * 0.8), 0, 0.6 + Math.random() * 0.4, 6 + Math.random() * 8, pick([C.gold, C.white]), { grav: s * 0.8, trail: 0.3 });
  }

  if (P === 'gather' && visible) { // xoáy hạt quanh bàn tay trong lúc gom
    const c0 = gb.yaw.localToWorld(new THREE.Vector3(0, BOX_H * 0.5, 0));
    for (let q = Math.floor(dt * 70 + Math.random()); q > 0; q--) {
      const ang = Math.random() * Math.PI * 2, r = s * (1.0 + Math.random() * 0.5), tg = s * 2.2;
      particles.spawn(c0.x + Math.cos(ang) * r, c0.y + Math.sin(ang) * r, 0, -Math.sin(ang) * tg - Math.cos(ang) * s * 0.6, Math.cos(ang) * tg - Math.sin(ang) * s * 0.6, 0, 0.6 + Math.random() * 0.3, 7 + Math.random() * 7, pick([C.gold, C.white, C.ice, C.red, C.green]), { trail: 0.35 });
    }
  }
  // món quà
  const gift = gb.gift;
  let giftK = 0;
  if (gift) {
    if (P === 'show') {
      const u = clamp01((t - 0.1) / 0.9);
      giftK = outBack(u);
      const rise = outCubic(u);
      gift.visible = true;
      gift.position.y = 0.05 + rise * 0.32 + Math.sin(st.time * 2) * 0.03 * u;
      gift.scale.setScalar(Math.max(0.001, 0.15 + 1.1 * giftK));
      gift.rotation.y += dt * (0.9 + (1 - u) * 6);
    } else if (P === 'stow') {
      const u = ease(clamp01(t / DUR.stow));
      gift.scale.setScalar(Math.max(0.001, 1.25 * (1 - u)));
      gift.position.y = 0.37 * (1 - u) - 0.3 * u;
      gift.rotation.y += dt * (1 + u * 10);
      gift.visible = u < 0.99;
      giftK = 1 - u;
      if (Math.random() < 0.8) {
        const c = new THREE.Vector3(0, 0.6, 0); gb.giftHolder.localToWorld(c);
        particles.spawn(c.x + (Math.random() - 0.5) * s, c.y + (Math.random() - 0.5) * s, 0, 0, 0, 0, 0.6, 8 + Math.random() * 8, pick([C.gold, C.white]), { attract: 18 });
      }
    } else gift.visible = false;
    if (gift.userData.flames) gift.userData.flames.forEach((f, i) => { f.scale.y = 1 + Math.sin(st.time * 18 + i * 2) * 0.12; });
  }
  // vòng sáng, tia sáng, hào quang
  gb.ring.material.opacity = (P === 'show' ? clamp01((t - 0.3) / 0.5) * (0.55 + 0.2 * Math.sin(st.time * 3)) : P === 'stow' ? giftK * 0.6 : 0) * a;
  gb.ring.scale.setScalar(1 + 0.08 * Math.sin(st.time * 2.4));
  const gc = new THREE.Vector3(0, 0.62, 0); gb.giftHolder.localToWorld(gc);
  const raysO = P === 'show' ? clamp01(t / 0.3) * (0.42 + 0.58 * (1 - clamp01((t - 0.5) / 1.6))) : P === 'stow' ? giftK * 0.42 : 0;
  rays.position.set(gc.x, gc.y, gc.z - s * 0.9); rays.scale.setScalar(s * (3.0 + 0.4 * Math.sin(st.time * 1.3)) * (0.6 + 0.4 * giftK));
  rays.rotation.z += dt * 0.25; rays.material.opacity = Math.min(1, raysO * a);
  // quầng sáng: nhen lên ở lòng bàn tay khi hạt đang gom, rực nhất lúc mở quà
  const gatherGlow = P === 'gather' ? clamp01(t / DUR.gather) * 0.55 : P === 'form' ? 0.55 * (1 - t / DUR.form) : P === 'shake' ? 0.3 + 0.3 * clamp01(t / DUR.shake) : 0;
  const hp = P === 'gather' || P === 'form' || P === 'shake' ? gb.yaw.localToWorld(new THREE.Vector3(0, BOX_H * 0.5, 0)) : gc;
  halo.position.set(hp.x, hp.y, hp.z - s * 0.8); halo.scale.setScalar(s * (2.4 + 0.15 * Math.sin(st.time * 5)));
  halo.material.opacity = Math.min(1, Math.max(raysO * 0.95, gatherGlow)) * a;
  // sóng sáng
  for (const m of shocks) {
    const d = m.userData; if (d.t === undefined || d.t > 1.2) { m.visible = false; continue; }
    d.t += dt; const u = clamp01(d.t / 0.75);
    m.visible = d.t > 0 && u < 1;
    m.scale.setScalar(s * d.scale * (0.2 + 2.2 * outCubic(u)));
    m.material.opacity = (1 - u) * (1 - u) * a;
  }
  // pháo hoa nhỏ trong lúc trưng quà
  if (P === 'show' && visible && t > 0.5 && t < 8 && Math.random() < dt * 1.6) firework(gc, s);

  // lấp lánh quanh món quà
  if (P === 'show' && visible && t > 0.6) {
    for (let q = Math.floor(dt * 90 + Math.random()); q > 0; q--) {
      const ang = Math.random() * Math.PI * 2, r = s * (0.45 + Math.random() * 0.4);
      particles.spawn(gc.x + Math.cos(ang) * r, gc.y + Math.sin(ang) * r * 0.9, 40, 0, s * 0.18, 0, 1 + Math.random(), 8 + Math.random() * 12, pick([C.gold, C.white, C.white, C.red, C.green]));
    }
    // dải sao xoắn ốc bay quanh món quà
    const sa = st.time * 4;
    for (const o of [0, Math.PI]) {
      const r = s * 0.7;
      particles.spawn(gc.x + Math.cos(sa + o) * r, gc.y + Math.sin(sa * 0.5) * s * 0.35, Math.sin(sa + o) * r, 0, s * 0.1, 0, 0.7, 12 + Math.random() * 6, o ? C.gold : C.ice);
    }
  }
  particles.target.set(hand.palm.x, hand.palm.y, 0);
  particles.update(dt, gb.computeTargets());
  snow.update(dt, st.time);
  card.place(gc.y, s * 0.75);
  card.update(dt, st.time);
  flashMesh.material.opacity *= Math.pow(0.02, dt);
}

/* ------------------------------------------------------------------ */
/* HUD                                                                 */
/* ------------------------------------------------------------------ */
const hintEl = $('hint'), hintText = $('hintText'), guide = $('handGuide');
let hintMsg = '';
function setHint(msg) {
  if (msg === hintMsg) return; hintMsg = msg;
  hintEl.classList.toggle('hide', !msg);
  if (msg) hintText.textContent = msg;
}
let arLoadKey = '';
function updateArLoad(force) {
  let text = '';
  if (arLoading.cam) text = 'Đang mở camera…';
  else if (!sceneReady) text = 'Đang gói quà…';
  else if (!modelReady) text = modelError ? 'Không tải được bộ nhận diện. Kiểm tra mạng rồi tải lại trang.' : (modelProgress < 0.8 ? 'Đang tải bộ nhận diện bàn tay…' : 'Đang khởi động AR…');
  else if (warmFrames < 18) text = 'Đang thắp đèn cây thông…';
  const p = (arLoading.cam ? 0 : 0.12) + 0.55 * modelProgress + (sceneReady ? 0.15 : 0) + 0.18 * Math.min(1, warmFrames / 18);
  const key = text + '|' + Math.round(p * 50);
  if (key === arLoadKey && !force) return; arLoadKey = key;
  const el = $('arLoad');
  const show = !!text;
  if (show && !arLoadShown) { el.classList.remove('gone'); loadFx.start(); }
  if (!show && arLoadShown) { el.classList.add('gone'); setTimeout(() => { if (el.classList.contains('gone')) loadFx.stop(); }, 900); }
  if (show) loadFx.start();
  arLoadShown = show;
  loadFx.setProgress(p);
  if (text) $('arLoadText').textContent = text;
  $('arLoadPct').textContent = Math.round(Math.min(1, p) * 100) + '%';
}
function updateHud(visible) {
  updateArLoad();
  const loading = arLoadShown && !$('arLoad').hidden;
  const P = st.phase;
  guide.classList.toggle('hide', visible || DEMO || loading || P !== 'idle');
  $('nextBtn').classList.toggle('show', P === 'show' && st.t > 1.5);
  if (loading) setHint('');
  else if (P === 'idle') setHint(visible && !hand.open ? 'Xoè bàn tay ra nhé' : 'Đưa bàn tay vào khung hình');
  else if (P === 'gather' || P === 'form') setHint('Giữ yên tay, hộp quà đang tới…');
  else if (P === 'shake') setHint('');
  else if (P === 'show') setHint(st.t < 2 ? '' : st.t < 9 ? 'Nắm tay: cất quà · Xoè: quà mới' : '');
  else if (P === 'wait' || P === 'stow') setHint('Xoè tay để mở hộp quà tiếp theo');
}

/* ------------------------------------------------------------------ */
/* Chụp ảnh / quay video                                               */
/* ------------------------------------------------------------------ */
const shutter = $('shutter'), ringProg = $('ringProg');
const MAX_REC = 15;
let pressTimer = null, recorder = null, recChunks = [], recStart = 0, recRAF = 0, pressed = false;
function pickMime() {
  const list = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  return list.find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported?.(m)) || '';
}
shutter.addEventListener('pointerdown', (e) => {
  if (!renderer) return;
  e.preventDefault(); pressed = true;
  try { shutter.setPointerCapture(e.pointerId); } catch {}
  pressTimer = setTimeout(() => { pressTimer = null; startRec(); }, 350);
});
const release = () => {
  if (!pressed) return; pressed = false;
  if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; takePhoto(); }
  else stopRec();
};
shutter.addEventListener('pointerup', release);
shutter.addEventListener('pointercancel', release);
shutter.addEventListener('contextmenu', (e) => e.preventDefault());
function takePhoto() {
  $('flash').classList.remove('go'); void $('flash').offsetWidth; $('flash').classList.add('go');
  captureNext = true;
}
function startRec() {
  if (!canvas.captureStream || !window.MediaRecorder) { takePhoto(); return; }
  const mime = pickMime();
  try { recorder = new MediaRecorder(canvas.captureStream(30), mime ? { mimeType: mime, videoBitsPerSecond: 6e6 } : undefined); }
  catch { recorder = new MediaRecorder(canvas.captureStream(30)); }
  recChunks = [];
  recorder.ondataavailable = (e) => e.data.size && recChunks.push(e.data);
  recorder.onstop = () => { const type = recorder.mimeType || mime || 'video/webm'; openPreview(new Blob(recChunks, { type }), 'video'); };
  recorder.start(250);
  recStart = performance.now();
  shutter.classList.add('rec'); $('recBadge').hidden = false; $('shutterTip').style.opacity = 0;
  const tick = () => {
    const t = (performance.now() - recStart) / 1000;
    ringProg.style.strokeDashoffset = String(289 * (1 - Math.min(1, t / MAX_REC)));
    $('recTime').textContent = '00:' + String(Math.floor(t)).padStart(2, '0');
    if (t >= MAX_REC) { pressed = false; stopRec(); return; }
    recRAF = requestAnimationFrame(tick);
  };
  tick();
}
function stopRec() {
  cancelAnimationFrame(recRAF);
  shutter.classList.remove('rec'); $('recBadge').hidden = true; ringProg.style.strokeDashoffset = '289';
  if (recorder && recorder.state !== 'inactive') recorder.stop();
}
let pvUrl = null, pvFile = null;
function openPreview(blob, kind) {
  if (pvUrl) URL.revokeObjectURL(pvUrl);
  pvUrl = URL.createObjectURL(blob);
  const ext = kind === 'image' ? 'jpg' : (blob.type.includes('mp4') ? 'mp4' : 'webm');
  const name = `qua-noel-t90.${ext}`;
  pvFile = new File([blob], name, { type: blob.type || (kind === 'image' ? 'image/jpeg' : 'video/webm') });
  const box = $('pvMedia'); box.textContent = '';
  const el = document.createElement(kind === 'image' ? 'img' : 'video');
  el.src = pvUrl;
  if (kind === 'video') { el.controls = true; el.autoplay = true; el.loop = true; el.muted = true; el.playsInline = true; }
  box.appendChild(el);
  const save = $('pvSave'); save.href = pvUrl; save.download = name;
  $('pvShare').hidden = !navigator.canShare?.({ files: [pvFile] });
  show('preview');
}
$('pvShare').addEventListener('click', async () => {
  const d = st.gift >= 0 ? GIFTS[st.gift] : null;
  try { await navigator.share({ files: [pvFile], title: 'Hộp quà Noel AR · t90', text: d ? `Mình mở được "${d.n}": ${d.g}` : 'Giáng sinh an lành!' }); } catch (e) {}
});
$('pvClose').addEventListener('click', () => show('ar'));

/* ------------------------------------------------------------------ */
/* Chế độ xem 20 món quà (kiểm tra mô hình)                            */
/* ------------------------------------------------------------------ */
function startGallery() {
  $('arLoad').hidden = true; document.body.classList.add('gallery');
  const page = +(params.get('page') || 0), per = 20, cols = 5, rows = 4;
  const items = [];
  const labels = document.createElement('div'); labels.className = 'gal-labels'; document.body.appendChild(labels);
  for (let k = 0; k < per; k++) {
    const i = page * per + k; if (i >= GIFTS.length) break;
    const g = buildGift(i);
    const cx = (k % cols + 0.5) / cols * W - W / 2, cy = H / 2 - (Math.floor(k / cols) + 0.5) / rows * H;
    const cell = Math.min(W / cols, H / rows) * 0.62;
    g.position.set(cx, cy - cell * 0.45, 0); g.scale.setScalar(cell); g.rotation.x = 0.25;
    scene.add(g); items.push(g);
    const l = document.createElement('span'); l.textContent = `${i + 1}. ${GIFTS[i].n}`;
    l.style.left = ((k % cols + 0.5) / cols * 100) + '%'; l.style.top = ((Math.floor(k / cols) + 0.93) / rows * 100) + '%';
    labels.appendChild(l);
  }
  const tick = (now) => {
    requestAnimationFrame(tick);
    items.forEach((g, i) => (g.rotation.y = -0.5 + Math.sin(now / 1500 + i) * 0.5));
    renderer.clear(); renderer.render(bgScene, bgCam); renderer.clearDepth(); renderer.render(scene, cam);
  };
  requestAnimationFrame(tick);
}

const AUTO = params.has('autostart') || DEMO || GALLERY;
// intro mèo t90 ghép từ hạt sáng (bỏ qua khi kiểm tra hoặc ?nointro)
if (AUTO || params.has('nointro')) { $('intro').remove(); show('landing'); }
else runIntro({ root: $('intro'), sfx, onExit: () => show('landing') }).then((api) => { if (params.has('debug')) window.__intro = api; });
if (AUTO) setTimeout(() => $('startBtn').click(), 300);
