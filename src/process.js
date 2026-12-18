// Timio audio preparation — JS version of the saved ffmpeg pipeline:
// trim leading silence (-45 dB), loudness to -20 LUFS (linear gain), highpass 70 Hz, lowpass 7 kHz,
// peak limiter at 0.35 (2 ms attack / 60 ms release), then encode and re-encode any 20 ms frame
// that overshoots on decode (>= 31000) slightly softer, until clean.
(function (root) {
  'use strict';
  const FS = 16000;

  // RBJ biquad (Direct Form I) on a Float32Array, in place
  function biquad(x, b0, b1, b2, a0, a1, a2) {
    b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0;
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < x.length; i++) {
      const xi = x[i], y = b0 * xi + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = xi; y2 = y1; y1 = y; x[i] = y;
    }
    return x;
  }
  function highpass(x, f, q = Math.SQRT1_2) {
    const w = 2 * Math.PI * f / FS, c = Math.cos(w), al = Math.sin(w) / (2 * q);
    return biquad(x, (1 + c) / 2, -(1 + c), (1 + c) / 2, 1 + al, -2 * c, 1 - al);
  }
  function lowpass(x, f, q = Math.SQRT1_2) {
    const w = 2 * Math.PI * f / FS, c = Math.cos(w), al = Math.sin(w) / (2 * q);
    return biquad(x, (1 - c) / 2, 1 - c, (1 - c) / 2, 1 + al, -2 * c, 1 - al);
  }
  function highshelf(x, f, gdb, q) {
    const A = Math.pow(10, gdb / 40), w = 2 * Math.PI * f / FS, c = Math.cos(w), al = Math.sin(w) / (2 * q), s = 2 * Math.sqrt(A) * al;
    return biquad(x, A * ((A + 1) + (A - 1) * c + s), -2 * A * ((A - 1) + (A + 1) * c), A * ((A + 1) + (A - 1) * c - s),
      (A + 1) - (A - 1) * c + s, 2 * ((A - 1) - (A + 1) * c), (A + 1) - (A - 1) * c - s);
  }

  // EBU R128 / BS.1770 integrated loudness (mono) in LUFS
  function loudness(x) {
    const y = Float32Array.from(x);
    highshelf(y, 1681.97, 4.0, 0.7072);   // K-weighting stage 1
    highpass(y, 38.135, 0.5003);          // K-weighting stage 2
    const blk = Math.round(0.4 * FS), hop = Math.round(0.1 * FS), ms = [];
    for (let s = 0; s + blk <= y.length; s += hop) {
      let e = 0; for (let i = s; i < s + blk; i++) e += y[i] * y[i];
      ms.push(e / blk);
    }
    if (!ms.length) return -70;
    const L = (m) => -0.691 + 10 * Math.log10(m);
    let g = ms.filter((m) => L(m) > -70);
    if (!g.length) return -70;
    const rel = L(g.reduce((a, b) => a + b, 0) / g.length) - 10;
    g = g.filter((m) => L(m) > rel);
    return L(g.reduce((a, b) => a + b, 0) / g.length);
  }

  // drop leading silence, keeping 0.1 s; detection on 20 ms RMS windows
  function trimStart(x, thrDb = -45) {
    const thr = Math.pow(10, thrDb / 20), win = 320;
    for (let s = 0; s + win <= x.length; s += win / 4) {
      let e = 0; for (let i = s; i < s + win; i++) e += x[i] * x[i];
      if (Math.sqrt(e / win) > thr) return x.subarray(Math.max(0, s - Math.round(0.1 * FS)));
    }
    return x;
  }

  // look-ahead peak limiter: output never exceeds `limit`
  function limiter(x, limit = 0.35, attackMs = 2, releaseMs = 60) {
    const n = x.length, A = Math.max(1, Math.round(attackMs * FS / 1000));
    const req = new Float32Array(n);
    for (let i = 0; i < n; i++) { const a = Math.abs(x[i]); req[i] = a > limit ? limit / a : 1; }
    // minimum over the next A samples (monotonic deque)
    const g = new Float32Array(n), dq = new Int32Array(n); let h = 0, t = 0;
    for (let i = n - 1; i >= 0; i--) {
      while (t > h && req[dq[t - 1]] >= req[i]) t--;
      dq[t++] = i;
      while (dq[h] > i + A) h++;
      g[i] = req[dq[h]];
    }
    // smooth: instant attack (already looked ahead), exponential release
    const rc = Math.exp(-1 / (releaseMs * FS / 1000));
    let cur = 1;
    for (let i = 0; i < n; i++) { cur = g[i] < cur ? g[i] : g[i] + (cur - g[i]) * rc; x[i] *= Math.min(cur, g[i]); }
    return x;
  }

  // full preparation of 16 kHz mono float audio -> Int16Array ready for the encoder
  function prepare(input, opts = {}) {
    let x = Float32Array.from(opts.trim === false ? input : trimStart(input, opts.trimDb ?? -45));
    const L = loudness(x), gain = Math.pow(10, ((opts.lufs ?? -20) - L) / 20);
    for (let i = 0; i < x.length; i++) x[i] *= gain;
    highpass(x, opts.hp ?? 70);
    lowpass(x, opts.lp ?? 7000);
    limiter(x, opts.limit ?? 0.35);
    const out = new Int16Array(x.length);
    for (let i = 0; i < x.length; i++) out[i] = Math.max(-32767, Math.min(32767, Math.round(x[i] * 32767)));
    return { pcm: out, loudnessIn: L, gainDb: 20 * Math.log10(gain) };
  }

  // encode with per-frame anti-overshoot passes; returns { frames, passes, remaining }
  function encodeClean(A18, pcm, bitrate, maxPasses = 6) {
    const nf = Math.floor(pcm.length / 320), gain = new Float32Array(nf).fill(1);
    let frames, bad = [], pass = 0;
    for (pass = 1; pass <= maxPasses; pass++) {
      const b = new Int16Array(nf * 320);
      for (let i = 0; i < b.length; i++) b[i] = Math.max(-32767, Math.min(32767, Math.trunc(pcm[i] * gain[(i / 320) | 0])));
      frames = A18.encodePCM(b, bitrate);
      const d = A18.decodeFrames(frames, bitrate);
      const set = new Set();
      for (let i = 0; i < d.length; i++) if (d[i] >= 31000 || d[i] <= -31000) set.add((i / 320) | 0);
      bad = [...set];
      if (!bad.length) break;
      for (const f of bad) for (const g of [f - 1, f, f + 1]) if (g >= 0 && g < nf) gain[g] *= g === f ? 0.75 : 0.9;
    }
    return { frames, passes: Math.min(pass, maxPasses), remaining: bad.length };
  }

  const TimioProc = { prepare, encodeClean, loudness, trimStart, limiter };
  if (typeof module !== 'undefined') module.exports = TimioProc; else root.TimioProc = TimioProc;
})(this);
