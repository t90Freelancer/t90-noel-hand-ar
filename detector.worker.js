// Nhận diện bàn tay chạy trong Web Worker để không chặn khung hình hiển thị
import { FilesetResolver, HandLandmarker } from './lib/vision_bundle.mjs';

let landmarker = null;

async function fetchWithProgress(url) {
  const res = await fetch(url);
  const total = +res.headers.get('content-length') || 0;
  if (!res.body || !total) return new Uint8Array(await res.arrayBuffer());
  const reader = res.body.getReader();
  const chunks = []; let got = 0, last = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value); got += value.length;
    const p = got / total;
    if (p - last > 0.02) { last = p; postMessage({ type: 'progress', p }); }
  }
  const out = new Uint8Array(got); let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

async function init(base) {
  const model = await fetchWithProgress(base + 'lib/hand_landmarker.task');
  postMessage({ type: 'progress', p: 1, stage: 'wasm' });
  const fileset = await FilesetResolver.forVisionTasks(base + 'lib/wasm', true);
  const opts = (delegate) => ({
    baseOptions: { modelAssetBuffer: model, delegate },
    runningMode: 'VIDEO', numHands: 1,
    minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5,
  });
  let delegate = 'GPU';
  try { landmarker = await HandLandmarker.createFromOptions(fileset, opts('GPU')); }
  catch (e) { delegate = 'CPU'; landmarker = await HandLandmarker.createFromOptions(fileset, opts('CPU')); }
  // chạy thử vài khung trống để GPU biên dịch xong trước khi bật camera (tránh giật lúc đầu)
  try {
    const oc = new OffscreenCanvas(320, 240); const g = oc.getContext('2d'); g.fillStyle = '#777'; g.fillRect(0, 0, 320, 240);
    for (let i = 0; i < 3; i++) landmarker.detectForVideo(oc, i + 1);
  } catch (e) { /* bỏ qua */ }
  postMessage({ type: 'ready', delegate });
}

onmessage = async (e) => {
  const d = e.data;
  if (d.type === 'init') {
    try { await init(d.base); } catch (err) { postMessage({ type: 'error', message: String(err && err.message || err) }); }
  } else if (d.type === 'frame') {
    let lm = null, world = null;
    try {
      const r = landmarker.detectForVideo(d.bitmap, d.ts);
      if (r.landmarks && r.landmarks.length) { lm = r.landmarks[0]; world = r.worldLandmarks?.[0] || null; }
    } catch (err) { /* bỏ qua khung lỗi */ }
    d.bitmap.close();
    postMessage({ type: 'result', id: d.id, lm, world });
  }
};
