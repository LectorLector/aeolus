(() => {
  // src/assets.js
  var embedded = (n2) => document.getElementById("asset:" + n2);
  var bytes = async (n2) => {
    const el3 = typeof document !== "undefined" && embedded(n2);
    if (el3) return Uint8Array.from(atob(el3.textContent.trim()), (c2) => c2.charCodeAt(0)).buffer;
    const r2 = await fetch("assets/" + n2);
    if (!r2.ok) throw new Error(`讀不到 ${n2}（${r2.status}）`);
    return r2.arrayBuffer();
  };
  var asset = {
    bytes,
    url: async (n2, type) => embedded(n2) ? URL.createObjectURL(new Blob([await bytes(n2)], { type })) : new URL("assets/" + n2, location.href).href
  };

  // src/audio.js
  var midiHz = (m2) => 440 * 2 ** ((m2 - 69) / 12);
  var NAMES = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];
  var noteName = (m2) => NAMES[(m2 % 12 + 12) % 12] + (Math.floor(m2 / 12) - 1);
  var Sound = class {
    constructor() {
      const c2 = this.ctx = new AudioContext({ latencyHint: "interactive" });
      this.out = c2.createGain();
      this.out.gain.value = 0.85;
      const lim = c2.createDynamicsCompressor();
      lim.threshold.value = -10;
      lim.ratio.value = 8;
      lim.attack.value = 3e-3;
      lim.release.value = 0.2;
      lim.knee.value = 8;
      this.out.connect(lim).connect(c2.destination);
      this.meter = c2.createAnalyser();
      this.meter.fftSize = 2048;
      lim.connect(this.meter);
      this.rev = c2.createConvolver();
      this.rev.buffer = this.#room(2.6);
      const rg = c2.createGain();
      rg.gain.value = 0.55;
      this.rev.connect(rg).connect(this.out);
      this.piano = null;
      this.cache = /* @__PURE__ */ new Map();
      this.bus = { piano: this.#bus(0.95, 0.16), string: this.#bus(0.9, 0.2), body: this.#body(), drive: this.#drive(), bell: this.#bus(0.5, 0.5), lead: this.#bus(0.4, 0.32), pad: this.#bus(0.5, 0.45) };
    }
    heard(m2, vel, soft = false, t2 = this.now) {
      this.onnote?.(m2, vel, soft, Math.max(0, t2 - this.now));
    }
    // 圖版靠這個知道彈了什麼
    resume() {
      return this.ctx.resume();
    }
    get now() {
      return this.ctx.currentTime;
    }
    volume(v2) {
      this.out.gain.setTargetAtTime(v2, this.now, 0.02);
    }
    #bus(dry, wet) {
      const g3 = this.ctx.createGain(), d2 = this.ctx.createGain(), w2 = this.ctx.createGain();
      d2.gain.value = dry;
      w2.gain.value = wet;
      g3.connect(d2).connect(this.out);
      g3.connect(w2).connect(this.rev);
      return g3;
    }
    #room(sec) {
      const r2 = this.ctx.sampleRate, n2 = r2 * sec | 0, b2 = this.ctx.createBuffer(2, n2, r2);
      for (let ch2 = 0; ch2 < 2; ch2++) {
        const d2 = b2.getChannelData(ch2);
        let lp = 0;
        for (let i2 = 0; i2 < n2; i2++) {
          const t2 = i2 / n2;
          lp += (Math.random() * 2 - 1 - lp) * (0.65 - 0.5 * t2);
          d2[i2] = lp * (1 - t2) ** 3.2 * Math.min(1, i2 / (r2 * 6e-3)) * 0.5;
        }
      }
      return b2;
    }
    #eq(type, f2, q2, gain) {
      const b2 = this.ctx.createBiquadFilter();
      b2.type = type;
      b2.frequency.value = f2;
      b2.Q.value = q2;
      b2.gain.value = gain;
      return b2;
    }
    #chain(target, ...nodes) {
      for (let i2 = 0; i2 < nodes.length - 1; i2++) nodes[i2].connect(nodes[i2 + 1]);
      nodes.at(-1).connect(target);
      return nodes[0];
    }
    #body() {
      return this.#chain(this.#bus(0.95, 0.16), this.ctx.createGain(), this.#eq("peaking", 105, 2.2, 6), this.#eq("peaking", 210, 2.5, 4), this.#eq("peaking", 420, 1.5, -2), this.#eq("highshelf", 5200, 0.7, -5));
    }
    #drive() {
      const c2 = this.ctx, pre = c2.createGain(), ws2 = c2.createWaveShaper(), post = c2.createGain(), curve2 = new Float32Array(2049);
      for (let i2 = 0; i2 < 2049; i2++) curve2[i2] = Math.tanh((i2 / 1024 - 1) * 2.2);
      ws2.curve = curve2;
      ws2.oversample = "4x";
      pre.gain.value = 3.2;
      post.gain.value = 0.34;
      return this.#chain(this.#bus(0.9, 0.22), pre, this.#eq("highpass", 90, 0.7, 0), ws2, this.#eq("peaking", 900, 1, 4), this.#eq("lowpass", 3600, 0.8, 0), post);
    }
    async loadPiano() {
      if (this.piano) return this.piano;
      return this.piano = Promise.all(Array.from({ length: 21 }, (_2, i2) => 36 + i2 * 3).map(async (m2) => {
        const f2 = ["C", "Cs", "D", "Ds", "E", "F", "Fs", "G", "Gs", "A", "As", "B"][m2 % 12] + (Math.floor(m2 / 12) - 1);
        return [m2, await this.ctx.decodeAudioData(await asset.bytes(`piano-${f2}.mp3`))];
      })).then((a2) => this.pianoBuf = new Map(a2));
    }
    #play(buf, bus, { t: t2 = this.now, gain = 1, rate = 1, pan = 0, cut = 0 }) {
      const c2 = this.ctx, s2 = c2.createBufferSource(), g3 = c2.createGain(), p2 = c2.createStereoPanner();
      s2.buffer = buf;
      s2.playbackRate.value = rate;
      g3.gain.value = gain;
      p2.pan.value = pan;
      if (cut) {
        const f2 = this.#eq("lowpass", cut, 0.5, 0);
        s2.connect(f2).connect(g3);
      } else s2.connect(g3);
      g3.connect(p2).connect(bus);
      s2.start(Math.max(t2, this.now));
      s2.onended = () => p2.disconnect();
      return { bend: (n2) => s2.playbackRate.setTargetAtTime(rate * 2 ** (n2 / 12), this.now, 0.035), stop: (tau = 0.06, at2 = this.now) => {
        at2 = Math.max(at2, this.now);
        g3.gain.setTargetAtTime(0, at2, tau);
        try {
          s2.stop(at2 + tau * 8);
        } catch {
        }
      } };
    }
    playPiano(m2, vel = 0.7, o2 = {}) {
      if (!this.pianoBuf) return { stop() {
      } };
      this.heard(m2, vel, o2.soft, o2.t);
      const root = Math.min(96, Math.max(36, 36 + Math.round((m2 - 36) / 3) * 3));
      return this.#play(this.pianoBuf.get(root), this.bus.piano, { gain: vel ** 1.5 * 2.2, rate: 2 ** ((m2 - root) / 12), cut: 1400 + vel * vel * 13e3, ...o2 });
    }
    // Karplus-Strong 撥弦。kind: nylon / steel / harp
    string(m2, kind = "steel") {
      const key = kind + m2;
      if (this.cache.has(key)) return this.cache.get(key);
      const r2 = this.ctx.sampleRate, buf = this.ctx.createBuffer(1, r2 * 4 | 0, r2);
      buf.getChannelData(0).set(pluckWave(midiHz(m2), r2, r2 * 4 | 0, kind));
      this.cache.set(key, buf);
      return buf;
    }
    playString(m2, vel = 0.7, { kind = "steel", bus = "body", soft, ...o2 } = {}) {
      this.heard(m2, vel, soft, o2.t);
      return this.#play(this.string(m2, kind), this.bus[bus], { gain: 0.15 + vel * 0.75, cut: 900 + vel * 9e3, ...o2 });
    }
    playBell(m2, vel = 0.5, { t: t2 = this.now, pan = 0 } = {}) {
      this.heard(m2, vel, false, t2);
      const c2 = this.ctx, p2 = c2.createStereoPanner(), f2 = midiHz(m2);
      p2.pan.value = pan;
      p2.connect(this.bus.bell);
      let last;
      for (const [k2, a2, d2] of [[1, 1, 1.8], [2, 0.35, 0.9], [3.01, 0.18, 0.5], [5.4, 0.06, 0.18]]) {
        if (f2 * k2 > 12e3) continue;
        const o2 = c2.createOscillator(), g3 = c2.createGain();
        o2.frequency.value = f2 * k2;
        g3.gain.setValueAtTime(0, t2);
        g3.gain.linearRampToValueAtTime(a2 * vel * 0.5, t2 + 4e-3);
        g3.gain.setTargetAtTime(0, t2 + 4e-3, d2 / 4);
        o2.connect(g3).connect(p2);
        o2.start(t2);
        o2.stop(t2 + d2 * 1.6);
        last ??= o2;
      }
      last.onended = () => p2.disconnect();
    }
  };
  function pluckWave(f2, r2, n2, kind = "steel") {
    const P2 = { nylon: [0.32, 3.2, 0.5], steel: [0.72, 3.8, 0.82], harp: [0.5, 4.2, 0.6] }[kind];
    const out = new Float32Array(n2), S2 = P2[0] > 0.7 ? 0.28 : 0.4;
    const period = r2 / f2 - S2, N3 = Math.max(2, Math.floor(period - 0.3)), frac = period - N3, ap = (1 - frac) / (1 + frac);
    const line = new Float32Array(N3);
    let lp = 0, mean = 0, seed = 12345 + Math.round(f2);
    const rnd = () => (seed = seed * 1103515245 + 12345 & 2147483647) / 1073741823 - 1;
    for (let i2 = 0; i2 < N3; i2++) {
      lp += (rnd() - lp) * P2[0];
      line[i2] = lp;
      mean += lp / N3;
    }
    const src = line.map((v2) => v2 - mean), pick = Math.max(1, Math.round(N3 * (P2[2] > 0.7 ? 0.13 : 0.22)));
    let pk = 0;
    for (let i2 = 0; i2 < N3; i2++) {
      line[i2] = src[i2] - 0.85 * src[(i2 - pick + N3) % N3];
      pk = Math.max(pk, Math.abs(line[i2]));
    }
    const t60 = P2[1] * Math.min(1.25, (220 / f2) ** 0.35), g3 = 10 ** (-3 / (f2 * t60));
    let j2 = 0, prev = 0, ax = 0, ay = 0;
    for (let i2 = 0; i2 < n2; i2++) {
      const x2 = line[j2];
      out[i2] = x2 / pk * 0.7;
      const y2 = ((1 - S2) * x2 + S2 * prev) * g3;
      prev = x2;
      const z2 = ap * y2 + ax - ap * ay;
      ax = y2;
      ay = z2;
      line[j2] = z2;
      j2 = (j2 + 1) % N3;
    }
    const fade = Math.min(n2, r2 * 0.3 | 0);
    for (let i2 = 0; i2 < fade; i2++) out[n2 - 1 - i2] *= i2 / fade;
    return out;
  }

  // src/hands.js
  var TIPS = [4, 8, 12, 16, 20];
  var clamp = (v2, a2 = 0, b2 = 1) => v2 < a2 ? a2 : v2 > b2 ? b2 : v2;
  var lerp = (a2, b2, t2) => a2 + (b2 - a2) * t2;
  var dist = (a2, b2) => Math.hypot(a2.x - b2.x, a2.y - b2.y);
  var mid = (a2, b2) => ({ x: (a2.x + b2.x) / 2, y: (a2.y + b2.y) / 2 });
  var palmSize = (lm) => Math.max(dist(lm[0], lm[9]), dist(lm[5], lm[17]) * 1.2, 0.02);
  var palmCenter = (lm) => ({ x: (lm[0].x + lm[5].x + lm[9].x + lm[17].x) / 4, y: (lm[0].y + lm[5].y + lm[9].y + lm[17].y) / 4 });
  function openness(lm, size) {
    let s2 = 0;
    for (const t2 of [8, 12, 16, 20]) s2 += dist(lm[t2], lm[0]);
    return clamp((s2 / 4 / size - 1.05) / 0.65);
  }
  var pinchGap = (h2) => dist(h2.lm[4], h2.lm[8]) / h2.size;
  var Euro = class {
    constructor() {
      this.x = null;
      this.dx = 0;
    }
    next(x2, dt2, min, beta) {
      if (this.x === null) return this.x = x2;
      const a2 = (fc2) => 1 / (1 + 1 / (2 * Math.PI * fc2 * dt2));
      this.dx += a2(4) * ((x2 - this.x) / dt2 - this.dx);
      this.x += a2(min + beta * Math.abs(this.dx)) * (x2 - this.x);
      return this.x;
    }
  };
  var HandTracker = class {
    constructor() {
      this.hands = [];
      this.n = 0;
    }
    update(raw, t2) {
      const left = raw.map((r2) => ({ ...r2, c: palmCenter(r2.lm) }));
      const pairs = [];
      for (const h2 of this.hands) for (const r2 of left) {
        const p2 = { x: h2.c.x + h2.v.x * Math.min(t2 - h2.t, 0.12), y: h2.c.y + h2.v.y * Math.min(t2 - h2.t, 0.12) };
        pairs.push([Math.min(dist(p2, r2.c), dist(h2.c, r2.c)), h2, r2]);
      }
      pairs.sort((a2, b2) => a2[0] - b2[0]);
      const usedH = /* @__PURE__ */ new Set(), usedR = /* @__PURE__ */ new Set();
      for (const [d2, h2, r2] of pairs) {
        if (usedH.has(h2) || usedR.has(r2) || d2 > 0.55) continue;
        usedH.add(h2);
        usedR.add(r2);
        this.#feed(h2, r2, t2);
      }
      for (const r2 of left) if (!usedR.has(r2)) {
        const h2 = { id: ++this.n, born: t2, t: t2 - 1 / 30, c: r2.c, v: { x: 0, y: 0 }, speed: 0, size: palmSize(r2.lm), f: Array.from({ length: 63 }, () => new Euro()), fresh: true };
        this.#feed(h2, r2, t2);
        h2.v = { x: 0, y: 0 };
        h2.speed = 0;
        this.hands.push(h2);
      }
      this.hands = this.hands.filter((h2) => t2 - h2.t < 0.25);
      for (const h2 of this.hands) h2.seen = h2.t === t2;
      return this.hands;
    }
    #feed(h2, r2, t2) {
      const dt2 = clamp(t2 - h2.t, 1 / 240, 0.25);
      h2.prev = h2.lm ? h2.lm.map((p2) => ({ ...p2 })) : null;
      h2.raw = r2.lm;
      h2.dt = dt2;
      h2.side = r2.side;
      h2.lm = r2.lm.map((p2, i2) => ({ x: h2.f[i2 * 3].next(p2.x, dt2, 2.2, 9), y: h2.f[i2 * 3 + 1].next(p2.y, dt2, 2.2, 9), z: h2.f[i2 * 3 + 2].next(p2.z || 0, dt2, 2, 4) }));
      h2.size = lerp(h2.size, palmSize(h2.lm), clamp(dt2 * 8));
      const c2 = palmCenter(h2.lm), k2 = clamp(dt2 * 22);
      h2.v = { x: lerp(h2.v.x, (c2.x - h2.c.x) / dt2, k2), y: lerp(h2.v.y, (c2.y - h2.c.y) / dt2, k2) };
      h2.speed = Math.hypot(h2.v.x, h2.v.y) / h2.size;
      h2.c = c2;
      h2.t = t2;
      h2.fresh = !h2.prev;
    }
  };
  function segHit(p2, q2, a2, b2) {
    const rx = q2.x - p2.x, ry = q2.y - p2.y, sx = b2.x - a2.x, sy = b2.y - a2.y, d2 = rx * sy - ry * sx;
    if (Math.abs(d2) < 1e-9) return null;
    const t2 = ((a2.x - p2.x) * sy - (a2.y - p2.y) * sx) / d2, u2 = ((a2.x - p2.x) * ry - (a2.y - p2.y) * rx) / d2;
    return t2 >= 0 && t2 <= 1 && u2 >= 0 && u2 <= 1 ? u2 : null;
  }
  function mouseHand(x2, y2, open = true) {
    const s2 = 0.15, P2 = [[0, 0.55], [-0.35, 0.35], [-0.6, 0.1], [-0.8, -0.1], [-0.95, -0.3], [-0.3, -0.35], [-0.34, -0.75], [-0.36, -1], [-0.38, -1.2], [0, -0.42], [0, -0.85], [0, -1.12], [0, -1.35], [0.26, -0.36], [0.3, -0.75], [0.32, -1], [0.34, -1.2], [0.5, -0.2], [0.58, -0.5], [0.62, -0.7], [0.66, -0.9]];
    return { side: "Right", lm: P2.map(([a2, b2], i2) => ({ x: x2 + a2 * s2, y: y2 + (open || i2 < 5 || (i2 - 5) % 4 === 0 ? b2 : -0.15) * s2, z: 0 })) };
  }

  // src/vendor-vision.mjs
  var t = "undefined" != typeof self ? self : {};
  function e(e2, r2) {
    t: {
      for (var n2 = ["CLOSURE_FLAGS"], i2 = t, s2 = 0; s2 < n2.length; s2++) if (null == (i2 = i2[n2[s2]])) {
        n2 = null;
        break t;
      }
      n2 = i2;
    }
    return null != (e2 = n2 && n2[e2]) ? e2 : r2;
  }
  function r(e2, r2) {
    e2 = e2.split(".");
    for (var n2, i2 = t; e2.length && (n2 = e2.shift()); ) e2.length || void 0 === r2 ? i2 = i2[n2] && i2[n2] !== Object.prototype[n2] ? i2[n2] : i2[n2] = {} : i2[n2] = r2;
  }
  function n() {
    throw Error("Invalid UTF8");
  }
  function i(t2, e2) {
    return e2 = String.fromCharCode.apply(null, e2), null == t2 ? e2 : t2 + e2;
  }
  var s;
  var a;
  var o = void 0;
  var h = "undefined" != typeof TextDecoder;
  var u = "undefined" != typeof TextEncoder;
  function c(t2) {
    if (u) t2 = (a ||= new TextEncoder()).encode(t2);
    else {
      let r2 = 0, n2 = new Uint8Array(3 * t2.length);
      for (let i2 = 0; i2 < t2.length; i2++) {
        var e2 = t2.charCodeAt(i2);
        if (e2 < 128) n2[r2++] = e2;
        else {
          if (e2 < 2048) n2[r2++] = e2 >> 6 | 192;
          else {
            if (e2 >= 55296 && e2 <= 57343) {
              if (e2 <= 56319 && i2 < t2.length) {
                let s2 = t2.charCodeAt(++i2);
                if (s2 >= 56320 && s2 <= 57343) {
                  e2 = 1024 * (e2 - 55296) + s2 - 56320 + 65536, n2[r2++] = e2 >> 18 | 240, n2[r2++] = e2 >> 12 & 63 | 128, n2[r2++] = e2 >> 6 & 63 | 128, n2[r2++] = 63 & e2 | 128;
                  continue;
                }
                i2--;
              }
              e2 = 65533;
            }
            n2[r2++] = e2 >> 12 | 224, n2[r2++] = e2 >> 6 & 63 | 128;
          }
          n2[r2++] = 63 & e2 | 128;
        }
      }
      t2 = r2 === n2.length ? n2 : n2.subarray(0, r2);
    }
    return t2;
  }
  var l = e(748402147, true);
  var d = e(1904398745, false);
  function f() {
    var e2 = t.navigator;
    return e2 && (e2 = e2.userAgent) ? e2 : "";
  }
  function p(t2) {
    return p[" "](t2), t2;
  }
  p[" "] = function() {
  };
  var m = {};
  var g = null;
  function v(t2) {
    var e2 = t2.length, r2 = 3 * e2 / 4;
    r2 % 3 ? r2 = Math.floor(r2) : -1 != "=.".indexOf(t2[e2 - 1]) && (r2 = -1 != "=.".indexOf(t2[e2 - 2]) ? r2 - 2 : r2 - 1);
    var n2 = new Uint8Array(r2), i2 = 0;
    return (function(t3, e3) {
      function r3(e4) {
        for (; n3 < t3.length; ) {
          let e5 = t3.charAt(n3++), r4 = g[e5];
          if (null != r4) return r4;
          if (!/^[\s\xa0]*$/.test(e5)) throw Error("Unknown base64 encoding at char: " + e5);
        }
        return e4;
      }
      _();
      for (var n3 = 0; ; ) {
        let t4 = r3(-1), n4 = r3(0), i3 = r3(64), s2 = r3(64);
        if (64 === s2 && -1 === t4) break;
        e3(t4 << 2 | n4 >> 4), 64 != i3 && (e3(n4 << 4 & 240 | i3 >> 2), 64 != s2 && e3(i3 << 6 & 192 | s2));
      }
    })(t2, function(t3) {
      n2[i2++] = t3;
    }), i2 !== r2 ? n2.subarray(0, i2) : n2;
  }
  function _() {
    if (!g) {
      g = {};
      var t2 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789".split(""), e2 = ["+/=", "+/", "-_=", "-_.", "-_"];
      for (let r2 = 0; r2 < 5; r2++) {
        let n2 = t2.concat(e2[r2].split(""));
        m[r2] = n2;
        for (let t3 = 0; t3 < n2.length; t3++) {
          let e3 = n2[t3];
          void 0 === g[e3] && (g[e3] = t3);
        }
      }
    }
  }
  var y = "undefined" != typeof Uint8Array;
  var E = !(-1 != f().indexOf("Trident") || -1 != f().indexOf("MSIE")) && "function" == typeof btoa;
  var w = /[-_.]/g;
  var A = { "-": "+", _: "/", ".": "=" };
  function b(t2) {
    return A[t2] || "";
  }
  function T(t2) {
    if (!E) return v(t2);
    t2 = w.test(t2) ? t2.replace(w, b) : t2, t2 = atob(t2);
    var e2 = new Uint8Array(t2.length);
    for (let r2 = 0; r2 < t2.length; r2++) e2[r2] = t2.charCodeAt(r2);
    return e2;
  }
  function k(t2) {
    return y && null != t2 && t2 instanceof Uint8Array;
  }
  var S = {};
  function L(t2) {
    R(S);
    var e2 = t2.h;
    return null == (e2 = null == e2 || k(e2) ? e2 : "string" == typeof e2 ? T(e2) : null) ? e2 : t2.h = e2;
  }
  var x;
  var F = class {
    j() {
      return new Uint8Array(L(this) || 0);
    }
    constructor(t2, e2) {
      if (R(e2), this.h = t2, null != t2 && 0 === t2.length) throw Error("ByteString should be constructed with non-empty values");
    }
  };
  function I() {
    return x ||= new F(null, S);
  }
  function R(t2) {
    if (t2 !== S) throw Error("illegal external caller");
  }
  function C(t2, e2) {
    t2.__closure__error__context__984382 || (t2.__closure__error__context__984382 = {}), t2.__closure__error__context__984382.severity = e2;
  }
  var O = void 0;
  function P(t2) {
    return C(t2 = Error(t2), "warning"), t2;
  }
  function N(e2, r2) {
    if (null != e2) {
      var n2 = O ??= {}, i2 = n2[e2] || 0;
      i2 >= r2 || (n2[e2] = i2 + 1, C(e2 = Error(), "incident"), (function(e3) {
        t.setTimeout(() => {
          throw e3;
        }, 0);
      })(e2));
    }
  }
  function D() {
    return "function" == typeof BigInt;
  }
  var M = "function" == typeof Symbol && "symbol" == typeof /* @__PURE__ */ Symbol();
  function $(t2, e2, r2 = false) {
    return "function" == typeof Symbol && "symbol" == typeof /* @__PURE__ */ Symbol() ? r2 && Symbol.for && t2 ? Symbol.for(t2) : null != t2 ? Symbol(t2) : /* @__PURE__ */ Symbol() : e2;
  }
  var U;
  var B = $("jas", void 0, true);
  var j = $(void 0, "0di");
  var G = $(void 0, "1oa");
  var H = $(void 0, /* @__PURE__ */ Symbol());
  var V = $(void 0, "0ub");
  var W = $(void 0, "0ubs");
  var K = $(void 0, "0ubsb");
  var X = $(void 0, "0actk");
  var z = $("m_m", "Oa", true);
  var Y = { Fa: { value: 0, configurable: true, writable: true, enumerable: false } };
  var q = Object.defineProperties;
  var J = M ? B : "Fa";
  var Z = [];
  function Q(t2, e2) {
    M || J in t2 || q(t2, Y), t2[J] |= e2;
  }
  function tt(t2, e2) {
    M || J in t2 || q(t2, Y), t2[J] = e2;
  }
  function et(t2) {
    return Q(t2, 34), t2;
  }
  function rt(t2) {
    return Q(t2, 8192), t2;
  }
  function nt(t2, e2) {
    return 2 & e2 && (t2 |= 2), 1 | t2;
  }
  tt(Z, 7), U = Object.freeze(Z);
  var it = {};
  function st(t2) {
    return null != t2 && t2[z] === it;
  }
  function at(t2, e2) {
    return void 0 === e2 ? t2.j !== ot && !!(2 & t2.B[J]) : !!(2 & e2) && t2.j !== ot;
  }
  var ot = {};
  function ht(t2, e2) {
    if (null != t2) {
      if ("string" == typeof t2) t2 = t2 ? new F(t2, S) : I();
      else if (!(t2 instanceof F)) if (k(t2)) t2 = t2.length ? new F(new Uint8Array(t2), S) : I();
      else {
        if (!e2) throw Error();
        t2 = void 0;
      }
    }
    return t2;
  }
  var ut = class {
    constructor(t2, e2, r2) {
      this.h = t2, this.j = e2, this.i = r2;
    }
    next() {
      var t2 = this.h.next();
      return t2.done || (t2.value = this.j.call(this.i, t2.value)), t2;
    }
    [Symbol.iterator]() {
      return this;
    }
  };
  function ct(t2, e2, r2) {
    var n2, i2 = 128 & e2 ? 0 : -1, s2 = t2.length;
    (n2 = !!s2) && (n2 = null != (n2 = t2[s2 - 1]) && "object" == typeof n2 && n2.constructor === Object);
    var a2 = s2 + (n2 ? -1 : 0);
    for (e2 = 128 & e2 ? 1 : 0; e2 < a2; e2++) r2(e2 - i2, t2[e2]);
    if (n2) {
      t2 = t2[s2 - 1];
      for (let e3 in t2) !isNaN(e3) && r2(+e3, t2[e3]);
    }
  }
  Object.freeze({});
  var lt = {};
  function dt(t2) {
    return 128 & t2 ? lt : void 0;
  }
  function ft(t2) {
    return t2.Na = true, t2;
  }
  var pt = ft((t2) => "number" == typeof t2);
  var mt = ft((t2) => "string" == typeof t2);
  var gt = ft((t2) => "boolean" == typeof t2);
  var vt = "function" == typeof t.BigInt && "bigint" == typeof t.BigInt(0);
  function _t(t2) {
    var e2 = t2;
    if (mt(e2)) {
      if (!/^\s*(?:-?[1-9]\d*|0)?\s*$/.test(e2)) throw Error(String(e2));
    } else if (pt(e2) && !Number.isSafeInteger(e2)) throw Error(String(e2));
    return vt ? BigInt(t2) : t2 = gt(t2) ? t2 ? "1" : "0" : mt(t2) ? t2.trim() || "0" : String(t2);
  }
  var yt = ft((t2) => vt ? t2 >= wt && t2 <= bt : "-" === t2[0] ? Tt(t2, Et) : Tt(t2, At));
  var Et = Number.MIN_SAFE_INTEGER.toString();
  var wt = vt ? BigInt(Number.MIN_SAFE_INTEGER) : void 0;
  var At = Number.MAX_SAFE_INTEGER.toString();
  var bt = vt ? BigInt(Number.MAX_SAFE_INTEGER) : void 0;
  function Tt(t2, e2) {
    if (t2.length > e2.length) return false;
    if (t2.length < e2.length || t2 === e2) return true;
    for (let r2 = 0; r2 < t2.length; r2++) {
      let n2 = t2[r2], i2 = e2[r2];
      if (n2 > i2) return false;
      if (n2 < i2) return true;
    }
  }
  var kt;
  var St = "function" == typeof Uint8Array.prototype.slice;
  function Lt(t2, e2, r2) {
    var n2 = t2 < 0;
    n2 && (t2 = 0 - t2);
    var i2 = t2 >>> 0;
    return t2 = (t2 - i2) / 4294967296 >>> 0, n2 ? Mt(i2, t2, e2, r2) : e2.call(r2, i2, t2);
  }
  function xt(t2) {
    var e2 = kt ||= new DataView(new ArrayBuffer(8));
    return e2.setFloat32(0, +t2, true), e2.getUint32(0, true);
  }
  function Ft(t2, e2) {
    var r2 = 4294967296 * e2 + (t2 >>> 0);
    return Number.isSafeInteger(r2) ? r2 : Ot(t2, e2);
  }
  function It(t2, e2) {
    return _t(D() ? BigInt.asUintN(64, (BigInt(e2 >>> 0) << BigInt(32)) + BigInt(t2 >>> 0)) : Ot(t2, e2));
  }
  function Rt(t2, e2) {
    var r2 = 2147483648 & e2;
    return r2 && (e2 = ~e2 >>> 0, 0 == (t2 = 1 + ~t2 >>> 0) && (e2 = e2 + 1 >>> 0)), "number" == typeof (t2 = Ft(t2, e2)) ? r2 ? -t2 : t2 : r2 ? "-" + t2 : t2;
  }
  function Ct(t2, e2) {
    return D() ? _t(BigInt.asIntN(64, (BigInt.asUintN(32, BigInt(e2)) << BigInt(32)) + BigInt.asUintN(32, BigInt(t2)))) : _t(Nt(t2, e2));
  }
  function Ot(t2, e2) {
    if (t2 >>>= 0, (e2 >>>= 0) <= 2097151) var r2 = "" + (4294967296 * e2 + t2);
    else D() ? r2 = "" + (BigInt(e2) << BigInt(32) | BigInt(t2)) : (t2 = (16777215 & t2) + 6777216 * (r2 = 16777215 & (t2 >>> 24 | e2 << 8)) + 6710656 * (e2 = e2 >> 16 & 65535), r2 += 8147497 * e2, e2 *= 2, t2 >= 1e7 && (r2 += t2 / 1e7 >>> 0, t2 %= 1e7), r2 >= 1e7 && (e2 += r2 / 1e7 >>> 0, r2 %= 1e7), r2 = e2 + Pt(r2) + Pt(t2));
    return r2;
  }
  function Pt(t2) {
    return t2 = String(t2), "0000000".slice(t2.length) + t2;
  }
  function Nt(t2, e2) {
    return 2147483648 & e2 ? D() ? "" + (BigInt(0 | e2) << BigInt(32) | BigInt(t2 >>> 0)) : "-" + Mt(t2, e2, Ot) : Ot(t2, e2);
  }
  function Dt(t2, e2, r2) {
    if (t2.length < 16) return Lt(Number(t2), e2, r2);
    if (D()) return t2 = BigInt(t2), e2.call(r2, Number(t2 & BigInt(4294967295)) >>> 0, Number(t2 >> BigInt(32) & BigInt(4294967295)));
    var n2 = +("-" === t2[0]), i2 = 0, s2 = 0, a2 = t2.length;
    for (let e3 = 0 + n2, r3 = (a2 - n2) % 6 + n2; r3 <= a2; e3 = r3, r3 += 6) {
      s2 *= 1e6, (i2 = 1e6 * i2 + Number(t2.slice(e3, r3))) >= 4294967296 && (s2 += Math.trunc(i2 / 4294967296), i2 >>>= 0), s2 >>>= 0;
    }
    return n2 ? Mt(i2, s2, e2, r2) : e2.call(r2, i2, s2);
  }
  function Mt(t2, e2, r2, n2) {
    return e2 = ~e2, t2 ? t2 = 1 + ~t2 : e2 += 1, r2.call(n2, t2 >>> 0, e2 >>> 0);
  }
  function $t(t2) {
    return Array.prototype.slice.call(t2);
  }
  function Ut(t2) {
    return (function(t3, e2 = `unexpected value ${t3}!`) {
      throw Error(e2);
    })(t2, "Unknown format requested type for int64");
  }
  var Bt = "function" == typeof BigInt ? BigInt.asIntN : void 0;
  var jt = "function" == typeof BigInt ? BigInt.asUintN : void 0;
  var Gt = Number.isSafeInteger;
  var Ht = Number.isFinite;
  var Vt = Math.trunc;
  var Wt = _t(0);
  function Kt(t2) {
    if ("number" != typeof t2) throw Error(`Value of float/double field must be a number, found ${typeof t2}: ${t2}`);
    return t2;
  }
  function Xt(t2) {
    return null == t2 || "number" == typeof t2 ? t2 : "NaN" === t2 || "Infinity" === t2 || "-Infinity" === t2 ? Number(t2) : void 0;
  }
  function zt(t2) {
    if (null != t2 && "boolean" != typeof t2) {
      var e2 = typeof t2;
      throw Error(`Expected boolean but got ${"object" != e2 ? e2 : t2 ? Array.isArray(t2) ? "array" : e2 : "null"}: ${t2}`);
    }
    return t2;
  }
  var Yt = /^-?([1-9][0-9]*|0)(\.[0-9]+)?$/;
  function qt(t2) {
    switch (typeof t2) {
      case "bigint":
        return true;
      case "number":
        return Ht(t2);
      case "string":
        return Yt.test(t2);
      default:
        return false;
    }
  }
  function Jt(t2) {
    if (null != t2) {
      if (!Ht(t2)) throw P("enum");
      t2 |= 0;
    }
    return t2;
  }
  function Zt(t2) {
    if (null == t2) return t2;
    if ("string" == typeof t2 && t2) t2 = +t2;
    else if ("number" != typeof t2) return;
    return Ht(t2) ? 0 | t2 : void 0;
  }
  function Qt(t2) {
    if (null == t2) return t2;
    if ("string" == typeof t2 && t2) t2 = +t2;
    else if ("number" != typeof t2) return;
    return Ht(t2) ? t2 >>> 0 : void 0;
  }
  function te(t2, e2) {
    if (e2 ??= 1024, !qt(t2)) throw P("int64");
    var r2 = typeof t2;
    switch (e2) {
      case 512:
        switch (r2) {
          case "string":
            return he(t2);
          case "bigint":
            return String(Bt(64, t2));
          default:
            return ae(t2);
        }
      case 1024:
        switch (r2) {
          case "string":
            return ue(t2);
          case "bigint":
            return _t(Bt(64, t2));
          default:
            return _t(Gt(t2) ? t2 : ae(t2));
        }
      case 0:
        switch (r2) {
          case "string":
            return he(t2);
          case "bigint":
            return _t(Bt(64, t2));
          default:
            return ie(t2);
        }
      default:
        return Ut(e2);
    }
  }
  function ee(t2) {
    return null == t2 ? t2 : te(t2);
  }
  function re(t2) {
    if ("-" === t2[0]) return false;
    var e2 = t2.length;
    return e2 < 20 || 20 === e2 && t2 <= "18446744073709551615";
  }
  function ne(t2) {
    var e2 = t2.length;
    return "-" === t2[0] ? e2 < 20 || 20 === e2 && t2 <= "-9223372036854775808" : e2 < 19 || 19 === e2 && t2 <= "9223372036854775807";
  }
  function ie(t2) {
    return t2 = Vt(t2), Gt(t2) ? t2 : Lt(t2, Rt);
  }
  function se(t2) {
    return (t2 = Vt(t2)) >= 0 && Gt(t2) ? t2 : Lt(t2, Ft);
  }
  function ae(t2) {
    return t2 = Vt(t2), Gt(t2) ? String(t2) : Lt(t2, Nt);
  }
  function oe(t2) {
    return (t2 = Vt(t2)) >= 0 && Gt(t2) ? String(t2) : Lt(t2, Ot);
  }
  function he(t2) {
    var e2 = Vt(Number(t2));
    return Gt(e2) ? String(e2) : (-1 !== (e2 = t2.indexOf(".")) && (t2 = t2.substring(0, e2)), ne(t2) ? t2 : Dt(t2, Nt));
  }
  function ue(t2) {
    var e2 = Vt(Number(t2));
    return Gt(e2) ? _t(e2) : (-1 !== (e2 = t2.indexOf(".")) && (t2 = t2.substring(0, e2)), D() ? _t(Bt(64, BigInt(t2))) : _t(ne(t2) ? t2 : Dt(t2, Nt)));
  }
  function ce(t2) {
    var e2 = Vt(Number(t2));
    return Gt(e2) && e2 >= 0 ? String(e2) : (-1 !== (e2 = t2.indexOf(".")) && (t2 = t2.substring(0, e2)), re(t2) ? t2 : Dt(t2, Ot));
  }
  function le(t2) {
    var e2 = typeof t2;
    return null == t2 ? t2 : "bigint" === e2 ? _t(Bt(64, t2)) : qt(t2) ? "string" === e2 ? ue(t2) : _t(Gt(t2) ? t2 : ae(t2)) : void 0;
  }
  function de(t2) {
    if (null == t2) return t2;
    var e2 = typeof t2;
    if ("bigint" === e2) return _t(Bt(64, t2));
    if (qt(t2)) {
      if ("string" === e2) return he(t2);
      if ("number" === e2) return ie(t2);
    }
  }
  function fe(t2) {
    if (null == t2 || "string" == typeof t2 || t2 instanceof F) return t2;
  }
  function pe(t2) {
    if ("string" != typeof t2) throw Error();
    return t2;
  }
  function me(t2) {
    if (null != t2 && "string" != typeof t2) throw Error();
    return t2;
  }
  function ge(t2) {
    return null == t2 || "string" == typeof t2 ? t2 : void 0;
  }
  function ve(t2, e2, r2, n2) {
    return st(t2) ? t2 : Array.isArray(t2) ? ((n2 = (r2 = 0 | t2[J]) | 32 & n2 | 2 & n2) !== r2 && tt(t2, n2), new e2(t2)) : (r2 ? 2 & n2 ? ((t2 = e2[j]) || (et((t2 = new e2()).B), t2 = e2[j] = t2), e2 = t2) : e2 = new e2() : e2 = void 0, e2);
  }
  function _e(t2, e2, r2) {
    return e2 ? te(t2, 1024) : le(t2) ?? (r2 ? Wt : void 0);
  }
  function ye(t2) {
    return t2;
  }
  var Ee = {};
  var we = (function() {
    try {
      return p(new class extends Map {
        constructor() {
          super();
        }
      }()), false;
    } catch {
      return true;
    }
  })();
  var Ae = class {
    constructor() {
      this.h = /* @__PURE__ */ new Map();
    }
    get(t2) {
      return this.h.get(t2);
    }
    set(t2, e2) {
      return this.h.set(t2, e2), this.size = this.h.size, this;
    }
    delete(t2) {
      return t2 = this.h.delete(t2), this.size = this.h.size, t2;
    }
    clear() {
      this.h.clear(), this.size = this.h.size;
    }
    has(t2) {
      return this.h.has(t2);
    }
    entries() {
      return this.h.entries();
    }
    keys() {
      return this.h.keys();
    }
    values() {
      return this.h.values();
    }
    forEach(t2, e2) {
      return this.h.forEach(t2, e2);
    }
    [Symbol.iterator]() {
      return this.entries();
    }
  };
  var be = we ? (Object.setPrototypeOf(Ae.prototype, Map.prototype), Object.defineProperties(Ae.prototype, { size: { value: 0, configurable: true, enumerable: true, writable: true } }), Ae) : class extends Map {
    constructor() {
      super();
    }
  };
  function Te(t2) {
    return t2;
  }
  function ke(t2) {
    if (2 & t2.N) throw Error("Cannot mutate an immutable Map");
  }
  var Se;
  var Le = class extends be {
    constructor(t2, e2, r2 = Te, n2 = Te) {
      super(), this.N = 0 | t2[J], this.P = e2, this.aa = r2, this.pa = this.P ? xe : n2;
      for (let i2 = 0; i2 < t2.length; i2++) {
        let s2 = t2[i2], a2 = r2(s2[0], false, true), o2 = s2[1];
        e2 ? void 0 === o2 && (o2 = null) : o2 = n2(s2[1], false, true, void 0, void 0, this.N), super.set(a2, o2);
      }
    }
    da(t2) {
      return rt(Array.from(super.entries(), t2));
    }
    clear() {
      ke(this), super.clear();
    }
    delete(t2) {
      return ke(this), super.delete(this.aa(t2, true, false));
    }
    entries() {
      if (this.P) {
        var t2 = super.keys();
        t2 = new ut(t2, Fe, this);
      } else t2 = super.entries();
      return t2;
    }
    values() {
      if (this.P) {
        var t2 = super.keys();
        t2 = new ut(t2, Le.prototype.get, this);
      } else t2 = super.values();
      return t2;
    }
    forEach(t2, e2) {
      this.P ? super.forEach((r2, n2, i2) => {
        t2.call(e2, i2.get(n2), n2, i2);
      }) : super.forEach(t2, e2);
    }
    set(t2, e2) {
      return ke(this), null == (t2 = this.aa(t2, true, false)) ? this : null == e2 ? (super.delete(t2), this) : super.set(t2, this.pa(e2, true, true, this.P, false, this.N));
    }
    Ka(t2) {
      var e2 = this.aa(t2[0], false, true);
      t2 = t2[1], t2 = this.P ? void 0 === t2 ? null : t2 : this.pa(t2, false, true, void 0, false, this.N), super.set(e2, t2);
    }
    has(t2) {
      return super.has(this.aa(t2, false, false));
    }
    get(t2) {
      t2 = this.aa(t2, false, false);
      var e2 = super.get(t2);
      if (void 0 !== e2) {
        var r2 = this.P;
        return r2 ? ((r2 = this.pa(e2, false, true, r2, this.Da, this.N)) !== e2 && super.set(t2, r2), r2) : e2;
      }
    }
    [Symbol.iterator]() {
      return this.entries();
    }
  };
  function xe(t2, e2, r2, n2, i2, s2) {
    return t2 = ve(t2, n2, r2, s2), i2 && (t2 = qe(t2)), t2;
  }
  function Fe(t2) {
    return [t2, this.get(t2)];
  }
  function Ie() {
    return Se ||= new Le(et([]), void 0, void 0, void 0, Ee);
  }
  function Re(t2) {
    return H ? t2[H] : void 0;
  }
  function Ce(t2, e2) {
    for (let r2 in t2) !isNaN(r2) && e2(t2, +r2, t2[r2]);
  }
  Le.prototype.toJSON = void 0;
  var Oe;
  var Pe;
  var Ne;
  var De = class {
  };
  function Me(t2, e2) {
    e2 < 100 || N(W, 1);
  }
  function $e(t2, e2, r2, n2) {
    var i2 = void 0 !== n2;
    n2 = !!n2;
    var s2, a2 = H;
    !i2 && M && a2 && (s2 = t2[a2]) && Ce(s2, Me), a2 = [];
    var o2 = t2.length;
    s2 = 4294967295;
    var h2 = false, u2 = !!(64 & e2), c2 = u2 ? 128 & e2 ? 0 : -1 : void 0;
    if (!(1 & e2)) {
      var l2 = o2 && t2[o2 - 1];
      null != l2 && "object" == typeof l2 && l2.constructor === Object ? s2 = --o2 : l2 = void 0, !u2 || 128 & e2 || i2 || (h2 = true, s2 = (Oe ?? ye)(s2 - c2, c2, t2, l2, void 0) + c2);
    }
    e2 = void 0;
    for (var d2 = 0; d2 < o2; d2++) {
      let i3 = t2[d2];
      if (null != i3 && null != (i3 = r2(i3, n2))) if (u2 && d2 >= s2) {
        let t3 = d2 - c2;
        (e2 ??= {})[t3] = i3;
      } else a2[d2] = i3;
    }
    if (l2) for (let t3 in l2) {
      if (null == (o2 = l2[t3]) || null == (o2 = r2(o2, n2))) continue;
      let i3;
      d2 = +t3, u2 && !Number.isNaN(d2) && (i3 = d2 + c2) < s2 ? a2[i3] = o2 : (e2 ??= {})[t3] = o2;
    }
    return e2 && (h2 ? a2.push(e2) : a2[s2] = e2), i2 && (r2 = H) && (t2 = Re(t2)) && t2 instanceof De && (a2[r2] = (function(t3) {
      var e3 = new De();
      return Ce(t3, (t4, r3, n3) => {
        e3[r3] = $t(n3);
      }), e3.h = t3.h, e3;
    })(t2)), a2;
  }
  function Ue(t2) {
    return t2[0] = Be(t2[0]), t2[1] = Be(t2[1]), t2;
  }
  function Be(t2) {
    switch (typeof t2) {
      case "number":
        return Number.isFinite(t2) ? t2 : "" + t2;
      case "bigint":
        return yt(t2) ? Number(t2) : "" + t2;
      case "boolean":
        return t2 ? 1 : 0;
      case "object":
        if (Array.isArray(t2)) {
          var e2 = 0 | t2[J];
          return 0 === t2.length && 1 & e2 ? void 0 : $e(t2, e2, Be);
        }
        if (st(t2)) return je(t2);
        if (t2 instanceof F) {
          if (null == (e2 = t2.h)) t2 = "";
          else if ("string" == typeof e2) t2 = e2;
          else {
            if (E) {
              for (var r2 = "", n2 = 0, i2 = e2.length - 10240; n2 < i2; ) r2 += String.fromCharCode.apply(null, e2.subarray(n2, n2 += 10240));
              r2 += String.fromCharCode.apply(null, n2 ? e2.subarray(n2) : e2), e2 = btoa(r2);
            } else {
              void 0 === r2 && (r2 = 0), _(), r2 = m[r2], n2 = Array(Math.floor(e2.length / 3)), i2 = r2[64] || "";
              let t3 = 0, u2 = 0;
              for (; t3 < e2.length - 2; t3 += 3) {
                var s2 = e2[t3], a2 = e2[t3 + 1], o2 = e2[t3 + 2], h2 = r2[s2 >> 2];
                s2 = r2[(3 & s2) << 4 | a2 >> 4], a2 = r2[(15 & a2) << 2 | o2 >> 6], o2 = r2[63 & o2], n2[u2++] = h2 + s2 + a2 + o2;
              }
              switch (h2 = 0, o2 = i2, e2.length - t3) {
                case 2:
                  o2 = r2[(15 & (h2 = e2[t3 + 1])) << 2] || i2;
                case 1:
                  e2 = e2[t3], n2[u2] = r2[e2 >> 2] + r2[(3 & e2) << 4 | h2 >> 4] + o2 + i2;
              }
              e2 = n2.join("");
            }
            t2 = t2.h = e2;
          }
          return t2;
        }
        return t2 instanceof Le ? t2 = 0 !== t2.size ? t2.da(Ue) : void 0 : void 0;
    }
    return t2;
  }
  function je(t2) {
    return $e(t2 = t2.B, 0 | t2[J], Be);
  }
  function Ge(t2, e2) {
    return He(t2, e2[0], e2[1]);
  }
  function He(t2, e2, r2, n2 = 0) {
    if (null == t2) {
      var i2 = 32;
      r2 ? (t2 = [r2], i2 |= 128) : t2 = [], e2 && (i2 = -16760833 & i2 | (1023 & e2) << 14);
    } else {
      if (!Array.isArray(t2)) throw Error("narr");
      if (i2 = 0 | t2[J], l && 1 & i2) throw Error("rfarr");
      if (2048 & i2 && !(2 & i2) && (function() {
        if (l) throw Error("carr");
        N(X, 5);
      })(), 256 & i2) throw Error("farr");
      if (64 & i2) return (i2 | n2) !== i2 && tt(t2, i2 | n2), t2;
      if (r2 && (i2 |= 128, r2 !== t2[0])) throw Error("mid");
      t: {
        i2 |= 64;
        var s2 = (r2 = t2).length;
        if (s2) {
          var a2 = s2 - 1;
          let t3 = r2[a2];
          if (null != t3 && "object" == typeof t3 && t3.constructor === Object) {
            if ((a2 -= e2 = 128 & i2 ? 0 : -1) >= 1024) throw Error("pvtlmt");
            for (var o2 in t3) (s2 = +o2) < a2 && (r2[s2 + e2] = t3[o2], delete t3[o2]);
            i2 = -16760833 & i2 | (1023 & a2) << 14;
            break t;
          }
        }
        if (e2) {
          if ((o2 = Math.max(e2, s2 - (128 & i2 ? 0 : -1))) > 1024) throw Error("spvt");
          i2 = -16760833 & i2 | (1023 & o2) << 14;
        }
      }
    }
    return tt(t2, 64 | i2 | n2), t2;
  }
  function Ve(t2, e2) {
    if ("object" != typeof t2) return t2;
    if (Array.isArray(t2)) {
      var r2 = 0 | t2[J];
      return 0 === t2.length && 1 & r2 ? void 0 : We(t2, r2, e2);
    }
    if (st(t2)) return Xe(t2);
    if (t2 instanceof Le) {
      if (2 & (e2 = t2.N)) return t2;
      if (!t2.size) return;
      if (r2 = et(t2.da()), t2.P) for (t2 = 0; t2 < r2.length; t2++) {
        let n2 = r2[t2], i2 = n2[1];
        i2 = null == i2 || "object" != typeof i2 ? void 0 : st(i2) ? Xe(i2) : Array.isArray(i2) ? We(i2, 0 | i2[J], !!(32 & e2)) : void 0, n2[1] = i2;
      }
      return r2;
    }
    return t2 instanceof F ? t2 : void 0;
  }
  function We(t2, e2, r2) {
    return 2 & e2 || (!r2 || 4096 & e2 || 16 & e2 ? t2 = Ye(t2, e2, false, r2 && !(16 & e2)) : (Q(t2, 34), 4 & e2 && Object.freeze(t2))), t2;
  }
  function Ke(t2, e2, r2) {
    return t2 = new t2.constructor(e2), r2 && (t2.j = ot), t2.o = ot, t2;
  }
  function Xe(t2) {
    var e2 = t2.B, r2 = 0 | e2[J];
    return at(t2, r2) ? t2 : tr(t2, e2, r2) ? Ke(t2, e2) : Ye(e2, r2);
  }
  function ze(t2) {
    var e2 = t2.B, r2 = 0 | e2[J];
    return tr(t2, e2, r2) ? Ke(t2, e2, true) : new t2.constructor(Ye(e2, r2, false));
  }
  function Ye(t2, e2, r2, n2) {
    return n2 ??= !!(34 & e2), t2 = $e(t2, e2, Ve, n2), n2 = 32, r2 && (n2 |= 2), tt(t2, e2 = 16769217 & e2 | n2), t2;
  }
  function qe(t2) {
    var e2 = t2.B, r2 = 0 | e2[J];
    return at(t2, r2) ? tr(t2, e2, r2) ? Ke(t2, e2, true) : new t2.constructor(Ye(e2, r2, false)) : t2;
  }
  function Je(t2) {
    if (t2.j !== ot) return false;
    var e2 = t2.B;
    return Q(e2 = Ye(e2, 0 | e2[J]), 2048), t2.B = e2, t2.j = void 0, t2.o = void 0, true;
  }
  function Ze(t2) {
    if (!Je(t2) && at(t2, 0 | t2.B[J])) throw Error();
  }
  function Qe(t2, e2) {
    void 0 === e2 && (e2 = 0 | t2[J]), 32 & e2 && !(4096 & e2) && tt(t2, 4096 | e2);
  }
  function tr(t2, e2, r2) {
    return !!(2 & r2) || !(!(32 & r2) || 4096 & r2) && (tt(e2, 2 | r2), t2.j = ot, true);
  }
  var er = _t(0);
  var rr = {};
  function nr(t2, e2, r2, n2) {
    if (null !== (e2 = ir(t2.B, e2, void 0, n2)) || r2 && t2.o !== ot) return e2;
  }
  function ir(t2, e2, r2, n2) {
    if (-1 === e2) return null;
    var i2 = e2 + (r2 ? 0 : -1), s2 = t2.length - 1;
    if (!(s2 < 1 + (r2 ? 0 : -1))) {
      if (i2 >= s2) {
        var a2 = t2[s2];
        if (null != a2 && "object" == typeof a2 && a2.constructor === Object) {
          r2 = a2[e2];
          var o2 = true;
        } else {
          if (i2 !== s2) return;
          r2 = a2;
        }
      } else r2 = t2[i2];
      if (n2 && null != r2) {
        if (null == (n2 = n2(r2))) return n2;
        if (!Object.is(n2, r2)) return o2 ? a2[e2] = n2 : t2[i2] = n2, n2;
      }
      return r2;
    }
  }
  function sr(t2, e2, r2, n2) {
    Ze(t2);
    var i2 = t2.B;
    return ar(i2, 0 | i2[J], e2, r2, n2), t2;
  }
  function ar(t2, e2, r2, n2, i2) {
    var s2 = r2 + (i2 ? 0 : -1), a2 = t2.length - 1;
    if (a2 >= 1 + (i2 ? 0 : -1) && s2 >= a2) {
      let i3 = t2[a2];
      if (null != i3 && "object" == typeof i3 && i3.constructor === Object) return i3[r2] = n2, e2;
    }
    return s2 <= a2 ? (t2[s2] = n2, e2) : (void 0 !== n2 && (r2 >= (a2 = (e2 ??= 0 | t2[J]) >> 14 & 1023 || 536870912) ? null != n2 && (t2[a2 + (i2 ? 0 : -1)] = { [r2]: n2 }) : t2[s2] = n2), e2);
  }
  function or(t2, e2) {
    return st(t2 = ir(t2.B, e2)) || Array.isArray(t2);
  }
  function hr(t2, e2, r2) {
    return or(t2, e2 = vr(t2, r2) === e2 ? e2 : -1);
  }
  function ur(t2, e2, r2, n2, i2) {
    var s2 = t2.B, a2 = 0 | s2[J];
    n2 = n2 && 4 !== n2 ? 1 !== n2 && (t2 ? at(t2, a2) : 2 & a2) ? 1 : n2 : 4, i2 = !!i2 || 3 === n2, 2 === n2 && Je(t2) && (a2 = 0 | (s2 = t2.B)[J]);
    var o2 = (t2 = lr(s2, e2)) === U ? 7 : 0 | t2[J], h2 = nt(o2, a2), u2 = !(4 & h2);
    if (u2) {
      let e3 = 0, n3 = 0;
      for (; e3 < t2.length; e3++) {
        let i3 = r2(t2[e3]);
        null != i3 && (t2[n3++] = i3);
      }
      n3 < e3 && (t2.length = n3), r2 = -513 & h2 | 4, h2 = r2 &= -1025, h2 &= -4097;
    }
    return h2 !== o2 && (tt(t2, h2), 2 & h2 && Object.freeze(t2)), cr(t2, h2, s2, a2, e2, n2, u2, i2);
  }
  function cr(t2, e2, r2, n2, i2, s2, a2, o2) {
    var h2 = e2, u2 = dr(e2);
    return u2 && 2 === s2 && (t2 = $t(t2), h2 = 0, e2 = Ir(e2, n2), n2 = ar(r2, n2, i2, t2), u2 = false), u2 || (1 === s2 || 4 === s2 && (2 & e2 || !(16 & e2) && 32 & n2) ? ((e2 |= !t2.length || a2 && !(4096 & e2) || 32 & n2 && !(4096 & e2 || 16 & e2) ? 2 : 256) !== h2 && tt(t2, e2), Object.freeze(t2)) : (o2 || (e2 |= 16), e2 !== h2 && tt(t2, e2))), 2 & e2 || !(4096 & e2 || 16 & e2) || Qe(r2, n2), t2;
  }
  function lr(t2, e2, r2) {
    return t2 = ir(t2, e2, r2), Array.isArray(t2) ? t2 : U;
  }
  function dr(t2) {
    return !!(2 & t2) && !!(4 & t2) || !!(256 & t2);
  }
  function fr(t2) {
    return ht(t2, true);
  }
  function pr(t2) {
    t2 = $t(t2);
    for (let e2 = 0; e2 < t2.length; e2++) {
      let r2 = t2[e2] = $t(t2[e2]);
      Array.isArray(r2[1]) && (r2[1] = et(r2[1]));
    }
    return rt(t2);
  }
  function mr(t2, e2, r2, n2) {
    Ze(t2), ar(t2 = t2.B, 0 | t2[J], e2, ("0" === n2 ? 0 === Number(r2) : r2 === n2) ? void 0 : r2);
  }
  function gr(t2, e2, r2) {
    if (2 & e2) throw Error();
    var n2 = dt(e2), i2 = lr(t2, r2, n2), s2 = i2 === U ? 7 : 0 | i2[J], a2 = nt(s2, e2);
    return (2 & a2 || dr(a2) || 16 & a2) && (a2 === s2 || dr(a2) || tt(i2, a2), i2 = $t(i2), s2 = 0, a2 = Ir(a2, e2), ar(t2, e2, r2, i2, n2)), (a2 &= -1549) !== s2 && tt(i2, a2), i2;
  }
  function vr(t2, e2) {
    return Er(_r(t2 = t2.B), t2, void 0, e2);
  }
  function _r(t2) {
    if (M) return t2[G] ?? (t2[G] = /* @__PURE__ */ new Map());
    if (G in t2) return t2[G];
    var e2 = /* @__PURE__ */ new Map();
    return Object.defineProperty(t2, G, { value: e2 }), e2;
  }
  function yr(t2, e2, r2, n2, i2) {
    var s2 = _r(t2), a2 = Er(s2, t2, e2, r2, i2);
    return a2 !== n2 && (a2 && (e2 = ar(t2, e2, a2, void 0, i2)), s2.set(r2, n2)), e2;
  }
  function Er(t2, e2, r2, n2, i2) {
    var s2 = t2.get(n2);
    if (null != s2) return s2;
    s2 = 0;
    for (let t3 = 0; t3 < n2.length; t3++) {
      let a2 = n2[t3];
      null != ir(e2, a2, i2) && (0 !== s2 && (r2 = ar(e2, r2, s2, void 0, i2)), s2 = a2);
    }
    return t2.set(n2, s2), s2;
  }
  function wr(t2, e2, r2) {
    var n2 = 0 | t2[J], i2 = dt(n2), s2 = ir(t2, r2, i2);
    if (st(s2)) {
      if (!at(s2)) return Je(s2), s2.B;
      var a2 = s2.B;
    } else Array.isArray(s2) && (a2 = s2, 2 & n2 && et(a2));
    if (a2) {
      let t3 = 0 | a2[J];
      2 & t3 && (a2 = Ye(a2, t3));
    }
    return (a2 = Ge(a2, e2)) !== s2 && ar(t2, n2, r2, a2, i2), a2;
  }
  function Ar(t2, e2, r2, n2, i2) {
    var s2 = false;
    if (n2 = (function(t3, e3, r3, n3) {
      return ir(t3, e3, r3, n3);
    })(t2, n2, i2, (t3) => {
      var n3 = ve(t3, r2, false, e2);
      return s2 = n3 !== t3 && null != n3, n3;
    }), null != n2) return s2 && !at(n2) && Qe(t2, e2), n2;
  }
  function br(t2, e2, r2, n2) {
    var i2 = t2.B, s2 = 0 | i2[J];
    if (null == (e2 = Ar(i2, s2, e2, r2, n2))) return e2;
    if (!at(t2, s2 = 0 | i2[J])) {
      let a2 = qe(e2);
      a2 !== e2 && (Je(t2) && (s2 = 0 | (i2 = t2.B)[J]), Qe(i2, s2 = ar(i2, s2, r2, e2 = a2, n2)));
    }
    return e2;
  }
  function Tr(t2, e2, r2, n2, i2, s2, a2, o2) {
    s2 = s2 && 4 !== s2 ? 1 !== s2 && (t2 ? at(t2, r2) : 2 & r2) ? 1 : s2 : 4, a2 = !!a2 || 3 === s2;
    var h2 = !!o2 && !(t2 ? at(t2, r2) : 2 & r2);
    (2 === s2 || h2) && t2 && Je(t2) && (r2 = 0 | (e2 = t2.B)[J]);
    var u2 = (t2 = lr(e2, i2)) === U ? 7 : 0 | t2[J], c2 = nt(u2, r2);
    if (o2 = !(4 & c2)) {
      var l2 = t2, d2 = r2;
      let e3 = !!(2 & c2);
      e3 && (d2 |= 2);
      let i3 = !e3, s3 = true, a3 = 0, o3 = 0;
      for (; a3 < l2.length; a3++) {
        let t3 = ve(l2[a3], n2, false, d2);
        if (t3 instanceof n2) {
          if (!e3) {
            let e4 = at(t3);
            i3 &&= !e4, s3 &&= e4;
          }
          l2[o3++] = t3;
        }
      }
      o3 < a3 && (l2.length = o3), c2 |= 4, c2 = s3 ? -4097 & c2 : 4096 | c2, c2 = i3 ? 8 | c2 : -9 & c2;
    }
    if (c2 !== u2 && (tt(t2, c2), 2 & c2 && Object.freeze(t2)), h2 && !(8 & c2 || !t2.length && (1 === s2 || 4 === s2 && (2 & c2 || !(16 & c2) && 32 & r2)))) {
      for (dr(c2) && (t2 = $t(t2), c2 = Ir(c2, r2), r2 = ar(e2, r2, i2, t2)), n2 = t2, h2 = c2, u2 = 0; u2 < n2.length; u2++) (l2 = n2[u2]) !== (c2 = qe(l2)) && (n2[u2] = c2);
      h2 |= 8, tt(t2, c2 = h2 = n2.length ? 4096 | h2 : -4097 & h2);
    }
    return cr(t2, c2, e2, r2, i2, s2, o2, a2);
  }
  function kr(t2, e2, r2) {
    var n2 = t2.B;
    return Tr(t2, n2, 0 | n2[J], e2, r2, void 0, false, true);
  }
  function Sr(t2) {
    return null == t2 && (t2 = void 0), t2;
  }
  function Lr(t2, e2, r2, n2, i2) {
    return sr(t2, r2, n2 = Sr(n2), i2), n2 && !at(n2) && Qe(t2.B), t2;
  }
  function xr(t2, e2, r2, n2) {
    t: {
      var i2 = n2 = Sr(n2);
      Ze(t2);
      let s2 = t2.B, a2 = 0 | s2[J];
      if (null == i2) {
        let t3 = _r(s2);
        if (Er(t3, s2, a2, r2) !== e2) break t;
        t3.set(r2, 0);
      } else a2 = yr(s2, a2, r2, e2);
      ar(s2, a2, e2, i2);
    }
    return n2 && !at(n2) && Qe(t2.B), t2;
  }
  function Fr(t2, e2, r2) {
    Ze(t2);
    var n2 = t2.B, i2 = 0 | n2[J];
    if (null == r2) ar(n2, i2, e2);
    else {
      var s2 = r2 === U ? 7 : 0 | r2[J], a2 = s2, o2 = dr(s2), h2 = o2 || Object.isFrozen(r2), u2 = true, c2 = true;
      for (let t3 = 0; t3 < r2.length; t3++) {
        var l2 = r2[t3];
        o2 || (l2 = at(l2), u2 &&= !l2, c2 &&= l2);
      }
      o2 || (s2 = u2 ? 13 : 5, s2 = c2 ? -4097 & s2 : 4096 | s2), h2 && s2 === a2 || (r2 = $t(r2), a2 = 0, s2 = Ir(s2, i2)), s2 !== a2 && tt(r2, s2), i2 = ar(n2, i2, e2, r2), 2 & s2 || !(4096 & s2 || 16 & s2) || Qe(n2, i2);
    }
    return t2;
  }
  function Ir(t2, e2) {
    return -273 & (2 & e2 ? 2 | t2 : -3 & t2);
  }
  function Rr(t2, e2, r2, n2) {
    Ze(t2);
    var i2 = t2.B;
    t2 = Tr(t2, i2, 0 | i2[J], r2, e2, 2, true), n2 = null != n2 ? n2 : new r2(), t2.push(n2), e2 = r2 = t2 === U ? 7 : 0 | t2[J], (n2 = at(n2)) ? (r2 &= -9, 1 === t2.length && (r2 &= -4097)) : r2 |= 4096, r2 !== e2 && tt(t2, r2), n2 || Qe(i2);
  }
  function Cr(t2, e2, r2) {
    return Zt(nr(t2, e2, r2));
  }
  function Or(t2, e2) {
    return nr(t2, e2, void 0, Xt) ?? 0;
  }
  function Pr(t2, e2, r2, n2) {
    return br(t2, e2, r2 = vr(t2, n2) === r2 ? r2 : -1, void 0);
  }
  function Nr(t2, e2, r2) {
    if (null != r2) {
      if ("number" != typeof r2) throw P("int32");
      if (!Ht(r2)) throw P("int32");
      r2 |= 0;
    }
    sr(t2, e2, r2);
  }
  function Dr(t2, e2, r2) {
    return sr(t2, e2, null == r2 ? r2 : (function(t3) {
      if (r3 ??= 1024, !qt(t3)) throw P("uint64");
      var e3 = typeof t3;
      switch (r3) {
        case 512:
          switch (e3) {
            case "string":
              return ce(t3);
            case "bigint":
              return String(jt(64, t3));
            default:
              return oe(t3);
          }
        case 1024:
          switch (e3) {
            case "string":
              var r3 = Vt(Number(t3));
              return Gt(r3) && r3 >= 0 ? t3 = _t(r3) : (-1 !== (r3 = t3.indexOf(".")) && (t3 = t3.substring(0, r3)), t3 = D() ? _t(jt(64, BigInt(t3))) : _t(re(t3) ? t3 : Dt(t3, Ot))), t3;
            case "bigint":
              return _t(jt(64, t3));
            default:
              return _t(t3 >= 0 && Gt(t3) ? t3 : oe(t3));
          }
        case 0:
          switch (e3) {
            case "string":
              return ce(t3);
            case "bigint":
              return _t(jt(64, t3));
            default:
              return se(t3);
          }
        default:
          return Ut(r3);
      }
    })(r2));
  }
  function Mr(t2, e2, r2) {
    sr(t2, e2, null == r2 ? r2 : Kt(r2));
  }
  function $r(t2, e2, r2) {
    mr(t2, e2, me(r2), "");
  }
  function Ur(t2, e2, r2) {
    {
      Ze(t2);
      let a2 = t2.B, o2 = 0 | a2[J];
      if (null == r2) ar(a2, o2, e2);
      else {
        var n2 = t2 = r2 === U ? 7 : 0 | r2[J], i2 = dr(t2), s2 = i2 || Object.isFrozen(r2);
        for (i2 || (t2 = 0), s2 || (r2 = $t(r2), n2 = 0, t2 = Ir(t2, o2), s2 = false), t2 |= 5, t2 |= (4 & t2 ? 512 & t2 ? 512 : 1024 & t2 ? 1024 : 0 : void 0) ?? 1024, i2 = 0; i2 < r2.length; i2++) {
          let e3 = r2[i2], a3 = pe(e3);
          Object.is(e3, a3) || (s2 && (r2 = $t(r2), n2 = 0, t2 = Ir(t2, o2), s2 = false), r2[i2] = a3);
        }
        t2 !== n2 && (s2 && (r2 = $t(r2), t2 = Ir(t2, o2)), tt(r2, t2)), ar(a2, o2, e2, r2);
      }
    }
  }
  function Br(t2, e2, r2) {
    Ze(t2), ur(t2, e2, ge, 2, true).push(pe(r2));
  }
  var jr = class {
    constructor(t2, e2, r2) {
      if (this.buffer = t2, r2 && !e2) throw Error();
      this.h = e2;
    }
  };
  function Gr(t2, e2) {
    if ("string" == typeof t2) return new jr(T(t2), e2);
    if (Array.isArray(t2)) return new jr(new Uint8Array(t2), e2);
    if (t2.constructor === Uint8Array) return new jr(t2, false);
    if (t2.constructor === ArrayBuffer) return t2 = new Uint8Array(t2), new jr(t2, false);
    if (t2.constructor === F) return e2 = L(t2) || new Uint8Array(0), new jr(e2, true, t2);
    if (t2 instanceof Uint8Array) return t2 = t2.constructor === Uint8Array ? t2 : new Uint8Array(t2.buffer, t2.byteOffset, t2.byteLength), new jr(t2, false);
    throw Error();
  }
  function Hr(t2, e2) {
    var r2 = 0, n2 = 0, i2 = 0, s2 = t2.j, a2 = t2.h;
    do {
      var o2 = s2[a2++];
      r2 |= (127 & o2) << i2, i2 += 7;
    } while (i2 < 32 && 128 & o2);
    if (i2 > 32) for (n2 |= (127 & o2) >> 4, i2 = 3; i2 < 32 && 128 & o2; i2 += 7) n2 |= (127 & (o2 = s2[a2++])) << i2;
    if (Zr(t2, a2), !(128 & o2)) return e2(r2 >>> 0, n2 >>> 0);
    throw Error();
  }
  function Vr(t2) {
    for (var e2 = 0, r2 = t2.h, n2 = r2 + 10, i2 = t2.j; r2 < n2; ) {
      let n3 = i2[r2++];
      if (e2 |= n3, !(128 & n3)) return Zr(t2, r2), !!(127 & e2);
    }
    throw Error();
  }
  function Wr(t2) {
    return Kr(t2, false);
  }
  function Kr(t2, e2) {
    var r2 = t2.j, n2 = t2.h, i2 = r2[n2++], s2 = 127 & i2;
    if (128 & i2 && (s2 |= (127 & (i2 = r2[n2++])) << 7, 128 & i2 && (s2 |= (127 & (i2 = r2[n2++])) << 14, 128 & i2 && (s2 |= (127 & (i2 = r2[n2++])) << 21, 128 & i2)))) {
      if (s2 |= (i2 = r2[n2++]) << 28, e2) {
        if (240 & i2) throw Error();
      } else if (128 & i2 && 128 & r2[n2++] && 128 & r2[n2++] && 128 & r2[n2++] && 128 & r2[n2++] && 128 & r2[n2++]) throw Error();
    }
    return Zr(t2, n2), s2;
  }
  function Xr(t2) {
    return Wr(t2) >>> 0;
  }
  function zr(t2) {
    return Hr(t2, Ct);
  }
  function Yr(t2) {
    var e2 = t2.j, r2 = t2.h, n2 = e2[r2 + 0], i2 = e2[r2 + 1], s2 = e2[r2 + 2];
    return e2 = e2[r2 + 3], Zr(t2, t2.h + 4), (n2 | i2 << 8 | s2 << 16 | e2 << 24) >>> 0;
  }
  function qr(t2) {
    var e2 = Yr(t2);
    t2 = 2 * (e2 >> 31) + 1;
    var r2 = e2 >>> 23 & 255;
    return e2 &= 8388607, 255 == r2 ? e2 ? NaN : t2 * (1 / 0) : 0 == r2 ? 1401298464324817e-60 * t2 * e2 : t2 * Math.pow(2, r2 - 150) * (e2 + 8388608);
  }
  function Jr(t2) {
    return Wr(t2);
  }
  function Zr(t2, e2) {
    if (t2.h = e2, e2 > t2.i) throw Error();
  }
  function Qr(t2, e2) {
    if (e2 < 0) throw Error();
    var r2 = t2.h;
    if ((e2 = r2 + e2) > t2.i) throw Error();
    return t2.h = e2, r2;
  }
  function tn(t2, e2) {
    if (0 == e2) return I();
    var r2 = Qr(t2, e2);
    return t2.fa && t2.v ? r2 = t2.j.subarray(r2, r2 + e2) : (t2 = t2.j, r2 = r2 === (e2 = r2 + e2) ? new Uint8Array(0) : St ? t2.slice(r2, e2) : new Uint8Array(t2.subarray(r2, e2))), 0 == r2.length ? I() : new F(r2, S);
  }
  var en = class {
    constructor(t2, e2, r2, n2) {
      this.j = null, this.v = false, this.h = this.i = this.o = 0, this.init(t2, e2, r2, n2);
    }
    init(t2, e2, r2, { fa: n2 = false, oa: i2 = false } = {}) {
      this.fa = n2, this.oa = i2, t2 && (t2 = Gr(t2, this.oa), this.j = t2.buffer, this.v = t2.h, this.o = e2 || 0, this.i = void 0 !== r2 ? this.o + r2 : this.j.length, this.h = this.o);
    }
    clear() {
      this.j = null, this.v = false, this.h = this.i = this.o = 0, this.fa = false;
    }
  };
  var rn = [];
  var nn = 0;
  function sn(t2, e2, r2, n2) {
    if (mn.length) {
      let i2 = mn.pop();
      return i2.C(n2), i2.h.init(t2, e2, r2, n2), i2;
    }
    return new pn(t2, e2, r2, n2);
  }
  function an(t2) {
    t2.h.clear(), t2.i = -1, t2.j = -1, mn.length < 100 && mn.push(t2);
  }
  function on(t2) {
    var e2 = t2.h;
    if (e2.h == e2.i) return false;
    t2.o = t2.h.h;
    var r2 = d ? Kr(t2.h, true) >>> 0 : Xr(t2.h);
    if (e2 = r2 >>> 3, !((r2 &= 7) >= 0 && r2 <= 5)) throw Error();
    if (e2 < 1) throw Error();
    return t2.i = e2, t2.j = r2, true;
  }
  function hn(t2) {
    try {
      switch (t2.j) {
        case 0:
          0 != t2.j ? hn(t2) : Vr(t2.h);
          break;
        case 1:
          var e2 = t2.h;
          Zr(e2, e2.h + 8);
          break;
        case 2:
          if (2 != t2.j) hn(t2);
          else {
            var r2 = Xr(t2.h), n2 = t2.h;
            Zr(n2, n2.h + r2);
          }
          break;
        case 5:
          var i2 = t2.h;
          Zr(i2, i2.h + 4);
          break;
        case 3:
          un();
          let s2 = t2.i;
          try {
            for (; ; ) {
              if (!on(t2)) throw Error();
              if (4 == t2.j) {
                if (t2.i != s2) throw Error();
                break;
              }
              hn(t2);
            }
          } catch (t3) {
            if (t3 instanceof RangeError) throw new SyntaxError();
            throw t3;
          } finally {
            nn > 0 && nn--;
          }
          break;
        default:
          throw Error();
      }
    } catch (t3) {
      if (t3 instanceof RangeError) throw new SyntaxError();
      throw t3;
    }
  }
  function un() {
    if (nn >= 100) throw new SyntaxError();
    nn++;
  }
  function cn(t2, e2, r2) {
    var n2 = t2.h.i, i2 = Xr(t2.h), s2 = (i2 = t2.h.h + i2) - n2;
    if (s2 <= 0 && (t2.h.i = i2, r2(e2, t2, void 0, void 0, void 0), s2 = i2 - t2.h.h), s2) throw Error();
    return t2.h.h = i2, t2.h.i = n2, e2;
  }
  function ln(t2) {
    var e2 = Xr(t2.h), r2 = Qr(t2 = t2.h, e2);
    if (t2 = t2.j, h) {
      var a2, u2 = t2;
      (a2 = s) || (a2 = s = new TextDecoder("utf-8", { fatal: true })), e2 = r2 + e2, u2 = 0 === r2 && e2 === u2.length ? u2 : u2.subarray(r2, e2);
      try {
        var c2 = a2.decode(u2);
      } catch (t3) {
        if (void 0 === o) {
          try {
            a2.decode(new Uint8Array([128]));
          } catch (t4) {
          }
          try {
            a2.decode(new Uint8Array([97])), o = true;
          } catch (t4) {
            o = false;
          }
        }
        throw !o && (s = void 0), t3;
      }
    } else {
      e2 = (c2 = r2) + e2, r2 = [];
      let s2, o2 = null;
      for (; c2 < e2; ) {
        var l2 = t2[c2++];
        l2 < 128 ? r2.push(l2) : l2 < 224 ? c2 >= e2 ? n() : (s2 = t2[c2++], l2 < 194 || 128 != (192 & s2) ? (c2--, n()) : r2.push((31 & l2) << 6 | 63 & s2)) : l2 < 240 ? c2 >= e2 - 1 ? n() : (s2 = t2[c2++], 128 != (192 & s2) || 224 === l2 && s2 < 160 || 237 === l2 && s2 >= 160 || 128 != (192 & (a2 = t2[c2++])) ? (c2--, n()) : r2.push((15 & l2) << 12 | (63 & s2) << 6 | 63 & a2)) : l2 <= 244 ? c2 >= e2 - 2 ? n() : (s2 = t2[c2++], 128 != (192 & s2) || s2 - 144 + (l2 << 28) >> 30 || 128 != (192 & (a2 = t2[c2++])) || 128 != (192 & (u2 = t2[c2++])) ? (c2--, n()) : (l2 = (7 & l2) << 18 | (63 & s2) << 12 | (63 & a2) << 6 | 63 & u2, l2 -= 65536, r2.push(55296 + (l2 >> 10 & 1023), 56320 + (1023 & l2)))) : n(), r2.length >= 8192 && (o2 = i(o2, r2), r2.length = 0);
      }
      c2 = i(o2, r2);
    }
    return c2;
  }
  function dn(t2) {
    var e2 = Xr(t2.h);
    return tn(t2.h, e2);
  }
  function fn(t2, e2, r2) {
    var n2 = Xr(t2.h);
    for (n2 = t2.h.h + n2; t2.h.h < n2; ) r2.push(e2(t2.h));
  }
  var pn = class {
    constructor(t2, e2, r2, n2) {
      if (rn.length) {
        let i2 = rn.pop();
        i2.init(t2, e2, r2, n2), t2 = i2;
      } else t2 = new en(t2, e2, r2, n2);
      this.h = t2, this.o = this.h.h, this.j = this.i = -1, this.C(n2);
    }
    C({ ua: t2 = false } = {}) {
      this.ua = t2;
    }
  };
  var mn = [];
  function gn(t2, e2) {
    return new En(t2, e2);
  }
  function vn(t2, e2) {
    return new In(t2, e2);
  }
  function _n(t2) {
    return new En(4294967295 & t2, Math.floor(t2 / 4294967296));
  }
  var yn;
  var En = class {
    constructor(t2, e2) {
      this.j = t2 >>> 0, this.h = e2 >>> 0;
    }
  };
  function wn(t2) {
    return new In(4294967295 & t2, Math.floor(t2 / 4294967296));
  }
  var An;
  var bn;
  var Tn;
  var kn;
  var Sn;
  var Ln;
  var xn;
  var Fn;
  var In = class {
    constructor(t2, e2) {
      this.j = t2 >>> 0, this.h = e2 >>> 0;
    }
  };
  function Rn(t2, e2, r2) {
    return "undefined" != typeof BigInt64Array ? (xn || (xn = new BigInt64Array(1), Fn = new Uint32Array(xn.buffer), xn[0] = BigInt(1), Ln = 1 === Fn[0]), xn[0] = t2, new e2(Fn[t2 = Ln ? 0 : 1], Fn[1 - t2])) : (Sn || (bn = BigInt(Number.MIN_SAFE_INTEGER), Tn = BigInt(Number.MAX_SAFE_INTEGER), kn = BigInt(4294967295), Sn = BigInt(32)), t2 >= bn && t2 <= Tn ? r2(Number(t2)) : (t2 = BigInt.asUintN(64, t2), new e2(Number(t2 & kn), Number(t2 >> Sn))));
  }
  function Cn(t2, e2, r2) {
    for (; r2 > 0 || e2 > 127; ) t2.h.push(127 & e2 | 128), e2 = (e2 >>> 7 | r2 << 25) >>> 0, r2 >>>= 7;
    t2.h.push(e2);
  }
  function On(t2, e2) {
    t2.h.push(e2 >>> 0 & 255), t2.h.push(e2 >>> 8 & 255), t2.h.push(e2 >>> 16 & 255), t2.h.push(e2 >>> 24 & 255);
  }
  function Pn(t2, e2) {
    for (; e2 > 127; ) t2.h.push(127 & e2 | 128), e2 >>>= 7;
    t2.h.push(e2);
  }
  function Nn(t2, e2) {
    if (e2 >= 0) Pn(t2, e2);
    else {
      for (let r2 = 0; r2 < 9; r2++) t2.h.push(127 & e2 | 128), e2 >>= 7;
      t2.h.push(1);
    }
  }
  var Dn = class {
    constructor() {
      this.h = [];
    }
    length() {
      return this.h.length;
    }
    end() {
      var t2 = this.h;
      return this.h = [], t2;
    }
  };
  function Mn(t2, e2) {
    Cn(this, t2, e2);
  }
  function $n(t2, e2) {
    var r2 = e2 >> 31;
    Cn(this, (t2 << 1 ^ r2) >>> 0, e2 = ((e2 << 1 | t2 >>> 31) ^ r2) >>> 0);
  }
  function Un(t2, e2) {
    0 !== e2.length && (t2.i.push(e2), t2.j += e2.length);
  }
  function Bn(t2, e2, r2) {
    Pn(t2.h, 8 * e2 + r2);
  }
  function jn(t2, e2) {
    return Bn(t2, e2, 2), e2 = t2.h.end(), Un(t2, e2), e2.push(t2.j), e2;
  }
  function Gn(t2, e2) {
    var r2 = e2.pop();
    for (r2 = t2.j + t2.h.length() - r2; r2 > 127; ) e2.push(127 & r2 | 128), r2 >>>= 7, t2.j++;
    e2.push(r2), t2.j++;
  }
  function Hn(t2, e2, r2) {
    if (null != r2) switch (Bn(t2, e2, 0), typeof r2) {
      case "number":
        Lt(r2, Mn, t2.h);
        break;
      case "bigint":
        e2 = Rn(r2, In, wn), Cn(t2.h, e2.j, e2.h);
        break;
      default:
        e2 = r2 ? /^-?\d+$/.test(r2) ? Dt(r2, vn) : null : An ||= new In(0, 0), Cn(t2.h, e2.j, e2.h);
    }
  }
  function Vn(t2, e2, r2) {
    Bn(t2, e2, 2), Pn(t2.h, r2.length), Un(t2, t2.h.end()), Un(t2, r2);
  }
  function Wn(t2, e2, r2, n2) {
    null != r2 && (e2 = jn(t2, e2), n2(r2, t2), Gn(t2, e2));
  }
  var Kn = class {
    constructor() {
      this.i = [], this.j = 0, this.h = new Dn();
    }
  };
  function Xn() {
    var t2 = class {
      constructor() {
        throw Error();
      }
    };
    return Object.setPrototypeOf(t2, t2.prototype), t2;
  }
  var zn = Xn();
  var Yn = Xn();
  var qn = Xn();
  var Jn = Xn();
  var Zn = Xn();
  var Qn = Xn();
  var ti = Xn();
  var ei = Xn();
  var ri = Xn();
  var ni = Xn();
  var ii = Xn();
  var si = Xn();
  function ai(t2, e2, r2) {
    var n2 = t2.B;
    H && H in n2 && (n2 = n2[H]) && delete n2[e2.h], n2 = dt(0 | t2.B[J]), e2.j ? e2.o(t2, e2.j, e2.h, r2, n2) : e2.o(t2, e2.h, r2, n2);
  }
  var oi = class {
    constructor(t2, e2) {
      this.B = He(t2, e2, void 0, 2048);
    }
    toJSON() {
      return je(this);
    }
    v() {
      var t2 = Io, e2 = this.B, r2 = t2.h, n2 = H;
      return M && n2 && null != e2[n2]?.[r2] && N(V, 3), e2 = dt(0 | this.B[J]), t2.j ? t2.i(this, t2.j, t2.h, e2) : t2.i(this, t2.h, t2.defaultValue, e2);
    }
  };
  oi.prototype[z] = it, oi.prototype.toString = function() {
    return this.B.toString();
  };
  var hi = class {
    constructor(t2, e2, r2) {
      this.h = t2, this.j = e2, t2 = zn, this.i = !!t2 && r2 === t2 || false;
    }
  };
  function ui(t2, e2) {
    return new hi(t2, e2, zn);
  }
  function ci(t2, e2, r2, n2, i2) {
    Wn(t2, r2, Ai(e2, n2), i2);
  }
  var li;
  var di;
  var fi = ui(function(t2, e2, r2, n2, i2) {
    return 2 === t2.j && (cn(t2, wr(e2, n2, r2), i2), true);
  }, ci);
  var pi = ui(function(t2, e2, r2, n2, i2) {
    return 2 === t2.j && (cn(t2, wr(e2, n2, r2), i2), true);
  }, ci);
  var mi = /* @__PURE__ */ Symbol();
  var gi = /* @__PURE__ */ Symbol();
  var vi = /* @__PURE__ */ Symbol();
  var _i = /* @__PURE__ */ Symbol();
  var yi = /* @__PURE__ */ Symbol();
  function Ei(t2, e2, r2, n2) {
    var i2 = n2[t2];
    if (i2) return i2;
    (i2 = {}).Ca = n2, i2.ba = (function(t3) {
      switch (typeof t3) {
        case "boolean":
          return Pe ||= [0, void 0, true];
        case "number":
          return t3 > 0 ? void 0 : 0 === t3 ? Ne ||= [0, void 0] : [-t3, void 0];
        case "string":
          return [0, t3];
        case "object":
          return t3;
      }
    })(n2[0]);
    var s2 = n2[1], a2 = 1;
    s2 && s2.constructor === Object && (i2.extensions = s2, "function" == typeof (s2 = n2[++a2]) && s2.length > 0 && (i2.va = true, li ??= s2, di ??= n2[a2 + 1], s2 = n2[a2 += 2]));
    for (var o2 = {}; s2 && Array.isArray(s2) && s2.length && "number" == typeof s2[0] && s2[0] > 0; ) {
      for (var h2 = 0; h2 < s2.length; h2++) o2[s2[h2]] = s2;
      s2 = n2[++a2];
    }
    for (h2 = 1; void 0 !== s2; ) {
      let t3;
      "number" == typeof s2 && (h2 += s2, s2 = n2[++a2]);
      var u2 = void 0;
      if (s2 instanceof hi ? t3 = s2 : (t3 = fi, a2--), t3?.i) {
        s2 = n2[++a2], u2 = n2;
        var c2 = a2;
        "function" == typeof s2 && (s2 = s2(), u2[c2] = s2), u2 = s2;
      }
      for (c2 = h2 + 1, "number" == typeof (s2 = n2[++a2]) && s2 < 0 && (c2 -= s2, s2 = n2[++a2]); h2 < c2; h2++) {
        let n3 = o2[h2];
        u2 ? r2(i2, h2, t3, u2, n3) : e2(i2, h2, t3, n3);
      }
    }
    return n2[t2] = i2;
  }
  function wi(t2) {
    return Array.isArray(t2) ? t2[0] instanceof hi ? t2 : [pi, t2] : [t2, void 0];
  }
  function Ai(t2, e2) {
    return t2 instanceof oi ? t2.B : Array.isArray(t2) ? Ge(t2, e2) : void 0;
  }
  function bi(t2, e2, r2, n2) {
    var i2 = r2.h;
    t2[e2] = n2 ? (t3, e3, r3) => i2(t3, e3, r3, n2) : i2;
  }
  function Ti(t2, e2, r2, n2, i2) {
    var s2, a2, o2 = r2.h;
    t2[e2] = (t3, e3, r3) => o2(t3, e3, r3, a2 ||= Ei(gi, bi, Ti, n2).ba, s2 ||= ki(n2), i2);
  }
  function ki(t2) {
    var e2 = t2[vi];
    if (null != e2) return e2;
    var r2 = Ei(gi, bi, Ti, t2);
    return e2 = r2.va ? (t3, e3) => li(t3, e3, r2) : (t3, e3) => {
      t: {
        un();
        try {
          for (; on(e3) && 4 != e3.j; ) {
            let h3 = e3.i, u3 = r2[h3];
            if (null == u3) {
              let t4 = r2.extensions;
              if (t4) {
                let e4 = t4[h3];
                if (e4) {
                  let t5 = Li(e4);
                  null != t5 && (u3 = r2[h3] = t5);
                }
              }
            }
            if (null == u3 || !u3(e3, t3, h3)) {
              var n2 = e3;
              let r3 = n2.o;
              if (hn(n2), n2.ua) var i2 = void 0;
              else {
                let t4 = n2.h.h - r3;
                n2.h.h = r3, i2 = tn(n2.h, t4);
              }
              n2 = void 0;
              var s2 = t3, a2 = h3, o2 = i2;
              o2 && ((n2 = s2[H] ?? (s2[H] = new De()))[a2] ?? (n2[a2] = [])).push(o2);
            }
          }
          let u2 = Re(t3);
          u2 && (u2.h = r2.Ca[yi]);
          var h2 = true;
          break t;
        } catch (t4) {
          if (t4 instanceof RangeError) throw new SyntaxError();
          throw t4;
        } finally {
          nn > 0 && nn--;
        }
        h2 = void 0;
      }
      return h2;
    }, t2[vi] = e2, t2[yi] = Si.bind(t2), e2;
  }
  function Si(t2, e2, r2, n2) {
    var i2 = this[gi], s2 = this[vi], a2 = Ge(void 0, i2.ba), o2 = Re(t2);
    if (o2) {
      var h2 = false, u2 = i2.extensions;
      if (u2) {
        if (i2 = (e3, r3, i3) => {
          if (0 !== i3.length) if (u2[r3]) for (let t3 of i3) {
            e3 = sn(t3);
            try {
              h2 = true, s2(a2, e3);
            } finally {
              an(e3);
            }
          }
          else n2?.(t2, r3, i3);
        }, null == e2) Ce(o2, i2);
        else if (null != o2) {
          let t3 = o2[e2];
          t3 && i2(o2, e2, t3);
        }
        if (h2) {
          let n3 = 0 | t2[J];
          if (2 & n3 && 2048 & n3 && !r2?.Qa) throw Error();
          let i3 = dt(n3), s3 = (e3, s4) => {
            if (null != ir(t2, e3, i3)) {
              if (1 === r2?.Pa) return;
              throw Error();
            }
            null != s4 && (n3 = ar(t2, n3, e3, s4, i3)), delete o2[e3];
          };
          null == e2 ? ct(a2, 0 | a2[J], (t3, e3) => {
            s3(t3, e3);
          }) : s3(e2, ir(a2, e2, i3));
        }
      }
    }
  }
  function Li(t2) {
    var e2 = (t2 = wi(t2))[0].h;
    if (t2 = t2[1]) {
      let r2 = ki(t2), n2 = Ei(gi, bi, Ti, t2).ba;
      return (t3, i2, s2) => e2(t3, i2, s2, n2, r2);
    }
    return e2;
  }
  function xi(t2, e2, r2) {
    t2[e2] = r2.j;
  }
  function Fi(t2, e2, r2, n2) {
    var i2, s2, a2 = r2.j;
    t2[e2] = (t3, e3, r3) => a2(t3, e3, r3, s2 ||= Ei(mi, xi, Fi, n2).ba, i2 ||= Ii(n2));
  }
  function Ii(t2) {
    var e2 = t2[_i];
    if (!e2) {
      let r2 = Ei(mi, xi, Fi, t2);
      e2 = (t3, e3) => Ri(t3, e3, r2), t2[_i] = e2;
    }
    return e2;
  }
  function Ri(t2, e2, r2) {
    ct(t2, 0 | t2[J], (t3, n2) => {
      if (null != n2) {
        var i2 = (function(t4, e3) {
          var r3 = t4[e3];
          if (r3) return r3;
          if ((r3 = t4.extensions) && (r3 = r3[e3])) {
            var n3 = (r3 = wi(r3))[0].j;
            if (r3 = r3[1]) {
              let e4 = Ii(r3), i3 = Ei(mi, xi, Fi, r3).ba;
              r3 = t4.va ? di(i3, e4) : (t5, r4, s2) => n3(t5, r4, s2, i3, e4);
            } else r3 = n3;
            return t4[e3] = r3;
          }
        })(r2, t3);
        i2 ? i2(e2, n2, t3) : t3 < 500 || N(K, 3);
      }
    }), (t2 = Re(t2)) && Ce(t2, (t3, r3, n2) => {
      for (Un(e2, e2.h.end()), t3 = 0; t3 < n2.length; t3++) Un(e2, L(n2[t3]) || new Uint8Array(0));
    });
  }
  var Ci = _t(0);
  function Oi(t2, e2, r2) {
    if (Array.isArray(e2)) {
      var n2 = 0 | e2[J];
      if (4 & n2) return e2;
      for (var i2 = 0, s2 = 0; i2 < e2.length; i2++) {
        let r3 = t2(e2[i2]);
        null != r3 && (e2[s2++] = r3);
      }
      return s2 < i2 && (e2.length = s2), t2 = 1 | n2, r2 && (t2 = -1537 & t2 | 4), t2 !== n2 && tt(e2, t2), r2 && 2 & t2 && Object.freeze(e2), e2;
    }
  }
  var Pi = (t2, e2) => {
    var r2 = new Kn();
    Ri(t2.B, r2, Ei(mi, xi, Fi, e2)), Un(r2, r2.h.end()), t2 = new Uint8Array(r2.j);
    var n2 = (e2 = r2.i).length, i2 = 0;
    for (let r3 = 0; r3 < n2; r3++) {
      let n3 = e2[r3];
      t2.set(n3, i2), i2 += n3.length;
    }
    return r2.i = [t2], t2;
  };
  function Ni(t2, e2, r2) {
    return new hi(t2, e2, r2);
  }
  function Di(t2, e2, r2) {
    return new hi(t2, e2, r2);
  }
  function Mi(t2, e2, r2) {
    ar(t2, 0 | t2[J], e2, r2, dt(0 | t2[J]));
  }
  var $i = ui(function(t2, e2, r2, n2, i2) {
    if (2 !== t2.j) return false;
    if (t2 = $t(t2 = cn(t2, Ge([void 0, void 0], n2), i2)), i2 = dt(n2 = 0 | e2[J]), 2 & n2) throw Error();
    var s2 = ir(e2, r2, i2);
    if (s2 instanceof Le) 2 & s2.N ? ((s2 = s2.da()).push(t2), ar(e2, n2, r2, s2, i2)) : s2.Ka(t2);
    else if (Array.isArray(s2)) {
      var a2 = 0 | s2[J];
      8192 & a2 || tt(s2, a2 |= 8192), 2 & a2 && ar(e2, n2, r2, s2 = pr(s2), i2), s2.push(t2);
    } else ar(e2, n2, r2, rt([t2]), i2);
    return true;
  }, function(t2, e2, r2, n2, i2) {
    if (e2 instanceof Le) e2.forEach((e3, s2) => {
      Wn(t2, r2, Ge([s2, e3], n2), i2);
    });
    else if (Array.isArray(e2)) {
      for (let s2 = 0; s2 < e2.length; s2++) {
        let a2 = e2[s2];
        Array.isArray(a2) && Wn(t2, r2, Ge(a2, n2), i2);
      }
      rt(e2);
    }
  });
  function Ui(t2, e2, r2) {
    null != (e2 = Xt(e2)) && (Bn(t2, r2, 5), On(t2.h, xt(e2)));
  }
  function Bi(t2, e2, r2) {
    null != (e2 = de(e2)) && Hn(t2, r2, e2);
  }
  function ji(t2, e2, r2) {
    null != (e2 = Zt(e2)) && null != e2 && (Bn(t2, r2, 0), Nn(t2.h, e2));
  }
  function Gi(t2, e2, r2) {
    null != (e2 = null == e2 || "boolean" == typeof e2 ? e2 : "number" == typeof e2 ? !!e2 : void 0) && (Bn(t2, r2, 0), t2.h.h.push(e2 ? 1 : 0));
  }
  function Hi(t2, e2, r2) {
    null != (e2 = ge(e2)) && Vn(t2, r2, c(e2));
  }
  function Vi(t2, e2, r2, n2, i2) {
    Wn(t2, r2, Ai(e2, n2), i2);
  }
  function Wi(t2, e2, r2) {
    null != (e2 = fe(e2)) && Vn(t2, r2, Gr(e2, true).buffer);
  }
  function Ki(t2, e2, r2) {
    null != (e2 = Qt(e2)) && null != e2 && (Bn(t2, r2, 0), Pn(t2.h, e2));
  }
  function Xi(t2, e2, r2) {
    null != (e2 = Zt(e2)) && (e2 = parseInt(e2, 10), Bn(t2, r2, 0), Nn(t2.h, e2));
  }
  function zi(t2, e2, r2) {
    return (5 === t2.j || 2 === t2.j) && (e2 = gr(e2, 0 | e2[J], r2), 2 == t2.j ? fn(t2, qr, e2) : e2.push(qr(t2.h)), true);
  }
  function Yi(t2, e2, r2) {
    return 0 === t2.j && (Mi(e2, r2, zr(t2.h)), true);
  }
  function qi(t2, e2, r2) {
    return (0 === t2.j || 2 === t2.j) && (e2 = gr(e2, 0 | e2[J], r2), 2 == t2.j ? fn(t2, Wr, e2) : e2.push(Wr(t2.h)), true);
  }
  function Ji(t2, e2, r2) {
    return 2 === t2.j && (Mi(e2, r2, (t2 = dn(t2)) === I() ? void 0 : t2), true);
  }
  var Zi = Ni(function(t2, e2, r2) {
    if (1 !== t2.j) return false;
    var n2 = t2.h;
    t2 = Yr(n2);
    var i2 = Yr(n2);
    n2 = 2 * (i2 >> 31) + 1;
    var s2 = i2 >>> 20 & 2047;
    return t2 = 4294967296 * (1048575 & i2) + t2, Mi(e2, r2, 2047 == s2 ? t2 ? NaN : n2 * (1 / 0) : 0 == s2 ? 5e-324 * n2 * t2 : n2 * Math.pow(2, s2 - 1075) * (t2 + 4503599627370496)), true;
  }, function(t2, e2, r2) {
    null != (e2 = Xt(e2)) && (Bn(t2, r2, 1), t2 = t2.h, (r2 = kt ||= new DataView(new ArrayBuffer(8))).setFloat64(0, +e2, true), e2 = r2.getUint32(0, true), r2 = r2.getUint32(4, true), On(t2, e2), On(t2, r2));
  }, ni);
  var Qi = Ni(function(t2, e2, r2) {
    return 5 === t2.j && (Mi(e2, r2, qr(t2.h)), true);
  }, Ui, ri);
  var ts = Di(zi, function(t2, e2, r2) {
    if (null != (e2 = Oi(Xt, e2, true))) for (let a2 = 0; a2 < e2.length; a2++) {
      var n2 = t2, i2 = r2, s2 = e2[a2];
      null != s2 && (Bn(n2, i2, 5), On(n2.h, xt(s2)));
    }
  }, ri);
  var es = Di(zi, function(t2, e2, r2) {
    if (null != (e2 = Oi(Xt, e2, true)) && e2.length) for (Bn(t2, r2, 2), Pn(t2.h, 4 * e2.length), r2 = 0; r2 < e2.length; r2++) On(t2.h, xt(e2[r2]));
  }, ri);
  var rs = Ni(function(t2, e2, r2) {
    return 5 === t2.j && (Mi(e2, r2, 0 === (t2 = qr(t2.h)) ? void 0 : t2), true);
  }, Ui, ri);
  var ns = Ni(function(t2, e2, r2) {
    return Yi(t2, e2, r2);
  }, Bi, Qn);
  var is = Ni(function(t2, e2, r2) {
    return Yi(t2, e2, r2);
  }, Bi, Qn);
  var ss = Di(function(t2, e2, r2) {
    return 0 !== t2.j && 2 !== t2.j ? t2 = false : (e2 = gr(e2, 0 | e2[J], r2), 2 == t2.j ? fn(t2, zr, e2) : e2.push(zr(t2.h)), t2 = true), t2;
  }, function(t2, e2, r2) {
    if (null != (e2 = Oi(de, e2, false))) for (let n2 = 0; n2 < e2.length; n2++) Hn(t2, r2, e2[n2]);
  }, Qn);
  var as = Ni(function(t2, e2, r2) {
    return 0 !== t2.j ? e2 = false : (Mi(e2, r2, (t2 = zr(t2.h)) === Ci ? void 0 : t2), e2 = true), e2;
  }, Bi, Qn);
  var os = Ni(function(t2, e2, r2) {
    return 0 !== t2.j ? t2 = false : (Mi(e2, r2, Hr(t2.h, It)), t2 = true), t2;
  }, function(t2, e2, r2) {
    if (e2 = (function(t3) {
      if (null == t3) return t3;
      var e3 = typeof t3;
      if ("bigint" === e3) return _t(jt(64, t3));
      if (qt(t3)) {
        if ("string" === e3) return ce(t3);
        if ("number" === e3) return se(t3);
      }
    })(e2), null != e2 && null != e2) switch (Bn(t2, r2, 0), typeof e2) {
      case "number":
        Lt(e2, Mn, t2.h);
        break;
      case "bigint":
        r2 = Rn(e2, En, _n), Cn(t2.h, r2.j, r2.h);
        break;
      default:
        r2 = e2 ? /^\d+$/.test(e2) ? Dt(e2, gn) : null : yn ||= new En(0, 0), Cn(t2.h, r2.j, r2.h);
    }
  }, ti);
  var hs = Ni(function(t2, e2, r2) {
    return 0 === t2.j && (Mi(e2, r2, Wr(t2.h)), true);
  }, ji, Jn);
  var us = Di(qi, function(t2, e2, r2) {
    if (null != (e2 = Oi(Zt, e2, true))) for (let a2 = 0; a2 < e2.length; a2++) {
      var n2 = t2, i2 = r2, s2 = e2[a2];
      null != s2 && (Bn(n2, i2, 0), Nn(n2.h, s2));
    }
  }, Jn);
  var cs = Di(qi, function(t2, e2, r2) {
    if (null != (e2 = Oi(Zt, e2, true)) && e2.length) {
      r2 = jn(t2, r2);
      for (let r3 = 0; r3 < e2.length; r3++) Nn(t2.h, e2[r3]);
      Gn(t2, r2);
    }
  }, Jn);
  var ls = Ni(function(t2, e2, r2) {
    return 0 === t2.j && (Mi(e2, r2, 0 === (t2 = Wr(t2.h)) ? void 0 : t2), true);
  }, ji, Jn);
  var ds = Ni(function(t2, e2, r2) {
    return 0 === t2.j && (Mi(e2, r2, Vr(t2.h)), true);
  }, Gi, Yn);
  var fs = Ni(function(t2, e2, r2) {
    return 0 === t2.j && (Mi(e2, r2, false === (t2 = Vr(t2.h)) ? void 0 : t2), true);
  }, Gi, Yn);
  var ps = Di(function(t2, e2, r2) {
    return 2 === t2.j && (t2 = ln(t2), gr(e2, 0 | e2[J], r2).push(t2), true);
  }, function(t2, e2, r2) {
    if (null != (e2 = Oi(ge, e2, true))) for (let a2 = 0; a2 < e2.length; a2++) {
      var n2 = t2, i2 = r2, s2 = e2[a2];
      null != s2 && Vn(n2, i2, c(s2));
    }
  }, qn);
  var ms = Ni(function(t2, e2, r2) {
    return 2 === t2.j && (Mi(e2, r2, "" === (t2 = ln(t2)) ? void 0 : t2), true);
  }, Hi, qn);
  var gs = Ni(function(t2, e2, r2) {
    return 2 === t2.j && (Mi(e2, r2, ln(t2)), true);
  }, Hi, qn);
  var vs = (function(t2, e2, r2 = zn) {
    return new hi(t2, e2, r2);
  })(function(t2, e2, r2, n2, i2) {
    return 2 === t2.j && (n2 = Ge(void 0, n2), gr(e2, 0 | e2[J], r2).push(n2), cn(t2, n2, i2), true);
  }, function(t2, e2, r2, n2, i2) {
    if (Array.isArray(e2)) {
      for (let s2 = 0; s2 < e2.length; s2++) Vi(t2, e2[s2], r2, n2, i2);
      1 & (t2 = 0 | e2[J]) || tt(e2, 1 | t2);
    }
  });
  var _s = ui(function(t2, e2, r2, n2, i2, s2) {
    if (2 !== t2.j) return false;
    var a2 = 0 | e2[J];
    return yr(e2, a2, s2, r2, dt(a2)), cn(t2, e2 = wr(e2, n2, r2), i2), true;
  }, Vi);
  var ys = Ni(function(t2, e2, r2) {
    return 2 === t2.j && (Mi(e2, r2, dn(t2)), true);
  }, Wi, ii);
  var Es = Di(function(t2, e2, r2) {
    return 2 === t2.j && (t2 = dn(t2), gr(e2, 0 | e2[J], r2).push(t2), true);
  }, function(t2, e2, r2) {
    if (null != (e2 = Oi(fe, e2, false))) for (let a2 = 0; a2 < e2.length; a2++) {
      var n2 = t2, i2 = r2, s2 = e2[a2];
      null != s2 && Vn(n2, i2, Gr(s2, true).buffer);
    }
  }, ii);
  var ws = Ni(function(t2, e2, r2) {
    return 0 === t2.j && (Mi(e2, r2, Xr(t2.h)), true);
  }, Ki, Zn);
  var As = Di(function(t2, e2, r2) {
    return (0 === t2.j || 2 === t2.j) && (e2 = gr(e2, 0 | e2[J], r2), 2 == t2.j ? fn(t2, Xr, e2) : e2.push(Xr(t2.h)), true);
  }, function(t2, e2, r2) {
    if (null != (e2 = Oi(Qt, e2, true))) for (let a2 = 0; a2 < e2.length; a2++) {
      var n2 = t2, i2 = r2, s2 = e2[a2];
      null != s2 && (Bn(n2, i2, 0), Pn(n2.h, s2));
    }
  }, Zn);
  var bs = Ni(function(t2, e2, r2) {
    return 0 === t2.j && (Mi(e2, r2, 0 === (t2 = Xr(t2.h)) ? void 0 : t2), true);
  }, Ki, Zn);
  var Ts = Ni(function(t2, e2, r2) {
    return 0 === t2.j && (Mi(e2, r2, Wr(t2.h)), true);
  }, Xi, si);
  var ks = Ni(function(t2, e2, r2) {
    return 0 === t2.j && (Mi(e2, r2, 0 === (t2 = Wr(t2.h)) ? void 0 : t2), true);
  }, Xi, si);
  var Ss = Ni(function(t2, e2, r2) {
    return 0 !== t2.j ? t2 = false : (Mi(e2, r2, (function(t3) {
      return Hr(t3, (t4, e3) => {
        var r3 = -(1 & t4);
        return Ct(t4 = (t4 >>> 1 | e3 << 31) ^ r3, e3 >>> 1 ^ r3);
      });
    })(t2.h)), t2 = true), t2;
  }, function(t2, e2, r2) {
    if (null != (e2 = de(e2)) && null != e2) switch (Bn(t2, r2, 0), typeof e2) {
      case "number":
        var n2 = e2;
        r2 = n2 < 0, n2 = ((n2 = 2 * Math.abs(n2)) - (e2 = n2 >>> 0)) / 4294967296 >>> 0, r2 && (0 == e2 ? 0 == n2 ? n2 = e2 = 4294967295 : (n2--, e2 = 4294967295) : e2--), Cn(t2.h, e2, n2);
        break;
      case "bigint":
        r2 = e2 << BigInt(1) ^ e2 >> BigInt(63), Cn(t2.h, Number(BigInt.asUintN(32, r2)), Number(BigInt.asUintN(32, r2 >> BigInt(32))));
        break;
      default:
        Dt(e2, $n, t2.h);
    }
  }, ei);
  var Ls = class {
    constructor(t2, e2) {
      this.h = t2, this.j = e2, this.i = br, this.o = Lr, this.defaultValue = void 0;
    }
    register() {
      p(this);
    }
  };
  function xs(t2, e2) {
    return new Ls(t2, e2);
  }
  function Fs(t2, e2) {
    return (r2, n2) => {
      t: {
        let s2 = { oa: true };
        n2 && Object.assign(s2, n2), r2 = sn(r2, void 0, void 0, s2);
        try {
          let n3 = new t2(), s3 = n3.B;
          ki(e2)(s3, r2);
          var i2 = n3;
          break t;
        } catch (t3) {
          if (t3 instanceof RangeError) throw new SyntaxError();
          throw t3;
        } finally {
          an(r2);
        }
        i2 = void 0;
      }
      return i2;
    };
  }
  function Is(t2) {
    return (e2) => Pi(e2, t2);
  }
  function Rs(t2) {
    return function() {
      return Pi(this, t2);
    };
  }
  var Cs = [0, ys, Es, ds, gs];
  var Os = [0, ms, [0, ks, [0, as, ls], ks, -1, [0, Ts], ks, -1], Ni(Ji, Wi, ii)];
  var Ps;
  var Ns = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  var Ds = [0, ms, Ni(Ji, function(t2, e2, r2) {
    if (null != e2) {
      if (e2 instanceof oi) {
        let n2 = e2.Ra;
        return void (n2 ? (e2 = n2(e2), null != e2 && Vn(t2, r2, Gr(e2, true).buffer)) : N(K, 3));
      }
      if (Array.isArray(e2)) return void N(K, 3);
    }
    Wi(t2, e2, r2);
  }, ii)];
  var Ms = [0, 1, [0, 12, hs, 10, ds], [0, 7, [0, hs, -1]]];
  var $s = globalThis.trustedTypes;
  var Us = class {
    constructor(t2) {
      this.h = t2;
    }
    toString() {
      return this.h + "";
    }
  };
  function Bs(t2) {
    var e2;
    return void 0 === Ps && (Ps = (function() {
      var t3 = null;
      if (!$s) return t3;
      try {
        let e3 = (t4) => t4;
        t3 = $s.createPolicy("goog#html", { createHTML: e3, createScript: e3, createScriptURL: e3 });
      } catch (t4) {
      }
      return t3;
    })()), t2 = (e2 = Ps) ? e2.createScriptURL(t2) : t2, new Us(t2);
  }
  function js(t2, ...e2) {
    if (0 === e2.length) return Bs(t2[0]);
    var r2 = t2[0];
    for (let n2 = 0; n2 < e2.length; n2++) r2 += encodeURIComponent(e2[n2]) + t2[n2 + 1];
    return Bs(r2);
  }
  var Gs = [0, hs, Ts, ds, -1, cs, Ts, -1, ds, -1];
  var Hs = [0, Ts, -1, ds];
  var Vs = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  var Ws = [0, ds, gs, ds, Ts, -1, Di(function(t2, e2, r2) {
    return (0 === t2.j || 2 === t2.j) && (e2 = gr(e2, 0 | e2[J], r2), 2 == t2.j ? fn(t2, Jr, e2) : e2.push(Wr(t2.h)), true);
  }, function(t2, e2, r2) {
    if (null != (e2 = Oi(Zt, e2, true)) && e2.length) {
      r2 = jn(t2, r2);
      for (let r3 = 0; r3 < e2.length; r3++) Nn(t2.h, e2[r3]);
      Gn(t2, r2);
    }
  }, si), gs, -1, [0, ds, -1], Ts, ds, -1, Hs];
  var Ks = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  var Xs = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  var zs = class extends oi {
    constructor(t2) {
      super(t2);
    }
    h() {
      return or(this, 9);
    }
  };
  var Ys = [0, 3, ds, -1, 2, [0, [2], hs, _s, [0, ws]], [0, Ts, ds, Ts, ds, Ts, 4, [0, ds, gs, -1, ds, hs, -1, ds], Ts, ds, -4, Ts, ps, ds, ps, ds, -1, hs, ds, -3, [0, ds, hs], [0, gs, hs, -1], [0, ds], [0, ds, -1], [0, ds, hs, -1]], [0, [3, 4], gs, -1, _s, [0, hs, Ts], _s, [0, Ts, -2]], [0], gs, ds];
  var qs = [0, gs, -2];
  var Js = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  var Zs = [0];
  var Qs = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  var ta = [0, hs, ds, 1, ds, -4];
  var ea = class extends oi {
    constructor(t2) {
      super(t2, 2);
    }
  };
  var ra = {};
  ra[336783863] = [0, gs, ds, -1, hs, [0, [1, 2, 3, 4, 5, 6, 7, 8, 9], _s, Zs, _s, Ws, _s, qs, _s, ta, _s, Gs, _s, [0, gs, -2], _s, [0, gs, Ts], _s, Ys, _s, Hs], [0, gs], ds, [0, [1, 3], [2, 4], _s, [0, cs], -1, _s, [0, ps], -1, vs, [0, gs, -1]], gs];
  var na = [0, as, -1, fs, -3, as, cs, ms, ls, as, -1, fs, ls, fs, -2, ms];
  function ia(t2, e2) {
    Br(t2, 3, e2);
  }
  function sa(t2, e2) {
    Br(t2, 4, e2);
  }
  var aa = class extends oi {
    constructor(t2) {
      super(t2, 500);
    }
    C(t2) {
      return Lr(this, 0, 7, t2);
    }
  };
  var oa = [-1, {}];
  var ha = [0, gs, 1, oa];
  var ua = [0, gs, ps, oa];
  function ca(t2, e2) {
    Rr(t2, 1, aa, e2);
  }
  function la(t2, e2) {
    Br(t2, 10, e2);
  }
  function da(t2, e2) {
    Br(t2, 15, e2);
  }
  var fa = class extends oi {
    constructor(t2) {
      super(t2, 500);
    }
    C(t2) {
      return Lr(this, 0, 1001, t2);
    }
  };
  var pa = [-500, vs, [-500, ms, -1, ps, -3, [-2, ra, ds], vs, Ds, ls, -1, ha, ua, vs, [0, ms, fs], ms, na, ls, ps, 987, ps], 4, vs, [-500, gs, -1, [-1, {}], 998, gs], vs, [-500, gs, ps, -1, [-2, {}, ds], 997, ps, -1], ls, vs, [-500, gs, ps, oa, 998, ps], ps, ls, ha, ua, vs, [0, ms, -1, oa], ps, -2, na, ms, -1, fs, [0, fs, bs], 978, oa, vs, Ds];
  fa.prototype.h = Rs(pa);
  var ma = Fs(fa, pa);
  var ga = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  var va = class extends oi {
    constructor(t2) {
      super(t2);
    }
    h() {
      return kr(this, ga, 1);
    }
  };
  var _a = [0, vs, [0, hs, Qi, gs, -1]];
  var ya = Fs(va, _a);
  var Ea = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  var wa = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  var Aa = class extends oi {
    constructor(t2) {
      super(t2);
    }
    i() {
      return br(this, Ea, 2);
    }
    h() {
      return kr(this, wa, 5);
    }
  };
  var ba = Fs(class extends oi {
    constructor(t2) {
      super(t2);
    }
  }, [0, ps, cs, es, [0, Ts, [0, hs, -3], [0, Qi, -3], [0, hs, -1, [0, vs, [0, hs, -2]]], vs, [0, Qi, -1, gs, Qi]], gs, -1, is, vs, [0, hs, Qi], ps, is]);
  var Ta = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  var ka = Fs(class extends oi {
    constructor(t2) {
      super(t2);
    }
  }, [0, vs, [0, Qi, -4]]);
  var Sa = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  var La = Fs(class extends oi {
    constructor(t2) {
      super(t2);
    }
  }, [0, vs, [0, Qi, -4]]);
  var xa = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  var Fa = [0, hs, -1, es, Ts];
  var Ia = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  Ia.prototype.h = Rs([0, Qi, -4, is]);
  var Ra = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  var Ca = Fs(class extends oi {
    constructor(t2) {
      super(t2);
    }
  }, [0, vs, [0, 1, hs, gs, _a], is]);
  var Oa = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  var Pa = class extends oi {
    constructor(t2) {
      super(t2);
    }
    h() {
      var t2 = nr(this, 1, void 0, fr);
      return null == t2 ? I() : t2;
    }
  };
  var Na = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  var Da = [1, 2];
  var Ma = Fs(class extends oi {
    constructor(t2) {
      super(t2);
    }
  }, [0, vs, [0, Da, _s, [0, es], _s, [0, ys], hs, gs], is]);
  var $a = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  var Ua = [0, gs, hs, Qi, ps, -1];
  var Ba = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  var ja = [0, ds, -1];
  var Ga = class extends oi {
    constructor(t2) {
      super(t2);
    }
    h() {
      return hr(this, 2, Ha);
    }
    i() {
      return Pr(this, zs, 6, Ha);
    }
  };
  var Ha = [1, 2, 3, 4, 5, 6];
  var Va = class extends oi {
    constructor(t2) {
      super(t2);
    }
    h() {
      return null != nr(this, 1, void 0, fr);
    }
    i() {
      return null != ge(nr(this, 2));
    }
  };
  var Wa = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  var Ka = [0, ys, gs, [0, hs, is, -1], [0, os, is]];
  var Xa = [0, Ka, ds, [0, Ha, _s, ta, _s, Ws, _s, Gs, _s, Zs, _s, qs, _s, Ys], Ts];
  var za = Is(Xa);
  var Ya = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  var qa = [0, Xa, Qi, -1, hs];
  var Ja = xs(502141897, Ya);
  ra[502141897] = qa;
  var Za = Fs(class extends oi {
    constructor(t2) {
      super(t2);
    }
  }, [0, [0, Ts, -1, ts, As], Fa]);
  var Qa = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  var to = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  var eo = [0, Xa, Qi, [0, Xa], ds];
  var ro = xs(508968150, to);
  ra[508968150] = [0, Xa, qa, eo, Qi, [0, [0, Ka]]], ra[508968149] = eo;
  var no = class extends oi {
    constructor(t2) {
      super(t2);
    }
    i() {
      return br(this, $a, 2);
    }
    h() {
      sr(this, 2);
    }
  };
  var io = [0, Xa, Ua];
  ra[478825465] = io;
  var so = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  var ao = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  var oo = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  var ho = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  var uo = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  var co = [0, Xa, [0, Xa], io, -1];
  var lo = [0, Xa, Qi, hs];
  var fo = [0, Xa, Qi];
  var po = [0, Xa, lo, fo, Qi];
  var mo = xs(479097054, uo);
  ra[479097054] = [0, Xa, po, co], ra[463370452] = co, ra[464864288] = lo;
  var go = xs(462713202, ho);
  ra[462713202] = po, ra[474472470] = fo;
  var vo = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  var _o = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  var yo = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  var Eo = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  var wo = [0, Xa, Qi, -1, hs];
  var Ao = [0, Xa, Qi, ds];
  Eo.prototype.h = Rs([0, Xa, fo, [0, Xa], qa, eo, wo, Ao]);
  var bo = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  var To = xs(456383383, bo);
  ra[456383383] = [0, Xa, Ua];
  var ko = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  var So = xs(476348187, ko);
  ra[476348187] = [0, Xa, ja];
  var Lo = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  var xo = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  var Fo = [0, Ts, -1];
  var Io = xs(458105876, class extends oi {
    constructor(t2) {
      super(t2);
    }
    h() {
      var t2 = this.B, e2 = 0 | t2[J], r2 = at(this, e2);
      return t2 = (function(t3, e3, r3, n2) {
        var i2 = xo;
        !n2 && Je(t3) && (r3 = 0 | (e3 = t3.B)[J]);
        var s2 = ir(e3, 2);
        if (t3 = false, null == s2) {
          if (n2) return Ie();
          s2 = [];
        } else if (s2.constructor === Le) {
          if (!(2 & s2.N) || n2) return s2;
          s2 = s2.da();
        } else Array.isArray(s2) ? t3 = !!(2 & s2[J]) : s2 = [];
        if (n2) {
          if (!s2.length) return Ie();
          t3 || (t3 = true, et(s2));
        } else t3 && (t3 = false, rt(s2), s2 = pr(s2));
        return !t3 && 32 & r3 && Q(s2, 32), r3 = ar(e3, r3, 2, n2 = new Le(s2, i2, _e, void 0)), t3 || Qe(e3, r3), n2;
      })(this, t2, e2, r2), !r2 && xo && (t2.Da = true), t2;
    }
  });
  ra[458105876] = [0, Fo, $i, [true, is, [0, gs, -1, ps]], [0, cs, ds, Ts], ds];
  var Ro = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  var Co = xs(458105758, Ro);
  ra[458105758] = [0, Xa, gs, Fo];
  var Oo = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  var Po = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  var No = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  var Do = Is([0, vs, [0, ks, vs, [0, rs, -1], fs]]);
  var Mo = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  var $o = xs(443442058, Mo);
  ra[443442058] = [0, Xa, gs, hs, Qi, ps, -1, ds, Qi], ra[514774813] = wo;
  var Uo = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  var Bo = xs(516587230, Uo);
  function jo(t2, e2) {
    return e2 = e2 ? ze(e2) : new $a(), void 0 !== t2.displayNamesLocale ? sr(e2, 1, me(t2.displayNamesLocale)) : void 0 === t2.displayNamesLocale && sr(e2, 1), void 0 !== t2.maxResults ? Nr(e2, 2, t2.maxResults) : "maxResults" in t2 && sr(e2, 2), void 0 !== t2.scoreThreshold ? Mr(e2, 3, t2.scoreThreshold) : "scoreThreshold" in t2 && sr(e2, 3), void 0 !== t2.categoryAllowlist ? Ur(e2, 4, t2.categoryAllowlist) : "categoryAllowlist" in t2 && sr(e2, 4), void 0 !== t2.categoryDenylist ? Ur(e2, 5, t2.categoryDenylist) : "categoryDenylist" in t2 && sr(e2, 5), e2;
  }
  function Go(t2) {
    var e2 = Number(t2);
    return Number.isSafeInteger(e2) ? e2 : String(t2);
  }
  function Ho(t2, e2 = -1, r2 = "") {
    return { categories: t2.map((t3) => ({ index: Cr(t3, 1) ?? 0 ?? -1, score: Or(t3, 2) ?? 0, categoryName: ge(nr(t3, 3)) ?? "" ?? "", displayName: ge(nr(t3, 4)) ?? "" ?? "" })), headIndex: e2, headName: r2 };
  }
  function Vo(t2) {
    var e2 = { classifications: kr(t2, Ra, 1).map((t3) => Ho(br(t3, va, 4)?.h() ?? [], Cr(t3, 2) ?? 0, ge(nr(t3, 3)) ?? "")) };
    return null != (function(t3) {
      return null == t3 ? t3 : "bigint" == typeof t3 ? (yt(t3) ? t3 = Number(t3) : (t3 = Bt(64, t3), t3 = yt(t3) ? Number(t3) : String(t3)), t3) : qt(t3) ? "number" == typeof t3 ? ie(t3) : he(t3) : void 0;
    })(nr(t2, 2, void 0, le)) && (e2.timestampMs = Go(nr(t2, 2, void 0, le) ?? er)), e2;
  }
  function Wo(t2) {
    var e2 = ur(t2, 3, Xt), r2 = ur(t2, 2, Zt), n2 = ur(t2, 1, ge), i2 = ur(t2, 9, ge), s2 = { categories: [], keypoints: [] };
    for (let t3 = 0; t3 < e2.length; t3++) s2.categories.push({ score: e2[t3], index: r2[t3] ?? -1, categoryName: n2[t3] ?? "", displayName: i2[t3] ?? "" });
    if ((e2 = br(t2, Aa, 4)?.i()) && (s2.boundingBox = { originX: Cr(e2, 1, rr) ?? 0, originY: Cr(e2, 2, rr) ?? 0, width: Cr(e2, 3, rr) ?? 0, height: Cr(e2, 4, rr) ?? 0, angle: 0 }), br(t2, Aa, 4)?.h().length) for (let e3 of br(t2, Aa, 4).h()) s2.keypoints.push({ x: nr(e3, 1, rr, Xt) ?? 0, y: nr(e3, 2, rr, Xt) ?? 0, score: nr(e3, 4, rr, Xt) ?? 0, label: ge(nr(e3, 3, rr)) ?? "" });
    return s2;
  }
  function Ko(t2) {
    var e2 = [];
    for (let r2 of kr(t2, Sa, 1)) t2 = { x: Or(r2, 1) ?? 0, y: Or(r2, 2) ?? 0, z: Or(r2, 3) ?? 0, visibility: Or(r2, 4) ?? 0 }, null != nr(r2, 5, void 0, Xt) && (t2.presence = Or(r2, 5) ?? 0), e2.push(t2);
    return e2;
  }
  function Xo(t2) {
    var e2 = [];
    for (let r2 of kr(t2, Ta, 1)) t2 = { x: Or(r2, 1) ?? 0, y: Or(r2, 2) ?? 0, z: Or(r2, 3) ?? 0, visibility: Or(r2, 4) ?? 0 }, null != nr(r2, 5, void 0, Xt) && (t2.presence = Or(r2, 5) ?? 0), e2.push(t2);
    return e2;
  }
  function zo(t2) {
    return Array.from(t2, (t3) => t3 > 127 ? t3 - 256 : t3);
  }
  function Yo(t2, e2) {
    if (t2.length !== e2.length) throw Error(`Cannot compute cosine similarity between embeddings of different sizes (${t2.length} vs. ${e2.length}).`);
    var r2 = 0, n2 = 0, i2 = 0;
    for (let s2 = 0; s2 < t2.length; s2++) r2 += t2[s2] * e2[s2], n2 += t2[s2] * t2[s2], i2 += e2[s2] * e2[s2];
    if (n2 <= 0 || i2 <= 0) throw Error("Cannot compute cosine similarity on embedding with 0 norm.");
    return r2 / Math.sqrt(n2 * i2);
  }
  function qo(t2) {
    !t2.h && t2.j.length > 0 && (t2.h = true, t2.j.shift()());
  }
  ra[516587230] = [0, Xa, wo, Ao, Qi], ra[518928384] = Ao;
  var Jo = class {
    constructor() {
      this.h = false, this.j = [];
    }
  };
  function Zo(t2, e2, r2) {
    r2 = `wasm${r2 ? "_module" : ""}_internal`;
    var n2 = "https://www.gstatic.com/mediapipe/tasks-{task}/1.5.0".replace("{task}", t2), i2 = null == e2;
    return e2 = i2 ? n2 : e2, Promise.resolve({ wasmLoaderPath: `${e2}/${t2}_${r2}.js`, wasmBinaryPath: `${e2}/${t2}_${r2}.wasm`, ...i2 ? { crossOriginStorage: "*" } : {} });
  }
  function Qo(t2, e2 = false) {
    return Zo("vision", t2, e2);
  }
  var th = class {
  };
  async function eh(t2, e2, r2) {
    if (void 0 !== e2) t2 = { O: t2, value: e2 };
    else {
      if ("object" == typeof t2 && null !== t2 && "wasmLoaderPath" in t2 && "wasmBinaryPath" in t2) throw Error("Missing required argument after WasmFileset.");
      t2 = { value: t2 };
    }
    var { O: n2, value: i2 } = t2;
    return { O: n2 ?? await r2(), value: i2 };
  }
  function rh(t2) {
    return sr(new nh(), 1, Jt(t2));
  }
  th.forMaskTracker = function(t2, e2 = false) {
    return Zo("mask_tracker", t2 ?? js``, e2);
  }, th.forVisionTasks = Qo, th.forTextTasks = function(t2, e2 = false) {
    return Zo("text", t2, e2);
  }, th.forRetrievalTasks = function(t2, e2 = false) {
    return Zo("retrieval", t2, e2);
  }, th.forDecisionTasks = function(t2, e2 = false) {
    return Zo("decision", t2, e2);
  }, th.forAudioTasks = function(t2, e2 = false) {
    return Zo("audio", t2, e2);
  };
  var nh = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  var ih = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  var sh = [0, Ts, 2, os, -2, is, vs, [0, Ts, is]];
  var ah = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  var oh = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  function hh(t2, e2) {
    return sr(t2, 1, Jt(e2));
  }
  function uh(t2, e2) {
    return sr(t2, 2, Jt(e2));
  }
  var ch = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  var lh = [3, 4, 5, 6, 7];
  var dh = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  var fh = class extends oi {
    constructor(t2) {
      super(t2);
    }
  };
  fh.prototype.h = Rs([0, [0, Ts, gs, -3, Ts], [0, lh, Ts, -1, _s, [0, Ts, gs, os], _s, sh, _s, [0, 1, sh], _s, [0, Ts], _s, [0, Ts, gs, os]]]);
  var ph = class {
    constructor() {
      this.h = "undefined" != typeof AbortController;
    }
    async send(t2, e2, r2) {
      var n2 = !!t2.keepalive && (function(t3) {
        return t3 ? "string" == typeof t3 ? new TextEncoder().encode(t3).length : t3.byteLength : 0;
      })(t2.body) <= 61440, i2 = this.h && !n2 ? new AbortController() : void 0, s2 = i2 && t2.na > 0 ? setTimeout(() => {
        i2.abort();
      }, t2.na) : void 0;
      try {
        let s3 = await fetch(t2.url, { method: t2.Ja, headers: { ...t2.Ia }, ...t2.body && { body: t2.body }, ...t2.withCredentials && { credentials: "include" }, ...n2 && { keepalive: true }, signal: t2.na && i2 ? i2.signal : null });
        s3.ok ? e2?.(await s3.text()) : r2?.(s3.status);
      } catch (t3) {
        if ("AbortError" === t3?.name) r2?.(408);
        else r2?.(0);
      } finally {
        clearTimeout(s2);
      }
    }
  };
  var mh = class extends oi {
    constructor(t2) {
      super(t2, 38);
    }
  };
  var gh = [-4, {}, Ms, Ts, Os];
  var vh = [0, gs, Ts, 1, gs, -1, Ts, 1, Ts, 1, is];
  var _h = [0, Ts, gs, -2];
  var yh = [0, gs, Ts];
  var Eh = [0, gs, Ts];
  var wh = [0, ds, -3];
  var Ah = [0, Ts, gs, -1, is, hs, -1, gs, -5, vs, [0, gs, -4], -1, ds, [0, ds, -3], Ts];
  var bh = class extends oi {
    constructor(t2) {
      super(t2, 19);
    }
  };
  var Th = Is([-19, {}, [0, Ts, 1, [0, gs, -6, is, hs, gs, -1, is], 1, [0, gs, 1, gs, -5], gs, -1, [0, Ts, gs, -8], [0, gs, -3], [0, gs, Ts, gs, -2], [0, gs, -1, Ts, gs, -1, Ts, gs, -1, [0, vs, [0, gs, -1], ds, gs, -5], [0, Ts, ds, hs, -2]], is, [0, gs, -3, is, hs, gs, -1], [0, Ts, gs, -1], [0, gs, -9], [0, gs, -6, Ts, gs, 1, gs, ds, Ts, -1, ds, gs, -2, Ts, gs, Ts, gs, hs, -1], 1, [0, Ts], 1, [0, gs, -4], 1, vh, [0, [1, 2, 3, 4, 5, 6], _s, vh, _s, yh, _s, Eh, _s, [0, Ts], _s, Ah, _s, _h], yh, Eh, Ah, [0, [0, Ts, gs, -1, is, hs, -1, gs, -4, vs, [0, gs, -4], -1, 1, wh], [0, Ts, gs, -1, is, hs, -1, gs, -4, wh]], _h, [0, gs, [0, hs, -3, Ts], Ts, -2, [0, hs, -1], ds], 4, [0, gs, Ts, gs, -1, is, Ts, gs, -1, Ts, hs, -1]], Ts, vs, [-38, {}, ns, gs, vs, [0, gs, -1], ys, 1, ys, [0, ps, -1, us, ss, -1], gs, [0, hs, gs, -1], ds, hs, is, gs, -1, Ss, Cs, ns, ys, Ts, us, is, -1, [0, Ts, -1], gs, ds, gs, cs, gs, -1, Zi, 1, Zi, gh, ds, [0, Ts, [0, Qi, hs, -2], [0, Qi]], [0, Ts, is], gs], ns, Es, gs, -1, ns, Ts, -1, [0, ds, -1, Ts, ds], [0, is, -1, gs], [0, ns, ds, is], is, 1, ws, 1, gh]);
  var kh = class {
    constructor(t2) {
      this.j = [], this.o = new ph(), this.i = t2 ?? "", this.h = setInterval(() => {
        this.flush();
      }, 6e4);
    }
    close() {
      void 0 !== this.h && (clearInterval(this.h), this.h = void 0), this.flush();
    }
    flush(t2, e2) {
      if (this.error) e2?.("net-send-failed");
      else if (0 === this.j.length) t2?.();
      else {
        var r2 = this.j;
        this.j = [], r2 = (function(t3) {
          var e3 = new bh();
          return Fr(e3 = sr(e3, 2, Jt(1786)), 3, t3);
        })(r2), r2 = Th(r2), this.o.send({ url: "https://odml.pa.googleapis.com/v1/log", Ja: "POST", na: 1e4, body: r2, Ma: 2, Ia: { "Content-Type": "application/x-protobuf", "x-goog-api-key": this.i }, withCredentials: false }, () => {
          t2?.();
        }, (t3) => {
          this.error = Error(`Logging failed with HTTP error: ${t3}`), this.j = [], void 0 !== this.h && (clearInterval(this.h), this.h = void 0), e2?.("net-send-failed", t3);
        });
      }
    }
  };
  var Sh = class {
    constructor() {
      this.Z = this.T = this.Y = this.S = this.W = this.X = this.V = 0;
    }
  };
  function Lh(t2, e2) {
    var r2 = new fh();
    r2 = Lr(r2, 0, 1, t2.A), r2 = Lr(r2, 0, 2, e2), e2 = sr(e2 = new mh(), 6, ht(r2 = r2.h(), false)), (t2 = t2.m).error || t2.j.push(e2);
  }
  function xh(t2, e2) {
    var r2 = { V: e2.V - t2.i.V, X: e2.X - t2.i.X, W: e2.W - t2.i.W, S: e2.S - t2.i.S, Y: e2.Y - t2.i.Y, T: e2.T, Z: e2.Z }, n2 = uh(hh(new ch(), t2.D), 1);
    r2 = Fh(t2, r2), Lh(t2, n2 = xr(n2, 4, lh, r2)), t2.i = e2;
  }
  function Fh(t2, e2) {
    var r2 = new ih();
    return t2 = sr(r2, 1, Jt(t2.F)), t2 = Dr(t2 = sr(t2, 7, ee(e2.S)), 5, e2.T), t2 = Dr(t2, 6, e2.Z), e2.W > 0 && Dr(t2, 4, e2.Y / e2.W), 0 !== e2.V && (r2 = sr(r2 = rh(3), 2, ee(e2.V)), Rr(t2, 8, nh, r2)), 0 !== e2.X && (e2 = sr(r2 = rh(4), 2, ee(e2.X)), Rr(t2, 8, nh, e2)), t2;
  }
  var Ih = class {
    constructor(t2, e2, r2) {
      this.u = performance.now(), this.o = performance.now(), this.j = /* @__PURE__ */ new Map(), this.v = 0, this.h = new Sh(), this.i = new Sh(), this.m = new kh(r2), this.D = (function(t3) {
        switch (t3) {
          case "AudioClassifier":
            return 4;
          case "AudioEmbedder":
            return 5;
          case "TextClassifier":
            return 6;
          case "TextEmbedder":
            return 7;
          case "GestureRecognizer":
            return 8;
          case "HandDetector":
            return 9;
          case "HandLandmarker":
            return 10;
          case "ImageClassifier":
            return 11;
          case "ImageEmbedder":
            return 12;
          case "ImageSegmenter":
            return 13;
          case "ObjectDetector":
            return 14;
          case "FaceDetector":
            return 15;
          case "FaceLandmarker":
            return 16;
          case "InteractiveSegmenter":
            return 18;
          case "HolisticLandmarker":
            return 20;
          case "LlmInference":
            return 21;
          case "LanguageDetector":
            return 22;
          case "PoseLandmarker":
            return 23;
          case "UniversalEmbedder":
            return 28;
          case "SemanticRetriever":
            return 29;
          case "DecisionMaker":
            return 30;
          case "TextSummarizer":
            return 26;
          case "TextProofreader":
            return 27;
          case "AudioTranscriber":
            return 31;
          case "TextToSpeech":
            return 32;
          case "AudioDictation":
            return 33;
          case "MaskTracker":
            return 35;
          default:
            return 0;
        }
      })(t2), this.F = (function(t3) {
        switch (t3) {
          case "IMAGE":
            return 11;
          case "VIDEO":
            return 12;
          case "LIVE_STREAM":
            return 13;
          case "AUDIO_CLIPS":
            return 14;
          case "AUDIO_STREAM":
            return 15;
          default:
            return 10;
        }
      })(e2), t2 = new dh(), "undefined" == typeof navigator ? e2 = 0 : (e2 = navigator.userAgent, e2 = /Android/i.test(e2) ? 1 : /iPhone|iPad|iPod/i.test(e2) ? 2 : /Windows/i.test(e2) ? 5 : /Macintosh/i.test(e2) ? 4 : /Linux/i.test(e2) ? 3 : 0), t2 = sr(t2, 1, Jt(e2)), t2 = sr(t2, 2, me("")), t2 = sr(t2, 3, me("")), t2 = sr(t2, 4, me("1.5.0")), t2 = sr(t2, 5, me("")), this.A = sr(t2, 6, Jt((function() {
        var t3 = globalThis.__HOST_ENVIRONMENT__;
        if ("string" == typeof t3) switch (t3) {
          case "ANDROID":
            return 1;
          case "IOS":
            return 2;
          case "PYTHON":
            return 3;
          case "WEB":
            break;
          case "FLUTTER":
            return 5;
          case "FLUTTER_WEB":
            return 6;
          default:
            return 0;
        }
        return 4;
      })()));
    }
    ja() {
      var t2 = new oh();
      t2 = Dr(t2 = sr(t2, 1, Jt(this.F)), 3, performance.now() - this.u), Lh(this, t2 = xr(uh(hh(new ch(), this.D), 0), 3, lh, t2)), this.o = performance.now();
    }
    ka(t2) {
      ++this.h.V, this.j.set(t2, performance.now());
    }
    la(t2) {
      ++this.h.X, this.j.set(t2, performance.now());
    }
    ma(t2) {
      var e2 = this.j.get(t2);
      if (void 0 !== e2 && (this.j.delete(t2), t2 = performance.now() - e2, ++this.h.W, this.h.Y += t2, this.h.T = Math.max(this.h.T, t2), this.v = Math.max(this.v, t2), performance.now() > this.o + 3e4)) {
        for (let [r2, n2] of this.j.entries()) t2 = r2, n2 < e2 && (this.h.S++, this.j.delete(t2));
        e2 = { ...this.h, Z: performance.now() - this.o }, this.h.T = 0, this.o = performance.now(), xh(this, e2);
      }
    }
    ia() {
      var t2 = { ...this.h, S: this.h.S + this.j.size, T: this.v, Z: performance.now() - this.u };
      xh(this, t2);
      var e2 = new ah();
      e2 = Lr(e2, 0, 2, t2 = Fh(this, t2)), Lh(this, e2 = xr(t2 = uh(hh(new ch(), this.D), 2), 5, lh, e2));
    }
    close() {
      var t2 = this.m;
      "function" == typeof t2.close ? t2.close() : t2.flush();
    }
  };
  function Rh(t2, e2, r2) {
    return new Ih(t2, e2, r2);
  }
  function Ch() {
    try {
      let t2 = globalThis.navigator?.crossOriginStorage;
      if (t2 && "function" == typeof t2.getFileHandle) return t2;
    } catch {
    }
  }
  function Oh(t2) {
    if ("object" == typeof t2 && null !== t2 && "name" in t2 && "string" == typeof (t2 = t2.name)) return t2;
  }
  function Ph(t2) {
    if (t2.buffer instanceof ArrayBuffer && 0 === t2.byteOffset && t2.byteLength === t2.buffer.byteLength) return t2.buffer;
    var e2 = new Uint8Array(t2.byteLength);
    return e2.set(t2), e2.buffer;
  }
  async function Nh(t2, e2) {
    var r2 = await fetch(t2);
    if (!r2.ok) throw Error(`${e2} ${t2} (${r2.status})`);
    return new Uint8Array(await r2.arrayBuffer());
  }
  async function Dh(t2, e2, r2, n2, i2) {
    if (t2 = await (async function(t3, e3, r3, n3) {
      try {
        var i3 = await t3.getFileHandle({ algorithm: "SHA-256", value: r3 }, "same-site" === n3 ? { create: true } : Array.isArray(n3) ? { create: true, origins: [...n3] } : { create: true, origins: n3 });
      } catch (n4) {
        if ("TypeError" === (t3 = Oh(n4)) || "SyntaxError" === t3) throw n4;
        return void ("QuotaExceededError" !== t3 && console.warn(`Cross-Origin Storage write could not start for ${e3} (sha256: ${r3}); continuing without verification:`, n4));
      }
      if (i3 && "function" == typeof i3.createWritable) try {
        return await i3.createWritable();
      } catch (t4) {
        "QuotaExceededError" !== Oh(t4) && console.warn(`Cross-Origin Storage write could not start for ${e3} (sha256: ${r3}); continuing without verification:`, t4);
      }
    })(t2, e2, r2, n2)) {
      n2 = false;
      try {
        await t2.write(Ph(i2)), n2 = true, await t2.close();
      } catch (s2) {
        if (n2 || "function" != typeof t2.abort || await t2.abort(s2).catch(() => {
        }), "DataError" === (i2 = Oh(s2))) throw Error(`SHA-256 mismatch for ${e2}: downloaded bytes did not match expected hash ${r2}.`);
        "QuotaExceededError" !== i2 && console.warn(`Cross-Origin Storage write failed for ${e2} (sha256: ${r2}); continuing without verification:`, s2);
      }
    }
  }
  async function Mh(t2, e2, r2, n2 = "Failed to fetch:") {
    e2 = e2.toLowerCase();
    var i2 = Ch();
    if (!i2) return Nh(t2, n2);
    var s2 = await (async function(t3, e3) {
      try {
        var r3 = await t3.getFileHandle({ algorithm: "SHA-256", value: e3 });
      } catch (r4) {
        if ("NotFoundError" === (t3 = Oh(r4))) return { status: "miss" };
        if ("TypeError" === t3 || "SyntaxError" === t3) throw r4;
        return "SecurityError" === t3 || "NotAllowedError" === t3 || console.warn(`Cross-Origin Storage lookup failed for sha256 ${e3}; falling back to network:`, r4), { status: "unavailable" };
      }
      if (!r3 || "function" != typeof r3.getFile) return { status: "unavailable" };
      try {
        return { status: "hit", file: await r3.getFile() };
      } catch (r4) {
        return "NotFoundError" === (t3 = Oh(r4)) ? { status: "miss" } : ("SecurityError" === t3 || "NotAllowedError" === t3 || console.warn(`Cross-Origin Storage lookup failed for sha256 ${e3}; falling back to network:`, r4), { status: "unavailable" });
      }
    })(i2, e2);
    return "unavailable" === s2.status ? Nh(t2, n2) : "hit" === s2.status ? new Uint8Array(await s2.file.arrayBuffer()) : (n2 = await Nh(t2, n2), await Dh(i2, t2, e2, r2, n2), n2);
  }
  function $h() {
    var t2 = navigator;
    return "undefined" != typeof OffscreenCanvas && (!(function(t3 = navigator) {
      return (t3 = t3.userAgent).includes("Safari") && !t3.includes("Chrome");
    })(t2) || !!((t2 = t2.userAgent.match(/Version\/([\d]+).*Safari/)) && t2.length >= 1 && Number(t2[1]) >= 17));
  }
  async function Uh(t2) {
    if ("function" != typeof importScripts) {
      let e2 = document.createElement("script");
      return e2.src = t2.toString(), e2.crossOrigin = "anonymous", new Promise((t3, r2) => {
        e2.addEventListener("load", () => {
          t3();
        }, false), e2.addEventListener("error", (t4) => {
          r2(t4);
        }, false), document.body.appendChild(e2);
      });
    }
    try {
      importScripts(t2.toString());
    } catch (e2) {
      if (!(e2 instanceof TypeError)) throw e2;
      {
        let e3 = self.import;
        e3 ? await e3(t2.toString()) : await import(t2.toString());
      }
    }
  }
  function Bh(t2) {
    return void 0 !== t2.videoWidth ? [t2.videoWidth, t2.videoHeight] : void 0 !== t2.naturalWidth ? [t2.naturalWidth, t2.naturalHeight] : void 0 !== t2.displayWidth ? [t2.displayWidth, t2.displayHeight] : [t2.width, t2.height];
  }
  function jh(t2, e2, r2) {
    t2.o || console.error("No wasm multistream support detected: ensure dependency inclusion of :gl_graph_runner_internal_multi_input target"), r2(e2 = t2.l.stringToNewUTF8(e2)), t2.l._free(e2);
  }
  function Gh(t2, e2, r2) {
    if (!t2.l.canvas) throw Error("No OpenGL canvas configured.");
    if (r2 ? t2.l._bindTextureToStream(r2) : t2.l._bindTextureToCanvas(), !(r2 = t2.l.canvas.getContext("webgl2") || t2.l.canvas.getContext("webgl"))) throw Error("Failed to obtain WebGL context from the provided canvas. `getContext()` should only be invoked with `webgl` or `webgl2`.");
    t2.l.gpuOriginForWebTexturesIsBottomLeft && r2.pixelStorei(r2.UNPACK_FLIP_Y_WEBGL, true), r2.texImage2D(r2.TEXTURE_2D, 0, r2.RGBA, r2.RGBA, r2.UNSIGNED_BYTE, e2), t2.l.gpuOriginForWebTexturesIsBottomLeft && r2.pixelStorei(r2.UNPACK_FLIP_Y_WEBGL, false);
    var [n2, i2] = Bh(e2);
    return !t2.i || n2 === t2.l.canvas.width && i2 === t2.l.canvas.height || (t2.l.canvas.width = n2, t2.l.canvas.height = i2), [n2, i2];
  }
  function Hh(t2, e2, r2) {
    t2.o || console.error("No wasm multistream support detected: ensure dependency inclusion of :gl_graph_runner_internal_multi_input target");
    var n2 = new Uint32Array(e2.length);
    for (let r3 = 0; r3 < e2.length; r3++) n2[r3] = t2.l.stringToNewUTF8(e2[r3]);
    e2 = t2.l._malloc(4 * n2.length), t2.l.HEAPU32.set(n2, e2 >> 2), r2(e2);
    for (let e3 of n2) t2.l._free(e3);
    t2.l._free(e2);
  }
  function Vh(t2, e2, r2) {
    t2.l.simpleListeners = t2.l.simpleListeners || {}, t2.l.simpleListeners[e2] = r2;
  }
  function Wh(t2, e2, r2) {
    var n2 = [];
    t2.l.simpleListeners = t2.l.simpleListeners || {}, t2.l.simpleListeners[e2] = (t3, e3, i2) => {
      e3 ? (r2(n2, i2), n2 = []) : n2.push(t3);
    };
  }
  var Kh = class {
    constructor(t2, e2) {
      this.i = true, this.l = t2, this.h = null, this.j = 0, this.o = "function" == typeof this.l._addIntToInputStream, void 0 !== e2 ? this.l.canvas = e2 : $h() ? this.l.canvas = new OffscreenCanvas(1, 1) : (console.warn("OffscreenCanvas not supported and GraphRunner constructor glCanvas parameter is undefined. Creating backup canvas."), this.l.canvas = document.createElement("canvas"));
    }
    async initializeGraph(t2) {
      var e2 = await (await fetch(t2)).arrayBuffer();
      t2 = !(t2.endsWith(".pbtxt") || t2.endsWith(".textproto")), this.setGraph(new Uint8Array(e2), t2);
    }
    setGraphFromString(t2) {
      this.setGraph(new TextEncoder().encode(t2), false);
    }
    setGraph(t2, e2) {
      var r2 = t2.length, n2 = this.l._malloc(r2);
      this.l.HEAPU8.set(t2, n2), e2 ? this.l._changeBinaryGraph(r2, n2) : this.l._changeTextGraph(r2, n2), this.l._free(n2);
    }
    configureAudio(t2, e2, r2, n2, i2) {
      this.l._configureAudio || console.warn('Attempting to use configureAudio without support for input audio. Is build dep ":gl_graph_runner_audio" missing?'), jh(this, n2 || "input_audio", (n3) => {
        jh(this, i2 = i2 || "audio_header", (i3) => {
          this.l._configureAudio(n3, i3, t2, e2 ?? 0, r2);
        });
      });
    }
    setAutoResizeCanvas(t2) {
      this.i = t2;
    }
    setAutoRenderToScreen(t2) {
      this.l._setAutoRenderToScreen(t2);
    }
    setGpuBufferVerticalFlip(t2) {
      this.l.gpuOriginForWebTexturesIsBottomLeft = t2;
    }
    ga(t2) {
      Vh(this, "__graph_config__", (e2) => {
        t2(e2);
      }), jh(this, "__graph_config__", (t3) => {
        this.l._getGraphConfig(t3, void 0);
      }), delete this.l.simpleListeners.__graph_config__;
    }
    attachErrorListener(t2) {
      this.l.errorListener = t2;
    }
    attachEmptyPacketListener(t2, e2) {
      this.l.emptyPacketListeners = this.l.emptyPacketListeners || {}, this.l.emptyPacketListeners[t2] = e2;
    }
    addAudioToStream(t2, e2, r2) {
      this.addAudioToStreamWithShape(t2, 0, 0, e2, r2);
    }
    addAudioToStreamWithShape(t2, e2, r2, n2, i2) {
      var s2 = 4 * t2.length;
      this.j !== s2 && (this.h && this.l._free(this.h), this.h = this.l._malloc(s2), this.j = s2), this.l.HEAPF32.set(t2, this.h / 4), jh(this, n2, (t3) => {
        this.l._addAudioToInputStream(this.h, e2, r2, t3, i2);
      });
    }
    addGpuBufferToStream(t2, e2, r2) {
      jh(this, e2, (e3) => {
        var [n2, i2] = Gh(this, t2, e3);
        this.l._addBoundTextureToStream(e3, n2, i2, r2);
      });
    }
    addBoolToStream(t2, e2, r2) {
      jh(this, e2, (e3) => {
        this.l._addBoolToInputStream(t2, e3, r2);
      });
    }
    addDoubleToStream(t2, e2, r2) {
      jh(this, e2, (e3) => {
        this.l._addDoubleToInputStream(t2, e3, r2);
      });
    }
    addFloatToStream(t2, e2, r2) {
      jh(this, e2, (e3) => {
        this.l._addFloatToInputStream(t2, e3, r2);
      });
    }
    addIntToStream(t2, e2, r2) {
      jh(this, e2, (e3) => {
        this.l._addIntToInputStream(t2, e3, r2);
      });
    }
    addUintToStream(t2, e2, r2) {
      jh(this, e2, (e3) => {
        this.l._addUintToInputStream(t2, e3, r2);
      });
    }
    addStringToStream(t2, e2, r2) {
      jh(this, e2, (e3) => {
        jh(this, t2, (t3) => {
          this.l._addStringToInputStream(t3, e3, r2);
        });
      });
    }
    addStringRecordToStream(t2, e2, r2) {
      jh(this, e2, (e3) => {
        Hh(this, Object.keys(t2), (n2) => {
          Hh(this, Object.values(t2), (i2) => {
            this.l._addFlatHashMapToInputStream(n2, i2, Object.keys(t2).length, e3, r2);
          });
        });
      });
    }
    addProtoToStream(t2, e2, r2, n2) {
      jh(this, r2, (r3) => {
        jh(this, e2, (e3) => {
          var i2 = this.l._malloc(t2.length);
          this.l.HEAPU8.set(t2, i2), this.l._addProtoToInputStream(i2, t2.length, e3, r3, n2), this.l._free(i2);
        });
      });
    }
    addEmptyPacketToStream(t2, e2) {
      jh(this, t2, (t3) => {
        this.l._addEmptyPacketToInputStream(t3, e2);
      });
    }
    addBoolVectorToStream(t2, e2, r2) {
      jh(this, e2, (e3) => {
        var n2 = this.l._allocateBoolVector(t2.length);
        if (!n2) throw Error("Unable to allocate new bool vector on heap.");
        for (let e4 of t2) this.l._addBoolVectorEntry(n2, e4);
        this.l._addBoolVectorToInputStream(n2, e3, r2);
      });
    }
    addDoubleVectorToStream(t2, e2, r2) {
      jh(this, e2, (e3) => {
        var n2 = this.l._allocateDoubleVector(t2.length);
        if (!n2) throw Error("Unable to allocate new double vector on heap.");
        for (let e4 of t2) this.l._addDoubleVectorEntry(n2, e4);
        this.l._addDoubleVectorToInputStream(n2, e3, r2);
      });
    }
    addFloatVectorToStream(t2, e2, r2) {
      jh(this, e2, (e3) => {
        var n2 = this.l._allocateFloatVector(t2.length);
        if (!n2) throw Error("Unable to allocate new float vector on heap.");
        for (let e4 of t2) this.l._addFloatVectorEntry(n2, e4);
        this.l._addFloatVectorToInputStream(n2, e3, r2);
      });
    }
    addIntVectorToStream(t2, e2, r2) {
      jh(this, e2, (e3) => {
        var n2 = this.l._allocateIntVector(t2.length);
        if (!n2) throw Error("Unable to allocate new int vector on heap.");
        for (let e4 of t2) this.l._addIntVectorEntry(n2, e4);
        this.l._addIntVectorToInputStream(n2, e3, r2);
      });
    }
    addUintVectorToStream(t2, e2, r2) {
      jh(this, e2, (e3) => {
        var n2 = this.l._allocateUintVector(t2.length);
        if (!n2) throw Error("Unable to allocate new unsigned int vector on heap.");
        for (let e4 of t2) this.l._addUintVectorEntry(n2, e4);
        this.l._addUintVectorToInputStream(n2, e3, r2);
      });
    }
    addStringVectorToStream(t2, e2, r2) {
      jh(this, e2, (e3) => {
        var n2 = this.l._allocateStringVector(t2.length);
        if (!n2) throw Error("Unable to allocate new string vector on heap.");
        for (let e4 of t2) jh(this, e4, (t3) => {
          this.l._addStringVectorEntry(n2, t3);
        });
        this.l._addStringVectorToInputStream(n2, e3, r2);
      });
    }
    addBoolToInputSidePacket(t2, e2) {
      jh(this, e2, (e3) => {
        this.l._addBoolToInputSidePacket(t2, e3);
      });
    }
    addDoubleToInputSidePacket(t2, e2) {
      jh(this, e2, (e3) => {
        this.l._addDoubleToInputSidePacket(t2, e3);
      });
    }
    addFloatToInputSidePacket(t2, e2) {
      jh(this, e2, (e3) => {
        this.l._addFloatToInputSidePacket(t2, e3);
      });
    }
    addIntToInputSidePacket(t2, e2) {
      jh(this, e2, (e3) => {
        this.l._addIntToInputSidePacket(t2, e3);
      });
    }
    addUintToInputSidePacket(t2, e2) {
      jh(this, e2, (e3) => {
        this.l._addUintToInputSidePacket(t2, e3);
      });
    }
    addStringToInputSidePacket(t2, e2) {
      jh(this, e2, (e3) => {
        jh(this, t2, (t3) => {
          this.l._addStringToInputSidePacket(t3, e3);
        });
      });
    }
    addProtoToInputSidePacket(t2, e2, r2) {
      jh(this, r2, (r3) => {
        jh(this, e2, (e3) => {
          var n2 = this.l._malloc(t2.length);
          this.l.HEAPU8.set(t2, n2), this.l._addProtoToInputSidePacket(n2, t2.length, e3, r3), this.l._free(n2);
        });
      });
    }
    addBoolVectorToInputSidePacket(t2, e2) {
      jh(this, e2, (e3) => {
        var r2 = this.l._allocateBoolVector(t2.length);
        if (!r2) throw Error("Unable to allocate new bool vector on heap.");
        for (let e4 of t2) this.l._addBoolVectorEntry(r2, e4);
        this.l._addBoolVectorToInputSidePacket(r2, e3);
      });
    }
    addDoubleVectorToInputSidePacket(t2, e2) {
      jh(this, e2, (e3) => {
        var r2 = this.l._allocateDoubleVector(t2.length);
        if (!r2) throw Error("Unable to allocate new double vector on heap.");
        for (let e4 of t2) this.l._addDoubleVectorEntry(r2, e4);
        this.l._addDoubleVectorToInputSidePacket(r2, e3);
      });
    }
    addFloatVectorToInputSidePacket(t2, e2) {
      jh(this, e2, (e3) => {
        var r2 = this.l._allocateFloatVector(t2.length);
        if (!r2) throw Error("Unable to allocate new float vector on heap.");
        for (let e4 of t2) this.l._addFloatVectorEntry(r2, e4);
        this.l._addFloatVectorToInputSidePacket(r2, e3);
      });
    }
    addIntVectorToInputSidePacket(t2, e2) {
      jh(this, e2, (e3) => {
        var r2 = this.l._allocateIntVector(t2.length);
        if (!r2) throw Error("Unable to allocate new int vector on heap.");
        for (let e4 of t2) this.l._addIntVectorEntry(r2, e4);
        this.l._addIntVectorToInputSidePacket(r2, e3);
      });
    }
    addUintVectorToInputSidePacket(t2, e2) {
      jh(this, e2, (e3) => {
        var r2 = this.l._allocateUintVector(t2.length);
        if (!r2) throw Error("Unable to allocate new unsigned int vector on heap.");
        for (let e4 of t2) this.l._addUintVectorEntry(r2, e4);
        this.l._addUintVectorToInputSidePacket(r2, e3);
      });
    }
    addStringVectorToInputSidePacket(t2, e2) {
      jh(this, e2, (e3) => {
        var r2 = this.l._allocateStringVector(t2.length);
        if (!r2) throw Error("Unable to allocate new string vector on heap.");
        for (let e4 of t2) jh(this, e4, (t3) => {
          this.l._addStringVectorEntry(r2, t3);
        });
        this.l._addStringVectorToInputSidePacket(r2, e3);
      });
    }
    attachBoolListener(t2, e2) {
      Vh(this, t2, e2), jh(this, t2, (t3) => {
        this.l._attachBoolListener(t3);
      });
    }
    attachBoolVectorListener(t2, e2) {
      Wh(this, t2, e2), jh(this, t2, (t3) => {
        this.l._attachBoolVectorListener(t3);
      });
    }
    attachIntListener(t2, e2) {
      Vh(this, t2, e2), jh(this, t2, (t3) => {
        this.l._attachIntListener(t3);
      });
    }
    attachIntVectorListener(t2, e2) {
      Wh(this, t2, e2), jh(this, t2, (t3) => {
        this.l._attachIntVectorListener(t3);
      });
    }
    attachUintListener(t2, e2) {
      Vh(this, t2, e2), jh(this, t2, (t3) => {
        this.l._attachUintListener(t3);
      });
    }
    attachUintVectorListener(t2, e2) {
      Wh(this, t2, e2), jh(this, t2, (t3) => {
        this.l._attachUintVectorListener(t3);
      });
    }
    attachDoubleListener(t2, e2) {
      Vh(this, t2, e2), jh(this, t2, (t3) => {
        this.l._attachDoubleListener(t3);
      });
    }
    attachDoubleVectorListener(t2, e2) {
      Wh(this, t2, e2), jh(this, t2, (t3) => {
        this.l._attachDoubleVectorListener(t3);
      });
    }
    attachFloatListener(t2, e2) {
      Vh(this, t2, e2), jh(this, t2, (t3) => {
        this.l._attachFloatListener(t3);
      });
    }
    attachFloatVectorListener(t2, e2) {
      Wh(this, t2, e2), jh(this, t2, (t3) => {
        this.l._attachFloatVectorListener(t3);
      });
    }
    attachStringListener(t2, e2) {
      Vh(this, t2, e2), jh(this, t2, (t3) => {
        this.l._attachStringListener(t3);
      });
    }
    attachStringVectorListener(t2, e2) {
      Wh(this, t2, e2), jh(this, t2, (t3) => {
        this.l._attachStringVectorListener(t3);
      });
    }
    attachProtoListener(t2, e2, r2) {
      Vh(this, t2, e2), jh(this, t2, (t3) => {
        this.l._attachProtoListener(t3, r2 || false);
      });
    }
    attachProtoVectorListener(t2, e2, r2) {
      Wh(this, t2, e2), jh(this, t2, (t3) => {
        this.l._attachProtoVectorListener(t3, r2 || false);
      });
    }
    attachAudioListener(t2, e2, r2) {
      this.l._attachAudioListener || console.warn('Attempting to use attachAudioListener without support for output audio. Is build dep ":gl_graph_runner_audio_out" missing?'), Vh(this, t2, (t3, r3) => {
        t3 = new Float32Array(t3.buffer, t3.byteOffset, t3.length / 4), e2(t3, r3);
      }), jh(this, t2, (t3) => {
        this.l._attachAudioListener(t3, r2 || false);
      });
    }
    finishProcessing() {
      this.l._waitUntilIdle();
    }
    closeGraph() {
      this.l._closeGraph(), this.l.simpleListeners = void 0, this.l.emptyPacketListeners = void 0;
    }
  };
  var Xh = async (t2, e2, r2, n2, i2) => {
    if (e2 && await Uh(e2), !self.ModuleFactory) throw Error("ModuleFactory not set.");
    var s2, a2 = false, o2 = false;
    try {
      let t3 = self.ModuleFactory.wasmHash;
      if (r2 && (await Uh(r2), !self.ModuleFactory)) throw Error("ModuleFactory not set.");
      let n3 = self.ModuleFactory;
      var h2 = self.Module;
      if (o2 = true, self.ModuleFactory = void 0, a2 = true, i2 && void 0 !== i2.crossOriginStorage && false !== i2.crossOriginStorage && !i2.instantiateWasm && !h2?.instantiateWasm) {
        let r3 = i2, n4 = "function" == typeof r3.locateFile ? (t4) => r3.locateFile(t4) : void 0;
        (s2 = await (async function(t4) {
          var e3 = false === t4.scope ? void 0 : t4.scope;
          if (void 0 !== e3 && Ch()) {
            if (t4.wasmHash) {
              var r4 = (function(t5, e4) {
                var r5 = t5?.split(/[?#]/)[0], n6 = r5?.slice(r5.lastIndexOf("/") + 1), i4 = n6 && /\.m?js$/.test(n6) ? n6.replace(/\.m?js$/, ".wasm") : "module.wasm";
                return e4 ? e4(i4) : t5 && void 0 !== r5 ? (t5 = t5.slice(r5.length), n6 && /\.m?js$/.test(n6) ? `${r5.replace(/\.m?js$/, ".wasm")}${t5}` : `${r5.slice(0, r5.lastIndexOf("/") + 1)}${i4}${t5}`) : i4;
              })(t4.La, t4.locateFile);
              t4 = await Mh(r4, t4.wasmHash, e3, "Failed to fetch Wasm binary:");
              var n5, i3 = await WebAssembly.compile(Ph(t4)), s3 = false;
              return (t4 = new Promise((t5, e4) => {
                n5 = e4;
              })).catch(() => {
              }), { instantiateWasm: (t5, e4) => {
                var r5 = i3;
                return s3 || !r5 || (async () => {
                  try {
                    let n6 = await WebAssembly.instantiate(r5, t5);
                    s3 || e4(n6, r5);
                  } catch (t6) {
                    s3 || n5?.(t6);
                  } finally {
                    i3 = n5 = void 0;
                  }
                })(), {};
              }, Ea: t4, cancel() {
                s3 = true, i3 = n5 = void 0;
              } };
            }
            console.warn("crossOriginStorage is enabled for Wasm fileset, but the Wasm loader script does not carry an embedded wasmHash. Loading Wasm without Cross-Origin Storage.");
          }
        })({ scope: i2.crossOriginStorage, wasmHash: t3, La: e2?.toString(), locateFile: n4 })) && (i2 = { ...r3, ...n4 ? { locateFile: n4 } : {}, instantiateWasm: s2.instantiateWasm });
      }
      h2 && i2 && (h2.locateFile = i2.locateFile, i2.mainScriptUrlOrBlob && (h2.mainScriptUrlOrBlob = i2.mainScriptUrlOrBlob), i2.instantiateWasm && (h2.instantiateWasm = i2.instantiateWasm));
      let c2 = n3(h2 ?? i2);
      var u2 = s2 ? await Promise.race([c2, s2.Ea]) : await c2;
    } finally {
      s2?.cancel(), a2 || (self.ModuleFactory = void 0), (!o2 || void 0 !== h2 && self.Module === h2) && (self.Module = void 0);
    }
    return new t2(u2, n2);
  };
  function zh(t2) {
    return class extends t2 {
      get ra() {
        return this.l;
      }
      ha() {
        if ("function" == typeof this.ra._mediapipeLoggerGetEncodedApiKey) {
          let t3 = this.ra._mediapipeLoggerGetEncodedApiKey();
          return this.ra._decodeBase64(t3);
        }
      }
    };
  }
  function Yh(t2) {
    return class extends t2 {
      Ha() {
        this.l._registerModelResourcesGraphService();
      }
    };
  }
  var qh = zh(Yh(Kh));
  var Jh = class extends qh {
  };
  async function Zh(t2, e2, r2, n2) {
    return (function(t3, e3) {
      e3 = e3.runningMode ?? "";
      var r3 = t3.h.ha();
      t3.j = Rh(t3.D(), e3, r3);
    })(t2 = await Xh(t2, r2.wasmLoaderPath, r2.assetLoaderPath, e2, { locateFile: (t3) => t3.endsWith(".wasm") ? r2.wasmBinaryPath.toString() : r2.assetBinaryPath && t3.endsWith(".data") ? r2.assetBinaryPath.toString() : t3, ...void 0 !== r2.crossOriginStorage ? { crossOriginStorage: r2.crossOriginStorage } : {} }), n2), await t2.C(n2), t2;
  }
  async function Qh(t2, e2, r2, n2) {
    return Zh(t2, e2, r2, n2);
  }
  function tu(t2, e2, r2) {
    try {
      t2.h.l.FS_unlink(`/${r2}`);
    } catch {
    }
    t2.h.l.FS_createDataFile("/", r2, e2, true, false, true), eu(t2, `/${r2}`);
  }
  function eu(t2, e2) {
    var r2 = br(t2.baseOptions, Va, 1) || new Va();
    "string" == typeof e2 ? (sr(r2, 2, me(e2)), sr(r2, 1)) : e2 instanceof Uint8Array && (sr(r2, 1, ht(e2, false)), sr(r2, 2)), Lr(t2.baseOptions, 0, 1, r2);
  }
  function ru(t2) {
    try {
      let e2 = t2.K.length;
      if (1 === e2) throw Error(t2.K[0].message);
      if (e2 > 1) throw Error("Encountered multiple errors: " + t2.K.map((t3) => t3.message).join(", "));
    } finally {
      t2.K = [];
    }
  }
  function nu(t2, e2) {
    t2.H = Math.max(t2.H, e2);
  }
  function iu(t2, e2) {
    t2.F = new aa(), $r(t2.F, 2, "PassThroughCalculator"), ia(t2.F, "free_memory"), sa(t2.F, "free_memory_unused_out"), la(e2, "free_memory"), ca(e2, t2.F);
  }
  function su(t2, e2) {
    ia(t2.F, e2), sa(t2.F, e2 + "_unused_out");
  }
  function au(t2) {
    t2.h.addBoolToStream(true, "free_memory", t2.H);
  }
  var ou = class {
    constructor(t2) {
      this.h = t2, this.K = [], this.H = 0, this.h.setAutoRenderToScreen(false);
    }
    v(t2, e2 = true, r2 = false, n2 = false) {
      if (t2.baseOptions?.modelAssetBuffer && t2.baseOptions?.modelAssetPath) throw Error("Cannot set both baseOptions.modelAssetPath and baseOptions.modelAssetBuffer");
      var i2 = t2.baseOptions ? (function(t3) {
        var e3 = false === t3.crossOriginStorage ? void 0 : t3.crossOriginStorage;
        if (void 0 !== t3.modelAssetSha256) {
          if ("string" != typeof t3.modelAssetSha256 || 0 === t3.modelAssetSha256.length) throw Error("baseOptions.modelAssetSha256 must be a non-empty string.");
          var r3 = t3.modelAssetSha256.toLowerCase();
        }
        var n3 = !!t3.modelAssetPath;
        if (t3 = !!t3.modelAssetBuffer, void 0 !== r3 && !n3) throw Error("baseOptions.modelAssetSha256 can only be set together with baseOptions.modelAssetPath.");
        if (void 0 !== e3) {
          if (t3) throw Error("baseOptions.crossOriginStorage cannot be used with baseOptions.modelAssetBuffer.");
          if (!n3) throw Error("baseOptions.crossOriginStorage requires baseOptions.modelAssetPath and baseOptions.modelAssetSha256.");
          if (void 0 === r3) throw Error("baseOptions.crossOriginStorage with baseOptions.modelAssetPath requires baseOptions.modelAssetSha256.");
        }
        return { wa: r3, scope: e3 };
      })(t2.baseOptions) : {};
      if (e2) {
        let e3 = t2.baseOptions || {};
        if (!(br(this.baseOptions, Va, 1)?.h() || br(this.baseOptions, Va, 1)?.i() || t2.baseOptions?.modelAssetBuffer || t2.baseOptions?.modelAssetPath)) throw Error("Either baseOptions.modelAssetPath or baseOptions.modelAssetBuffer must be set");
        !(function(t3, e4, r3 = false) {
          var n3 = br(t3.baseOptions, Ga, 3);
          if (!n3) {
            var i3 = n3 = new Ga(), s3 = new Js();
            xr(i3, 4, Ha, s3);
          }
          "delegate" in e4 && ("GPU" === e4.delegate ? (e4 = n3, i3 = new Vs(), xr(e4, 2, Ha, i3)) : (e4 = n3, i3 = new Js(), xr(e4, 4, Ha, i3))), r3 && (r3 = n3.i(), e4 = n3.h() || true === r3?.h(), r3 = new zs(), e4 ? Lr(r3, 0, 9, e4 = new Xs()) : Lr(r3, 0, 8, e4 = new Ks()), xr(n3, 6, Ha, r3)), Lr(t3.baseOptions, 0, 3, n3);
        })(this, e3, n2);
        let s2 = r2 ? "model.litertlm" : "model.dat";
        if (e3.modelAssetPath) return void 0 !== i2.scope && void 0 !== i2.wa ? Mh(e3.modelAssetPath.toString(), i2.wa, i2.scope).then((t3) => {
          tu(this, t3, s2), this.o(), this.J();
        }) : fetch(e3.modelAssetPath.toString()).then((t3) => {
          if (t3.ok) return t3.arrayBuffer();
          throw Error(`Failed to fetch model: ${e3.modelAssetPath} (${t3.status})`);
        }).then((t3) => {
          tu(this, new Uint8Array(t3), s2), this.o(), this.J();
        });
        if (e3.modelAssetBuffer instanceof Uint8Array) r2 ? tu(this, e3.modelAssetBuffer, s2) : eu(this, e3.modelAssetBuffer);
        else if (e3.modelAssetBuffer) return (async function(t3) {
          for (var e4 = [], r3 = 0; ; ) {
            let { done: n3, value: i3 } = await t3.read();
            if (n3) break;
            e4.push(i3), r3 += i3.length;
          }
          if (0 === e4.length) return new Uint8Array(0);
          if (1 === e4.length) return e4[0];
          t3 = new Uint8Array(r3), r3 = 0;
          for (let n3 of e4) t3.set(n3, r3), r3 += n3.length;
          return t3;
        })(e3.modelAssetBuffer).then((t3) => {
          r2 ? tu(this, t3, s2) : eu(this, t3), this.o(), this.J();
        });
      }
      return this.o(), this.J(), Promise.resolve();
    }
    J() {
    }
    ga() {
      var t2;
      if (this.h.ga((e2) => {
        t2 = ma(e2);
      }), !t2) throw Error("Failed to retrieve CalculatorGraphConfig");
      return t2;
    }
    setGraph(t2, e2) {
      this.h.attachErrorListener((t3, e3) => {
        this.K.push(Error(e3));
      }), this.h.Ha(), this.h.setGraph(t2, e2), this.j?.ja(), this.F = void 0, this.H = 0, ru(this);
    }
    finishProcessing(t2) {
      this.h.finishProcessing(), ru(this), this.j && void 0 !== t2 && this.j.ma(t2);
    }
    close() {
      this.F = void 0, this.j?.ia(), this.j?.close(), this.h.closeGraph();
    }
  };
  ou.prototype.close = ou.prototype.close;
  var hu = ["shader-f16", "subgroups"];
  var uu = ["maxBufferSize", "maxStorageBufferBindingSize", "maxStorageBuffersPerShaderStage", "maxComputeWorkgroupStorageSize", "maxTextureDimension2D"];
  async function cu(t2) {
    var e2 = "undefined" != typeof navigator ? navigator.gpu : void 0;
    t2 = (function(t3) {
      t3 = [t3];
      var e3 = globalThis.Module;
      return "object" == typeof e3 && null != e3 && t3.push(e3), t3;
    })(t2);
    var r2 = t2[0].preinitializedWebGPUDevice;
    if (!r2) {
      if (!e2) return false;
      try {
        let t3 = await e2.requestAdapter({ powerPreference: "high-performance" });
        if (!t3 || (function(t4) {
          return !!t4.isFallbackAdapter || (t4 = t4.info, /swiftshader|llvmpipe|software|lavapipe/i.test(`${t4?.vendor ?? ""} ${t4?.architecture ?? ""} ${t4?.description ?? ""}`));
        })(t3)) return false;
        e2 = {};
        let n2 = t3.limits;
        for (let t4 of uu) {
          let r3 = n2[t4];
          "number" == typeof r3 && (e2[t4] = r3);
        }
        if (!(r2 = await t3.requestDevice({ requiredFeatures: hu.filter((e3) => t3.features.has(e3)), requiredLimits: e2 })).adapterInfo && t3.info) try {
          Object.defineProperty(r2, "adapterInfo", { value: t3.info, writable: true, configurable: true });
        } catch {
        }
      } catch (t3) {
        return console.warn("WebGPU device initialization failed:", t3), false;
      }
    }
    for (let e3 of t2) e3.preinitializedWebGPUDevice = r2;
    return true;
  }
  function lu(t2, e2) {
    if (!t2) throw Error(`Unable to obtain required WebGL resource: ${e2}`);
    return t2;
  }
  var du = class {
    constructor(t2, e2, r2, n2) {
      this.h = t2, this.j = e2, this.o = r2, this.i = n2;
    }
    bind() {
      this.h.bindVertexArray(this.j);
    }
    close() {
      this.h.deleteVertexArray(this.j), this.h.deleteBuffer(this.o), this.h.deleteBuffer(this.i);
    }
  };
  function fu(t2, e2, r2) {
    var n2 = t2.h;
    if (r2 = lu(n2.createShader(r2), "Failed to create WebGL shader"), n2.shaderSource(r2, e2), n2.compileShader(r2), !n2.getShaderParameter(r2, n2.COMPILE_STATUS)) throw Error(`Could not compile WebGL shader: ${n2.getShaderInfoLog(r2)}`);
    return n2.attachShader(t2.j, r2), r2;
  }
  function pu(t2, e2) {
    var r2 = t2.h, n2 = lu(r2.createVertexArray(), "Failed to create vertex array");
    r2.bindVertexArray(n2);
    var i2 = lu(r2.createBuffer(), "Failed to create buffer");
    r2.bindBuffer(r2.ARRAY_BUFFER, i2), r2.enableVertexAttribArray(t2.K), r2.vertexAttribPointer(t2.K, 2, r2.FLOAT, false, 0, 0), r2.bufferData(r2.ARRAY_BUFFER, new Float32Array([-1, -1, -1, 1, 1, 1, 1, -1]), r2.STATIC_DRAW);
    var s2 = lu(r2.createBuffer(), "Failed to create buffer");
    return r2.bindBuffer(r2.ARRAY_BUFFER, s2), r2.enableVertexAttribArray(t2.J), r2.vertexAttribPointer(t2.J, 2, r2.FLOAT, false, 0, 0), r2.bufferData(r2.ARRAY_BUFFER, new Float32Array(e2 ? [0, 1, 0, 0, 1, 0, 1, 1] : [0, 0, 0, 1, 1, 1, 1, 0]), r2.STATIC_DRAW), r2.bindBuffer(r2.ARRAY_BUFFER, null), r2.bindVertexArray(null), new du(r2, n2, i2, s2);
  }
  function mu(t2, e2) {
    if (t2.h) {
      if (e2 !== t2.h) throw Error("Cannot change GL context once initialized");
    } else t2.h = e2;
  }
  function gu(t2, e2, r2, n2) {
    return mu(t2, e2), t2.j || (t2.o(), t2.H()), r2 ? (t2.m || (t2.m = pu(t2, true)), r2 = t2.m) : (t2.F || (t2.F = pu(t2, false)), r2 = t2.F), e2.useProgram(t2.j), r2.bind(), t2.i(), t2 = n2(), r2.h.bindVertexArray(null), t2;
  }
  function vu(t2, e2, r2) {
    return mu(t2, e2), t2 = lu(e2.createTexture(), "Failed to create texture"), e2.bindTexture(e2.TEXTURE_2D, t2), e2.texParameteri(e2.TEXTURE_2D, e2.TEXTURE_WRAP_S, e2.CLAMP_TO_EDGE), e2.texParameteri(e2.TEXTURE_2D, e2.TEXTURE_WRAP_T, e2.CLAMP_TO_EDGE), e2.texParameteri(e2.TEXTURE_2D, e2.TEXTURE_MIN_FILTER, r2 ?? e2.LINEAR), e2.texParameteri(e2.TEXTURE_2D, e2.TEXTURE_MAG_FILTER, r2 ?? e2.LINEAR), e2.bindTexture(e2.TEXTURE_2D, null), t2;
  }
  function _u(t2, e2, r2) {
    mu(t2, e2), t2.D || (t2.D = lu(e2.createFramebuffer(), "Failed to create framebuffe.")), e2.bindFramebuffer(e2.FRAMEBUFFER, t2.D), e2.framebufferTexture2D(e2.FRAMEBUFFER, e2.COLOR_ATTACHMENT0, e2.TEXTURE_2D, r2, 0);
  }
  function yu(t2) {
    t2.h?.bindFramebuffer(t2.h.FRAMEBUFFER, null);
  }
  var Eu = class {
    A() {
      return "\n  precision mediump float;\n  varying vec2 vTex;\n  uniform sampler2D inputTexture;\n  void main() {\n    gl_FragColor = texture2D(inputTexture, vTex);\n  }\n ";
    }
    o() {
      var t2 = this.h;
      if (this.j = lu(t2.createProgram(), "Failed to create WebGL program"), this.U = fu(this, "\n  attribute vec2 aVertex;\n  attribute vec2 aTex;\n  varying vec2 vTex;\n  void main(void) {\n    gl_Position = vec4(aVertex, 0.0, 1.0);\n    vTex = aTex;\n  }", t2.VERTEX_SHADER), this.R = fu(this, this.A(), t2.FRAGMENT_SHADER), t2.linkProgram(this.j), !t2.getProgramParameter(this.j, t2.LINK_STATUS)) throw Error(`Error during program linking: ${t2.getProgramInfoLog(this.j)}`);
      this.K = t2.getAttribLocation(this.j, "aVertex"), this.J = t2.getAttribLocation(this.j, "aTex");
    }
    H() {
    }
    i() {
    }
    close() {
      if (this.j) {
        let t2 = this.h;
        t2.deleteProgram(this.j), t2.deleteShader(this.U), t2.deleteShader(this.R);
      }
      this.D && this.h.deleteFramebuffer(this.D), this.F && this.F.close(), this.m && this.m.close();
    }
  };
  var wu = class extends Eu {
    A() {
      return "\n  precision mediump float;\n  uniform sampler2D backgroundTexture;\n  uniform sampler2D maskTexture;\n  uniform sampler2D colorMappingTexture;\n  varying vec2 vTex;\n  void main() {\n    vec4 backgroundColor = texture2D(backgroundTexture, vTex);\n    float category = texture2D(maskTexture, vTex).r;\n    vec4 categoryColor = texture2D(colorMappingTexture, vec2(category, 0.0));\n    gl_FragColor = mix(backgroundColor, categoryColor, categoryColor.a);\n  }\n ";
    }
    H() {
      var t2 = this.h;
      t2.activeTexture(t2.TEXTURE1), this.u = vu(this, t2, t2.LINEAR), t2.activeTexture(t2.TEXTURE2), this.v = vu(this, t2, t2.NEAREST);
    }
    o() {
      super.o();
      var t2 = this.h;
      this.I = lu(t2.getUniformLocation(this.j, "backgroundTexture"), "Uniform location"), this.M = lu(t2.getUniformLocation(this.j, "colorMappingTexture"), "Uniform location"), this.L = lu(t2.getUniformLocation(this.j, "maskTexture"), "Uniform location");
    }
    i() {
      super.i();
      var t2 = this.h;
      t2.uniform1i(this.L, 0), t2.uniform1i(this.I, 1), t2.uniform1i(this.M, 2);
    }
    close() {
      this.u && this.h.deleteTexture(this.u), this.v && this.h.deleteTexture(this.v), super.close();
    }
  };
  var Au = class extends Eu {
    A() {
      return "\n  precision mediump float;\n  uniform sampler2D maskTexture;\n  uniform sampler2D defaultTexture;\n  uniform sampler2D overlayTexture;\n  varying vec2 vTex;\n  void main() {\n    float confidence = texture2D(maskTexture, vTex).r;\n    vec4 defaultColor = texture2D(defaultTexture, vTex);\n    vec4 overlayColor = texture2D(overlayTexture, vTex);\n    // Apply the alpha from the overlay and merge in the default color\n    overlayColor = mix(defaultColor, overlayColor, overlayColor.a);\n    gl_FragColor = mix(defaultColor, overlayColor, confidence);\n  }\n ";
    }
    H() {
      var t2 = this.h;
      t2.activeTexture(t2.TEXTURE1), this.v = vu(this, t2), t2.activeTexture(t2.TEXTURE2), this.u = vu(this, t2);
    }
    o() {
      super.o();
      var t2 = this.h;
      this.L = lu(t2.getUniformLocation(this.j, "defaultTexture"), "Uniform location"), this.I = lu(t2.getUniformLocation(this.j, "overlayTexture"), "Uniform location"), this.G = lu(t2.getUniformLocation(this.j, "maskTexture"), "Uniform location");
    }
    i() {
      super.i();
      var t2 = this.h;
      t2.uniform1i(this.G, 0), t2.uniform1i(this.L, 1), t2.uniform1i(this.I, 2);
    }
    close() {
      this.v && this.h.deleteTexture(this.v), this.u && this.h.deleteTexture(this.u), super.close();
    }
  };
  function bu(t2, e2) {
    switch (e2) {
      case 0:
        return t2.h.find((t3) => t3 instanceof Uint8Array);
      case 1:
        return t2.h.find((t3) => t3 instanceof Float32Array);
      case 2:
        return t2.h.find((t3) => "undefined" != typeof WebGLTexture && t3 instanceof WebGLTexture);
      default:
        throw Error(`Type is not supported: ${e2}`);
    }
  }
  function Tu(t2) {
    var e2 = bu(t2, 1);
    if (!e2) {
      if (e2 = bu(t2, 0)) e2 = new Float32Array(e2).map((t3) => t3 / 255);
      else {
        e2 = new Float32Array(t2.width * t2.height);
        let n2 = Su(t2);
        var r2 = xu(t2);
        if (_u(r2, n2, ku(t2)), "iPad Simulator;iPhone Simulator;iPod Simulator;iPad;iPhone;iPod".split(";").includes(navigator.platform) || navigator.userAgent.includes("Mac") && "document" in self && "ontouchend" in self.document) {
          r2 = new Float32Array(t2.width * t2.height * 4), n2.readPixels(0, 0, t2.width, t2.height, n2.RGBA, n2.FLOAT, r2);
          for (let t3 = 0, n3 = 0; t3 < e2.length; ++t3, n3 += 4) e2[t3] = r2[n3];
        } else n2.readPixels(0, 0, t2.width, t2.height, n2.RED, n2.FLOAT, e2);
      }
      t2.h.push(e2);
    }
    return e2;
  }
  function ku(t2) {
    var e2 = bu(t2, 2);
    if (!e2) {
      let r2 = Su(t2);
      e2 = Fu(t2);
      let n2 = Tu(t2), i2 = Lu(t2);
      r2.texImage2D(r2.TEXTURE_2D, 0, i2, t2.width, t2.height, 0, r2.RED, r2.FLOAT, n2), Iu(t2);
    }
    return e2;
  }
  function Su(t2) {
    if (!t2.canvas) throw Error("Conversion to different image formats require that a canvas is passed when initializing the image.");
    return t2.i || (t2.i = lu(t2.canvas.getContext("webgl2"), "You cannot use a canvas that is already bound to a different type of rendering context.")), t2.i;
  }
  function Lu(t2) {
    if (t2 = Su(t2), !Ru) if (t2.getExtension("EXT_color_buffer_float") && t2.getExtension("OES_texture_float_linear") && t2.getExtension("EXT_float_blend")) Ru = t2.R32F;
    else {
      if (!t2.getExtension("EXT_color_buffer_half_float")) throw Error("GPU does not fully support 4-channel float32 or float16 formats");
      Ru = t2.R16F;
    }
    return Ru;
  }
  function xu(t2) {
    return t2.o || (t2.o = new Eu()), t2.o;
  }
  function Fu(t2) {
    var e2 = Su(t2);
    e2.viewport(0, 0, t2.width, t2.height), e2.activeTexture(e2.TEXTURE0);
    var r2 = bu(t2, 2);
    return r2 || (r2 = vu(xu(t2), e2, t2.v ? e2.LINEAR : e2.NEAREST), t2.h.push(r2), t2.m = true), e2.bindTexture(e2.TEXTURE_2D, r2), r2;
  }
  function Iu(t2) {
    t2.i.bindTexture(t2.i.TEXTURE_2D, null);
  }
  var Ru;
  var Cu = class {
    constructor(t2, e2, r2, n2, i2, s2, a2) {
      this.h = t2, this.v = e2, this.m = r2, this.canvas = n2, this.o = i2, this.width = s2, this.height = a2, this.m && (0 === --Ou && console.error("You seem to be creating MPMask instances without invoking .close(). This leaks resources."));
    }
    J() {
      return !!bu(this, 0);
    }
    H() {
      return !!bu(this, 1);
    }
    D() {
      return !!bu(this, 2);
    }
    A() {
      return (e2 = bu(t2 = this, 0)) || (e2 = Tu(t2), e2 = new Uint8Array(e2.map((t3) => Math.round(255 * t3))), t2.h.push(e2)), e2;
      var t2, e2;
    }
    u() {
      return Tu(this);
    }
    j() {
      return ku(this);
    }
    F() {
      var t2 = [];
      for (let e2 of this.h) {
        let r2;
        if (e2 instanceof Uint8Array) r2 = new Uint8Array(e2);
        else if (e2 instanceof Float32Array) r2 = new Float32Array(e2);
        else {
          if (!(e2 instanceof WebGLTexture)) throw Error(`Type is not supported: ${e2}`);
          {
            let t3 = Su(this), e3 = xu(this);
            t3.activeTexture(t3.TEXTURE1), r2 = vu(e3, t3, this.v ? t3.LINEAR : t3.NEAREST), t3.bindTexture(t3.TEXTURE_2D, r2);
            let n2 = Lu(this);
            t3.texImage2D(t3.TEXTURE_2D, 0, n2, this.width, this.height, 0, t3.RED, t3.FLOAT, null), t3.bindTexture(t3.TEXTURE_2D, null), _u(e3, t3, r2), gu(e3, t3, false, () => {
              Fu(this), t3.clearColor(0, 0, 0, 0), t3.clear(t3.COLOR_BUFFER_BIT), t3.drawArrays(t3.TRIANGLE_FAN, 0, 4), Iu(this);
            }), yu(e3), Iu(this);
          }
        }
        t2.push(r2);
      }
      return new Cu(t2, this.v, this.D(), this.canvas, this.o, this.width, this.height);
    }
    close() {
      this.m && Su(this).deleteTexture(bu(this, 2)), Ou = -1;
    }
  };
  Cu.prototype.close = Cu.prototype.close, Cu.prototype.clone = Cu.prototype.F, Cu.prototype.getAsWebGLTexture = Cu.prototype.j, Cu.prototype.getAsFloat32Array = Cu.prototype.u, Cu.prototype.getAsUint8Array = Cu.prototype.A, Cu.prototype.hasWebGLTexture = Cu.prototype.D, Cu.prototype.hasFloat32Array = Cu.prototype.H, Cu.prototype.hasUint8Array = Cu.prototype.J;
  var Ou = 250;
  var Pu = { color: "white", lineWidth: 4, radius: 6 };
  function Nu(t2) {
    return { ...Pu, fillColor: (t2 = t2 || {}).color, ...t2 };
  }
  function Du(t2, e2) {
    return t2 instanceof Function ? t2(e2) : t2;
  }
  function Mu(t2, e2, r2) {
    return Math.max(Math.min(e2, r2), Math.min(Math.max(e2, r2), t2));
  }
  function $u(t2) {
    if (!t2.i) throw Error("CPU rendering requested but CanvasRenderingContext2D not provided.");
    return t2.i;
  }
  function Uu(t2) {
    if (!t2.v) throw Error("GPU rendering requested but WebGL2RenderingContext not provided.");
    return t2.v;
  }
  function Bu(t2, e2, r2) {
    if (e2.D()) r2(e2.j());
    else {
      let n2 = e2.H() ? e2.u() : e2.A();
      t2.o = t2.o ?? new Eu();
      let i2 = Uu(t2);
      r2((t2 = new Cu([n2], e2.v, false, i2.canvas, t2.o, e2.width, e2.height)).j()), t2.close();
    }
  }
  function ju(t2, e2, r2, n2) {
    var i2 = (function(t3) {
      return t3.h || (t3.h = new wu()), t3.h;
    })(t2), s2 = Uu(t2), a2 = Array.isArray(r2) ? new ImageData(new Uint8ClampedArray(r2), 1, 1) : r2;
    gu(i2, s2, true, () => {
      !(function(t4, e3, r3, n3) {
        var i3 = t4.h;
        if (i3.activeTexture(i3.TEXTURE0), i3.bindTexture(i3.TEXTURE_2D, e3), i3.activeTexture(i3.TEXTURE1), i3.bindTexture(i3.TEXTURE_2D, t4.u), i3.texImage2D(i3.TEXTURE_2D, 0, i3.RGBA, i3.RGBA, i3.UNSIGNED_BYTE, r3), t4.G && (function(t5, e4) {
          if (t5 !== e4) return false;
          t5 = t5.entries(), e4 = e4.entries();
          for (let [r4, n4] of t5) {
            t5 = r4;
            let i4 = n4, s3 = e4.next();
            if (s3.done) return false;
            let [a3, o2] = s3.value;
            if (t5 !== a3 || i4[0] !== o2[0] || i4[1] !== o2[1] || i4[2] !== o2[2] || i4[3] !== o2[3]) return false;
          }
          return !!e4.next().done;
        })(t4.G, n3)) i3.activeTexture(i3.TEXTURE2), i3.bindTexture(i3.TEXTURE_2D, t4.v);
        else {
          t4.G = n3;
          let e4 = Array(1024).fill(0);
          n3.forEach((t5, r4) => {
            if (4 !== t5.length) throw Error(`Color at index ${r4} is not a four-channel value.`);
            e4[4 * r4] = t5[0], e4[4 * r4 + 1] = t5[1], e4[4 * r4 + 2] = t5[2], e4[4 * r4 + 3] = t5[3];
          }), i3.activeTexture(i3.TEXTURE2), i3.bindTexture(i3.TEXTURE_2D, t4.v), i3.texImage2D(i3.TEXTURE_2D, 0, i3.RGBA, 256, 1, 0, i3.RGBA, i3.UNSIGNED_BYTE, new Uint8Array(e4));
        }
      })(i2, e2, a2, n2), s2.clearColor(0, 0, 0, 0), s2.clear(s2.COLOR_BUFFER_BIT), s2.drawArrays(s2.TRIANGLE_FAN, 0, 4);
      var t3 = i2.h;
      t3.activeTexture(t3.TEXTURE0), t3.bindTexture(t3.TEXTURE_2D, null), t3.activeTexture(t3.TEXTURE1), t3.bindTexture(t3.TEXTURE_2D, null), t3.activeTexture(t3.TEXTURE2), t3.bindTexture(t3.TEXTURE_2D, null);
    });
  }
  function Gu(t2, e2, r2, n2) {
    var i2 = Uu(t2), s2 = (function(t3) {
      return t3.j || (t3.j = new Au()), t3.j;
    })(t2), a2 = Array.isArray(r2) ? new ImageData(new Uint8ClampedArray(r2), 1, 1) : r2, o2 = Array.isArray(n2) ? new ImageData(new Uint8ClampedArray(n2), 1, 1) : n2;
    gu(s2, i2, true, () => {
      var t3 = s2.h;
      t3.activeTexture(t3.TEXTURE0), t3.bindTexture(t3.TEXTURE_2D, e2), t3.activeTexture(t3.TEXTURE1), t3.bindTexture(t3.TEXTURE_2D, s2.v), t3.texImage2D(t3.TEXTURE_2D, 0, t3.RGBA, t3.RGBA, t3.UNSIGNED_BYTE, a2), t3.activeTexture(t3.TEXTURE2), t3.bindTexture(t3.TEXTURE_2D, s2.u), t3.texImage2D(t3.TEXTURE_2D, 0, t3.RGBA, t3.RGBA, t3.UNSIGNED_BYTE, o2), i2.clearColor(0, 0, 0, 0), i2.clear(i2.COLOR_BUFFER_BIT), i2.drawArrays(i2.TRIANGLE_FAN, 0, 4), i2.bindTexture(i2.TEXTURE_2D, null), (t3 = s2.h).activeTexture(t3.TEXTURE0), t3.bindTexture(t3.TEXTURE_2D, null), t3.activeTexture(t3.TEXTURE1), t3.bindTexture(t3.TEXTURE_2D, null), t3.activeTexture(t3.TEXTURE2), t3.bindTexture(t3.TEXTURE_2D, null);
    });
  }
  var Hu = class {
    constructor(t2, e2) {
      "undefined" != typeof CanvasRenderingContext2D && t2 instanceof CanvasRenderingContext2D || t2 instanceof OffscreenCanvasRenderingContext2D ? (this.i = t2, this.v = e2) : this.v = t2;
    }
    A(t2, e2) {
      if (t2) {
        var r2 = $u(this);
        e2 = Nu(e2), r2.save();
        var n2 = r2.canvas, i2 = 0;
        for (let s2 of t2) r2.fillStyle = Du(e2.fillColor, { index: i2, from: s2 }), r2.strokeStyle = Du(e2.color, { index: i2, from: s2 }), r2.lineWidth = Du(e2.lineWidth, { index: i2, from: s2 }), (t2 = new Path2D()).arc(s2.x * n2.width, s2.y * n2.height, Du(e2.radius, { index: i2, from: s2 }), 0, 2 * Math.PI), r2.fill(t2), r2.stroke(t2), ++i2;
        r2.restore();
      }
    }
    u(t2, e2, r2) {
      if (t2 && e2) {
        var n2 = $u(this);
        r2 = Nu(r2), n2.save();
        var i2 = n2.canvas, s2 = 0;
        for (let a2 of e2) {
          n2.beginPath(), e2 = t2[a2.start];
          let o2 = t2[a2.end];
          e2 && o2 && (n2.strokeStyle = Du(r2.color, { index: s2, from: e2, to: o2 }), n2.lineWidth = Du(r2.lineWidth, { index: s2, from: e2, to: o2 }), n2.moveTo(e2.x * i2.width, e2.y * i2.height), n2.lineTo(o2.x * i2.width, o2.y * i2.height)), ++s2, n2.stroke();
        }
        n2.restore();
      }
    }
    D(t2, e2) {
      var r2 = $u(this);
      e2 = Nu(e2), r2.save(), r2.beginPath(), r2.lineWidth = Du(e2.lineWidth, {}), r2.strokeStyle = Du(e2.color, {}), r2.fillStyle = Du(e2.fillColor, {}), r2.moveTo(t2.originX, t2.originY), r2.lineTo(t2.originX + t2.width, t2.originY), r2.lineTo(t2.originX + t2.width, t2.originY + t2.height), r2.lineTo(t2.originX, t2.originY + t2.height), r2.lineTo(t2.originX, t2.originY), r2.stroke(), r2.fill(), r2.restore();
    }
    m(t2, e2, r2 = [0, 0, 0, 255]) {
      this.i ? (function(t3, e3, r3, n2) {
        var i2 = Uu(t3);
        Bu(t3, e3, (e4) => {
          ju(t3, e4, r3, n2), (e4 = $u(t3)).drawImage(i2.canvas, 0, 0, e4.canvas.width, e4.canvas.height);
        });
      })(this, t2, r2, e2) : ju(this, t2.j(), r2, e2);
    }
    F(t2, e2, r2) {
      this.i ? (function(t3, e3, r3, n2) {
        var i2 = Uu(t3);
        Bu(t3, e3, (e4) => {
          Gu(t3, e4, r3, n2), (e4 = $u(t3)).drawImage(i2.canvas, 0, 0, e4.canvas.width, e4.canvas.height);
        });
      })(this, t2, e2, r2) : Gu(this, t2.j(), e2, r2);
    }
    close() {
      this.h?.close(), this.h = void 0, this.j?.close(), this.j = void 0, this.o?.close(), this.o = void 0;
    }
  };
  function Vu(t2, e2) {
    switch (e2) {
      case 0:
        return t2.h.find((t3) => t3 instanceof ImageData);
      case 1:
        return t2.h.find((t3) => "undefined" != typeof ImageBitmap && t3 instanceof ImageBitmap);
      case 2:
        return t2.h.find((t3) => "undefined" != typeof WebGLTexture && t3 instanceof WebGLTexture);
      default:
        throw Error(`Type is not supported: ${e2}`);
    }
  }
  function Wu(t2) {
    var e2 = Vu(t2, 0);
    if (!e2) {
      e2 = Xu(t2);
      let r2 = zu(t2), n2 = new Uint8Array(t2.width * t2.height * 4);
      _u(r2, e2, Ku(t2)), e2.readPixels(0, 0, t2.width, t2.height, e2.RGBA, e2.UNSIGNED_BYTE, n2), yu(r2), e2 = new ImageData(new Uint8ClampedArray(n2.buffer), t2.width, t2.height), t2.h.push(e2);
    }
    return e2;
  }
  function Ku(t2) {
    var e2 = Vu(t2, 2);
    if (!e2) {
      let r2 = Xu(t2);
      e2 = Yu(t2);
      let n2 = Vu(t2, 1) || Wu(t2);
      r2.texImage2D(r2.TEXTURE_2D, 0, r2.RGBA, r2.RGBA, r2.UNSIGNED_BYTE, n2), qu(t2);
    }
    return e2;
  }
  function Xu(t2) {
    if (!t2.canvas) throw Error("Conversion to different image formats require that a canvas is passed when initializing the image.");
    return t2.j || (t2.j = lu(t2.canvas.getContext("webgl2"), "You cannot use a canvas that is already bound to a different type of rendering context.")), t2.j;
  }
  function zu(t2) {
    return t2.i || (t2.i = new Eu()), t2.i;
  }
  function Yu(t2) {
    var e2 = Xu(t2);
    e2.viewport(0, 0, t2.width, t2.height), e2.activeTexture(e2.TEXTURE0);
    var r2 = Vu(t2, 2);
    return r2 || (r2 = vu(zu(t2), e2), t2.h.push(r2), t2.o = true), e2.bindTexture(e2.TEXTURE_2D, r2), r2;
  }
  function qu(t2) {
    t2.j.bindTexture(t2.j.TEXTURE_2D, null);
  }
  function Ju(t2) {
    var e2 = Xu(t2);
    return gu(zu(t2), e2, true, () => (function(t3, e3) {
      var r2 = t3.canvas;
      if (r2.width === t3.width && r2.height === t3.height) return e3();
      var n2 = r2.width, i2 = r2.height;
      return r2.width = t3.width, r2.height = t3.height, t3 = e3(), r2.width = n2, r2.height = i2, t3;
    })(t2, () => {
      if (e2.bindFramebuffer(e2.FRAMEBUFFER, null), e2.clearColor(0, 0, 0, 0), e2.clear(e2.COLOR_BUFFER_BIT), e2.drawArrays(e2.TRIANGLE_FAN, 0, 4), !(t2.canvas instanceof OffscreenCanvas)) throw Error("Conversion to ImageBitmap requires that the MediaPipe Tasks is initialized with an OffscreenCanvas");
      return t2.canvas.transferToImageBitmap();
    }));
  }
  Hu.prototype.close = Hu.prototype.close, Hu.prototype.drawConfidenceMask = Hu.prototype.F, Hu.prototype.drawCategoryMask = Hu.prototype.m, Hu.prototype.drawBoundingBox = Hu.prototype.D, Hu.prototype.drawConnectors = Hu.prototype.u, Hu.prototype.drawLandmarks = Hu.prototype.A, Hu.lerp = function(t2, e2, r2, n2, i2) {
    return Mu(n2 * (1 - (t2 - e2) / (r2 - e2)) + i2 * (1 - (r2 - t2) / (r2 - e2)), n2, i2);
  }, Hu.clamp = Mu;
  var Zu = class {
    constructor(t2, e2, r2, n2, i2, s2, a2) {
      this.h = t2, this.v = e2, this.o = r2, this.canvas = n2, this.i = i2, this.width = s2, this.height = a2, (this.v || this.o) && (0 === --Qu && console.error("You seem to be creating MPImage instances without invoking .close(). This leaks resources."));
    }
    J() {
      return !!Vu(this, 0);
    }
    m() {
      return !!Vu(this, 1);
    }
    D() {
      return !!Vu(this, 2);
    }
    H() {
      return Wu(this);
    }
    A() {
      var t2 = Vu(this, 1);
      return t2 || (Ku(this), Yu(this), t2 = Ju(this), qu(this), this.h.push(t2), this.v = true), t2;
    }
    u() {
      return Ku(this);
    }
    F() {
      var t2 = [];
      for (let e2 of this.h) {
        let r2;
        if (e2 instanceof ImageData) r2 = new ImageData(e2.data, this.width, this.height);
        else if (e2 instanceof WebGLTexture) {
          let t3 = Xu(this), e3 = zu(this);
          t3.activeTexture(t3.TEXTURE1), r2 = vu(e3, t3), t3.bindTexture(t3.TEXTURE_2D, r2), t3.texImage2D(t3.TEXTURE_2D, 0, t3.RGBA, this.width, this.height, 0, t3.RGBA, t3.UNSIGNED_BYTE, null), t3.bindTexture(t3.TEXTURE_2D, null), _u(e3, t3, r2), gu(e3, t3, false, () => {
            Yu(this), t3.clearColor(0, 0, 0, 0), t3.clear(t3.COLOR_BUFFER_BIT), t3.drawArrays(t3.TRIANGLE_FAN, 0, 4), qu(this);
          }), yu(e3), qu(this);
        } else {
          if (!(e2 instanceof ImageBitmap)) throw Error(`Type is not supported: ${e2}`);
          Ku(this), Yu(this), r2 = Ju(this), qu(this);
        }
        t2.push(r2);
      }
      return new Zu(t2, this.m(), this.D(), this.canvas, this.i, this.width, this.height);
    }
    close() {
      this.v && Vu(this, 1).close(), this.o && Xu(this).deleteTexture(Vu(this, 2)), Qu = -1;
    }
  };
  Zu.prototype.close = Zu.prototype.close, Zu.prototype.clone = Zu.prototype.F, Zu.prototype.getAsWebGLTexture = Zu.prototype.u, Zu.prototype.getAsImageBitmap = Zu.prototype.A, Zu.prototype.getAsImageData = Zu.prototype.H, Zu.prototype.hasWebGLTexture = Zu.prototype.D, Zu.prototype.hasImageBitmap = Zu.prototype.m, Zu.prototype.hasImageData = Zu.prototype.J;
  var Qu = 250;
  function tc(...t2) {
    return t2.map(([t3, e2]) => ({ start: t3, end: e2 }));
  }
  var ec;
  var rc = Yh((ec = zh(Kh), class extends ec {
    get qa() {
      return this.l;
    }
    Ba(t2, e2, r2) {
      jh(this, e2, (e3) => {
        var [n2, i2] = Gh(this, t2, e3);
        this.qa._addBoundTextureAsImageToStream(e3, n2, i2, r2);
      });
    }
    sa(t2, e2) {
      Vh(this, t2, e2), jh(this, t2, (t3) => {
        this.qa._attachImageListener(t3);
      });
    }
    ta(t2, e2) {
      Wh(this, t2, e2), jh(this, t2, (t3) => {
        this.qa._attachImageVectorListener(t3);
      });
    }
  }));
  var nc = class extends rc {
  };
  async function ic(t2, e2, r2) {
    return Qh(t2, r2.canvas ?? ($h() ? void 0 : document.createElement("canvas")), e2, r2);
  }
  async function sc(t2, e2, r2) {
    var { O: n2, value: i2 } = await eh(e2, r2, () => Qo());
    return ic(t2, n2, i2);
  }
  async function ac(t2, e2, r2) {
    var { O: n2, value: i2 } = await eh(e2, r2, () => Qo());
    return ic(t2, n2, { baseOptions: { modelAssetBuffer: i2 } });
  }
  async function oc(t2, e2, r2) {
    var { O: n2, value: i2 } = await eh(e2, r2, () => Qo());
    return ic(t2, n2, { baseOptions: { modelAssetPath: i2 } });
  }
  function hc(t2, e2, r2, n2) {
    if (t2.j && void 0 !== n2) {
      var i2 = br(t2.baseOptions, Ga, 3);
      i2?.h() || i2?.i()?.h() ? t2.j.la(n2) : t2.j.ka(n2);
    }
    if (t2.ca) {
      if (i2 = new Ia(), r2?.regionOfInterest) {
        if (!t2.Aa) throw Error("This task doesn't support region-of-interest.");
        let e3 = r2.regionOfInterest;
        if (e3.left >= e3.right || e3.top >= e3.bottom) throw Error("Expected RectF with left < right and top < bottom.");
        if (e3.left < 0 || e3.top < 0 || e3.right > 1 || e3.bottom > 1) throw Error("Expected RectF values to be in [0,1].");
        Mr(i2, 1, (e3.left + e3.right) / 2), Mr(i2, 2, (e3.top + e3.bottom) / 2), Mr(i2, 4, e3.right - e3.left), Mr(i2, 3, e3.bottom - e3.top);
      } else Mr(i2, 1, 0.5), Mr(i2, 2, 0.5), Mr(i2, 4, 1), Mr(i2, 3, 1);
      if (r2?.rotationDegrees) {
        if (r2?.rotationDegrees % 90 != 0) throw Error("Expected rotation to be a multiple of 90°.");
        if (Mr(i2, 5, -Math.PI * r2.rotationDegrees / 180), r2?.rotationDegrees % 180 != 0) {
          let [t3, n3] = Bh(e2);
          r2 = Or(i2, 4) * t3 / n3, Mr(i2, 4, Or(i2, 3) * n3 / t3), Mr(i2, 3, r2);
        }
      }
      t2.h.addProtoToStream(i2.h(), "mediapipe.NormalizedRect", t2.ca, n2);
    }
    t2.h.Ba(e2, t2.za, n2 ?? performance.now()), t2.finishProcessing(n2);
  }
  function uc(t2, e2, r2) {
    if (t2.L) throw Error("Task is not initialized with image mode. 'runningMode' must be set to 'IMAGE'.");
    hc(t2, e2, r2, t2.H + 1);
  }
  function cc(t2, e2, r2, n2) {
    if (!t2.L) throw Error("Task is not initialized with video mode. 'runningMode' must be set to 'VIDEO'.");
    hc(t2, e2, r2, n2);
  }
  function lc(t2, e2, r2, n2) {
    var i2 = e2.data, s2 = e2.width, a2 = s2 * (e2 = e2.height);
    if ((i2 instanceof Uint8Array || i2 instanceof Float32Array) && i2.length !== a2) throw Error("Unsupported channel count: " + i2.length / a2);
    return t2 = new Cu([i2], r2, false, t2.h.l.canvas, t2.U, s2, e2), n2 ? t2.F() : t2;
  }
  var dc = class extends ou {
    constructor(t2, e2, r2, n2) {
      super(t2), this.h = t2, this.za = e2, this.ca = r2, this.Aa = n2, this.U = new Eu(), this.L = false;
    }
    v(t2, e2 = true, r2 = false, n2 = false) {
      if ("runningMode" in t2 && (this.L = !!t2.runningMode && "IMAGE" !== t2.runningMode, sr(this.baseOptions, 2, zt(this.L))), void 0 !== t2.canvas && this.h.l.canvas !== t2.canvas) throw Error("You must create a new task to reset the canvas.");
      return super.v(t2, e2, r2, n2);
    }
    close() {
      this.U.close(), super.close();
    }
  };
  dc.prototype.close = dc.prototype.close;
  var fc = class extends dc {
    constructor(t2, e2) {
      super(new nc(t2, e2), "image_in", "norm_rect_in", false), this.m = { detections: [] }, Lr(t2 = this.i = new Ya(), 0, 1, e2 = new Wa()), Mr(this.i, 2, 0.5), Mr(this.i, 3, 0.3);
    }
    D() {
      return "FaceDetector";
    }
    get baseOptions() {
      return br(this.i, Wa, 1);
    }
    set baseOptions(t2) {
      Lr(this.i, 0, 1, t2);
    }
    C(t2) {
      return "minDetectionConfidence" in t2 && Mr(this.i, 2, t2.minDetectionConfidence ?? 0.5), "minSuppressionThreshold" in t2 && Mr(this.i, 3, t2.minSuppressionThreshold ?? 0.3), this.v(t2);
    }
    u(t2, e2) {
      return this.m = { detections: [] }, uc(this, t2, e2), this.m;
    }
    A(t2, e2, r2) {
      return this.m = { detections: [] }, cc(this, t2, r2, e2), this.m;
    }
    o() {
      var t2 = new fa();
      la(t2, "image_in"), la(t2, "norm_rect_in"), da(t2, "detections");
      var e2 = new ea();
      ai(e2, Ja, this.i);
      var r2 = new aa();
      $r(r2, 2, "mediapipe.tasks.vision.face_detector.FaceDetectorGraph"), ia(r2, "IMAGE:image_in"), ia(r2, "NORM_RECT:norm_rect_in"), sa(r2, "DETECTIONS:detections"), r2.C(e2), ca(t2, r2), this.h.attachProtoVectorListener("detections", (t3, e3) => {
        for (let e4 of t3) t3 = ba(e4), this.m.detections.push(Wo(t3));
        nu(this, e3);
      }), this.h.attachEmptyPacketListener("detections", (t3) => {
        nu(this, t3);
      }), t2 = t2.h(), this.setGraph(new Uint8Array(t2), true);
    }
  };
  fc.prototype.detectForVideo = fc.prototype.A, fc.prototype.detect = fc.prototype.u, fc.prototype.setOptions = fc.prototype.C, fc.createFromModelPath = function(t2, e2) {
    return oc(fc, t2, e2);
  }, fc.createFromModelBuffer = function(t2, e2) {
    return ac(fc, t2, e2);
  }, fc.createFromOptions = function(t2, e2) {
    return sc(fc, t2, e2);
  };
  var pc = tc([61, 146], [146, 91], [91, 181], [181, 84], [84, 17], [17, 314], [314, 405], [405, 321], [321, 375], [375, 291], [61, 185], [185, 40], [40, 39], [39, 37], [37, 0], [0, 267], [267, 269], [269, 270], [270, 409], [409, 291], [78, 95], [95, 88], [88, 178], [178, 87], [87, 14], [14, 317], [317, 402], [402, 318], [318, 324], [324, 308], [78, 191], [191, 80], [80, 81], [81, 82], [82, 13], [13, 312], [312, 311], [311, 310], [310, 415], [415, 308]);
  var mc = tc([263, 249], [249, 390], [390, 373], [373, 374], [374, 380], [380, 381], [381, 382], [382, 362], [263, 466], [466, 388], [388, 387], [387, 386], [386, 385], [385, 384], [384, 398], [398, 362]);
  var gc = tc([276, 283], [283, 282], [282, 295], [295, 285], [300, 293], [293, 334], [334, 296], [296, 336]);
  var vc = tc([474, 475], [475, 476], [476, 477], [477, 474]);
  var _c = tc([33, 7], [7, 163], [163, 144], [144, 145], [145, 153], [153, 154], [154, 155], [155, 133], [33, 246], [246, 161], [161, 160], [160, 159], [159, 158], [158, 157], [157, 173], [173, 133]);
  var yc = tc([46, 53], [53, 52], [52, 65], [65, 55], [70, 63], [63, 105], [105, 66], [66, 107]);
  var Ec = tc([469, 470], [470, 471], [471, 472], [472, 469]);
  var wc = tc([10, 338], [338, 297], [297, 332], [332, 284], [284, 251], [251, 389], [389, 356], [356, 454], [454, 323], [323, 361], [361, 288], [288, 397], [397, 365], [365, 379], [379, 378], [378, 400], [400, 377], [377, 152], [152, 148], [148, 176], [176, 149], [149, 150], [150, 136], [136, 172], [172, 58], [58, 132], [132, 93], [93, 234], [234, 127], [127, 162], [162, 21], [21, 54], [54, 103], [103, 67], [67, 109], [109, 10]);
  var Ac = [...pc, ...mc, ...gc, ..._c, ...yc, ...wc];
  var bc = tc([127, 34], [34, 139], [139, 127], [11, 0], [0, 37], [37, 11], [232, 231], [231, 120], [120, 232], [72, 37], [37, 39], [39, 72], [128, 121], [121, 47], [47, 128], [232, 121], [121, 128], [128, 232], [104, 69], [69, 67], [67, 104], [175, 171], [171, 148], [148, 175], [118, 50], [50, 101], [101, 118], [73, 39], [39, 40], [40, 73], [9, 151], [151, 108], [108, 9], [48, 115], [115, 131], [131, 48], [194, 204], [204, 211], [211, 194], [74, 40], [40, 185], [185, 74], [80, 42], [42, 183], [183, 80], [40, 92], [92, 186], [186, 40], [230, 229], [229, 118], [118, 230], [202, 212], [212, 214], [214, 202], [83, 18], [18, 17], [17, 83], [76, 61], [61, 146], [146, 76], [160, 29], [29, 30], [30, 160], [56, 157], [157, 173], [173, 56], [106, 204], [204, 194], [194, 106], [135, 214], [214, 192], [192, 135], [203, 165], [165, 98], [98, 203], [21, 71], [71, 68], [68, 21], [51, 45], [45, 4], [4, 51], [144, 24], [24, 23], [23, 144], [77, 146], [146, 91], [91, 77], [205, 50], [50, 187], [187, 205], [201, 200], [200, 18], [18, 201], [91, 106], [106, 182], [182, 91], [90, 91], [91, 181], [181, 90], [85, 84], [84, 17], [17, 85], [206, 203], [203, 36], [36, 206], [148, 171], [171, 140], [140, 148], [92, 40], [40, 39], [39, 92], [193, 189], [189, 244], [244, 193], [159, 158], [158, 28], [28, 159], [247, 246], [246, 161], [161, 247], [236, 3], [3, 196], [196, 236], [54, 68], [68, 104], [104, 54], [193, 168], [168, 8], [8, 193], [117, 228], [228, 31], [31, 117], [189, 193], [193, 55], [55, 189], [98, 97], [97, 99], [99, 98], [126, 47], [47, 100], [100, 126], [166, 79], [79, 218], [218, 166], [155, 154], [154, 26], [26, 155], [209, 49], [49, 131], [131, 209], [135, 136], [136, 150], [150, 135], [47, 126], [126, 217], [217, 47], [223, 52], [52, 53], [53, 223], [45, 51], [51, 134], [134, 45], [211, 170], [170, 140], [140, 211], [67, 69], [69, 108], [108, 67], [43, 106], [106, 91], [91, 43], [230, 119], [119, 120], [120, 230], [226, 130], [130, 247], [247, 226], [63, 53], [53, 52], [52, 63], [238, 20], [20, 242], [242, 238], [46, 70], [70, 156], [156, 46], [78, 62], [62, 96], [96, 78], [46, 53], [53, 63], [63, 46], [143, 34], [34, 227], [227, 143], [123, 117], [117, 111], [111, 123], [44, 125], [125, 19], [19, 44], [236, 134], [134, 51], [51, 236], [216, 206], [206, 205], [205, 216], [154, 153], [153, 22], [22, 154], [39, 37], [37, 167], [167, 39], [200, 201], [201, 208], [208, 200], [36, 142], [142, 100], [100, 36], [57, 212], [212, 202], [202, 57], [20, 60], [60, 99], [99, 20], [28, 158], [158, 157], [157, 28], [35, 226], [226, 113], [113, 35], [160, 159], [159, 27], [27, 160], [204, 202], [202, 210], [210, 204], [113, 225], [225, 46], [46, 113], [43, 202], [202, 204], [204, 43], [62, 76], [76, 77], [77, 62], [137, 123], [123, 116], [116, 137], [41, 38], [38, 72], [72, 41], [203, 129], [129, 142], [142, 203], [64, 98], [98, 240], [240, 64], [49, 102], [102, 64], [64, 49], [41, 73], [73, 74], [74, 41], [212, 216], [216, 207], [207, 212], [42, 74], [74, 184], [184, 42], [169, 170], [170, 211], [211, 169], [170, 149], [149, 176], [176, 170], [105, 66], [66, 69], [69, 105], [122, 6], [6, 168], [168, 122], [123, 147], [147, 187], [187, 123], [96, 77], [77, 90], [90, 96], [65, 55], [55, 107], [107, 65], [89, 90], [90, 180], [180, 89], [101, 100], [100, 120], [120, 101], [63, 105], [105, 104], [104, 63], [93, 137], [137, 227], [227, 93], [15, 86], [86, 85], [85, 15], [129, 102], [102, 49], [49, 129], [14, 87], [87, 86], [86, 14], [55, 8], [8, 9], [9, 55], [100, 47], [47, 121], [121, 100], [145, 23], [23, 22], [22, 145], [88, 89], [89, 179], [179, 88], [6, 122], [122, 196], [196, 6], [88, 95], [95, 96], [96, 88], [138, 172], [172, 136], [136, 138], [215, 58], [58, 172], [172, 215], [115, 48], [48, 219], [219, 115], [42, 80], [80, 81], [81, 42], [195, 3], [3, 51], [51, 195], [43, 146], [146, 61], [61, 43], [171, 175], [175, 199], [199, 171], [81, 82], [82, 38], [38, 81], [53, 46], [46, 225], [225, 53], [144, 163], [163, 110], [110, 144], [52, 65], [65, 66], [66, 52], [229, 228], [228, 117], [117, 229], [34, 127], [127, 234], [234, 34], [107, 108], [108, 69], [69, 107], [109, 108], [108, 151], [151, 109], [48, 64], [64, 235], [235, 48], [62, 78], [78, 191], [191, 62], [129, 209], [209, 126], [126, 129], [111, 35], [35, 143], [143, 111], [117, 123], [123, 50], [50, 117], [222, 65], [65, 52], [52, 222], [19, 125], [125, 141], [141, 19], [221, 55], [55, 65], [65, 221], [3, 195], [195, 197], [197, 3], [25, 7], [7, 33], [33, 25], [220, 237], [237, 44], [44, 220], [70, 71], [71, 139], [139, 70], [122, 193], [193, 245], [245, 122], [247, 130], [130, 33], [33, 247], [71, 21], [21, 162], [162, 71], [170, 169], [169, 150], [150, 170], [188, 174], [174, 196], [196, 188], [216, 186], [186, 92], [92, 216], [2, 97], [97, 167], [167, 2], [141, 125], [125, 241], [241, 141], [164, 167], [167, 37], [37, 164], [72, 38], [38, 12], [12, 72], [38, 82], [82, 13], [13, 38], [63, 68], [68, 71], [71, 63], [226, 35], [35, 111], [111, 226], [101, 50], [50, 205], [205, 101], [206, 92], [92, 165], [165, 206], [209, 198], [198, 217], [217, 209], [165, 167], [167, 97], [97, 165], [220, 115], [115, 218], [218, 220], [133, 112], [112, 243], [243, 133], [239, 238], [238, 241], [241, 239], [214, 135], [135, 169], [169, 214], [190, 173], [173, 133], [133, 190], [171, 208], [208, 32], [32, 171], [125, 44], [44, 237], [237, 125], [86, 87], [87, 178], [178, 86], [85, 86], [86, 179], [179, 85], [84, 85], [85, 180], [180, 84], [83, 84], [84, 181], [181, 83], [201, 83], [83, 182], [182, 201], [137, 93], [93, 132], [132, 137], [76, 62], [62, 183], [183, 76], [61, 76], [76, 184], [184, 61], [57, 61], [61, 185], [185, 57], [212, 57], [57, 186], [186, 212], [214, 207], [207, 187], [187, 214], [34, 143], [143, 156], [156, 34], [79, 239], [239, 237], [237, 79], [123, 137], [137, 177], [177, 123], [44, 1], [1, 4], [4, 44], [201, 194], [194, 32], [32, 201], [64, 102], [102, 129], [129, 64], [213, 215], [215, 138], [138, 213], [59, 166], [166, 219], [219, 59], [242, 99], [99, 97], [97, 242], [2, 94], [94, 141], [141, 2], [75, 59], [59, 235], [235, 75], [24, 110], [110, 228], [228, 24], [25, 130], [130, 226], [226, 25], [23, 24], [24, 229], [229, 23], [22, 23], [23, 230], [230, 22], [26, 22], [22, 231], [231, 26], [112, 26], [26, 232], [232, 112], [189, 190], [190, 243], [243, 189], [221, 56], [56, 190], [190, 221], [28, 56], [56, 221], [221, 28], [27, 28], [28, 222], [222, 27], [29, 27], [27, 223], [223, 29], [30, 29], [29, 224], [224, 30], [247, 30], [30, 225], [225, 247], [238, 79], [79, 20], [20, 238], [166, 59], [59, 75], [75, 166], [60, 75], [75, 240], [240, 60], [147, 177], [177, 215], [215, 147], [20, 79], [79, 166], [166, 20], [187, 147], [147, 213], [213, 187], [112, 233], [233, 244], [244, 112], [233, 128], [128, 245], [245, 233], [128, 114], [114, 188], [188, 128], [114, 217], [217, 174], [174, 114], [131, 115], [115, 220], [220, 131], [217, 198], [198, 236], [236, 217], [198, 131], [131, 134], [134, 198], [177, 132], [132, 58], [58, 177], [143, 35], [35, 124], [124, 143], [110, 163], [163, 7], [7, 110], [228, 110], [110, 25], [25, 228], [356, 389], [389, 368], [368, 356], [11, 302], [302, 267], [267, 11], [452, 350], [350, 349], [349, 452], [302, 303], [303, 269], [269, 302], [357, 343], [343, 277], [277, 357], [452, 453], [453, 357], [357, 452], [333, 332], [332, 297], [297, 333], [175, 152], [152, 377], [377, 175], [347, 348], [348, 330], [330, 347], [303, 304], [304, 270], [270, 303], [9, 336], [336, 337], [337, 9], [278, 279], [279, 360], [360, 278], [418, 262], [262, 431], [431, 418], [304, 408], [408, 409], [409, 304], [310, 415], [415, 407], [407, 310], [270, 409], [409, 410], [410, 270], [450, 348], [348, 347], [347, 450], [422, 430], [430, 434], [434, 422], [313, 314], [314, 17], [17, 313], [306, 307], [307, 375], [375, 306], [387, 388], [388, 260], [260, 387], [286, 414], [414, 398], [398, 286], [335, 406], [406, 418], [418, 335], [364, 367], [367, 416], [416, 364], [423, 358], [358, 327], [327, 423], [251, 284], [284, 298], [298, 251], [281, 5], [5, 4], [4, 281], [373, 374], [374, 253], [253, 373], [307, 320], [320, 321], [321, 307], [425, 427], [427, 411], [411, 425], [421, 313], [313, 18], [18, 421], [321, 405], [405, 406], [406, 321], [320, 404], [404, 405], [405, 320], [315, 16], [16, 17], [17, 315], [426, 425], [425, 266], [266, 426], [377, 400], [400, 369], [369, 377], [322, 391], [391, 269], [269, 322], [417, 465], [465, 464], [464, 417], [386, 257], [257, 258], [258, 386], [466, 260], [260, 388], [388, 466], [456, 399], [399, 419], [419, 456], [284, 332], [332, 333], [333, 284], [417, 285], [285, 8], [8, 417], [346, 340], [340, 261], [261, 346], [413, 441], [441, 285], [285, 413], [327, 460], [460, 328], [328, 327], [355, 371], [371, 329], [329, 355], [392, 439], [439, 438], [438, 392], [382, 341], [341, 256], [256, 382], [429, 420], [420, 360], [360, 429], [364, 394], [394, 379], [379, 364], [277, 343], [343, 437], [437, 277], [443, 444], [444, 283], [283, 443], [275, 440], [440, 363], [363, 275], [431, 262], [262, 369], [369, 431], [297, 338], [338, 337], [337, 297], [273, 375], [375, 321], [321, 273], [450, 451], [451, 349], [349, 450], [446, 342], [342, 467], [467, 446], [293, 334], [334, 282], [282, 293], [458, 461], [461, 462], [462, 458], [276, 353], [353, 383], [383, 276], [308, 324], [324, 325], [325, 308], [276, 300], [300, 293], [293, 276], [372, 345], [345, 447], [447, 372], [352, 345], [345, 340], [340, 352], [274, 1], [1, 19], [19, 274], [456, 248], [248, 281], [281, 456], [436, 427], [427, 425], [425, 436], [381, 256], [256, 252], [252, 381], [269, 391], [391, 393], [393, 269], [200, 199], [199, 428], [428, 200], [266, 330], [330, 329], [329, 266], [287, 273], [273, 422], [422, 287], [250, 462], [462, 328], [328, 250], [258, 286], [286, 384], [384, 258], [265, 353], [353, 342], [342, 265], [387, 259], [259, 257], [257, 387], [424, 431], [431, 430], [430, 424], [342, 353], [353, 276], [276, 342], [273, 335], [335, 424], [424, 273], [292, 325], [325, 307], [307, 292], [366, 447], [447, 345], [345, 366], [271, 303], [303, 302], [302, 271], [423, 266], [266, 371], [371, 423], [294, 455], [455, 460], [460, 294], [279, 278], [278, 294], [294, 279], [271, 272], [272, 304], [304, 271], [432, 434], [434, 427], [427, 432], [272, 407], [407, 408], [408, 272], [394, 430], [430, 431], [431, 394], [395, 369], [369, 400], [400, 395], [334, 333], [333, 299], [299, 334], [351, 417], [417, 168], [168, 351], [352, 280], [280, 411], [411, 352], [325, 319], [319, 320], [320, 325], [295, 296], [296, 336], [336, 295], [319, 403], [403, 404], [404, 319], [330, 348], [348, 349], [349, 330], [293, 298], [298, 333], [333, 293], [323, 454], [454, 447], [447, 323], [15, 16], [16, 315], [315, 15], [358, 429], [429, 279], [279, 358], [14, 15], [15, 316], [316, 14], [285, 336], [336, 9], [9, 285], [329, 349], [349, 350], [350, 329], [374, 380], [380, 252], [252, 374], [318, 402], [402, 403], [403, 318], [6, 197], [197, 419], [419, 6], [318, 319], [319, 325], [325, 318], [367, 364], [364, 365], [365, 367], [435, 367], [367, 397], [397, 435], [344, 438], [438, 439], [439, 344], [272, 271], [271, 311], [311, 272], [195, 5], [5, 281], [281, 195], [273, 287], [287, 291], [291, 273], [396, 428], [428, 199], [199, 396], [311, 271], [271, 268], [268, 311], [283, 444], [444, 445], [445, 283], [373, 254], [254, 339], [339, 373], [282, 334], [334, 296], [296, 282], [449, 347], [347, 346], [346, 449], [264, 447], [447, 454], [454, 264], [336, 296], [296, 299], [299, 336], [338, 10], [10, 151], [151, 338], [278, 439], [439, 455], [455, 278], [292, 407], [407, 415], [415, 292], [358, 371], [371, 355], [355, 358], [340, 345], [345, 372], [372, 340], [346, 347], [347, 280], [280, 346], [442, 443], [443, 282], [282, 442], [19, 94], [94, 370], [370, 19], [441, 442], [442, 295], [295, 441], [248, 419], [419, 197], [197, 248], [263, 255], [255, 359], [359, 263], [440, 275], [275, 274], [274, 440], [300, 383], [383, 368], [368, 300], [351, 412], [412, 465], [465, 351], [263, 467], [467, 466], [466, 263], [301, 368], [368, 389], [389, 301], [395, 378], [378, 379], [379, 395], [412, 351], [351, 419], [419, 412], [436, 426], [426, 322], [322, 436], [2, 164], [164, 393], [393, 2], [370, 462], [462, 461], [461, 370], [164, 0], [0, 267], [267, 164], [302, 11], [11, 12], [12, 302], [268, 12], [12, 13], [13, 268], [293, 300], [300, 301], [301, 293], [446, 261], [261, 340], [340, 446], [330, 266], [266, 425], [425, 330], [426, 423], [423, 391], [391, 426], [429, 355], [355, 437], [437, 429], [391, 327], [327, 326], [326, 391], [440, 457], [457, 438], [438, 440], [341, 382], [382, 362], [362, 341], [459, 457], [457, 461], [461, 459], [434, 430], [430, 394], [394, 434], [414, 463], [463, 362], [362, 414], [396, 369], [369, 262], [262, 396], [354, 461], [461, 457], [457, 354], [316, 403], [403, 402], [402, 316], [315, 404], [404, 403], [403, 315], [314, 405], [405, 404], [404, 314], [313, 406], [406, 405], [405, 313], [421, 418], [418, 406], [406, 421], [366, 401], [401, 361], [361, 366], [306, 408], [408, 407], [407, 306], [291, 409], [409, 408], [408, 291], [287, 410], [410, 409], [409, 287], [432, 436], [436, 410], [410, 432], [434, 416], [416, 411], [411, 434], [264, 368], [368, 383], [383, 264], [309, 438], [438, 457], [457, 309], [352, 376], [376, 401], [401, 352], [274, 275], [275, 4], [4, 274], [421, 428], [428, 262], [262, 421], [294, 327], [327, 358], [358, 294], [433, 416], [416, 367], [367, 433], [289, 455], [455, 439], [439, 289], [462, 370], [370, 326], [326, 462], [2, 326], [326, 370], [370, 2], [305, 460], [460, 455], [455, 305], [254, 449], [449, 448], [448, 254], [255, 261], [261, 446], [446, 255], [253, 450], [450, 449], [449, 253], [252, 451], [451, 450], [450, 252], [256, 452], [452, 451], [451, 256], [341, 453], [453, 452], [452, 341], [413, 464], [464, 463], [463, 413], [441, 413], [413, 414], [414, 441], [258, 442], [442, 441], [441, 258], [257, 443], [443, 442], [442, 257], [259, 444], [444, 443], [443, 259], [260, 445], [445, 444], [444, 260], [467, 342], [342, 445], [445, 467], [459, 458], [458, 250], [250, 459], [289, 392], [392, 290], [290, 289], [290, 328], [328, 460], [460, 290], [376, 433], [433, 435], [435, 376], [250, 290], [290, 392], [392, 250], [411, 416], [416, 433], [433, 411], [341, 463], [463, 464], [464, 341], [453, 464], [464, 465], [465, 453], [357, 465], [465, 412], [412, 357], [343, 412], [412, 399], [399, 343], [360, 363], [363, 440], [440, 360], [437, 399], [399, 456], [456, 437], [420, 456], [456, 363], [363, 420], [401, 435], [435, 288], [288, 401], [372, 383], [383, 353], [353, 372], [339, 255], [255, 249], [249, 339], [448, 261], [261, 255], [255, 448], [133, 243], [243, 190], [190, 133], [133, 155], [155, 112], [112, 133], [33, 246], [246, 247], [247, 33], [33, 130], [130, 25], [25, 33], [398, 384], [384, 286], [286, 398], [362, 398], [398, 414], [414, 362], [362, 463], [463, 341], [341, 362], [263, 359], [359, 467], [467, 263], [263, 249], [249, 255], [255, 263], [466, 467], [467, 260], [260, 466], [75, 60], [60, 166], [166, 75], [238, 239], [239, 79], [79, 238], [162, 127], [127, 139], [139, 162], [72, 11], [11, 37], [37, 72], [121, 232], [232, 120], [120, 121], [73, 72], [72, 39], [39, 73], [114, 128], [128, 47], [47, 114], [233, 232], [232, 128], [128, 233], [103, 104], [104, 67], [67, 103], [152, 175], [175, 148], [148, 152], [119, 118], [118, 101], [101, 119], [74, 73], [73, 40], [40, 74], [107, 9], [9, 108], [108, 107], [49, 48], [48, 131], [131, 49], [32, 194], [194, 211], [211, 32], [184, 74], [74, 185], [185, 184], [191, 80], [80, 183], [183, 191], [185, 40], [40, 186], [186, 185], [119, 230], [230, 118], [118, 119], [210, 202], [202, 214], [214, 210], [84, 83], [83, 17], [17, 84], [77, 76], [76, 146], [146, 77], [161, 160], [160, 30], [30, 161], [190, 56], [56, 173], [173, 190], [182, 106], [106, 194], [194, 182], [138, 135], [135, 192], [192, 138], [129, 203], [203, 98], [98, 129], [54, 21], [21, 68], [68, 54], [5, 51], [51, 4], [4, 5], [145, 144], [144, 23], [23, 145], [90, 77], [77, 91], [91, 90], [207, 205], [205, 187], [187, 207], [83, 201], [201, 18], [18, 83], [181, 91], [91, 182], [182, 181], [180, 90], [90, 181], [181, 180], [16, 85], [85, 17], [17, 16], [205, 206], [206, 36], [36, 205], [176, 148], [148, 140], [140, 176], [165, 92], [92, 39], [39, 165], [245, 193], [193, 244], [244, 245], [27, 159], [159, 28], [28, 27], [30, 247], [247, 161], [161, 30], [174, 236], [236, 196], [196, 174], [103, 54], [54, 104], [104, 103], [55, 193], [193, 8], [8, 55], [111, 117], [117, 31], [31, 111], [221, 189], [189, 55], [55, 221], [240, 98], [98, 99], [99, 240], [142, 126], [126, 100], [100, 142], [219, 166], [166, 218], [218, 219], [112, 155], [155, 26], [26, 112], [198, 209], [209, 131], [131, 198], [169, 135], [135, 150], [150, 169], [114, 47], [47, 217], [217, 114], [224, 223], [223, 53], [53, 224], [220, 45], [45, 134], [134, 220], [32, 211], [211, 140], [140, 32], [109, 67], [67, 108], [108, 109], [146, 43], [43, 91], [91, 146], [231, 230], [230, 120], [120, 231], [113, 226], [226, 247], [247, 113], [105, 63], [63, 52], [52, 105], [241, 238], [238, 242], [242, 241], [124, 46], [46, 156], [156, 124], [95, 78], [78, 96], [96, 95], [70, 46], [46, 63], [63, 70], [116, 143], [143, 227], [227, 116], [116, 123], [123, 111], [111, 116], [1, 44], [44, 19], [19, 1], [3, 236], [236, 51], [51, 3], [207, 216], [216, 205], [205, 207], [26, 154], [154, 22], [22, 26], [165, 39], [39, 167], [167, 165], [199, 200], [200, 208], [208, 199], [101, 36], [36, 100], [100, 101], [43, 57], [57, 202], [202, 43], [242, 20], [20, 99], [99, 242], [56, 28], [28, 157], [157, 56], [124, 35], [35, 113], [113, 124], [29, 160], [160, 27], [27, 29], [211, 204], [204, 210], [210, 211], [124, 113], [113, 46], [46, 124], [106, 43], [43, 204], [204, 106], [96, 62], [62, 77], [77, 96], [227, 137], [137, 116], [116, 227], [73, 41], [41, 72], [72, 73], [36, 203], [203, 142], [142, 36], [235, 64], [64, 240], [240, 235], [48, 49], [49, 64], [64, 48], [42, 41], [41, 74], [74, 42], [214, 212], [212, 207], [207, 214], [183, 42], [42, 184], [184, 183], [210, 169], [169, 211], [211, 210], [140, 170], [170, 176], [176, 140], [104, 105], [105, 69], [69, 104], [193, 122], [122, 168], [168, 193], [50, 123], [123, 187], [187, 50], [89, 96], [96, 90], [90, 89], [66, 65], [65, 107], [107, 66], [179, 89], [89, 180], [180, 179], [119, 101], [101, 120], [120, 119], [68, 63], [63, 104], [104, 68], [234, 93], [93, 227], [227, 234], [16, 15], [15, 85], [85, 16], [209, 129], [129, 49], [49, 209], [15, 14], [14, 86], [86, 15], [107, 55], [55, 9], [9, 107], [120, 100], [100, 121], [121, 120], [153, 145], [145, 22], [22, 153], [178, 88], [88, 179], [179, 178], [197, 6], [6, 196], [196, 197], [89, 88], [88, 96], [96, 89], [135, 138], [138, 136], [136, 135], [138, 215], [215, 172], [172, 138], [218, 115], [115, 219], [219, 218], [41, 42], [42, 81], [81, 41], [5, 195], [195, 51], [51, 5], [57, 43], [43, 61], [61, 57], [208, 171], [171, 199], [199, 208], [41, 81], [81, 38], [38, 41], [224, 53], [53, 225], [225, 224], [24, 144], [144, 110], [110, 24], [105, 52], [52, 66], [66, 105], [118, 229], [229, 117], [117, 118], [227, 34], [34, 234], [234, 227], [66, 107], [107, 69], [69, 66], [10, 109], [109, 151], [151, 10], [219, 48], [48, 235], [235, 219], [183, 62], [62, 191], [191, 183], [142, 129], [129, 126], [126, 142], [116, 111], [111, 143], [143, 116], [118, 117], [117, 50], [50, 118], [223, 222], [222, 52], [52, 223], [94, 19], [19, 141], [141, 94], [222, 221], [221, 65], [65, 222], [196, 3], [3, 197], [197, 196], [45, 220], [220, 44], [44, 45], [156, 70], [70, 139], [139, 156], [188, 122], [122, 245], [245, 188], [139, 71], [71, 162], [162, 139], [149, 170], [170, 150], [150, 149], [122, 188], [188, 196], [196, 122], [206, 216], [216, 92], [92, 206], [164, 2], [2, 167], [167, 164], [242, 141], [141, 241], [241, 242], [0, 164], [164, 37], [37, 0], [11, 72], [72, 12], [12, 11], [12, 38], [38, 13], [13, 12], [70, 63], [63, 71], [71, 70], [31, 226], [226, 111], [111, 31], [36, 101], [101, 205], [205, 36], [203, 206], [206, 165], [165, 203], [126, 209], [209, 217], [217, 126], [98, 165], [165, 97], [97, 98], [237, 220], [220, 218], [218, 237], [237, 239], [239, 241], [241, 237], [210, 214], [214, 169], [169, 210], [140, 171], [171, 32], [32, 140], [241, 125], [125, 237], [237, 241], [179, 86], [86, 178], [178, 179], [180, 85], [85, 179], [179, 180], [181, 84], [84, 180], [180, 181], [182, 83], [83, 181], [181, 182], [194, 201], [201, 182], [182, 194], [177, 137], [137, 132], [132, 177], [184, 76], [76, 183], [183, 184], [185, 61], [61, 184], [184, 185], [186, 57], [57, 185], [185, 186], [216, 212], [212, 186], [186, 216], [192, 214], [214, 187], [187, 192], [139, 34], [34, 156], [156, 139], [218, 79], [79, 237], [237, 218], [147, 123], [123, 177], [177, 147], [45, 44], [44, 4], [4, 45], [208, 201], [201, 32], [32, 208], [98, 64], [64, 129], [129, 98], [192, 213], [213, 138], [138, 192], [235, 59], [59, 219], [219, 235], [141, 242], [242, 97], [97, 141], [97, 2], [2, 141], [141, 97], [240, 75], [75, 235], [235, 240], [229, 24], [24, 228], [228, 229], [31, 25], [25, 226], [226, 31], [230, 23], [23, 229], [229, 230], [231, 22], [22, 230], [230, 231], [232, 26], [26, 231], [231, 232], [233, 112], [112, 232], [232, 233], [244, 189], [189, 243], [243, 244], [189, 221], [221, 190], [190, 189], [222, 28], [28, 221], [221, 222], [223, 27], [27, 222], [222, 223], [224, 29], [29, 223], [223, 224], [225, 30], [30, 224], [224, 225], [113, 247], [247, 225], [225, 113], [99, 60], [60, 240], [240, 99], [213, 147], [147, 215], [215, 213], [60, 20], [20, 166], [166, 60], [192, 187], [187, 213], [213, 192], [243, 112], [112, 244], [244, 243], [244, 233], [233, 245], [245, 244], [245, 128], [128, 188], [188, 245], [188, 114], [114, 174], [174, 188], [134, 131], [131, 220], [220, 134], [174, 217], [217, 236], [236, 174], [236, 198], [198, 134], [134, 236], [215, 177], [177, 58], [58, 215], [156, 143], [143, 124], [124, 156], [25, 110], [110, 7], [7, 25], [31, 228], [228, 25], [25, 31], [264, 356], [356, 368], [368, 264], [0, 11], [11, 267], [267, 0], [451, 452], [452, 349], [349, 451], [267, 302], [302, 269], [269, 267], [350, 357], [357, 277], [277, 350], [350, 452], [452, 357], [357, 350], [299, 333], [333, 297], [297, 299], [396, 175], [175, 377], [377, 396], [280, 347], [347, 330], [330, 280], [269, 303], [303, 270], [270, 269], [151, 9], [9, 337], [337, 151], [344, 278], [278, 360], [360, 344], [424, 418], [418, 431], [431, 424], [270, 304], [304, 409], [409, 270], [272, 310], [310, 407], [407, 272], [322, 270], [270, 410], [410, 322], [449, 450], [450, 347], [347, 449], [432, 422], [422, 434], [434, 432], [18, 313], [313, 17], [17, 18], [291, 306], [306, 375], [375, 291], [259, 387], [387, 260], [260, 259], [424, 335], [335, 418], [418, 424], [434, 364], [364, 416], [416, 434], [391, 423], [423, 327], [327, 391], [301, 251], [251, 298], [298, 301], [275, 281], [281, 4], [4, 275], [254, 373], [373, 253], [253, 254], [375, 307], [307, 321], [321, 375], [280, 425], [425, 411], [411, 280], [200, 421], [421, 18], [18, 200], [335, 321], [321, 406], [406, 335], [321, 320], [320, 405], [405, 321], [314, 315], [315, 17], [17, 314], [423, 426], [426, 266], [266, 423], [396, 377], [377, 369], [369, 396], [270, 322], [322, 269], [269, 270], [413, 417], [417, 464], [464, 413], [385, 386], [386, 258], [258, 385], [248, 456], [456, 419], [419, 248], [298, 284], [284, 333], [333, 298], [168, 417], [417, 8], [8, 168], [448, 346], [346, 261], [261, 448], [417, 413], [413, 285], [285, 417], [326, 327], [327, 328], [328, 326], [277, 355], [355, 329], [329, 277], [309, 392], [392, 438], [438, 309], [381, 382], [382, 256], [256, 381], [279, 429], [429, 360], [360, 279], [365, 364], [364, 379], [379, 365], [355, 277], [277, 437], [437, 355], [282, 443], [443, 283], [283, 282], [281, 275], [275, 363], [363, 281], [395, 431], [431, 369], [369, 395], [299, 297], [297, 337], [337, 299], [335, 273], [273, 321], [321, 335], [348, 450], [450, 349], [349, 348], [359, 446], [446, 467], [467, 359], [283, 293], [293, 282], [282, 283], [250, 458], [458, 462], [462, 250], [300, 276], [276, 383], [383, 300], [292, 308], [308, 325], [325, 292], [283, 276], [276, 293], [293, 283], [264, 372], [372, 447], [447, 264], [346, 352], [352, 340], [340, 346], [354, 274], [274, 19], [19, 354], [363, 456], [456, 281], [281, 363], [426, 436], [436, 425], [425, 426], [380, 381], [381, 252], [252, 380], [267, 269], [269, 393], [393, 267], [421, 200], [200, 428], [428, 421], [371, 266], [266, 329], [329, 371], [432, 287], [287, 422], [422, 432], [290, 250], [250, 328], [328, 290], [385, 258], [258, 384], [384, 385], [446, 265], [265, 342], [342, 446], [386, 387], [387, 257], [257, 386], [422, 424], [424, 430], [430, 422], [445, 342], [342, 276], [276, 445], [422, 273], [273, 424], [424, 422], [306, 292], [292, 307], [307, 306], [352, 366], [366, 345], [345, 352], [268, 271], [271, 302], [302, 268], [358, 423], [423, 371], [371, 358], [327, 294], [294, 460], [460, 327], [331, 279], [279, 294], [294, 331], [303, 271], [271, 304], [304, 303], [436, 432], [432, 427], [427, 436], [304, 272], [272, 408], [408, 304], [395, 394], [394, 431], [431, 395], [378, 395], [395, 400], [400, 378], [296, 334], [334, 299], [299, 296], [6, 351], [351, 168], [168, 6], [376, 352], [352, 411], [411, 376], [307, 325], [325, 320], [320, 307], [285, 295], [295, 336], [336, 285], [320, 319], [319, 404], [404, 320], [329, 330], [330, 349], [349, 329], [334, 293], [293, 333], [333, 334], [366, 323], [323, 447], [447, 366], [316, 15], [15, 315], [315, 316], [331, 358], [358, 279], [279, 331], [317, 14], [14, 316], [316, 317], [8, 285], [285, 9], [9, 8], [277, 329], [329, 350], [350, 277], [253, 374], [374, 252], [252, 253], [319, 318], [318, 403], [403, 319], [351, 6], [6, 419], [419, 351], [324, 318], [318, 325], [325, 324], [397, 367], [367, 365], [365, 397], [288, 435], [435, 397], [397, 288], [278, 344], [344, 439], [439, 278], [310, 272], [272, 311], [311, 310], [248, 195], [195, 281], [281, 248], [375, 273], [273, 291], [291, 375], [175, 396], [396, 199], [199, 175], [312, 311], [311, 268], [268, 312], [276, 283], [283, 445], [445, 276], [390, 373], [373, 339], [339, 390], [295, 282], [282, 296], [296, 295], [448, 449], [449, 346], [346, 448], [356, 264], [264, 454], [454, 356], [337, 336], [336, 299], [299, 337], [337, 338], [338, 151], [151, 337], [294, 278], [278, 455], [455, 294], [308, 292], [292, 415], [415, 308], [429, 358], [358, 355], [355, 429], [265, 340], [340, 372], [372, 265], [352, 346], [346, 280], [280, 352], [295, 442], [442, 282], [282, 295], [354, 19], [19, 370], [370, 354], [285, 441], [441, 295], [295, 285], [195, 248], [248, 197], [197, 195], [457, 440], [440, 274], [274, 457], [301, 300], [300, 368], [368, 301], [417, 351], [351, 465], [465, 417], [251, 301], [301, 389], [389, 251], [394, 395], [395, 379], [379, 394], [399, 412], [412, 419], [419, 399], [410, 436], [436, 322], [322, 410], [326, 2], [2, 393], [393, 326], [354, 370], [370, 461], [461, 354], [393, 164], [164, 267], [267, 393], [268, 302], [302, 12], [12, 268], [312, 268], [268, 13], [13, 312], [298, 293], [293, 301], [301, 298], [265, 446], [446, 340], [340, 265], [280, 330], [330, 425], [425, 280], [322, 426], [426, 391], [391, 322], [420, 429], [429, 437], [437, 420], [393, 391], [391, 326], [326, 393], [344, 440], [440, 438], [438, 344], [458, 459], [459, 461], [461, 458], [364, 434], [434, 394], [394, 364], [428, 396], [396, 262], [262, 428], [274, 354], [354, 457], [457, 274], [317, 316], [316, 402], [402, 317], [316, 315], [315, 403], [403, 316], [315, 314], [314, 404], [404, 315], [314, 313], [313, 405], [405, 314], [313, 421], [421, 406], [406, 313], [323, 366], [366, 361], [361, 323], [292, 306], [306, 407], [407, 292], [306, 291], [291, 408], [408, 306], [291, 287], [287, 409], [409, 291], [287, 432], [432, 410], [410, 287], [427, 434], [434, 411], [411, 427], [372, 264], [264, 383], [383, 372], [459, 309], [309, 457], [457, 459], [366, 352], [352, 401], [401, 366], [1, 274], [274, 4], [4, 1], [418, 421], [421, 262], [262, 418], [331, 294], [294, 358], [358, 331], [435, 433], [433, 367], [367, 435], [392, 289], [289, 439], [439, 392], [328, 462], [462, 326], [326, 328], [94, 2], [2, 370], [370, 94], [289, 305], [305, 455], [455, 289], [339, 254], [254, 448], [448, 339], [359, 255], [255, 446], [446, 359], [254, 253], [253, 449], [449, 254], [253, 252], [252, 450], [450, 253], [252, 256], [256, 451], [451, 252], [256, 341], [341, 452], [452, 256], [414, 413], [413, 463], [463, 414], [286, 441], [441, 414], [414, 286], [286, 258], [258, 441], [441, 286], [258, 257], [257, 442], [442, 258], [257, 259], [259, 443], [443, 257], [259, 260], [260, 444], [444, 259], [260, 467], [467, 445], [445, 260], [309, 459], [459, 250], [250, 309], [305, 289], [289, 290], [290, 305], [305, 290], [290, 460], [460, 305], [401, 376], [376, 435], [435, 401], [309, 250], [250, 392], [392, 309], [376, 411], [411, 433], [433, 376], [453, 341], [341, 464], [464, 453], [357, 453], [453, 465], [465, 357], [343, 357], [357, 412], [412, 343], [437, 343], [343, 399], [399, 437], [344, 360], [360, 440], [440, 344], [420, 437], [437, 456], [456, 420], [360, 420], [420, 363], [363, 360], [361, 401], [401, 288], [288, 361], [265, 372], [372, 353], [353, 265], [390, 339], [339, 249], [249, 390], [339, 448], [448, 255], [255, 339]);
  function Tc(t2) {
    t2.m = { faceLandmarks: [], faceBlendshapes: [], facialTransformationMatrixes: [] };
  }
  var kc = class extends dc {
    constructor(t2, e2) {
      super(new nc(t2, e2), "image_in", "norm_rect", false), this.m = { faceLandmarks: [], faceBlendshapes: [], facialTransformationMatrixes: [] }, this.outputFacialTransformationMatrixes = this.outputFaceBlendshapes = false, Lr(t2 = this.i = new to(), 0, 1, e2 = new Wa()), this.A = new Qa(), Lr(this.i, 0, 3, this.A), this.u = new Ya(), Lr(this.i, 0, 2, this.u), Nr(this.u, 4, 1), Mr(this.u, 2, 0.5), Mr(this.A, 2, 0.5), Mr(this.i, 4, 0.5);
    }
    D() {
      return "FaceLandmarker";
    }
    get baseOptions() {
      return br(this.i, Wa, 1);
    }
    set baseOptions(t2) {
      Lr(this.i, 0, 1, t2);
    }
    C(t2) {
      return "numFaces" in t2 && Nr(this.u, 4, t2.numFaces ?? 1), "minFaceDetectionConfidence" in t2 && Mr(this.u, 2, t2.minFaceDetectionConfidence ?? 0.5), "minTrackingConfidence" in t2 && Mr(this.i, 4, t2.minTrackingConfidence ?? 0.5), "minFacePresenceConfidence" in t2 && Mr(this.A, 2, t2.minFacePresenceConfidence ?? 0.5), "outputFaceBlendshapes" in t2 && (this.outputFaceBlendshapes = !!t2.outputFaceBlendshapes), "outputFacialTransformationMatrixes" in t2 && (this.outputFacialTransformationMatrixes = !!t2.outputFacialTransformationMatrixes), this.v(t2);
    }
    G(t2, e2) {
      return Tc(this), uc(this, t2, e2), this.m;
    }
    I(t2, e2, r2) {
      return Tc(this), cc(this, t2, r2, e2), this.m;
    }
    o() {
      var t2 = new fa();
      la(t2, "image_in"), la(t2, "norm_rect"), da(t2, "face_landmarks");
      var e2 = new ea();
      ai(e2, ro, this.i);
      var r2 = new aa();
      $r(r2, 2, "mediapipe.tasks.vision.face_landmarker.FaceLandmarkerGraph"), ia(r2, "IMAGE:image_in"), ia(r2, "NORM_RECT:norm_rect"), sa(r2, "NORM_LANDMARKS:face_landmarks"), r2.C(e2), ca(t2, r2), this.h.attachProtoVectorListener("face_landmarks", (t3, e3) => {
        for (let e4 of t3) t3 = La(e4), this.m.faceLandmarks.push(Ko(t3));
        nu(this, e3);
      }), this.h.attachEmptyPacketListener("face_landmarks", (t3) => {
        nu(this, t3);
      }), this.outputFaceBlendshapes && (da(t2, "blendshapes"), sa(r2, "BLENDSHAPES:blendshapes"), this.h.attachProtoVectorListener("blendshapes", (t3, e3) => {
        if (this.outputFaceBlendshapes) for (let e4 of t3) t3 = ya(e4), this.m.faceBlendshapes.push(Ho(t3.h() ?? []));
        nu(this, e3);
      }), this.h.attachEmptyPacketListener("blendshapes", (t3) => {
        nu(this, t3);
      })), this.outputFacialTransformationMatrixes && (da(t2, "face_geometry"), sa(r2, "FACE_GEOMETRY:face_geometry"), this.h.attachProtoVectorListener("face_geometry", (t3, e3) => {
        if (this.outputFacialTransformationMatrixes) for (let e4 of t3) (t3 = br(t3 = Za(e4), xa, 2)) && this.m.facialTransformationMatrixes.push({ rows: Cr(t3, 1) ?? 0 ?? 0, columns: Cr(t3, 2) ?? 0 ?? 0, data: ur(t3, 3, Xt).slice() ?? [] });
        nu(this, e3);
      }), this.h.attachEmptyPacketListener("face_geometry", (t3) => {
        nu(this, t3);
      })), t2 = t2.h(), this.setGraph(new Uint8Array(t2), true);
    }
  };
  kc.prototype.detectForVideo = kc.prototype.I, kc.prototype.detect = kc.prototype.G, kc.prototype.setOptions = kc.prototype.C, kc.createFromModelPath = function(t2, e2) {
    return oc(kc, t2, e2);
  }, kc.createFromModelBuffer = function(t2, e2) {
    return ac(kc, t2, e2);
  }, kc.createFromOptions = function(t2, e2) {
    return sc(kc, t2, e2);
  }, kc.FACE_LANDMARKS_LIPS = pc, r("module$exports$google3$third_party$mediapipe$tasks$web$vision$face_landmarker$face_landmarker.FaceLandmarker.FACE_LANDMARKS_LIPS", kc.FACE_LANDMARKS_LIPS), kc.FACE_LANDMARKS_LEFT_EYE = mc, r("module$exports$google3$third_party$mediapipe$tasks$web$vision$face_landmarker$face_landmarker.FaceLandmarker.FACE_LANDMARKS_LEFT_EYE", kc.FACE_LANDMARKS_LEFT_EYE), kc.FACE_LANDMARKS_LEFT_EYEBROW = gc, r("module$exports$google3$third_party$mediapipe$tasks$web$vision$face_landmarker$face_landmarker.FaceLandmarker.FACE_LANDMARKS_LEFT_EYEBROW", kc.FACE_LANDMARKS_LEFT_EYEBROW), kc.FACE_LANDMARKS_LEFT_IRIS = vc, r("module$exports$google3$third_party$mediapipe$tasks$web$vision$face_landmarker$face_landmarker.FaceLandmarker.FACE_LANDMARKS_LEFT_IRIS", kc.FACE_LANDMARKS_LEFT_IRIS), kc.FACE_LANDMARKS_RIGHT_EYE = _c, r("module$exports$google3$third_party$mediapipe$tasks$web$vision$face_landmarker$face_landmarker.FaceLandmarker.FACE_LANDMARKS_RIGHT_EYE", kc.FACE_LANDMARKS_RIGHT_EYE), kc.FACE_LANDMARKS_RIGHT_EYEBROW = yc, r("module$exports$google3$third_party$mediapipe$tasks$web$vision$face_landmarker$face_landmarker.FaceLandmarker.FACE_LANDMARKS_RIGHT_EYEBROW", kc.FACE_LANDMARKS_RIGHT_EYEBROW), kc.FACE_LANDMARKS_RIGHT_IRIS = Ec, r("module$exports$google3$third_party$mediapipe$tasks$web$vision$face_landmarker$face_landmarker.FaceLandmarker.FACE_LANDMARKS_RIGHT_IRIS", kc.FACE_LANDMARKS_RIGHT_IRIS), kc.FACE_LANDMARKS_FACE_OVAL = wc, r("module$exports$google3$third_party$mediapipe$tasks$web$vision$face_landmarker$face_landmarker.FaceLandmarker.FACE_LANDMARKS_FACE_OVAL", kc.FACE_LANDMARKS_FACE_OVAL), kc.FACE_LANDMARKS_CONTOURS = Ac, r("module$exports$google3$third_party$mediapipe$tasks$web$vision$face_landmarker$face_landmarker.FaceLandmarker.FACE_LANDMARKS_CONTOURS", kc.FACE_LANDMARKS_CONTOURS), kc.FACE_LANDMARKS_TESSELATION = bc, r("module$exports$google3$third_party$mediapipe$tasks$web$vision$face_landmarker$face_landmarker.FaceLandmarker.FACE_LANDMARKS_TESSELATION", kc.FACE_LANDMARKS_TESSELATION);
  var Sc = tc([0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [0, 17], [17, 18], [18, 19], [19, 20]);
  function Lc(t2) {
    t2.gestures = [], t2.landmarks = [], t2.worldLandmarks = [], t2.handedness = [];
  }
  function xc(t2) {
    return 0 === t2.gestures.length ? { gestures: [], landmarks: [], worldLandmarks: [], handedness: [], handednesses: [] } : { gestures: t2.gestures, landmarks: t2.landmarks, worldLandmarks: t2.worldLandmarks, handedness: t2.handedness, handednesses: t2.handedness };
  }
  function Fc(t2, e2 = true) {
    var r2 = [];
    for (let i2 of t2) {
      var n2 = ya(i2);
      t2 = [];
      for (let r3 of n2.h()) n2 = e2 && null != Cr(r3, 1) ? Cr(r3, 1) ?? 0 : -1, t2.push({ score: Or(r3, 2) ?? 0, index: n2, categoryName: ge(nr(r3, 3)) ?? "" ?? "", displayName: ge(nr(r3, 4)) ?? "" ?? "" });
      r2.push(t2);
    }
    return r2;
  }
  var Ic = class extends dc {
    constructor(t2, e2) {
      super(new nc(t2, e2), "image_in", "norm_rect", false), this.gestures = [], this.landmarks = [], this.worldLandmarks = [], this.handedness = [], Lr(t2 = this.m = new uo(), 0, 1, e2 = new Wa()), this.A = new ho(), Lr(this.m, 0, 2, this.A), this.G = new oo(), Lr(this.A, 0, 3, this.G), this.u = new ao(), Lr(this.A, 0, 2, this.u), this.i = new so(), Lr(this.m, 0, 3, this.i), Nr(this.u, 3, 1), Mr(this.u, 2, 0.5), Mr(this.A, 4, 0.5), Mr(this.G, 2, 0.5);
    }
    D() {
      return "GestureRecognizer";
    }
    get baseOptions() {
      return br(this.m, Wa, 1);
    }
    set baseOptions(t2) {
      Lr(this.m, 0, 1, t2);
    }
    C(t2) {
      if ("numHands" in t2 && Nr(this.u, 3, t2.numHands ?? 1), "minHandDetectionConfidence" in t2 && Mr(this.u, 2, t2.minHandDetectionConfidence ?? 0.5), "minTrackingConfidence" in t2 && Mr(this.A, 4, t2.minTrackingConfidence ?? 0.5), "minHandPresenceConfidence" in t2 && Mr(this.G, 2, t2.minHandPresenceConfidence ?? 0.5), t2.cannedGesturesClassifierOptions) {
        var e2 = new no(), r2 = e2, n2 = jo(t2.cannedGesturesClassifierOptions, br(this.i, no, 3)?.i());
        Lr(r2, 0, 2, n2), Lr(this.i, 0, 3, e2);
      } else "cannedGesturesClassifierOptions" in t2 && br(this.i, no, 3)?.h();
      return t2.customGesturesClassifierOptions ? (Lr(r2 = e2 = new no(), 0, 2, n2 = jo(t2.customGesturesClassifierOptions, br(this.i, no, 4)?.i())), Lr(this.i, 0, 4, e2)) : "customGesturesClassifierOptions" in t2 && br(this.i, no, 4)?.h(), this.v(t2);
    }
    I(t2, e2) {
      return Lc(this), uc(this, t2, e2), xc(this);
    }
    M(t2, e2, r2) {
      return Lc(this), cc(this, t2, r2, e2), xc(this);
    }
    o() {
      var t2 = new fa();
      la(t2, "image_in"), la(t2, "norm_rect"), da(t2, "hand_gestures"), da(t2, "hand_landmarks"), da(t2, "world_hand_landmarks"), da(t2, "handedness");
      var e2 = new ea();
      ai(e2, mo, this.m);
      var r2 = new aa();
      $r(r2, 2, "mediapipe.tasks.vision.gesture_recognizer.GestureRecognizerGraph"), ia(r2, "IMAGE:image_in"), ia(r2, "NORM_RECT:norm_rect"), sa(r2, "HAND_GESTURES:hand_gestures"), sa(r2, "LANDMARKS:hand_landmarks"), sa(r2, "WORLD_LANDMARKS:world_hand_landmarks"), sa(r2, "HANDEDNESS:handedness"), r2.C(e2), ca(t2, r2), this.h.attachProtoVectorListener("hand_landmarks", (t3, e3) => {
        for (let e4 of t3) t3 = La(e4), this.landmarks.push(Ko(t3));
        nu(this, e3);
      }), this.h.attachEmptyPacketListener("hand_landmarks", (t3) => {
        nu(this, t3);
      }), this.h.attachProtoVectorListener("world_hand_landmarks", (t3, e3) => {
        for (let e4 of t3) t3 = ka(e4), this.worldLandmarks.push(Xo(t3));
        nu(this, e3);
      }), this.h.attachEmptyPacketListener("world_hand_landmarks", (t3) => {
        nu(this, t3);
      }), this.h.attachProtoVectorListener("hand_gestures", (t3, e3) => {
        this.gestures.push(...Fc(t3, false)), nu(this, e3);
      }), this.h.attachEmptyPacketListener("hand_gestures", (t3) => {
        nu(this, t3);
      }), this.h.attachProtoVectorListener("handedness", (t3, e3) => {
        this.handedness.push(...Fc(t3)), nu(this, e3);
      }), this.h.attachEmptyPacketListener("handedness", (t3) => {
        nu(this, t3);
      }), t2 = t2.h(), this.setGraph(new Uint8Array(t2), true);
    }
  };
  function Rc(t2) {
    return { landmarks: t2.landmarks, worldLandmarks: t2.worldLandmarks, handednesses: t2.handedness, handedness: t2.handedness };
  }
  Ic.prototype.recognizeForVideo = Ic.prototype.M, Ic.prototype.recognize = Ic.prototype.I, Ic.prototype.setOptions = Ic.prototype.C, Ic.createFromModelPath = function(t2, e2) {
    return oc(Ic, t2, e2);
  }, Ic.createFromModelBuffer = function(t2, e2) {
    return ac(Ic, t2, e2);
  }, Ic.createFromOptions = function(t2, e2) {
    return sc(Ic, t2, e2);
  }, Ic.HAND_CONNECTIONS = Sc, r("module$exports$google3$third_party$mediapipe$tasks$web$vision$gesture_recognizer$gesture_recognizer.GestureRecognizer.HAND_CONNECTIONS", Ic.HAND_CONNECTIONS);
  var Cc = class extends dc {
    constructor(t2, e2) {
      super(new nc(t2, e2), "image_in", "norm_rect", false), this.landmarks = [], this.worldLandmarks = [], this.handedness = [], Lr(t2 = this.i = new ho(), 0, 1, e2 = new Wa()), this.u = new oo(), Lr(this.i, 0, 3, this.u), this.m = new ao(), Lr(this.i, 0, 2, this.m), Nr(this.m, 3, 1), Mr(this.m, 2, 0.5), Mr(this.u, 2, 0.5), Mr(this.i, 4, 0.5);
    }
    D() {
      return "HandLandmarker";
    }
    get baseOptions() {
      return br(this.i, Wa, 1);
    }
    set baseOptions(t2) {
      Lr(this.i, 0, 1, t2);
    }
    C(t2) {
      return "numHands" in t2 && Nr(this.m, 3, t2.numHands ?? 1), "minHandDetectionConfidence" in t2 && Mr(this.m, 2, t2.minHandDetectionConfidence ?? 0.5), "minTrackingConfidence" in t2 && Mr(this.i, 4, t2.minTrackingConfidence ?? 0.5), "minHandPresenceConfidence" in t2 && Mr(this.u, 2, t2.minHandPresenceConfidence ?? 0.5), this.v(t2);
    }
    A(t2, e2) {
      return this.landmarks = [], this.worldLandmarks = [], this.handedness = [], uc(this, t2, e2), Rc(this);
    }
    G(t2, e2, r2) {
      return this.landmarks = [], this.worldLandmarks = [], this.handedness = [], cc(this, t2, r2, e2), Rc(this);
    }
    o() {
      var t2 = new fa();
      la(t2, "image_in"), la(t2, "norm_rect"), da(t2, "hand_landmarks"), da(t2, "world_hand_landmarks"), da(t2, "handedness");
      var e2 = new ea();
      ai(e2, go, this.i);
      var r2 = new aa();
      $r(r2, 2, "mediapipe.tasks.vision.hand_landmarker.HandLandmarkerGraph"), ia(r2, "IMAGE:image_in"), ia(r2, "NORM_RECT:norm_rect"), sa(r2, "LANDMARKS:hand_landmarks"), sa(r2, "WORLD_LANDMARKS:world_hand_landmarks"), sa(r2, "HANDEDNESS:handedness"), r2.C(e2), ca(t2, r2), this.h.attachProtoVectorListener("hand_landmarks", (t3, e3) => {
        for (let e4 of t3) t3 = La(e4), this.landmarks.push(Ko(t3));
        nu(this, e3);
      }), this.h.attachEmptyPacketListener("hand_landmarks", (t3) => {
        nu(this, t3);
      }), this.h.attachProtoVectorListener("world_hand_landmarks", (t3, e3) => {
        for (let e4 of t3) t3 = ka(e4), this.worldLandmarks.push(Xo(t3));
        nu(this, e3);
      }), this.h.attachEmptyPacketListener("world_hand_landmarks", (t3) => {
        nu(this, t3);
      }), this.h.attachProtoVectorListener("handedness", (t3, e3) => {
        var r3 = this.handedness, n2 = r3.push, i2 = [];
        for (let e4 of t3) {
          t3 = ya(e4);
          let r4 = [];
          for (let e5 of t3.h()) r4.push({ score: Or(e5, 2) ?? 0, index: Cr(e5, 1) ?? 0 ?? -1, categoryName: ge(nr(e5, 3)) ?? "" ?? "", displayName: ge(nr(e5, 4)) ?? "" ?? "" });
          i2.push(r4);
        }
        n2.call(r3, ...i2), nu(this, e3);
      }), this.h.attachEmptyPacketListener("handedness", (t3) => {
        nu(this, t3);
      }), t2 = t2.h(), this.setGraph(new Uint8Array(t2), true);
    }
  };
  Cc.prototype.detectForVideo = Cc.prototype.G, Cc.prototype.detect = Cc.prototype.A, Cc.prototype.setOptions = Cc.prototype.C, Cc.createFromModelPath = function(t2, e2) {
    return oc(Cc, t2, e2);
  }, Cc.createFromModelBuffer = function(t2, e2) {
    return ac(Cc, t2, e2);
  }, Cc.createFromOptions = function(t2, e2) {
    return sc(Cc, t2, e2);
  }, Cc.HAND_CONNECTIONS = Sc, r("module$exports$google3$third_party$mediapipe$tasks$web$vision$hand_landmarker$hand_landmarker.HandLandmarker.HAND_CONNECTIONS", Cc.HAND_CONNECTIONS);
  var Oc = tc([0, 1], [1, 2], [2, 3], [3, 7], [0, 4], [4, 5], [5, 6], [6, 8], [9, 10], [11, 12], [11, 13], [13, 15], [15, 17], [15, 19], [15, 21], [17, 19], [12, 14], [14, 16], [16, 18], [16, 20], [16, 22], [18, 20], [11, 23], [12, 24], [23, 24], [23, 25], [24, 26], [25, 27], [26, 28], [27, 29], [28, 30], [29, 31], [30, 32], [27, 31], [28, 32]);
  function Pc(t2) {
    t2.i = { faceLandmarks: [], faceBlendshapes: [], poseLandmarks: [], poseWorldLandmarks: [], poseSegmentationMasks: [], leftHandLandmarks: [], leftHandWorldLandmarks: [], rightHandLandmarks: [], rightHandWorldLandmarks: [] };
  }
  function Nc(t2) {
    try {
      if (!t2.G) return t2.i;
      t2.G(t2.i);
    } finally {
      au(t2);
    }
  }
  function Dc(t2, e2) {
    t2 = La(t2), e2.push(Ko(t2));
  }
  var Mc = class extends dc {
    constructor(t2, e2) {
      super(new nc(t2, e2), "input_frames_image", null, false), this.i = { faceLandmarks: [], faceBlendshapes: [], poseLandmarks: [], poseWorldLandmarks: [], poseSegmentationMasks: [], leftHandLandmarks: [], leftHandWorldLandmarks: [], rightHandLandmarks: [], rightHandWorldLandmarks: [] }, this.outputPoseSegmentationMasks = this.outputFaceBlendshapes = false, Lr(t2 = this.m = new Eo(), 0, 1, e2 = new Wa()), this.M = new oo(), Lr(this.m, 0, 2, this.M), this.ya = new vo(), Lr(this.m, 0, 3, this.ya), this.u = new Ya(), Lr(this.m, 0, 4, this.u), this.I = new Qa(), Lr(this.m, 0, 5, this.I), this.A = new _o(), Lr(this.m, 0, 6, this.A), this.R = new yo(), Lr(this.m, 0, 7, this.R), Mr(this.u, 2, 0.5), Mr(this.u, 3, 0.3), Mr(this.I, 2, 0.5), Mr(this.A, 2, 0.5), Mr(this.A, 3, 0.3), Mr(this.R, 2, 0.5), Mr(this.M, 2, 0.5);
    }
    D() {
      return "HolisticLandmarker";
    }
    get baseOptions() {
      return br(this.m, Wa, 1);
    }
    set baseOptions(t2) {
      Lr(this.m, 0, 1, t2);
    }
    C(t2) {
      return "minFaceDetectionConfidence" in t2 && Mr(this.u, 2, t2.minFaceDetectionConfidence ?? 0.5), "minFaceSuppressionThreshold" in t2 && Mr(this.u, 3, t2.minFaceSuppressionThreshold ?? 0.3), "minFacePresenceConfidence" in t2 && Mr(this.I, 2, t2.minFacePresenceConfidence ?? 0.5), "outputFaceBlendshapes" in t2 && (this.outputFaceBlendshapes = !!t2.outputFaceBlendshapes), "minPoseDetectionConfidence" in t2 && Mr(this.A, 2, t2.minPoseDetectionConfidence ?? 0.5), "minPoseSuppressionThreshold" in t2 && Mr(this.A, 3, t2.minPoseSuppressionThreshold ?? 0.3), "minPosePresenceConfidence" in t2 && Mr(this.R, 2, t2.minPosePresenceConfidence ?? 0.5), "outputPoseSegmentationMasks" in t2 && (this.outputPoseSegmentationMasks = !!t2.outputPoseSegmentationMasks), "minHandLandmarksConfidence" in t2 && Mr(this.M, 2, t2.minHandLandmarksConfidence ?? 0.5), this.v(t2);
    }
    ea(t2, e2, r2) {
      var n2 = "function" != typeof e2 ? e2 : {};
      return this.G = "function" == typeof e2 ? e2 : r2, Pc(this), uc(this, t2, n2), Nc(this);
    }
    xa(t2, e2, r2, n2) {
      var i2 = "function" != typeof r2 ? r2 : {};
      return this.G = "function" == typeof r2 ? r2 : n2, Pc(this), cc(this, t2, i2, e2), Nc(this);
    }
    o() {
      var t2 = new fa();
      la(t2, "input_frames_image"), da(t2, "pose_landmarks"), da(t2, "pose_world_landmarks"), da(t2, "face_landmarks"), da(t2, "left_hand_landmarks"), da(t2, "left_hand_world_landmarks"), da(t2, "right_hand_landmarks"), da(t2, "right_hand_world_landmarks");
      var e2 = new ea(), r2 = new Ns();
      $r(r2, 1, "type.googleapis.com/mediapipe.tasks.vision.holistic_landmarker.proto.HolisticLandmarkerGraphOptions"), (function(t3, e3) {
        if (null != e3) if (Array.isArray(e3)) sr(t3, 2, $e(e3, 0, Be));
        else {
          if (!("string" == typeof e3 || e3 instanceof F || k(e3))) throw Error("invalid value in Any.value field: " + e3 + " expected a ByteString, a base64 encoded string, a Uint8Array or a jspb array");
          mr(t3, 2, ht(e3, false), I());
        }
      })(r2, this.m.h());
      var n2 = new aa();
      $r(n2, 2, "mediapipe.tasks.vision.holistic_landmarker.HolisticLandmarkerGraph"), Rr(n2, 8, Ns, r2), ia(n2, "IMAGE:input_frames_image"), sa(n2, "POSE_LANDMARKS:pose_landmarks"), sa(n2, "POSE_WORLD_LANDMARKS:pose_world_landmarks"), sa(n2, "FACE_LANDMARKS:face_landmarks"), sa(n2, "LEFT_HAND_LANDMARKS:left_hand_landmarks"), sa(n2, "LEFT_HAND_WORLD_LANDMARKS:left_hand_world_landmarks"), sa(n2, "RIGHT_HAND_LANDMARKS:right_hand_landmarks"), sa(n2, "RIGHT_HAND_WORLD_LANDMARKS:right_hand_world_landmarks"), n2.C(e2), ca(t2, n2), iu(this, t2), this.h.attachProtoListener("pose_landmarks", (t3, e3) => {
        Dc(t3, this.i.poseLandmarks), nu(this, e3);
      }), this.h.attachEmptyPacketListener("pose_landmarks", (t3) => {
        nu(this, t3);
      }), this.h.attachProtoListener("pose_world_landmarks", (t3, e3) => {
        var r3 = this.i.poseWorldLandmarks;
        t3 = ka(t3), r3.push(Xo(t3)), nu(this, e3);
      }), this.h.attachEmptyPacketListener("pose_world_landmarks", (t3) => {
        nu(this, t3);
      }), this.outputPoseSegmentationMasks && (sa(n2, "POSE_SEGMENTATION_MASK:pose_segmentation_mask"), su(this, "pose_segmentation_mask"), this.h.sa("pose_segmentation_mask", (t3, e3) => {
        this.i.poseSegmentationMasks = [lc(this, t3, true, !this.G)], nu(this, e3);
      }), this.h.attachEmptyPacketListener("pose_segmentation_mask", (t3) => {
        this.i.poseSegmentationMasks = [], nu(this, t3);
      })), this.h.attachProtoListener("face_landmarks", (t3, e3) => {
        Dc(t3, this.i.faceLandmarks), nu(this, e3);
      }), this.h.attachEmptyPacketListener("face_landmarks", (t3) => {
        nu(this, t3);
      }), this.outputFaceBlendshapes && (da(t2, "extra_blendshapes"), sa(n2, "FACE_BLENDSHAPES:extra_blendshapes"), this.h.attachProtoListener("extra_blendshapes", (t3, e3) => {
        var r3 = this.i.faceBlendshapes;
        this.outputFaceBlendshapes && (t3 = ya(t3), r3.push(Ho(t3.h() ?? []))), nu(this, e3);
      }), this.h.attachEmptyPacketListener("extra_blendshapes", (t3) => {
        nu(this, t3);
      })), this.h.attachProtoListener("left_hand_landmarks", (t3, e3) => {
        Dc(t3, this.i.leftHandLandmarks), nu(this, e3);
      }), this.h.attachEmptyPacketListener("left_hand_landmarks", (t3) => {
        nu(this, t3);
      }), this.h.attachProtoListener("left_hand_world_landmarks", (t3, e3) => {
        var r3 = this.i.leftHandWorldLandmarks;
        t3 = ka(t3), r3.push(Xo(t3)), nu(this, e3);
      }), this.h.attachEmptyPacketListener("left_hand_world_landmarks", (t3) => {
        nu(this, t3);
      }), this.h.attachProtoListener("right_hand_landmarks", (t3, e3) => {
        Dc(t3, this.i.rightHandLandmarks), nu(this, e3);
      }), this.h.attachEmptyPacketListener("right_hand_landmarks", (t3) => {
        nu(this, t3);
      }), this.h.attachProtoListener("right_hand_world_landmarks", (t3, e3) => {
        var r3 = this.i.rightHandWorldLandmarks;
        t3 = ka(t3), r3.push(Xo(t3)), nu(this, e3);
      }), this.h.attachEmptyPacketListener("right_hand_world_landmarks", (t3) => {
        nu(this, t3);
      }), t2 = t2.h(), this.setGraph(new Uint8Array(t2), true);
    }
  };
  Mc.prototype.detectForVideo = Mc.prototype.xa, Mc.prototype.detect = Mc.prototype.ea, Mc.prototype.setOptions = Mc.prototype.C, Mc.createFromModelPath = function(t2, e2) {
    return oc(Mc, t2, e2);
  }, Mc.createFromModelBuffer = function(t2, e2) {
    return ac(Mc, t2, e2);
  }, Mc.createFromOptions = function(t2, e2) {
    return sc(Mc, t2, e2);
  }, Mc.HAND_CONNECTIONS = Sc, r("module$exports$google3$third_party$mediapipe$tasks$web$vision$holistic_landmarker$holistic_landmarker.HolisticLandmarker.HAND_CONNECTIONS", Mc.HAND_CONNECTIONS), Mc.POSE_CONNECTIONS = Oc, r("module$exports$google3$third_party$mediapipe$tasks$web$vision$holistic_landmarker$holistic_landmarker.HolisticLandmarker.POSE_CONNECTIONS", Mc.POSE_CONNECTIONS), Mc.FACE_LANDMARKS_LIPS = pc, r("module$exports$google3$third_party$mediapipe$tasks$web$vision$holistic_landmarker$holistic_landmarker.HolisticLandmarker.FACE_LANDMARKS_LIPS", Mc.FACE_LANDMARKS_LIPS), Mc.FACE_LANDMARKS_LEFT_EYE = mc, r("module$exports$google3$third_party$mediapipe$tasks$web$vision$holistic_landmarker$holistic_landmarker.HolisticLandmarker.FACE_LANDMARKS_LEFT_EYE", Mc.FACE_LANDMARKS_LEFT_EYE), Mc.FACE_LANDMARKS_LEFT_EYEBROW = gc, r("module$exports$google3$third_party$mediapipe$tasks$web$vision$holistic_landmarker$holistic_landmarker.HolisticLandmarker.FACE_LANDMARKS_LEFT_EYEBROW", Mc.FACE_LANDMARKS_LEFT_EYEBROW), Mc.FACE_LANDMARKS_LEFT_IRIS = vc, r("module$exports$google3$third_party$mediapipe$tasks$web$vision$holistic_landmarker$holistic_landmarker.HolisticLandmarker.FACE_LANDMARKS_LEFT_IRIS", Mc.FACE_LANDMARKS_LEFT_IRIS), Mc.FACE_LANDMARKS_RIGHT_EYE = _c, r("module$exports$google3$third_party$mediapipe$tasks$web$vision$holistic_landmarker$holistic_landmarker.HolisticLandmarker.FACE_LANDMARKS_RIGHT_EYE", Mc.FACE_LANDMARKS_RIGHT_EYE), Mc.FACE_LANDMARKS_RIGHT_EYEBROW = yc, r("module$exports$google3$third_party$mediapipe$tasks$web$vision$holistic_landmarker$holistic_landmarker.HolisticLandmarker.FACE_LANDMARKS_RIGHT_EYEBROW", Mc.FACE_LANDMARKS_RIGHT_EYEBROW), Mc.FACE_LANDMARKS_RIGHT_IRIS = Ec, r("module$exports$google3$third_party$mediapipe$tasks$web$vision$holistic_landmarker$holistic_landmarker.HolisticLandmarker.FACE_LANDMARKS_RIGHT_IRIS", Mc.FACE_LANDMARKS_RIGHT_IRIS), Mc.FACE_LANDMARKS_FACE_OVAL = wc, r("module$exports$google3$third_party$mediapipe$tasks$web$vision$holistic_landmarker$holistic_landmarker.HolisticLandmarker.FACE_LANDMARKS_FACE_OVAL", Mc.FACE_LANDMARKS_FACE_OVAL), Mc.FACE_LANDMARKS_CONTOURS = Ac, r("module$exports$google3$third_party$mediapipe$tasks$web$vision$holistic_landmarker$holistic_landmarker.HolisticLandmarker.FACE_LANDMARKS_CONTOURS", Mc.FACE_LANDMARKS_CONTOURS), Mc.FACE_LANDMARKS_TESSELATION = bc, r("module$exports$google3$third_party$mediapipe$tasks$web$vision$holistic_landmarker$holistic_landmarker.HolisticLandmarker.FACE_LANDMARKS_TESSELATION", Mc.FACE_LANDMARKS_TESSELATION);
  var $c = class extends dc {
    constructor(t2, e2) {
      super(new nc(t2, e2), "input_image", "norm_rect", true), this.m = { classifications: [] }, Lr(t2 = this.i = new bo(), 0, 1, e2 = new Wa());
    }
    D() {
      return "ImageClassifier";
    }
    get baseOptions() {
      return br(this.i, Wa, 1);
    }
    set baseOptions(t2) {
      Lr(this.i, 0, 1, t2);
    }
    C(t2) {
      return Lr(this.i, 0, 2, jo(t2, br(this.i, $a, 2))), this.v(t2);
    }
    u(t2, e2) {
      return this.m = { classifications: [] }, uc(this, t2, e2), this.m;
    }
    A(t2, e2, r2) {
      return this.m = { classifications: [] }, cc(this, t2, r2, e2), this.m;
    }
    o() {
      var t2 = new fa();
      la(t2, "input_image"), la(t2, "norm_rect"), da(t2, "classifications");
      var e2 = new ea();
      ai(e2, To, this.i);
      var r2 = new aa();
      $r(r2, 2, "mediapipe.tasks.vision.image_classifier.ImageClassifierGraph"), ia(r2, "IMAGE:input_image"), ia(r2, "NORM_RECT:norm_rect"), sa(r2, "CLASSIFICATIONS:classifications"), r2.C(e2), ca(t2, r2), this.h.attachProtoListener("classifications", (t3, e3) => {
        this.m = Vo(Ca(t3)), nu(this, e3);
      }), this.h.attachEmptyPacketListener("classifications", (t3) => {
        nu(this, t3);
      }), t2 = t2.h(), this.setGraph(new Uint8Array(t2), true);
    }
  };
  $c.prototype.classifyForVideo = $c.prototype.A, $c.prototype.classify = $c.prototype.u, $c.prototype.setOptions = $c.prototype.C, $c.createFromModelPath = function(t2, e2) {
    return oc($c, t2, e2);
  }, $c.createFromModelBuffer = function(t2, e2) {
    return ac($c, t2, e2);
  }, $c.createFromOptions = function(t2, e2) {
    return sc($c, t2, e2);
  };
  var Uc = class extends dc {
    constructor(t2, e2) {
      super(new nc(t2, e2), "image_in", "norm_rect", true), this.i = new ko(), this.embeddings = { embeddings: [] }, Lr(t2 = this.i, 0, 1, e2 = new Wa());
    }
    D() {
      return "ImageEmbedder";
    }
    get baseOptions() {
      return br(this.i, Wa, 1);
    }
    set baseOptions(t2) {
      Lr(this.i, 0, 1, t2);
    }
    C(t2) {
      var e2 = this.i, r2 = br(this.i, Ba, 2);
      return r2 = r2 ? ze(r2) : new Ba(), void 0 !== t2.l2Normalize ? sr(r2, 1, zt(t2.l2Normalize)) : "l2Normalize" in t2 && sr(r2, 1), void 0 !== t2.quantize ? sr(r2, 2, zt(t2.quantize)) : "quantize" in t2 && sr(r2, 2), Lr(e2, 0, 2, r2), this.v(t2);
    }
    m(t2, e2) {
      return uc(this, t2, e2), this.embeddings;
    }
    u(t2, e2, r2) {
      return cc(this, t2, r2, e2), this.embeddings;
    }
    o() {
      var t2 = new fa();
      la(t2, "image_in"), la(t2, "norm_rect"), da(t2, "embeddings_out");
      var e2 = new ea();
      ai(e2, So, this.i);
      var r2 = new aa();
      $r(r2, 2, "mediapipe.tasks.vision.image_embedder.ImageEmbedderGraph"), ia(r2, "IMAGE:image_in"), ia(r2, "NORM_RECT:norm_rect"), sa(r2, "EMBEDDINGS:embeddings_out"), r2.C(e2), ca(t2, r2), this.h.attachProtoListener("embeddings_out", (t3, e3) => {
        t3 = Ma(t3), this.embeddings = (function(t4) {
          return { embeddings: kr(t4, Na, 1).map((t5) => {
            var e4 = { headIndex: Cr(t5, 3) ?? 0 ?? -1, headName: ge(nr(t5, 4)) ?? "" ?? "" };
            if (hr(t5, 1, Da)) t5 = ur(t5 = Pr(t5, Oa, 1, Da), 1, Xt), e4.floatEmbedding = t5.slice();
            else {
              let r3 = new Uint8Array(0);
              e4.quantizedEmbedding = Pr(t5, Pa, 2, Da)?.h()?.j() ?? r3;
            }
            return e4;
          }), timestampMs: Go(nr(t4, 2, void 0, le) ?? er) };
        })(t3), nu(this, e3);
      }), this.h.attachEmptyPacketListener("embeddings_out", (t3) => {
        nu(this, t3);
      }), t2 = t2.h(), this.setGraph(new Uint8Array(t2), true);
    }
  };
  Uc.cosineSimilarity = function(t2, e2) {
    if (t2.floatEmbedding && e2.floatEmbedding) t2 = Yo(t2.floatEmbedding, e2.floatEmbedding);
    else {
      if (!t2.quantizedEmbedding || !e2.quantizedEmbedding) throw Error("Cannot compute cosine similarity between quantized and float embeddings.");
      t2 = Yo(zo(t2.quantizedEmbedding), zo(e2.quantizedEmbedding));
    }
    return t2;
  }, Uc.prototype.embedForVideo = Uc.prototype.u, Uc.prototype.embed = Uc.prototype.m, Uc.prototype.setOptions = Uc.prototype.C, Uc.createFromModelPath = function(t2, e2) {
    return oc(Uc, t2, e2);
  }, Uc.createFromModelBuffer = function(t2, e2) {
    return ac(Uc, t2, e2);
  }, Uc.createFromOptions = function(t2, e2) {
    return sc(Uc, t2, e2);
  };
  var Bc = class {
    constructor(t2, e2, r2) {
      this.confidenceMasks = t2, this.categoryMask = e2, this.qualityScores = r2;
    }
    close() {
      this.confidenceMasks?.forEach((t2) => {
        t2.close();
      }), this.categoryMask?.close();
    }
  };
  function jc(t2) {
    var e2 = (function(t3) {
      return kr(t3, aa, 1);
    })(t2.ga()).filter((t3) => (ge(nr(t3, 1)) ?? "").includes("mediapipe.tasks.TensorsToSegmentationCalculator"));
    if (t2.u = [], e2.length > 1) throw Error("The graph has more than one mediapipe.tasks.TensorsToSegmentationCalculator.");
    1 === e2.length && (br(e2[0], ea, 7)?.v()?.h() ?? /* @__PURE__ */ new Map()).forEach((e3, r2) => {
      t2.u[Number(r2)] = ge(nr(e3, 1)) ?? "";
    });
  }
  function Gc(t2) {
    t2.categoryMask = void 0, t2.confidenceMasks = void 0, t2.qualityScores = void 0;
  }
  function Hc(t2) {
    try {
      let e2 = new Bc(t2.confidenceMasks, t2.categoryMask, t2.qualityScores);
      if (!t2.m) return e2;
      t2.m(e2);
    } finally {
      au(t2);
    }
  }
  Bc.prototype.close = Bc.prototype.close;
  var Vc = class extends dc {
    constructor(t2, e2) {
      super(new nc(t2, e2), "image_in", "norm_rect", false), this.u = [], this.outputCategoryMask = false, this.outputConfidenceMasks = true, this.i = new Ro(), this.I = new Lo(), Lr(this.i, 0, 3, this.I), Lr(t2 = this.i, 0, 1, e2 = new Wa());
    }
    D() {
      return "ImageSegmenter";
    }
    get baseOptions() {
      return br(this.i, Wa, 1);
    }
    set baseOptions(t2) {
      Lr(this.i, 0, 1, t2);
    }
    C(t2) {
      return void 0 !== t2.displayNamesLocale ? sr(this.i, 2, me(t2.displayNamesLocale)) : "displayNamesLocale" in t2 && sr(this.i, 2), "outputCategoryMask" in t2 && (this.outputCategoryMask = t2.outputCategoryMask ?? false), "outputConfidenceMasks" in t2 && (this.outputConfidenceMasks = t2.outputConfidenceMasks ?? true), super.v(t2);
    }
    J() {
      jc(this);
    }
    segment(t2, e2, r2) {
      var n2 = "function" != typeof e2 ? e2 : {};
      return this.m = "function" == typeof e2 ? e2 : r2, Gc(this), uc(this, t2, n2), Hc(this);
    }
    G(t2, e2, r2, n2) {
      var i2 = "function" != typeof r2 ? r2 : {};
      return this.m = "function" == typeof r2 ? r2 : n2, Gc(this), cc(this, t2, i2, e2), Hc(this);
    }
    A() {
      return this.u;
    }
    o() {
      var t2 = new fa();
      la(t2, "image_in"), la(t2, "norm_rect");
      var e2 = new ea();
      ai(e2, Co, this.i);
      var r2 = new aa();
      $r(r2, 2, "mediapipe.tasks.vision.image_segmenter.ImageSegmenterGraph"), ia(r2, "IMAGE:image_in"), ia(r2, "NORM_RECT:norm_rect"), r2.C(e2), ca(t2, r2), iu(this, t2), this.outputConfidenceMasks && (da(t2, "confidence_masks"), sa(r2, "CONFIDENCE_MASKS:confidence_masks"), su(this, "confidence_masks"), this.h.ta("confidence_masks", (t3, e3) => {
        this.confidenceMasks = t3.map((t4) => lc(this, t4, true, !this.m)), nu(this, e3);
      }), this.h.attachEmptyPacketListener("confidence_masks", (t3) => {
        this.confidenceMasks = [], nu(this, t3);
      })), this.outputCategoryMask && (da(t2, "category_mask"), sa(r2, "CATEGORY_MASK:category_mask"), su(this, "category_mask"), this.h.sa("category_mask", (t3, e3) => {
        this.categoryMask = lc(this, t3, false, !this.m), nu(this, e3);
      }), this.h.attachEmptyPacketListener("category_mask", (t3) => {
        this.categoryMask = void 0, nu(this, t3);
      })), da(t2, "quality_scores"), sa(r2, "QUALITY_SCORES:quality_scores"), this.h.attachFloatVectorListener("quality_scores", (t3, e3) => {
        this.qualityScores = t3, nu(this, e3);
      }), this.h.attachEmptyPacketListener("quality_scores", (t3) => {
        this.categoryMask = void 0, nu(this, t3);
      }), t2 = t2.h(), this.setGraph(new Uint8Array(t2), true);
    }
  };
  Vc.prototype.getLabels = Vc.prototype.A, Vc.prototype.segmentForVideo = Vc.prototype.G, Vc.prototype.segment = Vc.prototype.segment, Vc.prototype.setOptions = Vc.prototype.C, Vc.createFromModelPath = function(t2, e2) {
    return oc(Vc, t2, e2);
  }, Vc.createFromModelBuffer = function(t2, e2) {
    return ac(Vc, t2, e2);
  }, Vc.createFromOptions = function(t2, e2) {
    return sc(Vc, t2, e2);
  };
  var Wc = { 0: 0, 1: 1, 2: 2, 3: 3 };
  function Kc() {
    return $h() ? void 0 : document.createElement("canvas");
  }
  var Xc = class extends ou {
    constructor(t2, e2) {
      super(new Jh(t2, e2)), this.u = new Eu(), this.delegate = "CPU", this.i = 0, this.baseOptions = new Wa(), this.A = this.m = 0;
    }
    D() {
      return "InteractiveSegmenter";
    }
    get l() {
      return this.h.l;
    }
    C(t2) {
      return this.delegate = t2.baseOptions?.delegate ?? "CPU", super.v(t2);
    }
    G(t2) {
      if (0 === this.i) throw Error("Segmenter is not initialized.");
      var e2;
      if (0 !== this.m && (this.l._free(this.m), this.m = 0), !(e2 = "undefined" != typeof ImageData && t2 instanceof ImageData)) if ("object" != typeof t2 || null === t2) e2 = false;
      else {
        e2 = t2.data;
        var r2 = t2.width, n2 = t2.height;
        e2 = Number.isInteger(r2) && r2 > 0 && Number.isInteger(n2) && n2 > 0 && (e2 instanceof Uint8ClampedArray || e2 instanceof Uint8Array);
      }
      if (e2) e2 = t2.width, r2 = t2.height, t2 = t2.data;
      else {
        if ([e2, r2] = Bh(t2), "undefined" != typeof OffscreenCanvas) n2 = new OffscreenCanvas(e2, r2);
        else {
          if ("undefined" == typeof document) throw Error("Canvas is not supported in this environment.");
          n2 = document.createElement("canvas");
        }
        if (n2.width = e2, n2.height = r2, !(n2 = n2.getContext("2d"))) throw Error("Canvas 2D context is not supported in this environment.");
        n2.drawImage(t2, 0, 0), t2 = n2.getImageData(0, 0, e2, r2).data;
      }
      if (!t2) throw Error("Unsupported image source or failed to extract image pixels.");
      n2 = (function({ Ga: t3, width: e3, height: r3 }) {
        if (e3 <= 0 || r3 <= 0) throw Error(`Invalid image dimensions: ${e3}x${r3}. Dimensions must be positive.`);
        if (t3 % (e3 * r3) !== 0) throw Error(`Invalid image dimensions or pixel data length. Pixel data length ${t3} is not a multiple of the number of pixels (${e3 * r3}).`);
        if (4 !== (t3 /= e3 * r3) && 3 !== t3 && 1 !== t3) throw Error(`Invalid image dimensions or pixel data length. Calculated channels: ${t3}. Expected 1, 3, or 4.`);
        return t3;
      })({ Ga: t2.length, width: e2, height: r2 });
      var i2 = this.l._malloc(t2.length);
      if (this.l.HEAPU8.set(t2, i2), this.m = i2, !this.l._interactive_segmenter_set_image(this.i, i2, e2, r2, n2)) throw Error("Failed to set image on native engine.");
    }
    segment(t2) {
      if (0 === this.i) throw Error("Segmenter is not initialized.");
      var e2 = (function(t3) {
        t3 = t3.map(({ isCompleted: t4, brushMode: e4, point: r3 }) => {
          e4 = Wc[e4] ?? 0, r3 = r3.map(({ x: t5, y: e5 }) => {
            var r4 = new Oo();
            return mr(r4, 1, null == t5 ? t5 : Kt(t5), 0), mr(r4, 2, null == e5 ? e5 : Kt(e5), 0), r4;
          });
          var n3 = new Po();
          return mr(n3, 3, zt(t4), false), mr(n3, 1, Jt(e4), 0), Fr(n3, 2, r3), n3;
        });
        var e3 = new No();
        return Fr(e3, 1, t3), Do(e3);
      })(t2);
      t2 = this.l._malloc(e2.length), this.l.HEAPU8.set(e2, t2);
      var r2 = this.l._malloc(12), n2 = r2 + 4, i2 = r2 + 8, s2 = 0, a2 = this.A++;
      try {
        if (this.j && ("GPU" === this.delegate ? this.j.la(a2) : this.j.ka(a2)), 0 === (s2 = this.l._interactive_segmenter_segment(this.i, t2, e2.length, r2, n2, i2))) throw Error("Segmentation failed.");
        this.j?.ma(a2);
        let h2 = this.l.HEAPU32[r2 / 4], u2 = this.l.HEAPU32[n2 / 4];
        var o2 = new Float32Array(this.l.HEAPU8.buffer, s2, this.l.HEAPU32[i2 / 4] / 4);
        let c2 = new Float32Array(o2);
        if (o2 = h2 * u2, (c2 instanceof Uint8Array || c2 instanceof Float32Array) && c2.length !== o2) throw Error("Unsupported channel count: " + c2.length / o2);
        return new Cu([c2], true, false, this.h.l.canvas ?? void 0, this.u, h2, u2);
      } finally {
        0 !== t2 && this.l._free(t2), 0 !== r2 && this.l._free(r2), 0 !== s2 && this.l._free(s2);
      }
    }
    o() {
      0 !== this.i && (this.j?.ia(), this.l._interactive_segmenter_close(this.i), this.i = 0), 0 !== this.m && (this.l._free(this.m), this.m = 0);
      var t2 = new Ga();
      if ("GPU" === this.delegate) {
        var e2 = new Vs();
        xr(t2, 2, Ha, e2);
      } else Nr(e2 = new Qs(), 1, 4), xr(t2, 1, Ha, e2);
      if (Lr(this.baseOptions, 0, 3, t2), t2 = za(this.baseOptions), e2 = this.l._malloc(t2.length), this.l.HEAPU8.set(t2, e2), this.i = this.l._interactive_segmenter_create(e2, t2.length), this.l._free(e2), 0 === this.i) throw Error("Failed to create native InteractiveSegmenter engine.");
      this.j?.ja();
    }
    close() {
      0 !== this.i && (this.l._interactive_segmenter_close(this.i), this.i = 0), 0 !== this.m && (this.l._free(this.m), this.m = 0), this.u.close(), super.close();
    }
  };
  async function zc(t2) {
    var e2 = t2.modelAssetBuffer;
    if (t2 = t2.modelAssetPath, e2 && t2) throw Error("Cannot set both baseOptions.modelAssetPath and baseOptions.modelAssetBuffer.");
    if (e2 instanceof Uint8Array) return e2;
    if (e2) return (async function(t3) {
      for (var e3 = [], r2 = 0; ; ) {
        let { done: n2, value: i2 } = await t3.read();
        if (n2) break;
        e3.push(i2), r2 += i2.byteLength;
      }
      t3 = new Uint8Array(r2), r2 = 0;
      for (let n2 of e3) t3.set(n2, r2), r2 += n2.byteLength;
      return t3;
    })(e2);
    if (!t2) throw Error("Specify either baseOptions.modelAssetPath or modelAssetBuffer.");
    if (!(e2 = await fetch(t2.toString())).ok) throw Error(`Failed to fetch model (${e2.status}): ${t2}`);
    return new Uint8Array(await e2.arrayBuffer());
  }
  function Yc(t2, e2) {
    if (!Number.isInteger(e2) || e2 <= 0 || e2 > 2 ** 31 - 1) throw Error(`Cannot allocate ${e2} bytes of Wasm memory.`);
    if (!(t2 = t2._malloc(e2))) throw Error(`Failed to allocate ${e2} bytes of Wasm memory.`);
    return t2;
  }
  function qc(t2) {
    if (!Number.isInteger(t2) || t2 < -(2 ** 31) || t2 > 2 ** 31 - 1) throw Error(`The object id must be a 32-bit integer, got ${t2}.`);
  }
  async function Jc(t2, e2) {
    var r2 = e2.baseOptions ?? {}, n2 = (function(t3) {
      if ("CPU" !== (t3 = t3 ?? "GPU") && "GPU" !== t3) throw Error(`Unsupported delegate: ${String(t3)}`);
      return t3;
    })(r2.delegate), i2 = e2.gpuOptions?.device, s2 = (function(t3) {
      switch (t3) {
        case "NONE":
          return 0;
        case "OBJECT_MASKS":
          return 1;
        case "CATEGORY_MASK":
          return 2;
        default:
          throw Error(`Unsupported maskType: ${t3}`);
      }
    })(e2.maskType ?? "OBJECT_MASKS"), a2 = e2.maskColors ?? [];
    for (var o2 of a2) if (4 !== o2.length) throw Error("Each maskColors entry must be [r, g, b, a].");
    if (0 === (r2 = await zc(r2)).byteLength) throw Error("The model asset is empty.");
    (o2 = await Xh(sl, t2.wasmLoaderPath, null, null, { locateFile: (e3) => e3.endsWith(".wasm") ? t2.wasmBinaryPath.toString() : e3 })).delegate = n2, o2.i = Rh("MaskTracker", "VIDEO", o2.ha());
    var h2 = o2.h, u2 = 0, c2 = 0;
    try {
      if ("GPU" === n2 && i2) h2.preinitializedWebGPUDevice = i2;
      else if ("GPU" === n2) {
        let t4 = void 0 !== h2.preinitializedWebGPUDevice;
        if (!await cu(h2)) throw Error("The GPU delegate needs WebGPU on a hardware GPU, which is not available.");
        t4 || (o2.u = h2.preinitializedWebGPUDevice ?? null);
      }
      if (u2 = Yc(h2, r2.byteLength), h2.HEAPU8.set(r2, u2), a2.length > 0) for (c2 = Yc(h2, 4 * a2.length * 4), i2 = 0; i2 < a2.length; ++i2) h2.HEAPF32.set(a2[i2], (c2 >> 2) + 4 * i2);
      let t3 = await h2.ccall("mask_tracker_create", "number", "number number number number number number number".split(" "), [u2, r2.byteLength, "GPU" === n2 ? 1 : 0, s2, false === e2.enableRoiTracking ? 0 : 1, c2, a2.length], { async: true });
      if (!t3) throw Error(`MaskTracker.create failed: ${Zc(o2)}`);
      return o2.handle = t3, o2.i.ja(), o2;
    } catch (t3) {
      try {
        o2.i.close();
      } finally {
        Qc(o2);
      }
      throw t3;
    } finally {
      u2 && h2._free(u2), c2 && h2._free(c2);
    }
  }
  function Zc(t2, e2 = 0) {
    return t2.D.splice(e2).join(" ") || "Unknown error";
  }
  function Qc(t2) {
    var e2 = t2.u;
    e2 && (t2.u = null, (t2 = t2.h).preinitializedWebGPUDevice === e2 && (t2.preinitializedWebGPUDevice = void 0), t2 = "object" == typeof (t2 = globalThis.Module) && null !== t2 ? t2 : null, t2?.preinitializedWebGPUDevice === e2 && (t2.preinitializedWebGPUDevice = void 0), e2.destroy());
  }
  function tl(t2, e2, r2, n2, i2) {
    var s2 = t2.D.length;
    if (r2 = t2.h.ccall(r2, "number", n2, i2), t2 = Zc(t2, s2), !r2) throw Error(`${e2} failed: ${t2}`);
  }
  function el(t2) {
    if (!t2.handle || t2.m) throw Error("MaskTracker is closed.");
  }
  function rl(t2, e2, r2, n2, i2) {
    var s2 = i2.positivePoints ?? [], a2 = i2.negativePoints ?? [], o2 = s2.length + a2.length, h2 = 0;
    try {
      if (o2 > 0) {
        let e3 = (h2 = Yc(t2.h, 3 * o2 * 4)) >> 2;
        for (let r3 = 0; r3 < s2.length; ++r3) t2.h.HEAPF32[e3] = s2[r3].x, t2.h.HEAPF32[e3 + 1] = s2[r3].y, t2.h.HEAPF32[e3 + 2] = 1, e3 += 3;
        for (s2 = 0; s2 < a2.length; ++s2) t2.h.HEAPF32[e3] = a2[s2].x, t2.h.HEAPF32[e3 + 1] = a2[s2].y, t2.h.HEAPF32[e3 + 2] = 0, e3 += 3;
      }
      let u2 = i2.box;
      tl(t2, e2, r2, "number number number number number number number number number".split(" "), [t2.handle, n2, h2, o2, u2 ? 1 : 0, u2 ? u2.left : 0, u2 ? u2.top : 0, u2 ? u2.right : 0, u2 ? u2.bottom : 0]);
    } finally {
      h2 && t2.h._free(h2);
    }
  }
  function nl(t2, e2, r2, n2, i2) {
    var s2 = i2.positiveStrokes ?? [];
    i2 = i2.negativeStrokes ?? [];
    var a2 = [...s2, ...i2], o2 = 0;
    for (var h2 of a2) o2 += h2.points.length;
    var u2 = h2 = 0;
    try {
      a2.length > 0 && (h2 = Yc(t2.h, 4 * a2.length)), o2 > 0 && (u2 = Yc(t2.h, 2 * o2 * 4)), o2 = u2 >> 2;
      for (let e3 = 0; e3 < a2.length; ++e3) {
        let r3 = a2[e3].points;
        t2.h.HEAP32[(h2 >> 2) + e3] = r3.length;
        for (let e4 of r3) t2.h.HEAPF32[o2] = e4.x, t2.h.HEAPF32[o2 + 1] = e4.y, o2 += 2;
      }
      tl(t2, e2, r2, "number number number number number number".split(" "), [t2.handle, n2, u2, h2, s2.length, i2.length]);
    } finally {
      h2 && t2.h._free(h2), u2 && t2.h._free(u2);
    }
  }
  function il(t2) {
    if (!t2.H) {
      t2.H = true;
      try {
        if (t2.j && (t2.h._free(t2.j), t2.j = 0, t2.F = 0), t2.handle) {
          let e2 = t2.handle;
          t2.handle = 0, t2.h.ccall("mask_tracker_close", null, ["number"], [e2]);
        }
      } finally {
        try {
          t2.i?.ia(), t2.i?.close();
        } finally {
          Qc(t2);
        }
      }
    }
  }
  Xc.prototype.close = Xc.prototype.close, Xc.prototype.segment = Xc.prototype.segment, Xc.prototype.setImage = Xc.prototype.G, Xc.prototype.setOptions = Xc.prototype.C, Xc.createFromModelPath = async function(t2, e2) {
    var { O: r2, value: n2 } = await eh(t2, e2, () => Qo());
    return Qh(Xc, Kc(), r2, { baseOptions: { modelAssetPath: n2 } });
  }, Xc.createFromModelBuffer = async function(t2, e2) {
    var { O: r2, value: n2 } = await eh(t2, e2, () => Qo());
    return Qh(Xc, Kc(), r2, { baseOptions: { modelAssetBuffer: n2 } });
  }, Xc.createFromOptions = async function(t2, e2) {
    var { O: r2, value: n2 } = await eh(t2, e2, () => Qo());
    return t2 = n2.canvas ?? Kc(), Qh(Xc, t2, r2, n2);
  };
  var sl = class {
    constructor(t2) {
      this.handle = 0, this.delegate = "GPU", this.J = 0, this.u = null, this.U = new Jo(), this.H = this.m = this.A = false, this.F = this.j = 0, this.v = this.o = null, this.D = [], this.h = t2, this.h.errorListener = (t3, e2) => {
        this.D.push(e2);
      };
    }
    G(t2, e2) {
      el(this), qc(t2), rl(this, `addObject(${t2})`, "mask_tracker_add_object", t2, e2);
    }
    L(t2, e2) {
      el(this), qc(t2), nl(this, `addObjectFromStrokes(${t2})`, "mask_tracker_add_object_from_strokes", t2, e2);
    }
    ca(t2, e2) {
      el(this), qc(t2), rl(this, `updateObject(${t2})`, "mask_tracker_update_object", t2, e2);
    }
    ea(t2, e2) {
      el(this), qc(t2), nl(this, `updateObjectFromStrokes(${t2})`, "mask_tracker_update_object_from_strokes", t2, e2);
    }
    M() {
      return el(this), 0 !== this.h.ccall("mask_tracker_supports_strokes", "number", ["number"], [this.handle]);
    }
    I(t2) {
      el(this), qc(t2), tl(this, `removeObject(${t2})`, "mask_tracker_remove_object", ["number", "number"], [this.handle, t2]);
    }
    K() {
      el(this), tl(this, "reset()", "mask_tracker_reset", ["number"], [this.handle]);
    }
    async R(t2, e2) {
      if (el(this), !Number.isFinite(e2) || Math.abs(e2) > Number.MAX_SAFE_INTEGER) throw Error(`timestampMs must be a finite number, got ${e2}.`);
      var r2 = (function(t3, e3) {
        if ("undefined" != typeof ImageData ? e3 instanceof ImageData : "data" in e3) return e3;
        var r3 = "undefined" != typeof HTMLVideoElement && e3 instanceof HTMLVideoElement ? e3.videoWidth : e3.width, n3 = "undefined" != typeof HTMLVideoElement && e3 instanceof HTMLVideoElement ? e3.videoHeight : e3.height;
        if (r3 <= 0 || n3 <= 0) throw Error("Input video/canvas has zero dimensions.");
        if (!t3.o) if ("undefined" != typeof document) {
          var i3 = document.createElement("canvas");
          t3.o = i3, t3.v = i3.getContext("2d", { willReadFrequently: true });
        } else {
          if ("undefined" == typeof OffscreenCanvas) throw Error("Canvas is not supported in this environment.");
          i3 = new OffscreenCanvas(r3, n3), t3.o = i3, t3.v = i3.getContext("2d", { willReadFrequently: true });
        }
        if (t3.o.width === r3 && t3.o.height === n3 || (t3.o.width = r3, t3.o.height = n3), !t3.v) throw Error("Failed to obtain 2D canvas context.");
        return t3.v.clearRect(0, 0, r3, n3), t3.v.drawImage(e3, 0, 0, r3, n3), t3.v.getImageData(0, 0, r3, n3);
      })(this, t2);
      t2 = r2.width;
      var n2 = r2.height, i2 = r2.data, s2 = i2.byteLength;
      if (!(i2 instanceof Uint8ClampedArray) || t2 <= 0 || n2 <= 0 || s2 !== t2 * n2 * 4) throw Error("The input image must hold 8-bit RGBA pixels.");
      return await (async function(t3, e3) {
        return new Promise((r3, n3) => {
          t3.j.push(() => {
            e3().then(r3, n3).finally(() => {
              t3.h = false, qo(t3);
            });
          }), qo(t3);
        });
      })(this.U, () => (async function(t3, e3, r3) {
        el(t3);
        var n3 = e3.width, i3 = e3.height, s3 = (e3 = e3.data).byteLength;
        s3 > t3.F && (t3.j && (t3.h._free(t3.j), t3.j = 0, t3.F = 0), t3.j = Yc(t3.h, s3), t3.F = s3), t3.h.HEAPU8.set(e3, t3.j), t3.A = true;
        try {
          var a2 = t3.J++;
          "GPU" === t3.delegate ? t3.i?.la(a2) : t3.i?.ka(a2);
          try {
            var o2 = await t3.h.ccall("mask_tracker_track_for_video", "number", "number number number number number number".split(" "), [t3.handle, t3.j, s3, n3, i3, r3], { async: true });
          } catch (e5) {
            throw t3.D.length = 0, e5;
          }
          if (!o2) throw Error(`trackForVideo() failed: ${Zc(t3)}`);
          t3.D.length = 0, t3.i?.ma(a2);
          let e4 = t3.h.ccall("mask_tracker_result_object_count", "number", ["number"], [t3.handle]), h2 = t3.h.ccall("mask_tracker_result_mask_width", "number", ["number"], [t3.handle]), u2 = t3.h.ccall("mask_tracker_result_mask_height", "number", ["number"], [t3.handle]), c2 = Yc(t3.h, 28);
          n3 = c2 + 4, i3 = [];
          try {
            for (a2 = 0; a2 < e4; ++a2) {
              if (!t3.h.ccall("mask_tracker_result_object_meta", "number", ["number", "number", "number", "number"], [t3.handle, a2, c2, n3])) throw Error(`trackForVideo() failed to read object ${a2}.`);
              o2 = n3 >> 2;
              let e5, r4 = t3.h.ccall("mask_tracker_result_object_mask_ptr", "number", ["number", "number"], [t3.handle, a2]);
              if (r4 && h2 > 0 && u2 > 0) {
                let n4 = new Uint8ClampedArray(h2 * u2 * 4);
                n4.set(t3.h.HEAPU8.subarray(r4, r4 + n4.length)), e5 = new ImageData(n4, h2, u2);
              }
              i3.push({ id: t3.h.HEAP32[c2 >> 2], score: t3.h.HEAPF32[o2], iouPrediction: t3.h.HEAPF32[o2 + 1], boundingBox: { left: t3.h.HEAPF32[o2 + 2], top: t3.h.HEAPF32[o2 + 3], right: t3.h.HEAPF32[o2 + 4], bottom: t3.h.HEAPF32[o2 + 5] }, mask: e5 });
            }
          } finally {
            t3.h._free(c2);
          }
          let l2, d2 = t3.h.ccall("mask_tracker_result_category_mask_ptr", "number", ["number"], [t3.handle]);
          if (d2 && h2 > 0 && u2 > 0) {
            let e5 = new Uint8ClampedArray(h2 * u2 * 4);
            e5.set(t3.h.HEAPU8.subarray(d2, d2 + e5.length)), l2 = new ImageData(e5, h2, u2);
          }
          return { objects: i3, categoryMask: l2, timestampMs: r3 };
        } finally {
          if (t3.A = false, t3.m) try {
            il(t3);
          } catch (t4) {
            console.error("MaskTracker.close() failed:", t4);
          }
        }
      })(this, r2, e2));
    }
    close() {
      this.m || (this.m = true, this.A || il(this));
    }
    ha() {
      if ("function" == typeof this.h._mediapipeLoggerGetEncodedApiKey) try {
        let t2 = this.h._mediapipeLoggerGetEncodedApiKey();
        return t2 ? atob(this.h.UTF8ToString(t2)) : void 0;
      } catch {
      }
    }
  };
  sl.prototype.close = sl.prototype.close, sl.prototype.trackForVideo = sl.prototype.R, sl.prototype.reset = sl.prototype.K, sl.prototype.removeObject = sl.prototype.I, sl.prototype.supportsStrokes = sl.prototype.M, sl.prototype.updateObjectFromStrokes = sl.prototype.ea, sl.prototype.updateObject = sl.prototype.ca, sl.prototype.addObjectFromStrokes = sl.prototype.L, sl.prototype.addObject = sl.prototype.G, sl.createFromModelBuffer = function(t2, e2, r2 = "GPU") {
    return Jc(t2, { baseOptions: { modelAssetBuffer: e2, delegate: r2 } });
  }, sl.createFromModelPath = function(t2, e2, r2 = "GPU") {
    return Jc(t2, { baseOptions: { modelAssetPath: e2, delegate: r2 } });
  }, sl.createFromOptions = Jc;
  var al = class extends dc {
    constructor(t2, e2) {
      super(new nc(t2, e2), "input_frame_gpu", "norm_rect", false), this.m = { detections: [] }, Lr(t2 = this.i = new Mo(), 0, 1, e2 = new Wa());
    }
    D() {
      return "ObjectDetector";
    }
    get baseOptions() {
      return br(this.i, Wa, 1);
    }
    set baseOptions(t2) {
      Lr(this.i, 0, 1, t2);
    }
    C(t2) {
      return void 0 !== t2.displayNamesLocale ? sr(this.i, 2, me(t2.displayNamesLocale)) : "displayNamesLocale" in t2 && sr(this.i, 2), void 0 !== t2.maxResults ? Nr(this.i, 3, t2.maxResults) : "maxResults" in t2 && sr(this.i, 3), void 0 !== t2.scoreThreshold ? Mr(this.i, 4, t2.scoreThreshold) : "scoreThreshold" in t2 && sr(this.i, 4), void 0 !== t2.categoryAllowlist ? Ur(this.i, 5, t2.categoryAllowlist) : "categoryAllowlist" in t2 && sr(this.i, 5), void 0 !== t2.categoryDenylist ? Ur(this.i, 6, t2.categoryDenylist) : "categoryDenylist" in t2 && sr(this.i, 6), this.v(t2);
    }
    u(t2, e2) {
      return this.m = { detections: [] }, uc(this, t2, e2), this.m;
    }
    A(t2, e2, r2) {
      return this.m = { detections: [] }, cc(this, t2, r2, e2), this.m;
    }
    o() {
      var t2 = new fa();
      la(t2, "input_frame_gpu"), la(t2, "norm_rect"), da(t2, "detections");
      var e2 = new ea();
      ai(e2, $o, this.i);
      var r2 = new aa();
      $r(r2, 2, "mediapipe.tasks.vision.ObjectDetectorGraph"), ia(r2, "IMAGE:input_frame_gpu"), ia(r2, "NORM_RECT:norm_rect"), sa(r2, "DETECTIONS:detections"), r2.C(e2), ca(t2, r2), this.h.attachProtoVectorListener("detections", (t3, e3) => {
        for (let e4 of t3) t3 = ba(e4), this.m.detections.push(Wo(t3));
        nu(this, e3);
      }), this.h.attachEmptyPacketListener("detections", (t3) => {
        nu(this, t3);
      }), t2 = t2.h(), this.setGraph(new Uint8Array(t2), true);
    }
  };
  al.prototype.detectForVideo = al.prototype.A, al.prototype.detect = al.prototype.u, al.prototype.setOptions = al.prototype.C, al.createFromModelPath = function(t2, e2) {
    return oc(al, t2, e2);
  }, al.createFromModelBuffer = function(t2, e2) {
    return ac(al, t2, e2);
  }, al.createFromOptions = function(t2, e2) {
    return sc(al, t2, e2);
  };
  var ol = class {
    constructor(t2, e2, r2) {
      this.landmarks = t2, this.worldLandmarks = e2, this.segmentationMasks = r2;
    }
    close() {
      this.segmentationMasks?.forEach((t2) => {
        t2.close();
      });
    }
  };
  function hl(t2) {
    t2.landmarks = [], t2.worldLandmarks = [], t2.segmentationMasks = void 0;
  }
  function ul(t2) {
    try {
      let e2 = new ol(t2.landmarks, t2.worldLandmarks, t2.segmentationMasks);
      if (!t2.u) return e2;
      t2.u(e2);
    } finally {
      au(t2);
    }
  }
  ol.prototype.close = ol.prototype.close;
  var cl = class extends dc {
    constructor(t2, e2) {
      super(new nc(t2, e2), "image_in", "norm_rect", false), this.landmarks = [], this.worldLandmarks = [], this.outputSegmentationMasks = false, Lr(t2 = this.i = new Uo(), 0, 1, e2 = new Wa()), this.A = new yo(), Lr(this.i, 0, 3, this.A), this.m = new _o(), Lr(this.i, 0, 2, this.m), Nr(this.m, 4, 1), Mr(this.m, 2, 0.5), Mr(this.A, 2, 0.5), Mr(this.i, 4, 0.5);
    }
    D() {
      return "PoseLandmarker";
    }
    get baseOptions() {
      return br(this.i, Wa, 1);
    }
    set baseOptions(t2) {
      Lr(this.i, 0, 1, t2);
    }
    C(t2) {
      return "numPoses" in t2 && Nr(this.m, 4, t2.numPoses ?? 1), "minPoseDetectionConfidence" in t2 && Mr(this.m, 2, t2.minPoseDetectionConfidence ?? 0.5), "minTrackingConfidence" in t2 && Mr(this.i, 4, t2.minTrackingConfidence ?? 0.5), "minPosePresenceConfidence" in t2 && Mr(this.A, 2, t2.minPosePresenceConfidence ?? 0.5), "outputSegmentationMasks" in t2 && (this.outputSegmentationMasks = t2.outputSegmentationMasks ?? false), this.v(t2);
    }
    G(t2, e2, r2) {
      var n2 = "function" != typeof e2 ? e2 : {};
      return this.u = "function" == typeof e2 ? e2 : r2, hl(this), uc(this, t2, n2), ul(this);
    }
    I(t2, e2, r2, n2) {
      var i2 = "function" != typeof r2 ? r2 : {};
      return this.u = "function" == typeof r2 ? r2 : n2, hl(this), cc(this, t2, i2, e2), ul(this);
    }
    o() {
      var t2 = new fa();
      la(t2, "image_in"), la(t2, "norm_rect"), da(t2, "normalized_landmarks"), da(t2, "world_landmarks"), da(t2, "segmentation_masks");
      var e2 = new ea();
      ai(e2, Bo, this.i);
      var r2 = new aa();
      $r(r2, 2, "mediapipe.tasks.vision.pose_landmarker.PoseLandmarkerGraph"), ia(r2, "IMAGE:image_in"), ia(r2, "NORM_RECT:norm_rect"), sa(r2, "NORM_LANDMARKS:normalized_landmarks"), sa(r2, "WORLD_LANDMARKS:world_landmarks"), r2.C(e2), ca(t2, r2), iu(this, t2), this.h.attachProtoVectorListener("normalized_landmarks", (t3, e3) => {
        this.landmarks = [];
        for (let e4 of t3) t3 = La(e4), this.landmarks.push(Ko(t3));
        nu(this, e3);
      }), this.h.attachEmptyPacketListener("normalized_landmarks", (t3) => {
        this.landmarks = [], nu(this, t3);
      }), this.h.attachProtoVectorListener("world_landmarks", (t3, e3) => {
        this.worldLandmarks = [];
        for (let e4 of t3) t3 = ka(e4), this.worldLandmarks.push(Xo(t3));
        nu(this, e3);
      }), this.h.attachEmptyPacketListener("world_landmarks", (t3) => {
        this.worldLandmarks = [], nu(this, t3);
      }), this.outputSegmentationMasks && (sa(r2, "SEGMENTATION_MASK:segmentation_masks"), su(this, "segmentation_masks"), this.h.ta("segmentation_masks", (t3, e3) => {
        this.segmentationMasks = t3.map((t4) => lc(this, t4, true, !this.u)), nu(this, e3);
      }), this.h.attachEmptyPacketListener("segmentation_masks", (t3) => {
        this.segmentationMasks = [], nu(this, t3);
      })), t2 = t2.h(), this.setGraph(new Uint8Array(t2), true);
    }
  };
  cl.prototype.detectForVideo = cl.prototype.I, cl.prototype.detect = cl.prototype.G, cl.prototype.setOptions = cl.prototype.C, cl.createFromModelPath = function(t2, e2) {
    return oc(cl, t2, e2);
  }, cl.createFromModelBuffer = function(t2, e2) {
    return ac(cl, t2, e2);
  }, cl.createFromOptions = function(t2, e2) {
    return sc(cl, t2, e2);
  }, cl.POSE_CONNECTIONS = Oc, r("module$exports$google3$third_party$mediapipe$tasks$web$vision$pose_landmarker$pose_landmarker.PoseLandmarker.POSE_CONNECTIONS", cl.POSE_CONNECTIONS);

  // src/camera.js
  var Camera = class {
    constructor() {
      this.video = document.createElement("video");
      this.video.playsInline = true;
      this.video.muted = true;
      this.cv = document.createElement("canvas");
      this.rot = 0;
      this.mirror = true;
      this.fps = 0;
      this.ms = 0;
      this.last = -1;
    }
    async model() {
      return this.lmk ??= await (this.loading ??= (async () => {
        const files = { wasmLoaderPath: await asset.url("vision_wasm_internal.js", "text/javascript"), wasmBinaryPath: await asset.url("vision_wasm_internal.wasm", "application/wasm") };
        const buf = new Uint8Array(await asset.bytes("hand_landmarker.task"));
        const mk2 = (delegate) => Cc.createFromOptions(files, { baseOptions: { modelAssetBuffer: buf.slice(), delegate }, runningMode: "VIDEO", numHands: 2, minHandDetectionConfidence: 0.6, minHandPresenceConfidence: 0.6, minTrackingConfidence: 0.5 });
        try {
          const m2 = await mk2("GPU");
          this.delegate = "GPU";
          return m2;
        } catch (e2) {
          console.warn("GPU 無法使用，改用 CPU", e2);
          this.delegate = "CPU";
          return mk2("CPU");
        }
      })().catch((e2) => {
        this.loading = null;
        throw e2;
      }));
    }
    async list() {
      return (await navigator.mediaDevices.enumerateDevices()).filter((d2) => d2.kind === "videoinput");
    }
    async open(id) {
      if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error(), { name: "NoApi" });
      const v2 = { width: { ideal: 960 }, height: { ideal: 540 }, frameRate: { ideal: 60 } };
      const turn = this.turn = (this.turn || 0) + 1;
      this.close();
      let s2;
      try {
        s2 = await navigator.mediaDevices.getUserMedia({ audio: false, video: id ? { ...v2, deviceId: { exact: id } } : { ...v2, facingMode: "user" } });
      } catch (e2) {
        if (!id || !["OverconstrainedError", "NotFoundError"].includes(e2.name)) throw e2;
        s2 = await navigator.mediaDevices.getUserMedia({ audio: false, video: v2 });
      }
      if (turn !== this.turn) {
        s2.getTracks().forEach((t2) => t2.stop());
        return false;
      }
      this.stream = s2;
      this.video.srcObject = s2;
      await this.video.play();
      const tr2 = s2.getVideoTracks()[0];
      this.id = tr2.getSettings().deviceId;
      tr2.onended = () => this.stream === s2 && this.onlost?.();
      return true;
    }
    close() {
      this.stream?.getTracks().forEach((t2) => t2.stop());
      this.stream = null;
      this.video.srcObject = null;
      this.last = -1;
    }
    get ready() {
      return !!this.stream && this.video.readyState >= 2 && this.video.videoWidth > 0;
    }
    get aspect() {
      if (!this.ready) return 16 / 9;
      const a2 = this.video.videoWidth / this.video.videoHeight;
      return this.rot % 180 ? 1 / a2 : a2;
    }
    get source() {
      if (!this.rot) return this.video;
      const v2 = this.video, side = this.rot % 180, w2 = side ? v2.videoHeight : v2.videoWidth, h2 = side ? v2.videoWidth : v2.videoHeight, c2 = this.cv;
      if (c2.width !== w2 || c2.height !== h2) {
        c2.width = w2;
        c2.height = h2;
      }
      const g3 = c2.getContext("2d");
      g3.save();
      g3.translate(w2 / 2, h2 / 2);
      g3.rotate(this.rot * Math.PI / 180);
      g3.drawImage(v2, -v2.videoWidth / 2, -v2.videoHeight / 2);
      g3.restore();
      return c2;
    }
    detect(now) {
      if (!this.ready || !this.lmk || this.video.currentTime === this.last) return null;
      this.last = this.video.currentTime;
      const t0 = performance.now(), r2 = this.lmk.detectForVideo(this.source, now), t1 = performance.now();
      this.ms = Math.round(this.ms * 0.8 + (t1 - t0) * 0.2);
      if (this.pt) this.f = (this.f || 30) * 0.9 + 1e3 / Math.max(now - this.pt, 1) * 0.1;
      this.pt = now;
      this.fps = Math.round(this.f || 0);
      const a2 = this.aspect;
      return r2.landmarks.map((lm, i2) => ({ side: r2.handedness[i2]?.[0]?.categoryName, lm: lm.map((p2) => ({ x: (this.mirror ? 1 - p2.x : p2.x) * a2, y: p2.y, z: p2.z * a2 })) }));
    }
  };

  // src/melody.js
  var mk = (name, bpm, scale, chords) => ({ name, bpm, scale, chords });
  var MOODS = {
    moon: mk("月光", 72, [0, 2, 4, 7, 9, 11], [[45, [9, 0, 4]], [41, [5, 9, 0]], [48, [0, 4, 7]], [43, [7, 11, 2]]]),
    sun: mk("晴天", 100, [0, 2, 4, 7, 9], [[48, [0, 4, 7]], [43, [7, 11, 2]], [45, [9, 0, 4]], [41, [5, 9, 0]]]),
    rain: mk("雨夜", 80, [0, 2, 4, 7, 9, 11], [[50, [2, 5, 9, 0]], [43, [7, 11, 2, 5]], [48, [0, 4, 7, 11]], [45, [9, 0, 4, 7]]]),
    east: mk("東方", 84, [0, 2, 4, 7, 9], [[48, [0, 4, 7]], [45, [9, 0, 4]], [50, [2, 7, 9]], [43, [7, 2, 9]]])
  };
  var LOW = 55;
  var HIGH = 88;
  var pc2 = (m2) => (m2 % 12 + 12) % 12;
  var nearest = (m2, pcs, ok = () => true, lo2 = LOW, hi2 = HIGH) => {
    for (let d2 = 0; d2 < 14; d2++) for (const s2 of d2 ? [d2, -d2] : [0]) {
      const k2 = Math.round(m2) + s2;
      if (k2 >= lo2 && k2 <= hi2 && pcs.includes(pc2(k2)) && ok(k2)) return k2;
    }
    return null;
  };
  var STEPS = 16;
  var Melody = class {
    constructor(mood = "moon") {
      this.mood = MOODS[mood];
      this.reset();
    }
    reset() {
      this.k = 0;
      this.lead = null;
      this.harm = null;
      this.flip = 1;
    }
    get chord() {
      return this.mood.chords[Math.floor(this.k / STEPS) % this.mood.chords.length];
    }
    get stepSec() {
      return 60 / this.mood.bpm / 4;
    }
    // a / b：{h: 0..1 高度, speed: 每秒幾個手掌, dir: 1 往上 -1 往下, rest: 握拳}；b 是第二隻手
    step(a2, b2) {
      const k2 = this.k, [root, tones] = this.chord, out = { k: k2, bar: k2 % STEPS === 0, root, tones }, strong = k2 % 4 === 0;
      const grid = (s2) => s2 > 3.2 ? 1 : s2 > 0.7 ? 2 : 4;
      if (!a2 || a2.rest) {
        this.lead = null;
      } else if (this.lead === null || k2 % grid(a2.speed) === 0) {
        const fast = a2.speed > 3.2, want = LOW + a2.h * (HIGH - LOW), on2 = this.lead === null || strong || a2.speed <= 0.7;
        let m2 = nearest(want, on2 ? tones : this.mood.scale);
        if (this.lead !== null) {
          const hold = pc2(this.lead), inSet = (on2 ? tones : this.mood.scale).includes(hold);
          if (!fast && inSet && Math.abs(want - this.lead) < 1.9) m2 = this.lead;
          if (Math.abs(m2 - this.lead) > 9) m2 = nearest(this.lead + Math.sign(m2 - this.lead) * 7, on2 ? tones : this.mood.scale);
          if (fast && m2 === this.lead) {
            const d2 = a2.dir || this.flip;
            this.flip = -this.flip;
            m2 = nearest(this.lead + d2 * 3, tones, (x2) => x2 !== this.lead) ?? m2;
          }
        }
        if (m2 !== this.lead) out.lead = { m: m2, pluck: a2.speed > 0.7 ? Math.min(1, a2.speed / 7) : 0, first: this.lead === null };
        this.lead = m2;
      }
      if (!b2 || b2.rest) this.harm = null;
      else if (this.harm === null || strong || b2.speed > 3.2 && k2 % 2 === 0 || this.lead !== null && Math.abs(this.lead - this.harm) < 3) {
        const m2 = nearest(LOW + b2.h * (HIGH - LOW), tones, (x2) => this.lead === null || Math.abs(x2 - this.lead) >= 3);
        if (m2 !== this.harm) out.harm = { m: m2, pluck: b2.speed > 0.7 ? Math.min(1, b2.speed / 7) : 0, first: this.harm === null };
        this.harm = m2;
      }
      this.k++;
      return out;
    }
  };

  // src/draw.js
  var C2 = { cream: "#f3ebdc", ice: "#d0e0e6", sky: "#a6c5dd", steel: "#8ca2ca", blue: "#44659c", deep: "#214b70", navy: "#1a2641", now: "#fffdf6" };
  var FONT = '"Aeolus Latin","Aeolus Song","Noto Serif TC","Songti TC",PMingLiU,serif';
  var TITLE = '"Aeolus Title","Aeolus Song","Noto Serif TC","Songti TC",PMingLiU,serif';
  function ink(g3, w2, color, path, under = 0.5) {
    g3.lineJoin = g3.lineCap = "round";
    const a2 = g3.globalAlpha;
    if (under) {
      g3.globalAlpha = a2 * under;
      g3.strokeStyle = C2.navy;
      g3.lineWidth = w2 + Math.max(2, w2 * 0.7);
      g3.beginPath();
      path();
      g3.stroke();
      g3.globalAlpha = a2;
    }
    g3.strokeStyle = color;
    g3.lineWidth = w2;
    g3.beginPath();
    path();
    g3.stroke();
  }
  function text(g3, s2, x2, y2, px, color, align = "center", font = FONT) {
    g3.font = `${px}px ${font}`;
    g3.textAlign = align;
    g3.textBaseline = "middle";
    g3.fillStyle = color;
    g3.fillText(s2, x2, y2);
  }
  function label(g3, s2, x2, y2, px, color = C2.cream, font = FONT) {
    g3.save();
    g3.font = `${px}px ${font}`;
    g3.textAlign = "center";
    g3.textBaseline = "middle";
    g3.fillStyle = color;
    g3.shadowColor = "rgba(26,38,65,.9)";
    g3.shadowBlur = px * 0.32;
    g3.fillText(s2, x2, y2);
    g3.fillText(s2, x2, y2);
    g3.restore();
  }
  function threads(g3, n2, color, at2, steps = 36, w2 = 1.2, alpha = 0.8) {
    for (let k2 = 0; k2 < n2; k2++) {
      const o2 = n2 > 1 ? k2 / (n2 - 1) * 2 - 1 : 0;
      g3.globalAlpha = alpha * (1 - Math.abs(o2) * 0.55);
      ink(g3, w2, color, () => {
        for (let i2 = 0; i2 <= steps; i2++) {
          const [x2, y2, nx, ny, s2] = at2(i2 / steps);
          i2 ? g3.lineTo(x2 + nx * s2 * o2, y2 + ny * s2 * o2) : g3.moveTo(x2 + nx * s2 * o2, y2 + ny * s2 * o2);
        }
      }, 0.35);
    }
    g3.globalAlpha = 1;
  }
  function rings(g3, x2, y2, r2, n2, color, alpha, squash = 1) {
    g3.globalAlpha = alpha;
    for (let i2 = 1; i2 <= n2; i2++) ink(g3, 1.3, color, () => g3.ellipse(x2, y2, r2 * i2 / n2, r2 * i2 / n2 * squash, 0, 0, 6.2832), 0.35);
    g3.globalAlpha = 1;
  }
  var FING = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [0, 9, 10, 11, 12], [0, 13, 14, 15, 16], [0, 17, 18, 19, 20]];
  var tails = /* @__PURE__ */ new WeakMap();
  var curve = (g3, P2) => {
    g3.moveTo(P2[0].x, P2[0].y);
    for (let i2 = 0; i2 < P2.length - 1; i2++) {
      const a2 = P2[i2 - 1] || P2[i2], b2 = P2[i2], c2 = P2[i2 + 1], d2 = P2[i2 + 2] || c2;
      g3.bezierCurveTo(b2.x + (c2.x - a2.x) / 6, b2.y + (c2.y - a2.y) / 6, c2.x - (d2.x - b2.x) / 6, c2.y - (d2.y - b2.y) / 6, c2.x, c2.y);
    }
  };
  function hand(g3, h2, H2, m2, now, circle = false) {
    const A2 = h2.show ??= h2.lm.map((q2) => ({ x: q2.x, y: q2.y })), p2 = h2.lm.map((q2, i2) => {
      const o2 = A2[i2], d2 = Math.hypot(q2.x - o2.x, q2.y - o2.y) / h2.size, k2 = d2 < 0.035 ? 0 : Math.min(0.85, d2 * 2.2);
      o2.x += (q2.x - o2.x) * k2;
      o2.y += (q2.y - o2.y) * k2;
      return { x: o2.x * H2, y: o2.y * H2 };
    }), S2 = (h2.showS = h2.showS && Math.abs(h2.showS - h2.size) < h2.size * 0.04 ? h2.showS : h2.size) * H2, T2 = tails.get(h2) || tails.set(h2, TIPS.map(() => [])).get(h2), v2 = Math.min(1, (m2?.speed || 0) / 6);
    TIPS.forEach((t2, i2) => {
      const q2 = T2[i2];
      if (!q2.length || now - q2.at(-1).t > 0.012 && Math.hypot(p2[t2].x - q2.at(-1).x, p2[t2].y - q2.at(-1).y) > 0.5) q2.push({ ...p2[t2], t: now });
      while (q2.length && now - q2[0].t > 0.55) q2.shift();
      for (let k2 = 1; k2 < q2.length; k2++) {
        const a2 = 1 - (now - q2[k2].t) / 0.55;
        g3.globalAlpha = a2 * a2 * 0.85;
        g3.strokeStyle = C2.cream;
        g3.lineWidth = 0.4 + a2 * a2 * S2 * 0.035;
        g3.lineCap = "round";
        g3.beginPath();
        const u2 = q2[k2 - 1], z2 = q2[k2], y2 = q2[k2 - 2];
        g3.moveTo(y2 ? (y2.x + u2.x) / 2 : u2.x, y2 ? (y2.y + u2.y) / 2 : u2.y);
        g3.quadraticCurveTo(u2.x, u2.y, (u2.x + z2.x) / 2, (u2.y + z2.y) / 2);
        if (k2 === q2.length - 1) g3.lineTo(z2.x, z2.y);
        g3.stroke();
      }
    });
    g3.save();
    g3.lineCap = g3.lineJoin = "round";
    const w2 = Math.max(0.9, S2 * 9e-3);
    for (const f2 of FING) {
      const P2 = f2.map((i2) => p2[i2]), n2 = P2.map((q2, i2) => {
        const a2 = P2[Math.max(0, i2 - 1)], b2 = P2[Math.min(4, i2 + 1)], l2 = Math.hypot(b2.x - a2.x, b2.y - a2.y) || 1;
        return [-(b2.y - a2.y) / l2, (b2.x - a2.x) / l2];
      });
      g3.globalAlpha = 0.2;
      g3.strokeStyle = C2.navy;
      g3.lineWidth = S2 * 0.14;
      g3.beginPath();
      curve(g3, P2.slice(1));
      g3.stroke();
      for (const o2 of [-1, 0, 1]) {
        const wide = [0.02, 0.075, 0.06, 0.05, 0.012];
        g3.globalAlpha = o2 ? 0.55 : 0.95;
        g3.strokeStyle = C2.cream;
        g3.lineWidth = o2 ? w2 * 0.75 : w2 * 1.25;
        g3.beginPath();
        curve(g3, P2.map((q2, i2) => ({ x: q2.x + n2[i2][0] * S2 * wide[i2] * o2, y: q2.y + n2[i2][1] * S2 * wide[i2] * o2 })));
        g3.stroke();
      }
    }
    const c2 = { x: (p2[0].x + p2[5].x + p2[9].x + p2[17].x) / 4, y: (p2[0].y + p2[5].y + p2[9].y + p2[17].y) / 4 };
    for (let i2 = 1; i2 <= 4; i2++) {
      g3.globalAlpha = 0.5 - i2 * 0.08;
      g3.lineWidth = w2 * 0.7;
      g3.beginPath();
      const r2 = S2 * 0.085 * i2 * (1 + v2 * 0.3);
      g3.arc(c2.x, c2.y, r2, 0, 7);
      g3.stroke();
    }
    if (circle && m2?.c && m2.round > 0.12) {
      const x2 = m2.c.x * H2, y2 = m2.c.y * H2, r2 = m2.r * H2, a2 = Math.atan2(c2.y - y2, c2.x - x2);
      for (let i2 = 0; i2 < 5; i2++) {
        g3.globalAlpha = m2.round * (0.8 - i2 * 0.13);
        g3.lineWidth = i2 ? w2 * 0.7 : w2 * 1.3;
        g3.beginPath();
        g3.arc(x2, y2, r2 * (1 - i2 * 0.035), a2, a2 - m2.turn * 6.2832 * m2.round, m2.turn > 0);
        g3.stroke();
      }
      g3.globalAlpha = m2.round;
      g3.lineWidth = w2;
      g3.beginPath();
      g3.moveTo(x2 - S2 * 0.07, y2);
      g3.lineTo(x2 + S2 * 0.07, y2);
      g3.moveTo(x2, y2 - S2 * 0.07);
      g3.lineTo(x2, y2 + S2 * 0.07);
      g3.stroke();
      g3.globalAlpha = m2.round * 0.45;
      g3.beginPath();
      g3.moveTo(x2, y2);
      g3.lineTo(c2.x, c2.y);
      g3.stroke();
    }
    g3.restore();
    g3.globalAlpha = 1;
  }
  function silk(g3, T2, H2, now, life, near) {
    if (T2.length < 4) return;
    const n2 = 11;
    g3.lineCap = "round";
    for (let k2 = 0; k2 < n2; k2++) {
      const o2 = k2 / (n2 - 1) * 2 - 1;
      g3.strokeStyle = k2 % 3 ? C2.cream : C2.sky;
      g3.lineWidth = 1;
      g3.globalAlpha = 0.62 - Math.abs(o2) * 0.34;
      g3.beginPath();
      let nx = 0, ny = -1, lx, ly;
      for (let i2 = 1; i2 < T2.length; i2++) {
        const p2 = T2[i2 - 1], q2 = T2[i2], dx = q2.x - p2.x, dy = q2.y - p2.y, l2 = Math.hypot(dx, dy);
        if (l2 > 1e-4) {
          nx = nx * 0.8 - dy / l2 * 0.2;
          ny = ny * 0.8 + dx / l2 * 0.2;
        }
        const a2 = (now - q2.t) / life, s2 = (0.012 + 0.05 * near) * Math.sin(Math.PI * Math.min(1, Math.max(0, 1 - a2))) ** 0.7 * (1 + a2) * o2 * (1 + 0.3 * Math.sin(q2.t * 3 + k2)), X2 = (q2.x + nx * s2) * H2, Y2 = (q2.y + ny * s2) * H2;
        if (i2 === 1 || q2.t - p2.t > 0.25) g3.moveTo(X2, Y2);
        else g3.quadraticCurveTo(lx, ly, (lx + X2) / 2, (ly + Y2) / 2);
        lx = X2;
        ly = Y2;
      }
      g3.stroke();
    }
    g3.globalAlpha = 1;
  }

  // src/motion.js
  var SPAN = 1.1;
  var Motion = class {
    constructor() {
      this.P = [];
      this.speed = 0;
      this.round = 0;
      this.turn = 0;
      this.c = null;
      this.r = 0;
      this.dist = 0;
      this.down = 0;
      this.peak = 0;
      this.beat = 0;
      this.age = 0;
    }
    update(h2, t2, asp) {
      const p2 = { x: h2.c.x, y: h2.c.y, t: t2 }, q2 = this.P.at(-1), S2 = h2.size;
      this.size = S2;
      this.beat = 0;
      this.id = h2.id;
      this.age = t2 - h2.born;
      if (q2) {
        const dt2 = Math.max(t2 - q2.t, 1 / 120), d2 = Math.hypot(p2.x - q2.x, p2.y - q2.y) / S2, v2 = d2 / dt2;
        this.speed = lerp(this.speed, v2 < 0.25 ? 0 : v2, clamp(dt2 * 11));
        if (this.speed > 0.45) this.dist += d2;
        const vy = h2.v.y / S2;
        if (vy > 2.2) {
          this.peak = Math.max(this.peak, vy);
          this.down += Math.max(0, (p2.y - q2.y) / S2);
        } else if (this.peak) {
          if (vy < this.peak * 0.35) {
            if (this.down > 0.55 && this.age > 0.25) this.beat = clamp(0.35 + this.peak / 22);
            this.peak = this.down = 0;
          }
        }
      }
      this.P.push(p2);
      while (this.P[0].t < t2 - SPAN) this.P.shift();
      this.#circle(S2, t2);
      this.x = p2.x;
      this.y = p2.y;
      this.h = clamp((0.86 - p2.y) / 0.72);
      this.u = clamp(p2.x / asp);
      this.near = clamp((S2 - 0.07) / 0.2);
      this.open = openness(h2.lm, S2);
      this.rest = this.open < 0.12;
      this.dir = Math.abs(h2.v.y) > 0.15 ? -Math.sign(h2.v.y) : 0;
      this.seen = t2;
      return this;
    }
    take() {
      const d2 = this.dist;
      this.dist = 0;
      return d2;
    }
    #circle(S2, t2) {
      const P2 = this.P, n2 = P2.length;
      let round = 0;
      if (n2 > 7) {
        let mx = 0, my = 0;
        for (const p2 of P2) {
          mx += p2.x / n2;
          my += p2.y / n2;
        }
        let a2 = 0, b2 = 0, c2 = 0, d2 = 0, e2 = 0;
        for (const p2 of P2) {
          const x2 = p2.x - mx, y2 = p2.y - my, z2 = x2 * x2 + y2 * y2;
          a2 += x2 * x2;
          b2 += x2 * y2;
          c2 += y2 * y2;
          d2 += x2 * z2;
          e2 += y2 * z2;
        }
        const D2 = a2 * c2 - b2 * b2;
        if (D2 > 1e-10) {
          const cx = (d2 * c2 - e2 * b2) / D2 / 2, cy = (e2 * a2 - d2 * b2) / D2 / 2, r2 = Math.sqrt(cx * cx + cy * cy + (a2 + c2) / n2);
          let er2 = 0, sw = 0, l2 = null;
          for (const p2 of P2) {
            const x2 = p2.x - mx - cx, y2 = p2.y - my - cy, g3 = Math.atan2(y2, x2);
            er2 += (Math.hypot(x2, y2) - r2) ** 2 / n2;
            if (l2 !== null) {
              let k2 = g3 - l2;
              if (k2 > Math.PI) k2 -= 6.2832;
              if (k2 < -Math.PI) k2 += 6.2832;
              sw += k2;
            }
            l2 = g3;
          }
          if (r2 > S2 * 0.28 && r2 < S2 * 7) {
            round = clamp(1 - Math.sqrt(er2) / r2 / 0.32) * clamp((Math.abs(sw) - 1.4) / 2.6);
            if (round > 0.15) {
              const k2 = this.c && this.round > 0.1 ? 0.16 : 1, o2 = { x: mx + cx, y: my + cy };
              this.c = { x: lerp(this.c?.x ?? o2.x, o2.x, k2), y: lerp(this.c?.y ?? o2.y, o2.y, k2) };
              this.r = lerp(this.r || r2, r2, k2);
              this.turn = Math.sign(sw);
            }
          }
        }
      }
      if (this.speed < 0.4) round = 0;
      this.round = lerp(this.round, round, 0.14);
    }
  };

  // src/room.js
  var MOOD = { k: "mood", label: "曲風", opts: Object.entries(MOODS).map(([k2, m2]) => [k2, m2.name]) };
  var MODE = { k: "mode", label: "模式", opts: [["easy", "普通"], ["pro", "進階"]] };
  var BACK = { k: "back", label: "背景伴奏", bool: true };
  var TEMPO = { k: "tempo", label: "速度", range: [0.7, 1.4, 0.05], show: (v2) => Math.round(v2 * 100) + "%" };
  var Room = class {
    constructor(sound2) {
      this.s = sound2;
      this.set = { mode: "easy", mood: "moon", tempo: 1, back: true };
      this.M = /* @__PURE__ */ new Map();
      this.k = 0;
      this.next = 0;
      this.idle = 99;
      this.a = this.b = this.R = this.L = null;
      this.asp = 16 / 9;
    }
    get pro() {
      return this.set.mode === "pro";
    }
    get mood() {
      return MOODS[this.set.mood];
    }
    get chord() {
      return this.mood.chords[Math.floor(this.k / STEPS) % this.mood.chords.length];
    }
    get stepSec() {
      return 60 / this.mood.bpm / 4 / this.set.tempo;
    }
    controls() {
      return this.pro ? [MODE, MOOD] : [MODE, MOOD, TEMPO, BACK];
    }
    load() {
      this.timer ??= setInterval(() => this.tick(), 25);
      return Promise.resolve();
    }
    change() {
    }
    hands(hands2, t2, asp) {
      this.asp = asp;
      for (const id of this.M.keys()) if (!hands2.some((h2) => h2.id === id)) this.M.delete(id);
      for (const h2 of hands2) {
        if (!this.M.has(h2.id)) this.M.set(h2.id, new Motion());
        if (h2.seen) this.M.get(h2.id).update(h2, t2, asp);
      }
      const on2 = hands2.map((h2) => this.M.get(h2.id)).filter((m2) => m2.P.length && m2.age > 0.15);
      this.a = on2.find((m2) => m2.id === this.a?.id) || on2.reduce((p2, m2) => !p2 || m2.size > p2.size ? m2 : p2, null);
      this.b = on2.find((m2) => m2 !== this.a) || null;
      const s2 = [...on2].sort((p2, q2) => p2.x - q2.x);
      this.R = s2.at(-1) || null;
      this.L = s2.length > 1 ? s2[0] : null;
      this.feel?.(t2, on2);
    }
    get vol() {
      return this.L ? clamp(this.L.h * 1.1) : 0.7;
    }
    // 進階：左手高度就是音量
    tick() {
      const now = this.s.now;
      if (this.s.ctx.state !== "running") return;
      if (this.a) {
        if (this.idle > 2.5) {
          this.k = 0;
          this.fresh?.();
          this.next = now + 0.01;
        }
        this.idle = 0;
      } else this.idle += 0.025;
      if (this.idle > 2.5) return;
      if (this.next < now - 0.3) this.next = now;
      while (this.next < now + 0.05) {
        this.step(this.k, this.next);
        if (this.set.back && !this.pro) this.backing(this.k, this.next);
        this.k++;
        this.next += this.stepSec;
      }
    }
    backing(k2, t2) {
      const [root, tones] = this.chord, en2 = clamp((this.a?.speed || 0) / 6);
      if (k2 % STEPS === 0) this.pad(tones, t2, STEPS * this.stepSec);
      if (k2 % 8 === 0) this.s.playString(root - (root > 47 ? 12 : 0), k2 % 16 ? 0.3 : 0.45, { kind: "nylon", bus: "string", t: t2, cut: 700, soft: true });
      if (k2 % 2 === 0) {
        const q2 = tones[k2 / 2 % tones.length];
        this.s.playString(60 + q2 - (q2 > 7 ? 12 : 0), 0.12 + en2 * 0.18, { kind: "harp", bus: "string", t: t2, pan: k2 % 4 ? 0.35 : -0.35, gain: 0.08 + en2 * 0.13, soft: true });
      }
    }
    pad(tones, t2, len) {
      const c2 = this.s.ctx, g3 = c2.createGain(), f2 = c2.createBiquadFilter();
      f2.type = "lowpass";
      f2.frequency.value = 900;
      g3.connect(f2).connect(this.s.bus.pad);
      g3.gain.setValueAtTime(0, t2);
      g3.gain.linearRampToValueAtTime(0.09, t2 + len * 0.3);
      g3.gain.setTargetAtTime(0, t2 + len * 0.85, 0.35);
      let last;
      for (const q2 of tones) for (const d2 of [-7, 7]) {
        const o2 = c2.createOscillator();
        o2.type = "triangle";
        o2.frequency.value = midiHz(48 + q2 + (q2 < 5 ? 12 : 0));
        o2.detune.value = d2;
        o2.connect(g3);
        o2.start(t2);
        o2.stop(t2 + len + 2);
        last = o2;
      }
      last.onended = () => f2.disconnect();
    }
    stop() {
      clearInterval(this.timer);
      this.timer = null;
      this.a = this.b = this.R = this.L = null;
      this.idle = 99;
      this.M.clear();
    }
  };
  var palms = (v2) => v2.toFixed(1) + " 掌／秒";
  var pct = (v2) => Math.round(v2 * 100) + "%";
  var Voice = class {
    constructor(sound2, type) {
      const c2 = sound2.ctx;
      this.c = c2;
      this.o = [];
      this.g = c2.createGain();
      this.g.gain.value = 0;
      this.f = c2.createBiquadFilter();
      this.f.type = "lowpass";
      this.f.Q.value = 0.6;
      this.f.frequency.value = 1500;
      this.p = c2.createStereoPanner();
      this.mix = c2.createGain();
      this.vib = c2.createOscillator();
      this.vg = c2.createGain();
      this.vib.frequency.value = 5.3;
      this.vg.gain.value = 0;
      this.vib.connect(this.vg);
      this.vib.start();
      const set = { lead: [["sine", 0, 0.55], ["triangle", 4, 0.3], ["sawtooth", -5, 0.12]], harm: [["sine", 0, 0.6], ["triangle", -6, 0.3]], wind: [["sine", 0, 0.5], ["sine", 1200, 0.22], ["sine", 1902, 0.1], ["triangle", 7, 0.2]] }[type];
      for (const [t2, d2, a2] of set) {
        const o2 = c2.createOscillator(), g3 = c2.createGain();
        o2.type = t2;
        o2.detune.value = d2;
        g3.gain.value = a2;
        this.vg.connect(o2.detune);
        o2.connect(g3).connect(this.mix);
        o2.start();
        this.o.push(o2);
      }
      this.mix.connect(this.f);
      for (const [hz, a2] of type === "lead" ? [[650, 0.5], [1150, 0.35], [2700, 0.22]] : []) {
        const b2 = c2.createBiquadFilter(), g3 = c2.createGain();
        b2.type = "bandpass";
        b2.frequency.value = hz;
        b2.Q.value = 5;
        g3.gain.value = a2;
        this.mix.connect(b2).connect(g3).connect(this.g);
      }
      this.f.connect(this.g).connect(this.p).connect(sound2.bus.lead);
    }
    pitch(m2, t2, tau) {
      for (const o2 of this.o) tau ? o2.frequency.setTargetAtTime(midiHz(m2), t2, tau) : o2.frequency.setValueAtTime(midiHz(m2), t2);
      this.m = m2;
    }
    vibrato(c2, t2, tau = 0.12) {
      this.vg.gain.setTargetAtTime(c2, t2, tau);
    }
    shape(gain, bright, pan, up = 0.06, off = 0.16) {
      const t2 = this.c.currentTime;
      this.g.gain.setTargetAtTime(gain, t2, gain ? up : off);
      this.f.frequency.setTargetAtTime(500 + bright * 4200, t2, 0.08);
      this.p.pan.setTargetAtTime(pan, t2, 0.1);
    }
    end() {
      this.shape(0, 0, 0);
      setTimeout(() => {
        for (const o2 of [...this.o, this.vib]) o2.stop();
        this.p.disconnect();
      }, 1200);
    }
  };

  // src/water.js
  var LO = 57;
  var HI = 91;
  var Water = class extends Room {
    constructor(s2) {
      super(s2);
      this.drops = [];
      this.st = {};
      this.struck = null;
    }
    load() {
      super.load();
      return this.s.loadPiano();
    }
    help() {
      return this.pro ? ["右手左右移動選音，畫面上的直線就是每個音的位置。", "右手往下一沉、停住，就敲出那個音；沉得越快越大聲。", "左手越高，整體越大聲；左手放到底就是弱音。"] : ["手像在水面下撥動：每滑過大約一個手掌的距離，就濺起一個音。停下來就安靜。", "手越高音越高；兩隻手一起時，左邊的手負責低音。", "往下一沉再停住，會敲出整個和弦。握拳是休息。"];
    }
    drop(m2, vel, mo2, big) {
      this.s.playPiano(m2, clamp(vel, 0.12, 1), { pan: (mo2.u - 0.5) * 0.7 });
      this.drops.push({ x: mo2.x, y: mo2.y, m: m2, vel, big, t: performance.now() / 1e3 });
      this.last = m2;
      if (this.drops.length > 60) this.drops.shift();
    }
    fresh() {
      this.st = {};
    }
    step() {
    }
    feel(t2, on2) {
      if (this.s.ctx && this.s.ctx.state !== "running") return;
      const now = performance.now() / 1e3;
      if (this.pro) {
        const r2 = this.R;
        if (r2?.beat && !r2.rest) {
          const k2 = this.keyAt(r2.u);
          this.struck = { m: k2, t: now };
          this.drop(k2, r2.beat * (0.25 + this.vol * 0.9), r2, true);
        }
        return;
      }
      for (const m2 of on2) {
        const st2 = this.st[m2.id] ??= { m: null, t: 0, n: 0 }, low = this.L === m2 && on2.length > 1, lo2 = low ? 40 : LO, hi2 = low ? 64 : HI, [root, tones] = this.chord;
        if (m2.rest) {
          m2.take();
          continue;
        }
        if (m2.beat && t2 - (st2.b || 0) > 0.3) {
          st2.b = t2;
          const top = nearest(lo2 + m2.h * (hi2 - lo2), tones, void 0, lo2, hi2);
          [root - (root > 47 ? 12 : 0), nearest(top - 9, tones, void 0, 40, hi2), nearest(top - 4, tones, (x2) => x2 !== top, 40, hi2), top].forEach((n3, i2) => n3 && this.s.playPiano(n3, m2.beat * (i2 === 3 ? 0.95 : 0.6), { t: this.s.now + i2 * 0.014 }));
          this.drops.push({ x: m2.x, y: m2.y, m: top, vel: m2.beat, big: true, t: now });
          st2.m = top;
          st2.t = t2;
          m2.take();
          continue;
        }
        const need = (low ? 1.7 : 1.05) + m2.speed * 0.05, gap = this.stepSec * (low ? 2 : m2.speed > 5 ? 0.96 : 1.9 - Math.min(0.9, m2.speed * 0.18));
        if (m2.dist < need || t2 - st2.t < gap) continue;
        m2.take();
        const want = lo2 + m2.h * (hi2 - lo2), strong = st2.n % 2 === 0 || st2.m === null, set = strong || m2.speed > 5 ? tones : this.mood.scale;
        let n2 = nearest(want, set, void 0, lo2, hi2);
        if (st2.m !== null) {
          if (Math.abs(n2 - st2.m) > 12) n2 = nearest(st2.m + Math.sign(n2 - st2.m) * 9, tones, void 0, lo2, hi2);
          if (n2 === st2.m) {
            const d2 = m2.dir || (st2.f = -(st2.f || 1));
            n2 = nearest(st2.m + d2 * 3, set, (x2) => x2 !== st2.m && (x2 - st2.m) * d2 > 0, lo2, hi2) ?? nearest(st2.m, tones, (x2) => x2 !== st2.m, lo2, hi2);
          }
        }
        this.drop(n2, 0.22 + m2.speed / 16 + m2.near * 0.2, m2);
        if (m2.round > 0.5 && !low) {
          const q2 = nearest(n2 - 4, tones, (x2) => n2 - x2 >= 3, 48, hi2);
          if (q2) this.s.playPiano(q2, 0.16 + m2.speed / 30, { t: this.s.now + this.stepSec * 0.5, soft: true });
        }
        st2.m = n2;
        st2.t = t2;
        st2.n++;
      }
    }
    get keys() {
      const a2 = [];
      for (let m2 = 60; m2 <= 84; m2++) if (this.mood.scale.includes(m2 % 12)) a2.push(m2);
      return a2;
    }
    keyAt(u2) {
      const K2 = this.keys;
      return K2[clamp(Math.floor((u2 - 0.2) / 0.76 * K2.length), 0, K2.length - 1)];
    }
    read() {
      const m2 = this.a, r2 = this.R;
      if (this.pro) return [["左右", r2 ? noteName(this.keyAt(r2.u)) : "", "右手的左右位置決定音高", r2?.u], ["下沉", r2 ? palms(Math.max(0, r2.peak)) : "", "往下揮再停住才會響，越快越大聲", r2 ? r2.peak / 14 : 0], ["音量", pct(this.vol), "左手越高越大聲；沒有左手時固定七成", this.vol]];
      return [["速度", m2 ? palms(m2.speed) : "", "手每移動約一個手掌就一個音，越快越密、越大聲", m2 ? m2.speed / 9 : 0], ["高度", this.last && m2 ? noteName(this.last) : "", "以手掌中心為準，越高音越高", m2?.h], ["圓度", m2 ? pct(m2.round) : "", "看最近一秒畫得多圓，越圓越多回聲", m2?.round], ["和弦", this.mood.chords.length ? "第 " + (Math.floor(this.k / 16) % this.mood.chords.length + 1) + " 個" : "", "每小節自動換，所有音都落在裡面", this.k % 16 / 16]];
    }
    draw(g3, W2, H2, hands2, now) {
      this.drops = this.drops.filter((d2) => now - d2.t < 2.4);
      if (this.pro) {
        const K2 = this.keys, cur = this.R && this.keyAt(this.R.u);
        K2.forEach((m2, i2) => {
          const x2 = W2 * (0.2 + 0.76 * (i2 + 0.5) / K2.length), on2 = m2 === cur, hit = this.struck?.m === m2 && now - this.struck.t < 0.5, v2 = hit ? 1 - (now - this.struck.t) / 0.5 : 0;
          g3.globalAlpha = on2 ? 0.95 : 0.28;
          ink(g3, on2 ? 2 : 1, C2.cream, () => {
            g3.moveTo(x2, H2 * 0.12);
            g3.quadraticCurveTo(x2 + Math.sin(now * 60) * v2 * W2 * 8e-3, H2 * 0.5, x2, H2 * 0.92);
          }, 0.3);
          g3.globalAlpha = on2 ? 1 : 0.75;
          label(g3, noteName(m2), x2, H2 * 0.07, H2 * (on2 ? 0.05 : 0.03));
          g3.globalAlpha = 1;
        });
      } else for (let i2 = 0; i2 < 15; i2++) {
        const y0 = H2 * (0.16 + i2 * 0.05);
        g3.globalAlpha = 0.16 + i2 * 0.012;
        ink(g3, 1, C2.cream, () => {
          for (let k2 = 0; k2 <= 130; k2++) {
            const x2 = W2 * k2 / 130;
            let y2 = y0;
            for (const d2 of this.drops) {
              const a2 = now - d2.t, q2 = Math.hypot(x2 / H2 - d2.x, (y0 / H2 - d2.y) * 1.6), w2 = a2 * 0.55;
              y2 += Math.exp(-(((q2 - w2) / 0.07) ** 2)) * Math.sin((q2 - w2) * 70) * H2 * 0.03 * d2.vel * Math.exp(-a2 * 1.5);
            }
            k2 ? g3.lineTo(x2, y2) : g3.moveTo(x2, y2);
          }
        }, 0.2);
        g3.globalAlpha = 1;
      }
      for (const d2 of this.drops) {
        const a2 = (now - d2.t) / (d2.big ? 1.9 : 1.3);
        if (a2 < 1) rings(g3, d2.x * H2, d2.y * H2, H2 * (0.015 + a2 * (d2.big ? 0.3 : 0.13) * (0.5 + d2.vel)), d2.big ? 7 : 4, C2.cream, (1 - a2) ** 1.5 * 0.9, 0.42);
        if (now - d2.t < 0.22) {
          g3.fillStyle = C2.now;
          g3.beginPath();
          g3.arc(d2.x * H2, d2.y * H2, H2 * 8e-3, 0, 7);
          g3.fill();
        }
      }
      for (const h2 of hands2) hand(g3, h2, H2, this.M.get(h2.id), now, !this.pro);
    }
  };

  // src/harp.js
  var N2 = 17;
  var CH = [["C", 48, [0, 4, 7]], ["Dm", 50, [2, 5, 9]], ["Em", 52, [4, 7, 11]], ["F", 41, [5, 9, 0]], ["G", 43, [7, 11, 2]], ["Am", 45, [9, 0, 4]]];
  var SEV = { C: 11, Dm: 0, Em: 2, F: 4, G: 5, Am: 7 };
  var Harp = class extends Room {
    constructor(s2) {
      super(s2);
      this.amp = new Float32Array(N2);
      this.hit = {};
      this.zone = 0;
      this.at = -9;
    }
    load() {
      super.load();
      this.v ??= new Voice(this.s, "wind");
      for (let m2 = 41; m2 < 92; m2++) this.s.string(m2, "harp");
      return Promise.resolve();
    }
    help() {
      return this.pro ? ["左手的高度選和弦，畫面左邊就是六個和弦的位置。左手張開會加上七度音。", "右手掃過哪一條弦，那條就響，掃得越快越大聲。", "右手越高聲音越亮，越低越暗。握拳把弦悶住。"] : ["左右揮過去，掃到的弦就會響。手停著不會出聲。", "慢慢經過是風聲，快快掃過是撥弦。", "和弦自己會走，弦也跟著換音，所以怎麼掃都合。握拳把弦悶住。"];
    }
    fresh() {
    }
    step() {
    }
    get now() {
      if (!this.pro) return [null, ...this.chord];
      const c2 = CH[this.zone];
      return this.L && this.L.open > 0.75 ? [c2[0] + "7", c2[1], [...c2[2], SEV[c2[0]]]] : c2;
    }
    get strings() {
      const [, root, tones] = this.now, key = root + ":" + tones;
      if (key !== this.key) {
        this.key = key;
        const a2 = [];
        for (let m2 = root - (root > 47 ? 12 : 0); a2.length < N2; m2++) if (tones.includes(m2 % 12)) a2.push(m2);
        this.st = a2;
      }
      return this.st;
    }
    X(i2) {
      return 0.24 * this.pro + (0.05 + 0.9 * (i2 + 0.5) / N2) * (1 - 0.22 * this.pro);
    }
    // 弦在畫面上的位置（0 到 1）
    feel(t2, on2) {
      if (this.pro && this.L) {
        const p2 = this.L.h * CH.length, z2 = this.zone;
        if (p2 < z2 - 0.15 || p2 > z2 + 1.15) this.zone = clamp(Math.floor(p2), 0, CH.length - 1);
      }
      const S2 = this.strings;
      let wind = 0, wm = null;
      for (const m2 of this.pro ? [this.R].filter(Boolean) : on2) {
        const u2 = m2.u, w2 = this.hit[m2.id];
        this.hit[m2.id] = { u: u2, t: t2 };
        if (m2.rest) {
          if (!m2.was) this.amp.fill(0);
          m2.was = true;
          continue;
        }
        m2.was = false;
        if (!w2 || t2 - w2.t > 0.25) continue;
        const near = S2.reduce((b2, _2, i2) => Math.abs(this.X(i2) - u2) < Math.abs(this.X(b2) - u2) ? i2 : b2, 0);
        if (m2.speed > 0.35) {
          const q2 = clamp(1 - Math.abs(m2.speed - 1.5) / 1.6);
          if (q2 > wind) {
            wind = q2;
            wm = [S2[clamp(near, 3, N2 - 3)], m2];
          }
        }
        if (m2.speed < 1.1) continue;
        const hit = S2.map((_2, i2) => i2).filter((i2) => w2.u < this.X(i2) !== u2 < this.X(i2));
        if (u2 < w2.u) hit.reverse();
        const dt2 = Math.min(t2 - w2.t, 0.06), vel = clamp(0.16 + m2.speed / 15);
        hit.forEach((i2, k2) => {
          if (t2 - (this.lastHit?.[i2] || 0) < 0.09) return;
          (this.lastHit ??= [])[i2] = t2;
          this.pluck(i2, this.pro ? vel * (0.5 + m2.near * 0.6) : vel, k2 * dt2 / hit.length, m2);
        });
      }
      if (this.v && this.s.ctx?.state === "running") {
        if (wm) {
          if (this.v.m !== wm[0]) this.v.pitch(wm[0], this.s.now, this.v.m ? 0.09 : 0);
          this.v.vibrato(6, this.s.now);
        }
        this.v.shape(wm ? wind * 0.3 : 0, wm ? wm[1].h * 0.6 : 0, wm ? (wm[1].u - 0.5) * 0.8 : 0, 0.22, 0.5);
      }
      this.wind = wind;
    }
    pluck(i2, vel, d2, m2) {
      const n2 = this.strings[i2];
      this.s.playString(n2, vel, { kind: "harp", bus: "string", t: this.s.now + d2, pan: (this.X(i2) - 0.5) * 1.1, gain: 0.1 + vel * 0.5, cut: 900 + vel * 3500 + m2.h * 5500 });
      this.amp[i2] = Math.max(this.amp[i2], vel);
      this.last = { i: i2, n: n2, t: performance.now() / 1e3, y: m2.y };
    }
    read() {
      const m2 = this.pro ? this.R : this.a, sp = ["速度", m2 ? palms(m2.speed) : "", this.pro ? "右手掃過弦的快慢就是大小聲" : "慢於 1 是風聲，再快就是撥弦，越快越大聲", m2 ? m2.speed / 9 : 0], hi2 = ["高度", m2 ? pct(m2.h) : "", "以手掌中心為準，越高聲音越亮", m2?.h], pos2 = ["左右", this.last ? noteName(this.last.n) : "", "每條弦一個音，左低右高", m2?.u];
      return this.pro ? [["和弦", this.now[0], "左手高度選和弦，張開手加七度", this.L?.h ?? 0], pos2, sp, hi2] : [pos2, sp, hi2, ["和弦", "第 " + (Math.floor(this.k / 16) % this.mood.chords.length + 1) + " 個", "每小節自動換，十七條弦一起重調", this.k % 16 / 16]];
    }
    draw(g3, W2, H2, hands2, now) {
      const S2 = this.strings, M2 = [...this.M.values()].filter((m2) => m2.P.length);
      for (let i2 = 0; i2 < N2; i2++) {
        const x2 = this.X(i2) * W2, y0 = H2 * (0.05 + 0.1 * Math.sin(i2 / N2 * 3.1)), y1 = H2 * (0.97 - 0.3 * (i2 / N2) ** 1.4), v2 = this.amp[i2] *= 0.955;
        let push = 0;
        for (const m2 of M2) {
          const d2 = this.X(i2) - m2.u;
          push += Math.sign(d2 || 1) * Math.exp(-((d2 / 0.05) ** 2)) * (m2.speed < 0.5 ? 0 : Math.min(1, m2.speed / 3)) * W2 * 6e-3;
        }
        const sway = push;
        if (v2 > 0.02) threads(g3, 7, C2.cream, (u2) => [x2 + sway * Math.sin(Math.PI * u2), y0 + (y1 - y0) * u2, 1, 0, Math.sin(Math.PI * u2) * W2 * 0.012 * v2 * (0.7 + 0.3 * Math.cos(now * (46 + i2 * 3)))], 20, 1.1, 0.95);
        else {
          g3.globalAlpha = S2[i2] % 12 === this.now[1] % 12 ? 0.9 : 0.55;
          ink(g3, 1 + (N2 - i2) * 0.07, C2.cream, () => {
            g3.moveTo(x2, y0);
            g3.quadraticCurveTo(x2 + sway * 2, (y0 + y1) / 2, x2, y1);
          }, 0.3);
          g3.globalAlpha = 1;
        }
      }
      if (this.last && now - this.last.t < 0.22) {
        g3.fillStyle = C2.now;
        g3.beginPath();
        g3.arc(this.X(this.last.i) * W2, this.last.y * H2, H2 * 9e-3, 0, 7);
        g3.fill();
      }
      if (this.pro) CH.forEach((c2, i2) => {
        const y2 = H2 * (0.86 - 0.72 * (i2 + 0.5) / CH.length), on2 = i2 === this.zone;
        g3.globalAlpha = on2 ? 1 : 0.6;
        label(g3, on2 ? this.now[0] : c2[0], W2 * 0.1, y2, H2 * (on2 ? 0.085 : 0.045));
        g3.globalAlpha = on2 ? 0.9 : 0.3;
        ink(g3, on2 ? 2 : 1, C2.cream, () => {
          g3.moveTo(W2 * 0.17, y2);
          g3.lineTo(W2 * 0.225, y2);
        }, 0.3);
        g3.globalAlpha = 1;
      });
      for (const h2 of hands2) hand(g3, h2, H2, this.M.get(h2.id), now);
    }
    stop() {
      super.stop();
      this.v?.end();
      this.v = null;
      this.hit = {};
    }
  };

  // src/theremin.js
  var P0 = 48;
  var P1 = 84;
  var U0 = 0.3;
  var U1 = 0.93;
  var Theremin = class extends Room {
    constructor(s2) {
      super(s2);
      this.set.snap = 0.35;
      this.mel = new Melody("moon");
      this.notes = [];
      this.trail = [];
    }
    controls() {
      return this.pro ? [MODE, super.controls()[1], { k: "snap", label: "音準輔助", range: [0, 1, 0.05], show: pct }] : super.controls();
    }
    help() {
      return this.pro ? ["右手靠近右邊的天線，音就變高；離開就變低。中間是連續的，沒有格子。", "左手抬高變大聲，放到底就沒有聲音。", "手輕輕抖就是顫音。「音準輔助」會把音往最近的音階拉一點，調到 0% 就完全靠自己。"] : ["手放進畫面就開始唱：越高音越高，揮得越快音越密，慢慢移就是長音。", "畫圓會變成連綿的歌聲和顫音，直來直往會變成一顆一顆的音。", "靠近鏡頭更大聲、更亮。加上第二隻手會唱和聲。握拳是休息。"];
    }
    load() {
      this.v ??= [new Voice(this.s, "lead"), new Voice(this.s, "harm")];
      return super.load();
    }
    change(k2) {
      if (!k2 || k2 === "mood") this.mel.mood = MOODS[this.set.mood];
      if (k2 === "mode") this.v?.forEach((v2) => v2.shape(0, 0, 0));
    }
    fresh() {
      this.mel.reset();
    }
    get free() {
      const m2 = P0 + clamp((this.R.u - U0) / (U1 - U0)) * (P1 - P0), q2 = nearest(m2, this.mood.scale, void 0, P0, P1);
      return lerp(m2, q2, this.set.snap * 0.92);
    }
    feel(t2) {
      const r2 = this.R;
      if (this.a) {
        const c2 = this.pro ? r2 : this.a, e2 = this.trail.at(-1);
        if (c2 && (!e2 || Math.hypot(c2.x - e2.x, c2.y - e2.y) > 6e-3)) this.trail.push({ x: c2.x, y: c2.y, t: t2, w: this.a.near });
        if (this.trail.length > 200) this.trail.shift();
      }
      if (!this.v || this.s.ctx.state !== "running") return;
      if (!this.pro) return this.shape();
      const on2 = r2 && !r2.rest, m2 = on2 ? this.free : null;
      if (on2) {
        this.v[0].pitch(m2, this.s.now, this.v[0].live ? 0.022 : 0);
        this.v[0].vibrato(0, this.s.now);
        const n2 = Math.round(m2);
        if (n2 !== this.near || t2 - (this.nt || 0) > 0.5) {
          this.near = n2;
          this.nt = t2;
          this.s.heard(n2, 0.5 * this.vol, false);
        }
      }
      this.v[0].live = on2;
      this.v[0].shape(on2 ? this.vol ** 1.5 * 0.5 : 0, on2 ? 0.25 + r2.open * 0.5 : 0, 0, 0.04, 0.09);
      this.v[1].shape(0, 0, 0);
    }
    shape() {
      [this.a, this.b].forEach((c2, i2) => {
        const on2 = c2 && !c2.rest && (i2 ? this.mel.harm : this.mel.lead) !== null;
        this.v[i2].shape(on2 ? (i2 ? 0.2 : 0.3) * (0.35 + 0.5 * c2.near + 0.25 * clamp(c2.speed / 6)) * (0.6 + 0.4 * c2.open) * (i2 ? 1 : 0.55 + 0.6 * c2.round + 0.3 * clamp(1 - c2.speed)) : 0, on2 ? clamp(c2.near * 0.7 + c2.speed / 14) : 0, on2 ? (c2.u - 0.5) * 0.9 : 0);
        if (on2) this.v[i2].vibrato(4 + 24 * c2.round, this.s.now, 0.2);
      });
    }
    step(k2, t2) {
      if (this.pro) return;
      const w2 = performance.now() / 1e3, e2 = this.mel.step(this.a, this.b);
      this.k = e2.k;
      for (const [i2, n2] of [[0, e2.lead], [1, e2.harm]]) if (n2) {
        const c2 = i2 ? this.b : this.a, dry = n2.pluck * (1 - 0.75 * c2.round);
        this.v[i2].pitch(n2.m, t2, n2.first ? 0 : 0.02 + 0.05 * c2.round);
        this.shape();
        if (dry < 0.12) this.s.heard(n2.m, 0.5, false, t2);
        if (dry >= 0.12) {
          this.s.playBell(n2.m, 0.1 + dry * 0.4, { t: t2, pan: (c2.u - 0.5) * 0.8 });
          this.s.playString(n2.m, dry * 0.5, { kind: "harp", bus: "string", t: t2, gain: 0.05 + dry * 0.22, soft: true });
        }
        this.notes.push({ m: n2.m, t: w2, x: c2.x, i: i2, p: dry });
      }
    }
    read() {
      const m2 = this.a, r2 = this.R;
      if (this.pro) return [["音高", r2 ? noteName(Math.round(this.free)) + (Math.abs(this.free - Math.round(this.free)) > 0.12 ? this.free > Math.round(this.free) ? " 偏高" : " 偏低" : "") : "", "右手離右邊天線越近越高，連續不分格", r2?.u], ["音量", pct(this.vol), "左手越高越大聲；沒有左手時固定七成", this.vol], ["音色", r2 ? pct(r2.open) : "", "右手越張開越亮，握拳停住", r2?.open]];
      const n2 = m2 ? m2.speed > 3.2 ? "十六分音符" : m2.speed > 0.7 ? "八分音符" : "長音" : "";
      return [["高度", this.mel.lead && m2 ? noteName(this.mel.lead) : "", "以手掌中心為準，越高音越高", m2?.h], ["速度", m2 ? palms(m2.speed) : "", n2 ? "現在是" + n2 + "：慢於 0.7 長音，快於 3.2 最密" : "慢於 0.7 是長音，快於 3.2 最密", m2 ? m2.speed / 9 : 0], ["圓度", m2 ? pct(m2.round) : "", "以最近一秒畫的圈心為中心，越圓越連綿、顫音越深", m2?.round], ["遠近", m2 ? pct(m2.near) : "", "看手掌在畫面裡多大，越近越大聲、越亮", m2?.near]];
    }
    draw(g3, W2, H2, hands2, now) {
      this.trail = this.trail.filter((p2) => now - p2.t < 2);
      if (this.pro) return this.field(g3, W2, H2, hands2, now);
      const yOf = (m2) => (0.86 - (m2 - LOW) / (HIGH - LOW) * 0.72) * H2, tones = this.mel.chord[1];
      for (let m2 = LOW; m2 <= HIGH; m2++) {
        const q2 = m2 % 12;
        if (!this.mood.scale.includes(q2) && !tones.includes(q2)) continue;
        const c2 = tones.includes(q2), on2 = m2 === this.mel.lead && this.a && !this.a.rest || m2 === this.mel.harm && this.b && !this.b.rest, y2 = yOf(m2);
        g3.globalAlpha = on2 ? 0.95 : c2 ? 0.34 : 0.13;
        ink(g3, on2 ? 1.8 : 1, C2.cream, () => {
          g3.moveTo(0, y2);
          g3.lineTo(W2, y2);
        }, 0.3);
        g3.globalAlpha = 1;
        if (on2) label(g3, noteName(m2), W2 * 0.035 + 14, y2 - H2 * 0.035, H2 * 0.05);
      }
      silk(g3, this.trail, H2, now, 2, this.a?.near || 0);
      this.notes = this.notes.filter((n2) => now - n2.t < 2.6);
      for (const v2 of [0, 1]) {
        const N3 = this.notes.filter((n2) => n2.i === v2), X2 = (n2) => n2.x * H2 - (now - n2.t) * W2 * 0.16;
        if (N3.length > 1) {
          g3.globalAlpha = 0.6;
          ink(g3, 1.1, v2 ? C2.sky : C2.cream, () => N3.forEach((n2, i2) => {
            if (!i2) return g3.moveTo(X2(n2), yOf(n2.m));
            const p2 = N3[i2 - 1], mx = (X2(p2) + X2(n2)) / 2;
            g3.bezierCurveTo(mx, yOf(p2.m), mx, yOf(n2.m), X2(n2), yOf(n2.m));
          }), 0.3);
        }
        for (const n2 of N3) {
          const a2 = (now - n2.t) / 2.6, r2 = H2 * (6e-3 + 0.012 * n2.p);
          g3.globalAlpha = (1 - a2) * 0.95;
          ink(g3, 1.4, v2 ? C2.sky : C2.cream, () => g3.arc(X2(n2), yOf(n2.m), r2, 0, 7), 0.3);
          if (now - n2.t < 0.25) {
            g3.fillStyle = C2.now;
            g3.beginPath();
            g3.arc(X2(n2), yOf(n2.m), r2 * 0.6, 0, 7);
            g3.fill();
          }
        }
        g3.globalAlpha = 1;
      }
      for (const h2 of hands2) hand(g3, h2, H2, this.M.get(h2.id), now, true);
    }
    field(g3, W2, H2, hands2, now) {
      const ax = W2 * 0.955, r2 = this.R, cur = r2 && !r2.rest ? this.free : null, xOf = (m2) => W2 * (U0 + (m2 - P0) / (P1 - P0) * (U1 - U0));
      for (let m2 = P0; m2 <= P1; m2++) {
        const q2 = m2 % 12, s2 = this.mood.scale.includes(q2);
        if (!s2) continue;
        const d2 = ax - xOf(m2), on2 = cur !== null && Math.abs(cur - m2) < 0.5;
        g3.globalAlpha = on2 ? 0.95 : q2 ? 0.22 : 0.5;
        ink(g3, on2 ? 2 : 1, C2.cream, () => g3.ellipse(ax, H2 * 0.5, d2, H2 * 0.62, 0, Math.PI * 0.68, Math.PI * 1.32), 0.3);
        if (!q2 || on2) {
          g3.globalAlpha = on2 ? 1 : 0.8;
          label(g3, noteName(m2), xOf(m2), H2 * 0.94, H2 * (on2 ? 0.05 : 0.032));
        }
      }
      g3.globalAlpha = 1;
      ink(g3, 4, C2.cream, () => {
        g3.moveTo(ax, H2 * 0.06);
        g3.lineTo(ax, H2 * 0.9);
      }, 0.5);
      const v2 = this.vol, lx = W2 * 0.07;
      for (let i2 = 0; i2 < 24; i2++) {
        g3.globalAlpha = i2 / 24 < v2 ? 0.95 : 0.25;
        const y2 = H2 * (0.86 - 0.72 * i2 / 23);
        ink(g3, i2 / 24 < v2 ? 2 : 1, C2.cream, () => {
          g3.moveTo(lx, y2);
          g3.lineTo(lx + W2 * (0.012 + 0.03 * i2 / 24), y2);
        }, 0.3);
      }
      g3.globalAlpha = 1;
      silk(g3, this.trail, H2, now, 1.4, v2);
      for (const h2 of hands2) hand(g3, h2, H2, this.M.get(h2.id), now);
      if (cur !== null) {
        g3.fillStyle = C2.now;
        g3.beginPath();
        g3.arc(r2.x * H2, r2.y * H2, H2 * 8e-3, 0, 7);
        g3.fill();
      }
    }
    stop() {
      super.stop();
      this.v?.forEach((v2) => v2.end());
      this.v = null;
    }
  };

  // src/playground.js
  var SC = { all: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], major: [0, 2, 4, 5, 7, 9, 11], penta: [0, 2, 4, 7, 9], minor: [0, 3, 5, 7, 10] };
  var MIN = 0.1;
  var MAX = 14;
  var GRAB = 0.1;
  var pc3 = (v2) => Math.round(v2 * 100) + "%";
  var tone = (m2) => [C2.cream, C2.ice, C2.sky][m2 % 3];
  var Playground = class {
    constructor(sound2) {
      this.s = sound2;
      this.set = { scale: "penta", tone: "steel" };
      this.strings = [];
      this.n = 0;
      this.h = /* @__PURE__ */ new Map();
      this.draft = null;
      this.log = [];
      this.sparks = [];
      this.wait = {};
    }
    controls = () => [
      { k: "scale", label: "弦的音", opts: [["penta", "五聲音階（最好聽）"], ["major", "C 大調"], ["minor", "C 小調五聲"], ["all", "全部半音"]] },
      { k: "tone", label: "音色", opts: [["steel", "鋼弦"], ["harp", "豎琴"], ["bell", "鐘"]] },
      { act: "undo", label: "移除上一條" },
      { act: "clear", label: "全部清除" }
    ];
    help = () => ["兩隻手都捏住拇指和食指，往兩邊拉，會拉出一條弦。越長音越低。", "先放開一隻手，另一隻手還捏著：這時可以一邊拉、一邊用空著的手撥，音會跟著滑。", "兩手都捏著的時候，用中指往拇指勾一下也會響。", "全部鬆開，弦就留在空中。捏住任何一端，可以再拉再彈。"];
    load() {
      return Promise.resolve();
    }
    change() {
      for (const s2 of this.strings) this.tune(s2);
    }
    action(a2) {
      if (a2 === "undo") this.strings.pop();
      else {
        this.strings = [];
      }
      this.say(a2 === "undo" ? "移除上一條" : "全部清除", `剩 ${this.strings.length} 條`);
    }
    say(a2, b2, c2 = "#cfd3da") {
      this.log.push({ a: a2, b: b2, c: c2 });
      if (this.log.length > 9) this.log.shift();
    }
    tune(s2) {
      const want = 60 - 12 * Math.log2(Math.max(dist(s2.a, s2.b), 0.05) / 0.8), sc2 = SC[this.set.scale];
      let best = 60, d2 = 99;
      for (let m2 = 43; m2 <= 96; m2++) if (sc2.includes(m2 % 12) && Math.abs(m2 - want) < d2) {
        d2 = Math.abs(m2 - want);
        best = m2;
      }
      s2.m = best;
    }
    make(a2, b2) {
      const s2 = { id: ++this.n, a: { ...a2 }, b: { ...b2 }, amp: 0, t: 0, at: 0.5, dir: 1, born: 0 };
      this.tune(s2);
      return s2;
    }
    pluck(s2, u2, speed, dir) {
      const vel = clamp(0.2 + speed / 7, 0.2, 1), pan = clamp((lerp(s2.a.x, s2.b.x, u2) / (this.asp || 1.78) - 0.5) * 1.4, -1, 1);
      this.set.tone === "bell" ? this.s.playBell(s2.m, vel, { pan }) : (s2.v?.stop(0.015), s2.v = this.s.playString(s2.m, vel, { kind: this.set.tone, bus: this.set.tone === "steel" ? "body" : "string", pan }));
      const t2 = performance.now() / 1e3;
      Object.assign(s2, { m0: s2.m, amp: vel, t: t2, at: clamp(u2, 0.12, 0.88), dir });
      const x2 = lerp(s2.a.x, s2.b.x, u2), y2 = lerp(s2.a.y, s2.b.y, u2);
      for (let i2 = 0; i2 < 6 + vel * 12; i2++) {
        const a2 = Math.random() * 6.28, v2 = Math.random() * 0.5 * vel;
        this.sparks.push({ x: x2, y: y2, vx: Math.cos(a2) * v2, vy: Math.sin(a2) * v2 - 0.1, t: t2, life: 0.4 + Math.random() * 0.6 });
      }
      this.say(`撥弦 ${speed.toFixed(1)}`, `彈出 ${noteName(s2.m)}`, "");
    }
    hands(hands2, t2, asp) {
      this.asp = asp;
      for (const [id, st2] of this.h) if (!hands2.some((h2) => h2.id === id)) {
        this.letGo(id, st2);
        this.h.delete(id);
        this.say("手離開畫面", "放開", "#ff9d9d");
      }
      for (const h2 of hands2) {
        let st2 = this.h.get(h2.id);
        if (!st2) {
          this.h.set(h2.id, st2 = { pinch: false, hold: null, cool: /* @__PURE__ */ new Map(), free: 0 });
          this.say("看到一隻手", "21 個點", "#a8f58a");
        }
        if (!h2.seen) continue;
        const gap = pinchGap(h2);
        st2.p = mid(h2.lm[4], h2.lm[8]);
        st2.open = gap > 0.46 ? (st2.open || 0) + 1 : 0;
        if (!st2.pinch && gap < 0.3) {
          st2.pinch = true;
          st2.since = t2;
          this.say(`手指碰到 ${gap.toFixed(2)}`, "捏住", "#8fe3ff");
          this.grab(st2);
        } else if (st2.pinch && (gap > 0.62 || st2.open >= 2)) {
          st2.pinch = false;
          this.letGo(h2.id, st2);
          st2.free = t2;
        }
        if (st2.hold) {
          const { s: s2, end } = st2.hold;
          s2[end] = { ...st2.p };
          this.tune(s2);
          this.bend(s2);
          if (dist(s2.a, s2.b) < MIN * 0.7 && s2 !== this.draft) {
            this.strings = this.strings.filter((k2) => k2 !== s2);
            for (const k2 of this.h.values()) if (k2.hold?.s === s2) k2.hold = null;
            this.say("兩端碰在一起", "弦消失", "#ff9d9d");
          }
        }
      }
      const free = hands2.filter((h2) => {
        const s2 = this.h.get(h2.id);
        return s2.pinch && !s2.hold;
      });
      const calm = free.length === 2 && free.every((h2) => h2.speed < 3.5 && t2 - this.h.get(h2.id).since > 0.08) && Math.abs(this.h.get(free[0].id).since - this.h.get(free[1].id).since) < 0.7;
      if (!this.draft && calm && this.strings.length < MAX) {
        const [A2, B2] = free.map((h2) => this.h.get(h2.id));
        this.draft = this.make(A2.p, B2.p);
        A2.hold = { s: this.draft, end: "a" };
        B2.hold = { s: this.draft, end: "b" };
        this.say("兩手都捏住", "拉出一條弦", "#ffe27a");
      }
      for (const h2 of hands2) {
        const st2 = this.h.get(h2.id);
        if (h2.seen && st2.hold && h2.prev) this.hook(h2, st2, t2);
        if (h2.seen && !st2.hold && h2.prev && t2 - st2.free > 0.22) this.flick(h2, st2, t2);
      }
    }
    grab(st2) {
      let best = GRAB;
      for (const s2 of this.strings) for (const end of ["a", "b"]) {
        const d2 = dist(s2[end], st2.p);
        if (d2 < best && ![...this.h.values()].some((k2) => k2.hold?.s === s2 && k2.hold.end === end)) {
          best = d2;
          st2.hold = { s: s2, end };
        }
      }
      if (st2.hold) this.say("捏到弦的一端", `拖著 ${noteName(st2.hold.s.m)}`, "#8fe3ff");
    }
    letGo(id, st2) {
      const d2 = st2.hold?.s;
      st2.hold = null;
      if (!d2) return;
      if (d2 === this.draft) {
        this.draft = null;
        const still = [...this.h.values()].some((k2) => k2.hold?.s === d2);
        if (dist(d2.a, d2.b) >= MIN) {
          d2.born = performance.now() / 1e3;
          this.strings.push(d2);
          this.say(still ? "放開一隻手" : "放開", still ? "可以邊拉邊撥" : `第 ${this.strings.length} 條弦是 ${noteName(d2.m)}`);
        } else {
          for (const k2 of this.h.values()) if (k2.hold?.s === d2) k2.hold = null;
          this.say("太短了", "沒有留下弦");
        }
      }
    }
    bend(s2) {
      if (s2.v?.bend && performance.now() / 1e3 - s2.t < 4) s2.v.bend(s2.m - s2.m0);
    }
    // 還在響的時候拉動，音跟著滑
    hook(h2, st2, t2) {
      const d2 = (k2) => ({ x: k2[12].x - k2[8].x, y: k2[12].y - k2[8].y }), a2 = d2(h2.prev), b2 = d2(h2.lm), v2 = Math.hypot(b2.x - a2.x, b2.y - a2.y) / h2.size / h2.dt, near = dist(h2.lm[12], h2.lm[4]) / h2.size, was = dist(h2.prev[12], h2.prev[4]) / h2.size;
      if (t2 - st2.since < 0.2) return;
      if (near < was && v2 > 1.6) st2.trip = (st2.trip || 0) + was - near;
      else if (near > was) {
        st2.trip = 0;
      }
      if (st2.low !== void 0) {
        st2.low = Math.min(st2.low, near);
        if (near > st2.low + 0.18) st2.low = void 0;
        else return;
      }
      if (st2.trip > 0.22 && t2 - (st2.hooked || 0) > 0.16) {
        st2.hooked = t2;
        st2.trip = 0;
        st2.low = near;
        const { s: s2, end } = st2.hold;
        this.pluck(s2, end === "a" ? 0.2 : 0.8, v2 * 0.7, 1);
      }
    }
    flick(h2, st2, t2) {
      for (const s2 of this.strings) {
        if (t2 - (st2.cool.get(s2.id) ?? -1) < 0.13) continue;
        let hit = null;
        for (const i2 of [8, 12, 16, 20, 4]) {
          const p2 = h2.prev[i2], q2 = h2.lm[i2], v2 = dist(p2, q2) / h2.dt;
          if (v2 < 0.85) continue;
          const u2 = segHit(p2, q2, s2.a, s2.b);
          if (u2 !== null && (!hit || v2 > hit.v)) hit = { u: u2, v: v2, d: Math.sign((s2.b.x - s2.a.x) * (q2.y - p2.y) - (s2.b.y - s2.a.y) * (q2.x - p2.x)) || 1 };
        }
        if (hit) {
          st2.cool.set(s2.id, t2);
          this.pluck(s2, hit.u, hit.v, hit.d);
        }
      }
    }
    pointer(type, x2, y2) {
      const p2 = { x: x2, y: y2 }, t2 = performance.now() / 1e3;
      if (type === "down") {
        let b2 = GRAB;
        this.md = null;
        for (const s2 of this.strings) for (const e2 of ["a", "b"]) if (dist(s2[e2], p2) < b2) {
          b2 = dist(s2[e2], p2);
          this.md = { s: s2, e: e2 };
        }
        if (!this.md && this.strings.length < MAX) {
          const s2 = this.make(p2, p2);
          this.md = { s: s2, e: "b", neu: true };
          this.draft = s2;
        }
      } else if (type === "move") {
        if (this.md) {
          this.md.s[this.md.e] = p2;
          this.tune(this.md.s);
          this.bend(this.md.s);
        } else if (this.mp) for (const s2 of this.strings) {
          const u2 = segHit(this.mp, p2, s2.a, s2.b);
          if (u2 !== null) this.pluck(s2, u2, dist(this.mp, p2) / Math.max(t2 - this.mp.t, 8e-3), 1);
        }
      } else if (this.md) {
        const { s: s2, neu } = this.md;
        if (neu) {
          this.draft = null;
          if (dist(s2.a, s2.b) >= MIN) this.strings.push(s2);
        } else if (dist(s2.a, s2.b) < MIN) this.strings = this.strings.filter((k2) => k2 !== s2);
        this.md = null;
      }
      this.mp = { ...p2, t: t2 };
    }
    key(e2, down) {
      if (down && e2.key === "Backspace") this.action("undo");
      if (down && !e2.repeat && e2.key === " ") {
        e2.preventDefault();
        const s2 = this.md?.s || this.strings.at(-1);
        if (s2) this.pluck(s2, 0.3, 3, 1);
      }
    }
    read() {
      const s2 = [...this.h.values()].find((k2) => k2.hold)?.hold.s || this.draft || this.strings.at(-1), L2 = s2 ? dist(s2.a, s2.b) : 0;
      return [["長度", s2 ? noteName(s2.m) : "", "弦越長音越低，長一倍低八度", L2 / 1.6], ["撥弦", s2?.amp ? pc3(s2.amp) : "", "指尖劃過弦的速度就是大小聲", s2?.amp || 0], ["捏合", s2 ? "" + this.strings.length + " 條" : "", "拇指碰到食指算捏住，張開算放手", this.strings.length / MAX]];
    }
    line(g3, s2, H2, now, draft) {
      const a2 = s2.a, b2 = s2.b, L2 = dist(a2, b2) || 1e-6, nx = -(b2.y - a2.y) / L2, ny = (b2.x - a2.x) / L2, age = now - s2.t, e2 = s2.amp * Math.exp(-age * 2.2), c2 = tone(s2.m);
      const shape = (u2) => {
        const bend = u2 < s2.at ? u2 / s2.at : (1 - u2) / (1 - s2.at);
        return lerp(Math.sin(Math.PI * u2), bend, Math.exp(-age * 9));
      }, P2 = (u2, o2 = 0) => [(lerp(a2.x, b2.x, u2) + nx * o2) * H2, (lerp(a2.y, b2.y, u2) + ny * o2) * H2];
      if (e2 > 0.02) threads(g3, 11, c2, (u2) => [...P2(u2), nx, ny, shape(u2) * e2 * L2 * 0.1 * (0.72 + 0.28 * Math.cos(age * 40)) * H2], 32, 1.2, 0.9);
      const sw = e2 * L2 * 0.05 * Math.cos(age * 58) * s2.dir;
      ink(g3, Math.max(2.2, H2 * 45e-4), c2, () => {
        for (let i2 = 0; i2 <= 28; i2++) {
          const [x2, y2] = P2(i2 / 28, shape(i2 / 28) * sw);
          i2 ? g3.lineTo(x2, y2) : g3.moveTo(x2, y2);
        }
      }, 0.55);
      for (const p2 of [a2, b2]) {
        g3.beginPath();
        g3.arc(p2.x * H2, p2.y * H2, H2 * 85e-4, 0, 7);
        g3.fillStyle = c2;
        g3.fill();
      }
      if (age < 0.9 && s2.amp) {
        const q2 = P2(s2.at);
        rings(g3, q2[0], q2[1], H2 * (0.02 + age * 0.13 * (0.4 + s2.amp)), 5, c2, (1 - age / 0.9) * 0.8);
        if (age < 0.25) {
          g3.fillStyle = C2.now;
          g3.beginPath();
          g3.arc(q2[0], q2[1], H2 * 8e-3, 0, 7);
          g3.fill();
        }
      }
      const la2 = draft ? 1 : Math.max(clamp(1 - (now - s2.born - 0.6) / 0.6), clamp(1.2 - age * 1.4));
      if (la2 > 0) {
        g3.globalAlpha = Math.min(1, la2);
        label(g3, noteName(s2.m), (a2.x + b2.x) / 2 * H2, ((a2.y + b2.y) / 2 - 0.055) * H2, H2 * 0.06);
        g3.globalAlpha = 1;
      }
    }
    draw(g3, W2, H2, hands2, now) {
      for (const h2 of hands2) {
        hand(g3, h2, H2, h2, now);
        const st2 = this.h.get(h2.id);
        if (st2?.pinch) rings(g3, st2.p.x * H2, st2.p.y * H2, H2 * 0.03, 3, C2.cream, 1);
      }
      for (const s2 of this.strings) this.line(g3, s2, H2, now);
      if (this.draft) this.line(g3, this.draft, H2, now, true);
      this.sparks = this.sparks.filter((p2) => now - p2.t < p2.life);
      for (const p2 of this.sparks) {
        const a2 = now - p2.t;
        g3.globalAlpha = 1 - a2 / p2.life;
        g3.fillStyle = C2.cream;
        g3.beginPath();
        g3.arc((p2.x + p2.vx * a2) * H2, (p2.y + p2.vy * a2 + 0.35 * a2 * a2) * H2, H2 * 28e-4, 0, 7);
        g3.fill();
      }
      g3.globalAlpha = 1;
    }
    stop() {
      for (const s2 of this.strings) s2.v?.stop(0.2);
      this.h.clear();
      this.draft = null;
    }
  };

  // src/home.js
  var ART = { water: "piano", harp: "harp", theremin: "hand", play: "guitar" };
  var NOTES = { water: [60, 67], harp: [69, 76], theremin: [64, 71], play: [52, 59] };
  var PITCH = 3.5;
  function etch(a2, d2) {
    const c2 = a2.pic, W2 = c2.clientWidth, H2 = c2.clientHeight, key = W2 + "x" + H2;
    if (!W2 || !a2.ready || a2.key === key) return;
    a2.key = key;
    c2.width = W2 * d2;
    c2.height = H2 * d2;
    const n2 = Math.round(W2 / PITCH), h2 = Math.round(H2 / 1.5), t2 = Object.assign(document.createElement("canvas"), { width: n2, height: h2 }), q2 = t2.getContext("2d", { willReadFrequently: true });
    q2.imageSmoothingQuality = "high";
    q2.drawImage(a2.img, 0, 0, n2, h2);
    const P2 = q2.getImageData(0, 0, n2, h2).data, g3 = c2.getContext("2d"), w2 = W2 / n2, sy = H2 / (h2 - 1);
    g3.setTransform(d2, 0, 0, d2, 0, 0);
    const cut = a2.k === "theremin";
    if (!cut) {
      g3.fillStyle = C2.navy;
      g3.fillRect(0, 0, W2, H2);
    }
    g3.fillStyle = cut ? C2.cream : C2.ice;
    g3.beginPath();
    for (let x2 = 0; x2 < n2; x2++) {
      const m2 = (x2 + 0.5) * w2, v2 = (y2) => {
        const k2 = P2[(y2 * n2 + x2) * 4] / 255;
        return cut && k2 < 0.06 ? 0 : Math.max(cut ? 0.2 : 0.09, k2 * 0.98) * w2 / 2;
      };
      g3.moveTo(m2 - v2(0), 0);
      for (let y2 = 1; y2 < h2; y2++) g3.lineTo(m2 - v2(y2), y2 * sy);
      for (let y2 = h2 - 1; y2 >= 0; y2--) g3.lineTo(m2 + v2(y2), y2 * sy);
      g3.closePath();
    }
    g3.fill();
  }
  function startHome(root, getSound2) {
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches, cv2 = root.querySelector("#cords"), g3 = cv2.getContext("2d");
    let raf2 = 0, paused = false, last = null, pt2 = 0;
    const A2 = [...root.querySelectorAll("[data-go]")].map((el3, i2) => {
      const k2 = el3.dataset.go, img = new Image(), pic = el3.querySelector("canvas");
      asset.url(`art/${ART[k2]}.webp`, "image/webp").then((u2) => {
        img.src = u2;
      }).catch(console.error);
      img.onload = () => img.decode().catch(() => {
      }).then(() => {
        it2.ready = true;
        place();
        once();
      });
      const it2 = { el: el3, img, pic, k: k2, i: i2, ang: 0, vel: 0, cords: [{ amp: 0, t: 0 }, { amp: 0, t: 0 }] };
      return it2;
    });
    let rail = 0;
    function place() {
      const r2 = root.getBoundingClientRect(), d2 = Math.min(devicePixelRatio || 1, 2);
      cv2.width = r2.width * d2;
      cv2.height = r2.height * d2;
      g3.setTransform(d2, 0, 0, d2, 0, 0);
      rail = parseFloat(getComputedStyle(root).getPropertyValue("--rail")) / 100 * r2.height;
      for (const a2 of A2) {
        const o2 = a2.el;
        a2.x = o2.offsetLeft + o2.offsetWidth / 2;
        a2.top = o2.offsetTop;
        a2.w = a2.k === "theremin" ? o2.offsetWidth * 0.2 : o2.offsetWidth * 0.72;
        a2.len = a2.top - rail;
        etch(a2, d2);
        o2.style.transformOrigin = `50% ${-a2.len}px`;
      }
    }
    const ends = (a2) => [-1, 1].map((s2) => {
      const x2 = s2 * a2.w / 2, y2 = a2.len + 3, c2 = Math.cos(a2.ang), n2 = Math.sin(a2.ang);
      return [a2.x, rail, a2.x + x2 * c2 - y2 * n2, rail + x2 * n2 + y2 * c2];
    });
    root.addEventListener("pointermove", (e2) => {
      const r2 = root.getBoundingClientRect(), p2 = [e2.clientX - r2.left, e2.clientY - r2.top], now = performance.now();
      if (last && now - pt2 < 120) {
        const vx = p2[0] - last[0];
        for (const a2 of A2) {
          const near = Math.exp(-(((p2[0] - a2.x) / (a2.el.offsetWidth * 0.8)) ** 2));
          if (!still) a2.vel += Math.max(-40, Math.min(40, vx)) * near * 22e-6 * (e2.pointerType === "touch" ? 0.5 : 1);
          ends(a2).forEach(([x0, y0, x1, y1], j2) => {
            const side = (q2) => (x1 - x0) * (q2[1] - y0) - (y1 - y0) * (q2[0] - x0), my = (p2[1] + last[1]) / 2;
            if (my > y0 && my < y1 && side(p2) * side(last) < 0) {
              const v2 = Math.min(1, Math.abs(vx) / 30 + 0.3);
              if (!still) {
                a2.cords[j2].amp = 9 * v2;
                a2.cords[j2].t = now;
              }
              const s2 = getSound2();
              if (s2?.ctx.state === "running" && !paused) s2.playString(NOTES[a2.k][j2], 0.5 * v2, { kind: a2.k === "play" ? "nylon" : "harp" });
            }
          });
        }
      }
      last = p2;
      pt2 = now;
    });
    root.addEventListener("pointerleave", () => {
      last = null;
    });
    function draw(ms2) {
      const W2 = cv2.clientWidth, H2 = cv2.clientHeight;
      g3.clearRect(0, 0, W2, H2);
      g3.fillStyle = C2.cream;
      g3.fillRect(0, rail - 2, W2, 4);
      for (const a2 of A2) {
        if (!still) {
          a2.vel += -a2.ang * 11e-4 * (420 / Math.max(160, a2.len + a2.el.offsetHeight / 2));
          a2.vel *= 0.982;
          a2.ang = Math.max(-0.045, Math.min(0.045, a2.ang + a2.vel));
          if (Math.abs(a2.ang) < 4e-4 && Math.abs(a2.vel) < 4e-5) a2.ang = a2.vel = 0;
        }
        ends(a2).forEach(([x0, y0, x1, y1], j2) => {
          const q2 = a2.cords[j2], age = (ms2 - q2.t) / 1e3, amp = q2.amp * Math.exp(-age * 2.2), l2 = Math.hypot(x1 - x0, y1 - y0) || 1, nx = -(y1 - y0) / l2, ny = (x1 - x0) / l2, m2 = amp > 0.3 ? 5 : 1;
          for (let k2 = 0; k2 < m2; k2++) {
            const o2 = m2 > 1 ? amp * Math.sin(age * 70 + k2 * 1.1) * 2 : 0;
            g3.globalAlpha = m2 > 1 ? 0.45 : 0.9;
            g3.strokeStyle = C2.cream;
            g3.lineWidth = 1.3;
            g3.beginPath();
            g3.moveTo(x0, y0);
            g3.quadraticCurveTo((x0 + x1) / 2 + nx * o2, (y0 + y1) / 2 + ny * o2, x1, y1);
            g3.stroke();
          }
          g3.globalAlpha = 1;
        });
        g3.fillStyle = C2.cream;
        g3.beginPath();
        g3.arc(a2.x, rail, 5, 0, 7);
        g3.fill();
      }
    }
    const loop = (ms2) => {
      if (paused) return;
      draw(ms2);
      if (!still) raf2 = requestAnimationFrame(loop);
    };
    const once = () => {
      if (still && !paused) draw(0);
    };
    new ResizeObserver(() => {
      if (!paused && root.clientHeight) {
        place();
        once();
      }
    }).observe(root);
    place();
    raf2 = requestAnimationFrame(loop);
    return { pause(v2) {
      paused = v2;
      cancelAnimationFrame(raf2);
      if (!v2) {
        place();
        raf2 = requestAnimationFrame(loop);
      }
    } };
  }

  // src/plates.js
  var BANDS = 52;
  var ROWS = 20;
  var FIFTH = [0, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10, 5];
  var Plates = class {
    constructor([a2, b2, c2]) {
      this.c = [a2, b2, c2];
      this.reset();
    }
    reset() {
      this.notes = [];
      this.rows = [];
      this.pc = new Float32Array(12);
      this.tick = 0;
      this.lo = 52;
      this.hi = 76;
    }
    note(m2, vel, soft, t2) {
      this.notes.push({ m: m2, vel, soft, t: t2 });
      if (this.notes.length > 400) this.notes.shift();
      if (m2 < 109) this.pc[m2 % 12] = Math.min(1, this.pc[m2 % 12] + (soft ? 0.25 : 0.7) * vel);
    }
    ctx(c2) {
      const d2 = Math.min(devicePixelRatio || 1, 2), W2 = c2.clientWidth, H2 = c2.clientHeight, w2 = Math.round(W2 * d2), h2 = Math.round(H2 * d2);
      if (!W2 || !H2) return null;
      if (c2.width !== w2 || c2.height !== h2) {
        c2.width = w2;
        c2.height = h2;
      }
      const g3 = c2.getContext("2d");
      g3.setTransform(d2, 0, 0, d2, 0, 0);
      g3.clearRect(0, 0, W2, H2);
      return [g3, W2, H2];
    }
    draw(now, sound2, room2, log) {
      const a2 = this.ctx(this.c[0]), b2 = this.ctx(this.c[1]), c2 = this.ctx(this.c[2]);
      if (a2) log ? this.log(...a2, log) : this.roll(...a2, now);
      if (b2) this.ridge(...b2, now, sound2);
      if (c2) this.wheel(...c2, now);
      for (let i2 = 0; i2 < 12; i2++) this.pc[i2] *= 0.988;
    }
    roll(g3, W2, H2, now) {
      const T2 = 7, ns2 = this.notes.filter((n2) => now - n2.t < T2 + 2), main = ns2.filter((n2) => !n2.soft), all = main.length ? main : ns2;
      let lo2 = 55, hi2 = 76;
      for (const n2 of all) {
        lo2 = Math.min(lo2, n2.m - 2);
        hi2 = Math.max(hi2, n2.m + 2);
      }
      this.lo += (lo2 - this.lo) * 0.08;
      this.hi += (hi2 - this.hi) * 0.08;
      const pad = 16, y2 = (m2) => H2 - pad - (m2 - this.lo) / (this.hi - this.lo) * (H2 - 2 * pad), x2 = (t2) => W2 - 42 - (now - t2) / T2 * (W2 - 42);
      g3.lineWidth = 1;
      for (let m2 = Math.ceil(this.lo); m2 <= this.hi; m2++) {
        g3.globalAlpha = m2 % 12 ? 0.16 : 0.55;
        g3.fillStyle = C2.cream;
        g3.fillRect(0, y2(m2), W2 - 42, 1);
        g3.globalAlpha = 1;
        if (m2 % 12 === 0) text(g3, noteName(m2), W2 - 8, y2(m2), 14, C2.cream, "right");
      }
      for (const n2 of ns2) {
        const len = n2.soft ? 0.25 : 0.35 + n2.vel * 0.8, x0 = x2(n2.t), x1 = Math.min(W2 - 42, x2(n2.t + len));
        if (x1 < 0 || n2.m < this.lo - 1 || n2.m > this.hi + 1) continue;
        g3.fillStyle = n2.soft ? C2.steel : C2.sky;
        const h2 = n2.soft ? 2 : 3 + n2.vel * 4;
        g3.fillRect(x0, y2(n2.m) - h2 / 2, Math.max(2, x1 - x0), h2);
        if (now - n2.t < 0.3 && !n2.soft) {
          g3.fillStyle = C2.now;
          g3.beginPath();
          g3.arc(x1, y2(n2.m), 4.5, 0, 7);
          g3.fill();
        }
      }
    }
    ridge(g3, W2, H2, now, s2) {
      if (now - this.tick > 0.07) {
        this.tick = now;
        const an2 = s2.meter, f2 = this.fd ??= new Uint8Array(an2.frequencyBinCount);
        an2.getByteFrequencyData(f2);
        const hz = s2.ctx.sampleRate / an2.fftSize, r2 = new Float32Array(BANDS);
        for (let i2 = 0; i2 < BANDS; i2++) {
          const a2 = 60 * 2 ** (i2 / BANDS * 7), b2 = 60 * 2 ** ((i2 + 1) / BANDS * 7);
          let m2 = 0;
          for (let k3 = Math.floor(a2 / hz); k3 <= Math.ceil(b2 / hz) && k3 < f2.length; k3++) m2 = Math.max(m2, f2[k3]);
          r2[i2] = (m2 / 255) ** 2;
        }
        this.rows.unshift(r2);
        if (this.rows.length > ROWS) this.rows.pop();
      }
      const top = H2 * 0.3, k2 = clamp((now - this.tick) / 0.07), gap = (H2 - top - 14) / ROWS, up = H2 * 0.3;
      for (let j2 = ROWS - 1; j2 >= 0; j2--) {
        const r2 = this.rows[j2], y2 = H2 - 14 - (j2 + k2) * gap, inset = (j2 + k2) * W2 * 6e-3 + 12;
        g3.beginPath();
        for (let i2 = 0; i2 < BANDS; i2++) {
          const v2 = r2 ? r2[i2] * Math.sin(Math.PI * (i2 + 0.5) / BANDS) ** 0.5 : 0, x2 = inset + (W2 - 2 * inset) * i2 / (BANDS - 1);
          i2 ? g3.lineTo(x2, y2 - v2 * up) : g3.moveTo(x2, y2 - v2 * up);
        }
        g3.fillStyle = C2.navy;
        g3.strokeStyle = j2 ? j2 < 7 ? C2.sky : C2.steel : C2.cream;
        g3.lineWidth = j2 ? 1 : 2;
        g3.globalAlpha = 1;
        g3.fill();
        g3.globalAlpha = 1 - j2 / ROWS * 0.75;
        g3.stroke();
      }
      g3.globalAlpha = 1;
    }
    wheel(g3, W2, H2, now) {
      const R2 = Math.min(W2, H2) * 0.5 - 24, cx = W2 / 2, cy = H2 / 2, pt2 = (i2, r2) => {
        const a2 = i2 / 12 * 6.2832 - 1.5708;
        return [cx + Math.cos(a2) * r2, cy + Math.sin(a2) * r2];
      };
      g3.strokeStyle = C2.cream;
      g3.lineWidth = 1;
      for (const r2 of [1, 0.82, 0.64, 0.46]) {
        g3.globalAlpha = 0.28;
        g3.beginPath();
        g3.arc(cx, cy, R2 * r2, 0, 7);
        g3.stroke();
      }
      const on2 = FIFTH.map((p2, i2) => [i2, this.pc[p2]]).filter((v2) => v2[1] > 0.12);
      for (const [i2, a2] of on2) for (const [j2, b2] of on2) if (i2 < j2) {
        g3.globalAlpha = Math.min(a2, b2) * 0.9;
        for (const o2 of [-2.5, 0, 2.5]) {
          const p2 = pt2(i2, R2 * 0.82), q2 = pt2(j2, R2 * 0.82);
          g3.beginPath();
          g3.moveTo(p2[0] + o2, p2[1]);
          g3.quadraticCurveTo(cx + o2 * 3, cy + o2 * 3, q2[0] - o2, q2[1]);
          g3.stroke();
        }
      }
      g3.globalAlpha = 1;
      FIFTH.forEach((p2, i2) => {
        const e2 = this.pc[p2], q2 = pt2(i2, R2 * 0.82);
        g3.beginPath();
        g3.arc(q2[0], q2[1], 3 + e2 * R2 * 0.13, 0, 7);
        g3.fillStyle = e2 > 0.12 ? C2.cream : C2.steel;
        g3.fill();
        g3.strokeStyle = C2.cream;
        g3.stroke();
        const l2 = pt2(i2, R2 + 11);
        text(g3, noteName(60 + p2).replace(/\d/, ""), l2[0], l2[1], 14, C2.cream);
      });
      const n2 = this.notes.findLast((n3) => !n3.soft);
      if (n2 && now - n2.t < 2.5) text(g3, noteName(n2.m), cx, cy, R2 * 0.42, C2.cream, "center", FONT);
    }
    log(g3, W2, H2, l2) {
      const fs2 = clamp(H2 / 14.5, 12, 15), n2 = Math.floor((H2 - fs2 * 4.4) / (fs2 * 1.5)), L2 = l2.log.slice(-n2);
      g3.font = fs2 + "px " + FONT;
      text(g3, `手 ${l2.hands}`, 14, fs2 * 1.5, fs2 * 1.35, C2.cream, "left", TITLE);
      text(g3, `弦 ${l2.strings}`, W2 * 0.36, fs2 * 1.5, fs2 * 1.35, C2.cream, "left", TITLE);
      text(g3, `${l2.ms} ms`, W2 - 12, fs2 * 1.5, fs2, C2.ice, "right");
      L2.forEach((e2, i2) => {
        g3.globalAlpha = 0.45 + 0.55 * (i2 + 1) / L2.length;
        text(g3, e2.a, 14, fs2 * (3.7 + i2 * 1.5), fs2, C2.ice, "left");
        text(g3, e2.b, W2 * 0.5, fs2 * (3.7 + i2 * 1.5), fs2, C2.cream, "left");
      });
      g3.globalAlpha = 1;
    }
  };

  // src/main.js
  var $2 = (s2) => document.querySelector(s2);
  var ROOMS = { water: ["水琴", Water], harp: ["風弦琴", Harp], theremin: ["特雷門琴", Theremin], play: ["遊樂場", Playground] };
  var store = { get(k2, d2) {
    try {
      return JSON.parse(localStorage.getItem("air:" + k2)) ?? d2;
    } catch {
      return d2;
    }
  }, set(k2, v2) {
    try {
      localStorage.setItem("air:" + k2, JSON.stringify(v2));
    } catch {
    }
  } };
  var cam = new Camera();
  cam.mirror = store.get("mirror", true);
  cam.rot = store.get("rot", 0);
  var sound;
  var inst;
  var room;
  var tracker = new HandTracker();
  var mode = "cam";
  var mouse = null;
  var hands = [];
  var lastHand = 0;
  var raf;
  var made = {};
  var visit = 0;
  var cv = $2("#cv");
  var g2 = cv.getContext("2d");
  var plates = new Plates([...document.querySelectorAll("#plates canvas")]);
  var getSound = () => {
    if (!sound) {
      sound = new Sound();
      sound.onnote = (m2, v2, soft, wait) => plates.note(m2, v2, soft, performance.now() / 1e3 + wait);
    }
    sound.volume(store.get("vol", 0.85));
    sound.resume();
    return sound;
  };
  var home = startHome($2("#home"), () => sound);
  var el2 = (t2, c2, x2) => {
    const e2 = document.createElement(t2);
    if (c2) e2.className = c2;
    if (x2 !== void 0) e2.textContent = x2;
    return e2;
  };
  var fill = (i2) => i2.style.setProperty("--p", (i2.value - i2.min) / (i2.max - i2.min));
  function controls() {
    const box = $2("#controls"), save = (k2) => {
      inst.change?.(k2);
      store.set("set2:" + room, inst.set);
      if (k2 === "mode") {
        controls();
        help();
      }
    };
    box.textContent = "";
    let acts;
    for (const c2 of inst.controls()) {
      if (c2.act) {
        const b2 = el2("button", "", c2.label);
        b2.type = "button";
        b2.onclick = () => inst.action(c2.act);
        acts ??= box.appendChild(el2("div", "pair"));
        acts.append(b2);
        continue;
      }
      if (c2.opts) {
        const f2 = el2("div", "opts" + (c2.k === "mode" ? " mode" : ""));
        f2.setAttribute("role", "radiogroup");
        f2.setAttribute("aria-label", c2.label);
        if (c2.k !== "mode") f2.append(el2("span", "", c2.label));
        const r2 = f2.appendChild(el2("div"));
        for (const [v2, t2] of c2.opts) {
          const b2 = el2("button", "", t2);
          b2.type = "button";
          b2.setAttribute("role", "radio");
          b2.setAttribute("aria-checked", inst.set[c2.k] === v2);
          b2.dataset.v = v2;
          b2.onclick = () => {
            inst.set[c2.k] = v2;
            for (const q2 of r2.children) q2.setAttribute("aria-checked", q2 === b2);
            save(c2.k);
          };
          r2.append(b2);
        }
        box.append(f2);
        continue;
      }
      const l2 = el2("label", c2.bool ? "check" : ""), i2 = el2("input");
      l2.append(el2("span", "", c2.label));
      i2.id = "c-" + c2.k;
      if (c2.bool) {
        i2.type = "checkbox";
        i2.checked = inst.set[c2.k];
        l2.append(i2);
      } else {
        const o2 = el2("output", "", c2.show(inst.set[c2.k]));
        i2.type = "range";
        [i2.min, i2.max, i2.step] = c2.range;
        i2.value = inst.set[c2.k];
        fill(i2);
        l2.append(o2, i2);
        i2.addEventListener("input", () => {
          o2.textContent = c2.show(+i2.value);
          fill(i2);
        });
      }
      i2.addEventListener("input", () => {
        inst.set[c2.k] = c2.bool ? i2.checked : +i2.value;
        save(c2.k);
      });
      box.append(l2);
    }
  }
  function help() {
    $2("#help").textContent = "";
    for (const h2 of inst.help()) $2("#help").append(el2("li", "", h2));
    reads(true);
  }
  function reads(fresh) {
    const R2 = inst.read(), box = $2("#reads");
    if (fresh || box.children.length !== R2.length) {
      box.textContent = "";
      for (const r2 of R2) {
        const d2 = el2("div");
        d2.append(el2("b", "", r2[0]), el2("output"), el2("i"), el2("p", "", r2[2]));
        box.append(d2);
      }
    }
    R2.forEach((r2, k2) => {
      const d2 = box.children[k2];
      d2.children[1].textContent = r2[1];
      d2.children[2].style.setProperty("--p", clamp(r2[3] || 0));
      if (d2.children[3].textContent !== r2[2]) d2.children[3].textContent = r2[2];
    });
  }
  var gate = (title, msg, btns = []) => {
    $2("#gate").hidden = false;
    $2("#gate h2").textContent = title;
    $2("#gate p").textContent = msg;
    const b2 = $2("#gate div");
    b2.textContent = "";
    for (const [t2, f2] of btns) {
      const k2 = document.createElement("button");
      k2.type = "button";
      k2.textContent = t2;
      k2.onclick = f2;
      b2.append(k2);
    }
  };
  var ungate = () => {
    $2("#gate").hidden = true;
  };
  var ERR = { NotAllowedError: ["鏡頭沒有開放權限", "點網址列旁邊的鏡頭圖示，選「允許」，再按重試。"], NotFoundError: ["找不到鏡頭", "接上鏡頭，或先打開手機鏡頭軟體，再按重試。"], NotReadableError: ["鏡頭被別的程式占用", "關掉正在使用鏡頭的程式（視訊會議、相機），再按重試。"], NoApi: ["這個網址不能使用鏡頭", "請用 https 網址、localhost，或直接點兩下檔案，在 Chrome 或 Edge 開啟。"] };
  async function startCam(id = store.get("cam")) {
    const my = visit;
    mode = "cam";
    mouse = null;
    tracker = new HandTracker();
    try {
      gate("準備中", "瀏覽器問你要不要開放鏡頭時，請選「允許」。畫面只在這台裝置上處理，不會上傳。");
      if (!await cam.open(id) || my !== visit) {
        if (my !== visit && !room) cam.close();
        return;
      }
      await devices();
      gate("載入手部辨識", "第一次大約要等幾秒鐘。");
      await cam.model();
      if (my === visit) ungate();
    } catch (e2) {
      console.error(e2);
      if (my !== visit) return;
      const [t2, m2] = ERR[e2.name] || ["沒有辦法開始", `${e2.message || e2.name}。重新整理再試一次。`];
      gate(t2, m2, [["重試", () => startCam()], ["先用滑鼠試玩", useMouse]]);
    }
  }
  function useMouse() {
    mode = "mouse";
    cam.close();
    tracker = new HandTracker();
    ungate();
    devices().catch(() => {
    });
    note(room === "play" ? "滑鼠試玩：按住拖曳拉出弦，再劃過去" : "滑鼠試玩：在畫面上移動");
  }
  async function devices() {
    const l2 = await cam.list(), s2 = $2("#cam");
    s2.textContent = "";
    l2.forEach((d2, i2) => s2.add(new Option(d2.label || `鏡頭 ${i2 + 1}`, d2.deviceId)));
    s2.add(new Option("不用鏡頭，改用滑鼠", "-"));
    s2.value = mode === "mouse" ? "-" : cam.id;
  }
  var noteT;
  function note(t2, ms2 = 3500) {
    const n2 = $2("#note");
    n2.textContent = t2;
    n2.hidden = !t2;
    clearTimeout(noteT);
    if (t2 && ms2) noteT = setTimeout(() => {
      n2.hidden = true;
    }, ms2);
  }
  async function enter(name) {
    const my = ++visit;
    leave();
    home.pause(true);
    room = name;
    document.body.dataset.room = name;
    const [title, K2] = ROOMS[name];
    $2("#home").hidden = true;
    $2("#stage").hidden = false;
    for (const t2 of document.querySelectorAll("#tabs [data-go]")) t2.toggleAttribute("aria-current", t2.dataset.go === name);
    plates.reset();
    document.title = title + "｜Aeolus";
    inst = made[name] ??= Object.assign(new K2(getSound()), {});
    getSound();
    Object.assign(inst.set, store.get("set2:" + name, {}));
    inst.change?.();
    controls();
    help();
    inst.load().catch((e2) => note("聲音載入失敗：" + e2.message, 0));
    lastHand = performance.now();
    raf = requestAnimationFrame(frame);
    $2("#back").focus({ preventScroll: true });
    if (my === visit) await startCam();
  }
  function leave() {
    cancelAnimationFrame(raf);
    inst?.stop();
    inst = null;
    room = null;
    hands = [];
    mouse = null;
  }
  function goHome() {
    visit++;
    leave();
    cam.close();
    delete document.body.dataset.room;
    $2("#stage").hidden = true;
    $2("#home").hidden = false;
    document.title = "Aeolus";
    home.pause(false);
  }
  function layout() {
    const box = $2("#screen"), a2 = mode === "cam" ? cam.aspect : 16 / 9, w2 = Math.min(box.clientWidth, box.clientHeight * a2), h2 = w2 / a2, d2 = Math.min(devicePixelRatio || 1, 1.5), W2 = Math.round(w2 * d2), H2 = Math.round(h2 * d2);
    if (cv.width !== W2 || cv.height !== H2) {
      cv.width = W2;
      cv.height = H2;
      cv.style.width = w2 + "px";
      cv.style.height = h2 + "px";
    }
    return a2;
  }
  function frame(ms2) {
    raf = requestAnimationFrame(frame);
    const asp = layout(), W2 = cv.width, H2 = cv.height, t2 = ms2 / 1e3;
    if (mode === "cam") {
      let r2 = null;
      try {
        r2 = cam.detect(performance.now());
      } catch (e2) {
        console.error(e2);
      }
      if (r2) {
        hands = tracker.update(r2, performance.now() / 1e3);
        if (hands.length) lastHand = ms2;
        inst.hands(hands, performance.now() / 1e3, asp);
      }
    } else if (room !== "play") {
      hands = tracker.update(mouse ? [mouseHand(mouse.x, mouse.y)] : [], t2);
      inst.hands(hands, t2, asp);
    } else hands = [];
    if (mode === "cam" && cam.ready) {
      g2.save();
      if (cam.mirror) {
        g2.translate(W2, 0);
        g2.scale(-1, 1);
      }
      g2.drawImage(cam.source, 0, 0, W2, H2);
      g2.restore();
    } else {
      g2.fillStyle = C2.deep;
      g2.fillRect(0, 0, W2, H2);
    }
    inst.draw(g2, W2, H2, hands, performance.now() / 1e3, asp);
    plates.draw(performance.now() / 1e3, sound, room, room === "play" ? { log: inst.log, hands: hands.length, strings: inst.strings.length, ms: cam.ms } : null);
    const miss = mode === "cam" && $2("#gate").hidden && ms2 - lastHand > 4e3;
    $2("#nohand").hidden = !miss;
    if (ms2 - (frame.r || 0) > 90) {
      frame.r = ms2;
      reads();
    }
    if (Math.floor(ms2 / 500) !== frame.k) {
      frame.k = Math.floor(ms2 / 500);
      $2("#stat").textContent = mode === "cam" && cam.fps ? `${cam.fps} fps` : "";
    }
  }
  for (const b2 of document.querySelectorAll("[data-go]")) b2.onclick = () => {
    location.hash === "#" + b2.dataset.go ? enter(b2.dataset.go) : location.hash = b2.dataset.go;
  };
  var route = () => {
    const n2 = location.hash.slice(1);
    ROOMS[n2] ? navigator.userActivation?.hasBeenActive === false ? goHome() : enter(n2) : goHome();
  };
  addEventListener("hashchange", route);
  $2("#back").onclick = () => {
    location.hash = "";
  };
  $2("#cam").onchange = (e2) => {
    if (e2.target.value === "-") return useMouse();
    store.set("cam", e2.target.value);
    startCam(e2.target.value);
  };
  $2("#mirror").checked = cam.mirror;
  $2("#mirror").onchange = (e2) => {
    cam.mirror = e2.target.checked;
    tracker = new HandTracker();
    store.set("mirror", cam.mirror);
  };
  $2("#rot").onclick = () => {
    cam.rot = (cam.rot + 90) % 360;
    tracker = new HandTracker();
    store.set("rot", cam.rot);
  };
  $2("#vol").value = store.get("vol", 0.85);
  fill($2("#vol"));
  $2("#vol").oninput = (e2) => {
    fill(e2.target);
    store.set("vol", +e2.target.value);
    getSound().volume(+e2.target.value);
  };
  $2("#full").onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.().catch(() => {
  });
  cam.onlost = () => gate("鏡頭斷線了", "檢查連接線或手機鏡頭軟體，再按重新連接。", [["重新連接", () => startCam()], ["先用滑鼠試玩", useMouse]]);
  navigator.mediaDevices?.addEventListener?.("devicechange", () => room && devices().catch(() => {
  }));
  var pos = (e2) => {
    const r2 = cv.getBoundingClientRect();
    return [(e2.clientX - r2.left) / r2.height, (e2.clientY - r2.top) / r2.height, r2.width / r2.height];
  };
  for (const [ev, type] of [["pointerdown", "down"], ["pointermove", "move"], ["pointerup", "up"], ["pointercancel", "up"]]) cv.addEventListener(ev, (e2) => {
    if (!inst) return;
    sound?.resume();
    const [x2, y2, a2] = pos(e2);
    if (type === "down") {
      cv.setPointerCapture(e2.pointerId);
    }
    mouse = { x: x2, y: y2 };
    if (mode === "mouse" || type !== "move" || e2.buttons) inst.pointer?.(type, x2, y2, a2);
  });
  cv.addEventListener("pointerleave", () => {
    mouse = null;
  });
  for (const d2 of ["keydown", "keyup"]) addEventListener(d2, (e2) => {
    if (!inst || e2.ctrlKey || e2.metaKey || e2.altKey || /INPUT|SELECT|BUTTON/.test(e2.target.tagName) && e2.key === " " || /SELECT/.test(e2.target.tagName)) return;
    if (e2.key === "Escape" && d2 === "keydown" && !document.fullscreenElement) {
      location.hash = "";
      return;
    }
    inst.key?.(e2, d2 === "keydown");
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) inst?.voice?.forEach?.((v2) => v2?.stop(0.1));
    else sound?.resume();
  });
  route();
  window.__air = { get inst() {
    return inst;
  }, get sound() {
    return sound;
  }, cam, get hands() {
    return hands;
  }, clamp };
})();
