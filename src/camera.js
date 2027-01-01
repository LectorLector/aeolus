import { FilesetResolver, HandLandmarker } from './vendor-vision.mjs';
import { asset } from './assets.js';
export class Camera {
  constructor() { this.video = document.createElement('video'); this.video.playsInline = true; this.video.muted = true; this.cv = document.createElement('canvas'); this.rot = 0; this.mirror = true; this.fps = 0; this.ms = 0; this.last = -1; }
  async model() {
    return this.lmk ??= await (this.loading ??= (async () => {
      const files = { wasmLoaderPath: await asset.url('vision_wasm_internal.js', 'text/javascript'), wasmBinaryPath: await asset.url('vision_wasm_internal.wasm', 'application/wasm') };
      const buf = new Uint8Array(await asset.bytes('hand_landmarker.task'));
      const mk = delegate => HandLandmarker.createFromOptions(files, { baseOptions: { modelAssetBuffer: buf.slice(), delegate }, runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: .5, minHandPresenceConfidence: .5, minTrackingConfidence: .45 });
      try { const m = await mk('GPU'); this.delegate = 'GPU'; return m; } catch (e) { console.warn('GPU 無法使用，改用 CPU', e); this.delegate = 'CPU'; return mk('CPU'); }
    })().catch(e => { this.loading = null; throw e; }));
  }
  async list() { return (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput'); }
  async open(id) {
    if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error(), { name: 'NoApi' });
    const v = { width: { ideal: 960 }, height: { ideal: 540 }, frameRate: { ideal: 60 } };
    const turn = this.turn = (this.turn || 0) + 1; this.close(); // 有些鏡頭同時只能開一個，先關再開
    let s;
    try { s = await navigator.mediaDevices.getUserMedia({ audio: false, video: id ? { ...v, deviceId: { exact: id } } : { ...v, facingMode: 'user' } }); }
    catch (e) { if (!id || !['OverconstrainedError', 'NotFoundError'].includes(e.name)) throw e; s = await navigator.mediaDevices.getUserMedia({ audio: false, video: v }); }
    if (turn !== this.turn) { s.getTracks().forEach(t => t.stop()); return false; }
    this.stream = s; this.video.srcObject = s; await this.video.play();
    const tr = s.getVideoTracks()[0]; this.id = tr.getSettings().deviceId; tr.onended = () => this.stream === s && this.onlost?.();
    return true;
  }
  close() { this.stream?.getTracks().forEach(t => t.stop()); this.stream = null; this.video.srcObject = null; this.last = -1; }
  get ready() { return !!this.stream && this.video.readyState >= 2 && this.video.videoWidth > 0; }
  get aspect() { if (!this.ready) return 16 / 9; const a = this.video.videoWidth / this.video.videoHeight; return this.rot % 180 ? 1 / a : a; }
  get source() { // 轉過方向的畫面
    if (!this.rot) return this.video;
    const v = this.video, side = this.rot % 180, w = side ? v.videoHeight : v.videoWidth, h = side ? v.videoWidth : v.videoHeight, c = this.cv; if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const g = c.getContext('2d'); g.save(); g.translate(w / 2, h / 2); g.rotate(this.rot * Math.PI / 180); g.drawImage(v, -v.videoWidth / 2, -v.videoHeight / 2); g.restore(); return c;
  }
  detect(now) { // 有新畫面才算，回傳 null 代表這一格沒有新畫面
    if (!this.ready || !this.lmk || this.video.currentTime === this.last) return null;
    this.last = this.video.currentTime; const t0 = performance.now(), r = this.lmk.detectForVideo(this.source, now), t1 = performance.now();
    this.ms = Math.round(this.ms * .8 + (t1 - t0) * .2); if (this.pt) this.f = (this.f || 30) * .9 + 1000 / Math.max(now - this.pt, 1) * .1; this.pt = now; this.fps = Math.round(this.f || 0);
    const a = this.aspect; return r.landmarks.map((lm, i) => ({ side: r.handedness[i]?.[0]?.categoryName, lm: lm.map(p => ({ x: (this.mirror ? 1 - p.x : p.x) * a, y: p.y, z: p.z * a })) }));
  }
}
