// A1800 (.a18) decoder in JavaScript — port of the open-source John-K/a1800_codec (Apache-2.0)
// decoder. Bit-exact fixed-point arithmetic (ITU-T G.729 style basic ops).
// Usage: const pcm = A18.decodeFile(uint8Array)  -> { samples: Int16Array, sampleRate, bitrate }
(function (root) {
  'use strict';
  let T = null; // tables, set by A18.init(tables)

  const MAX16 = 32767, MIN16 = -32768, MAX32 = 0x7fffffff, MIN32 = -0x80000000;
  const i16 = (x) => (x << 16) >> 16;
  const sat = (v) => (v > MAX16 ? MAX16 : v < MIN16 ? MIN16 : v);
  const add = (a, b) => sat(a + b);
  const sub = (a, b) => sat(a - b);
  const negate = (v) => (v === MIN16 ? MAX16 : -v);
  function shr(val, s) {
    if (s < 0) return shl(val, s < -16 ? 16 : -s);
    if (s > 14) return val < 0 ? -1 : 0;
    return val >> s;
  }
  function shl(val, s) {
    if (s < 0) return shr(val, s < -16 ? 16 : -s);
    const r = Math.imul(1 << (s & 31), val);
    if ((s < 16 || val === 0) && r - i16(r) === 0) return i16(r);
    return val < 1 ? MIN16 : MAX16;
  }
  function mult(a, b) {
    let r = (a * b) >> 15;
    if (r & 0x10000) r |= ~0xffff;
    return sat(r);
  }
  const lMult = (a, b) => { const r = a * b; return r !== 0x40000000 ? r * 2 : MAX32; };
  function lAdd(a, b) {
    const r = (a + b) | 0;
    if (((a ^ b) & MIN32) === 0 && ((r ^ a) & MIN32) !== 0) return a < 0 ? MIN32 : MAX32;
    return r;
  }
  const lMac = (acc, a, b) => lAdd(acc, lMult(a, b));
  function lShr(val, s) {
    if (s < 0) return lShl(val, s < -32 ? 32 : -s);
    if (s > 30) return val < 0 ? -1 : 0;
    return val >> s;
  }
  function lShl(val, s) {
    if (s <= 0) return lShr(val, s < -32 ? 32 : -s);
    let v = val;
    for (;;) {
      if (v > 0x3fffffff) return MAX32;
      if (v < -0x40000000) return MIN32;
      v *= 2; s -= 1;
      if (s <= 0) return v;
    }
  }
  const extractH = (v) => i16(v >> 16);
  const extractL = (v) => i16(v);
  const lMult0 = (a, b) => a * b;

  // ---- bitstream ----
  function Reader(data, totalBits) {
    this.d = data; this.pos = 0; this.rem = 0; this.word = 0; this.total = totalBits; this.bit = 0;
  }
  Reader.prototype.readBit = function () {
    if (this.rem === 0) { this.word = this.d[this.pos++]; this.rem = 16; }
    this.rem = sub(this.rem, 1);
    this.bit = shr(this.word, this.rem) & 1;
  };
  Reader.prototype.readBits = function (n) {
    let v = 0;
    for (let i = 0; i < n; i++) { this.readBit(); v = add(shl(v, 1), this.bit); }
    return v;
  };

  // ---- decoder ----
  const NOISE_GAINS = [0x16a1, 0x2000, 0x5a82];
  function Decoder(bitrate) {
    if (bitrate < 4800 || bitrate > 32000 || bitrate % 800) throw new Error('Unsupported bitrate ' + bitrate);
    this.bitsPerFrame = (bitrate / 50) | 0;
    this.frameWords = (bitrate / 800) | 0;
    this.ns = bitrate >= 16000 ? 14 : bitrate >= 12000 ? 12 : bitrate >= 9600 ? 10 : 8;
    this.prng = [1, 1, 1, 1];
    this.synthMem = new Int16Array(160);
  }
  function noisePrng(st) {
    let v = extractL(lAdd(st[0], st[3]));
    if (v & 0x8000) v = add(v, 1);
    st[3] = st[2]; st[2] = st[1]; st[1] = st[0]; st[0] = v;
    return v;
  }
  function inverseQuantize(symbol, digits, step) {
    let nz = 0;
    const divisor = add(T.QUANT_INV_STEP[step], 1), stepSize = T.QUANT_STEP_SIZE[step];
    const nd = sub(T.QUANT_LEVELS_M1[step], 1);
    if (nd >= 0) {
      let val = symbol;
      for (let j = nd; j >= 0; j--) {
        const q = mult(val, stepSize);
        const rem = sub(val, extractL(lMult0(q, divisor)));
        digits[j] = rem; if (rem !== 0) nz = add(nz, 1);
        val = q;
      }
      return nz;
    }
    return 0;
  }
  function searchThreshold(gains, ns, budget) {
    let thresh = -32, step = 32;
    for (;;) {
      const cand = add(thresh, step);
      let cost = 0;
      for (let i = 0; i < ns; i++) {
        let q = shr(sub(cand, gains[i]), 1); if (q < 0) q = 0; if (sub(q, 7) > 0) q = 7;
        cost = add(cost, T.BIT_ALLOC_COST[q]);
      }
      if (sub(cost, sub(budget, 0x20)) >= 0) thresh = cand;
      step = shr(step, 1);
      if (step <= 0) break;
    }
    return thresh;
  }
  function computeAlloc(alloc, gains, ns, th) {
    for (let i = 0; i < ns; i++) {
      let q = shr(sub(th, gains[i]), 1); if (q < 0) q = 0; if (sub(q, 7) > 0) q = 7; alloc[i] = q;
    }
  }
  function optimizeAlloc(alloc, scratch, gains, budget, ns, iters, th) {
    let incCost = 0;
    for (let i = 0; i < ns; i++) incCost = add(incCost, T.BIT_ALLOC_COST[alloc[i]]);
    const dec = alloc.slice(0, ns), inc = alloc.slice(0, ns);
    let decCost = incCost; const maxIter = iters - 1;
    let low = iters, high = iters; const log = new Int16Array(32);
    for (let it = 0; it < maxIter; it++) {
      const bal = sub(add(decCost, incCost), shl(budget, 1));
      if (bal < 1) {
        let bi = 0, bm = 99;
        for (let i = 0; i < ns; i++) if (dec[i] > 0) {
          const m = sub(sub(th, gains[i]), shl(dec[i], 1));
          if (sub(m, bm) < 0) { bi = i; bm = m; }
        }
        low = sub(low, 1); log[low] = bi;
        decCost = sub(decCost, T.BIT_ALLOC_COST[dec[bi]]); dec[bi] = sub(dec[bi], 1);
        decCost = add(decCost, T.BIT_ALLOC_COST[dec[bi]]);
      } else {
        let bi = 0, bm = -99;
        for (let i = ns - 1; i >= 0; i--) if (sub(inc[i], 7) < 0) {
          const m = sub(sub(th, gains[i]), shl(inc[i], 1));
          if (sub(m, bm) > 0) { bm = m; bi = i; }
        }
        log[high] = bi; high = add(high, 1);
        if (sub(inc[bi], 7) < 0) {
          incCost = sub(incCost, T.BIT_ALLOC_COST[inc[bi]]); inc[bi] = add(inc[bi], 1);
          incCost = add(incCost, T.BIT_ALLOC_COST[inc[bi]]);
        }
      }
    }
    for (let i = 0; i < ns; i++) alloc[i] = dec[i];
    for (let o = 0, l = low; o < maxIter; o++, l++) scratch[o] = log[l];
  }

  Decoder.prototype.decodeGains = function (bs, ns, sf, gains) {
    const init = sub(bs.readBits(5), 7); bs.total = sub(bs.total, 5);
    const diff = new Int16Array(14);
    let base = 23;
    for (let d = 0; d < ns - 1; d++) {
      let node = 0;
      for (;;) {
        bs.readBit();
        node = T.GAIN_HUFFMAN_TREE[(node + base) * 2 + (bs.bit === 0 ? 0 : 1)];
        bs.total = sub(bs.total, 1);
        if (node <= 0) break;
      }
      diff[d] = negate(node); base += 23;
    }
    gains[0] = init;
    for (let i = 0; i < ns - 1; i++) gains[i + 1] = extractL(lAdd(lAdd(gains[i], diff[i]), -12));
    let cost = 0, maxEff = 0;
    for (let i = 0; i < ns; i++) {
      const eff = extractL(lAdd(gains[i], 0x18));
      if (sub(eff, maxEff) > 0) maxEff = eff;
      cost = add(cost, T.SCALE_FACTOR_BITS[eff]);
    }
    let sp = 9, cc = sub(cost, 8), gc = sub(maxEff, 0x1c);
    for (;;) {
      if (cc < 0 && gc < 1) break;
      sp = sub(sp, 1); cost = shr(cost, 1); maxEff = sub(maxEff, 2);
      cc = sub(cost, 8); gc = sub(maxEff, 0x1c);
      if (sp < 0) break;
    }
    const off = i16(sp * 2 + 0x18);
    for (let i = 0; i < ns; i++) sf[i] = T.SCALE_FACTOR_BITS[extractL(lAdd(gains[i], off))];
    return sp;
  };

  Decoder.prototype.decodeSubframes = function (bs, ns, sf, alloc, out) {
    let error = false;
    const setErr = (sb) => { for (let i = sb; i < ns; i++) alloc[i] = 7; };
    const digits = new Int16Array(6);
    for (let sb = 0; sb < ns; sb++) {
      const step = alloc[sb], scale = sf[sb], ob = sb * 20;
      for (let k = 0; k < 20; k++) out[ob + k] = 0;
      if (sub(step, 7) < 0 && !error) {
        const tree = T['CODEBOOK_TREE_' + step];
        const nsf = T.QUANT_NUM_COEFF[step], nl = T.QUANT_LEVELS_M1[step];
        let pos = ob;
        subframes: for (let s = 0; s < nsf; s++) {
          if (bs.total < 1) { error = true; setErr(sb); break; }
          let node = 0;
          for (;;) {
            if (bs.total < 1) { error = true; setErr(sb); for (let k = 0; k < 20; k++) out[ob + k] = 0; break subframes; }
            bs.readBit();
            node = tree[node * 2 + (bs.bit === 0 ? 0 : 1)];
            bs.total = sub(bs.total, 1);
            if (node <= 0) break;
          }
          digits.fill(0);
          const nz = inverseQuantize(negate(node), digits, step);
          if (sub(bs.total, nz) < 0) { error = true; setErr(sb); for (let k = 0; k < 20; k++) out[ob + k] = 0; break; }
          let signs = 0, mask = 0;
          if (nz !== 0) {
            for (let q = 0; q < nz; q++) { bs.readBit(); signs = add(shl(signs, 1), bs.bit); bs.total = sub(bs.total, 1); }
            mask = shl(1, sub(nz, 1));
          }
          for (let j = 0; j < nl; j++) {
            let smp = extractL(lShr(lMult0(scale, T.QUANT_RECON_LEVELS[step * 16 + digits[j]]), 12));
            if (smp !== 0) { if (((mask & 0xffff) & (signs & 0xffff)) === 0) smp = negate(smp); mask = shr(mask, 1); }
            out[pos++] = smp;
          }
        }
      } else if (error) alloc[sb] = 7;

      const cs = alloc[sb];
      if (cs >= 5 && cs <= 7) {
        const lvl = mult(scale, NOISE_GAINS[cs - 5]), neg = negate(lvl), always = cs === 7;
        for (let half = 0; half < 2; half++) {
          let p = noisePrng(this.prng);
          for (let k = half * 10; k < half * 10 + 10; k++) {
            if (always || out[ob + k] === 0) { out[ob + k] = (p & 1) ? lvl : neg; p = shr(p, 1); }
          }
        }
      }
    }
    if (error) bs.total = sub(bs.total, 1);
  };

  Decoder.prototype.decodeFrame = function (words, pcm) {
    const ns = this.ns, bs = new Reader(words, this.bitsPerFrame);
    const sb = new Int16Array(320), gains = new Int16Array(14), sf = new Int16Array(14);
    const sp = this.decodeGains(bs, ns, sf, gains);
    const fp = bs.readBits(4); bs.total = sub(bs.total, 4);
    const alloc = new Int16Array(14), scratch = new Int16Array(32);
    let rem = bs.total;
    const budget = sub(rem, 0x140) > 0 ? add(shr(extractL(lMult0(sub(rem, 0x140), 5)), 3), 0x140) : rem;
    const th = searchThreshold(gains, ns, budget);
    computeAlloc(alloc, gains, ns, th);
    optimizeAlloc(alloc, scratch, gains, budget, ns, 16, th);
    for (let r = fp, i = 0; r > 0; r = sub(r, 1), i++) alloc[scratch[i]] = add(alloc[scratch[i]], 1);
    this.decodeSubframes(bs, ns, sf, alloc, sb);
    synthesize(sb, this.synthMem, pcm, sp);
  };

  // ---- filterbank + synthesis ----
  function butterfly16(src, dst, n, stage) {
    const gs = shr(n, stage), ng = shl(1, stage); let sp = 0;
    for (let g = 0; g < ng; g++) {
      let f = g * gs, b = g * gs + gs;
      while (f < b) { const a = src[sp], c = src[sp + 1]; sp += 2; b--; dst[f++] = add(a, c); dst[b] = add(a, negate(c)); }
    }
  }
  function reconstruct(src, dst, n, stage, co) {
    const gs = shr(n, stage), ng = shl(1, stage), h = gs >> 1;
    for (let g = 0; g < ng; g++) {
      let s1 = g * gs, s2 = g * gs + h, f = g * gs, b = g * gs + gs, ci = 0;
      while (f < b) {
        const a = src[s1], bb = src[s1 + 1], c = src[s2], d = src[s2 + 1]; s1 += 2; s2 += 2;
        const c0 = co[ci], c1 = co[ci + 1], c2 = co[ci + 2], c3 = co[ci + 3]; ci += 4;
        const A = extractH(lShl(lMac(lMac(0, c0, a), negate(c1), c), 1));
        const B = extractH(lShl(lMac(lMac(0, c1, a), c0, c), 1));
        const C = extractH(lShl(lMac(lMac(0, c2, bb), c3, d), 1));
        const D = extractH(lShl(lMac(lMac(0, c3, bb), negate(c2), d), 1));
        dst[f] = A; dst[f + 1] = C; dst[b - 1] = B; dst[b - 2] = D; f += 2; b -= 2;
      }
    }
  }
  function inverseFB(input, output) {
    const n = 320, A = new Int16Array(320), B = new Int16Array(320);
    let sp = 0, f = 0, b = n;
    while (f < b) {
      const a = input[sp], c = input[sp + 1]; sp += 2;
      const s = extractL(lShr(lAdd(a, c), 1)), d = extractL(lShr(lAdd(a, -c), 1));
      b--; A[f++] = s; A[b] = d;
    }
    butterfly16(A, B, n, 1); butterfly16(B, A, n, 2); butterfly16(A, B, n, 3); butterfly16(B, A, n, 4);
    const M = T.COSINE_MOD_MATRIX;
    for (let g = 0; g < 32; g++) for (let k = 0; k < 10; k++) {
      let acc = 0;
      for (let j = 0; j < 10; j++) acc = lMac(acc, A[g * 10 + j], M[k + j * 10]);
      B[g * 10 + k] = extractH(lShr(acc, 1));
    }
    A.set(B);
    reconstruct(A, B, n, 4, T.FILTERBANK_COEFF_0); reconstruct(B, A, n, 3, T.FILTERBANK_COEFF_1);
    reconstruct(A, B, n, 2, T.FILTERBANK_COEFF_2); reconstruct(B, A, n, 1, T.FILTERBANK_COEFF_3);
    reconstruct(A, output, n, 0, T.FILTERBANK_COEFF_4);
    for (let i = 0; i < n; i++) output[i] = shl(output[i], 1);
  }
  function synthesize(sb, mem, out, sp) {
    const n = 320, h = 160, F = new Int16Array(320), W = T.SYNTH_OVERLAP_OFFSETS;
    inverseFB(sb, F);
    if (sp > 0) for (let i = 0; i < n; i++) F[i] = shr(F[i], sp);
    else if (sp < 0) { const s = negate(sp); for (let i = 0; i < n; i++) F[i] = shl(F[i], s); }
    for (let k = 0; k < h; k++) out[k] = extractH(lShl(lMac(lMac(0, W[k], F[h - 1 - k]), W[n - 1 - k], mem[k]), 2));
    for (let k = 0; k < h; k++) out[h + k] = extractH(lShl(lMac(lMac(0, W[h + k], F[k]), negate(W[h - 1 - k]), mem[h - 1 - k]), 2));
    for (let i = 0; i < h; i++) mem[i] = F[h + i];
  }


  // ================= ENCODER (port of encoder.rs / analysis.rs / forward filterbank) =================
  function computeBitAllocForFrame(rem, ns, gains, alloc, scratch) {
    const budget = sub(rem, 0x140) > 0 ? add(shr(extractL(lMult0(sub(rem, 0x140), 5)), 3), 0x140) : rem;
    const th = searchThreshold(gains, ns, budget);
    computeAlloc(alloc, gains, ns, th);
    optimizeAlloc(alloc, scratch, gains, budget, ns, 16, th);
  }
  const lSub = (a, b) => {
    const r = (a - b) | 0;
    if (((a ^ b) & MIN32) !== 0 && ((r ^ a) & MIN32) !== 0) return a < 0 ? MIN32 : MAX32;
    return r;
  };
  const absS = (v) => (v === MIN16 ? MAX16 : v < 0 ? -v : v);
  function normS(v) {
    if (v === 0) return 0; if (v === -1) return 15;
    let u = (v < 0 ? ~v : v) & 0xffff, c = 0;
    while (u < 0x4000) { u = (u << 1) & 0xffff; c++; }
    return c;
  }
  function fwdButterfly(src, dst, n, stage) {
    const gs = n >> stage, ng = 1 << stage; let sp = 0;
    for (let g = 0; g < ng; g++) {
      let f = g * gs, b = g * gs + gs;
      while (f < b) {
        const a = lShr(src[sp], 1), c = lShr(src[sp + 1], 1); sp += 2; b--;
        dst[f++] = extractL(lAdd(a, c)); dst[b] = extractL(lSub(a, c));
      }
    }
  }
  function fwdReconstruct(src, dst, n, stage, co) {
    const gs = shr(n, stage), ng = shl(1, stage), h = gs >> 1;
    for (let g = 0; g < ng; g++) {
      let s1 = g * gs, s2 = g * gs + h, f = g * gs, b = g * gs + gs, ci = 0;
      while (f < b) {
        const a = src[s1], bb = src[s1 + 1], c = src[s2], d = src[s2 + 1]; s1 += 2; s2 += 2;
        const c0 = co[ci], c1 = co[ci + 1], c2 = co[ci + 2], c3 = co[ci + 3]; ci += 4;
        dst[f] = extractH(lMac(lMac(0, c0, a), negate(c1), c));
        dst[f + 1] = extractH(lMac(lMac(0, c2, bb), c3, d));
        dst[b - 1] = extractH(lMac(lMac(0, c1, a), c0, c));
        dst[b - 2] = extractH(lMac(lMac(0, c3, bb), negate(c2), d));
        f += 2; b -= 2;
      }
    }
  }
  function forwardFB(input, output) {
    const n = 320, A = new Int16Array(320), B = new Int16Array(320);
    fwdButterfly(input, A, n, 0); fwdButterfly(A, B, n, 1); fwdButterfly(B, A, n, 2);
    fwdButterfly(A, B, n, 3); fwdButterfly(B, A, n, 4);
    const M = T.FWD_COSINE_MOD_MATRIX;
    for (let g = 0; g < 32; g++) for (let k = 0; k < 10; k++) {
      let acc = 0;
      for (let j = 0; j < 10; j++) acc = lMac(acc, A[g * 10 + j], M[k + j * 10]);
      B[g * 10 + k] = extractH(acc);
    }
    A.set(B);
    fwdReconstruct(A, B, n, 4, T.FWD_FILTERBANK_COEFF_0); fwdReconstruct(B, A, n, 3, T.FWD_FILTERBANK_COEFF_1);
    fwdReconstruct(A, B, n, 2, T.FWD_FILTERBANK_COEFF_2); fwdReconstruct(B, A, n, 1, T.FWD_FILTERBANK_COEFF_3);
    fwdReconstruct(A, output, n, 0, T.FWD_FILTERBANK_COEFF_4);
  }
  function analysis(pcm, mem, out) {
    const n = 320, h = 160, W = T.ANALYSIS_WINDOW, w = new Int16Array(320);
    for (let k = 0; k < h; k++) w[k] = extractH(lMac(lMac(0, W[h - 1 - k], mem[h - 1 - k]), W[h + k], mem[h + k]));
    for (let k = 0; k < h; k++) w[h + k] = extractH(lMac(lMac(0, W[n - 1 - k], pcm[k]), negate(W[k]), pcm[n - 1 - k]));
    mem.set(pcm.subarray(0, n));
    let mx = 0;
    for (let i = 0; i < n; i++) { const a = absS(w[i]); if (sub(a, mx) > 0) mx = a; }
    let sp;
    if (sub(mx, 14000) >= 0) sp = 0;
    else {
      const adj = sub(mx, 0x1b6) < 0 ? add(mx, 1) : mx;
      const nv = normS(extractL(lShr(lMult(adj, 0x2573), 0x14)));
      sp = nv === 0 ? 9 : sub(nv, 6);
    }
    let sum = 0;
    for (let i = 0; i < n; i++) sum = lAdd(sum, absS(w[i]));
    if (mx < lShr(sum, 7)) sp = sub(sp, 1);
    if (sp > 0) for (let i = 0; i < n; i++) w[i] = shl(w[i], sp);
    else if (sp < 0) { const s = negate(sp); for (let i = 0; i < n; i++) w[i] = shr(w[i], s); }
    forwardFB(w, out);
    return sp;
  }
  function Writer(data) { this.d = data; this.pos = 0; this.free = 16; this.acc = 0; }
  Writer.prototype.write = function (value, width) {
    let rem = width;
    const mask = width >= 16 ? 0xffff : (1 << width) - 1;
    let val = value & 0xffff & mask;
    while (rem > 0) {
      if (rem >= this.free) {
        const sh = rem - this.free, bf = this.free >= 16 ? 0xffff : (1 << this.free) - 1;
        this.acc = (this.acc | ((val >>> sh) & bf)) & 0xffff;
        if (this.pos >= this.d.length) return;
        this.d[this.pos++] = i16(this.acc);
        rem = sub(rem, this.free);
        val &= rem >= 16 ? 0xffff : (1 << rem) - 1;
        this.acc = 0; this.free = 16;
      } else {
        this.acc = (this.acc | (val << (this.free - rem))) & 0xffff;
        this.free = sub(this.free, rem); rem = 0;
      }
    }
  };
  Writer.prototype.flush = function () {
    if (this.free < 16 && this.pos < this.d.length) { this.d[this.pos++] = i16(this.acc); this.acc = 0; this.free = 16; }
  };
  function spFromGains(g, ns) {
    let cost = 0, mx = 0;
    for (let i = 0; i < ns; i++) {
      const e = extractL(lAdd(g[i], 0x18));
      if (sub(e, mx) > 0) mx = e;
      cost = add(cost, T.SCALE_FACTOR_BITS[e]);
    }
    let sp = 9, cc = sub(cost, 8), gc = sub(mx, 0x1c);
    for (;;) {
      if (cc < 0 && gc < 1) break;
      sp = sub(sp, 1); cost = shr(cost, 1); mx = sub(mx, 2); cc = sub(cost, 8); gc = sub(mx, 0x1c);
      if (sp < 0) break;
    }
    return sp;
  }
  function encodeGains(sb, sp, ns, gi, codes, widths) {
    for (let s = 0; s < ns; s++) {
      const base = s * 20; let e = 0;
      for (let j = 0; j < 20; j++) e = lAdd(e, sb[base + j] * sb[base + j]);
      let sc = 0;
      while ((e & 0x7fff0000) !== 0) { e = lShr(e, 1); sc = add(sc, 1); }
      let c1 = lSub(e, 0x7fff), c2 = add(sc, 0xf);
      while (c1 < 1 && c2 >= 0) { e = lShl(e, 1); c1 = lSub(e, 0x7fff); sc = i16(sc - 1); c2 = add(sc, 0xf); }
      e = lShr(e, 1);
      if (lSub(e, 0x7123) >= 0) sc = add(sc, 1);
      const sp2 = extractL(lShl(sp, 1));
      gi[s] = extractL(lSub(lAdd(0x23, lSub(sc, sp2)), 0x18));
    }
    for (let i = ns - 2; i >= 0; i--) { const fl = sub(gi[i + 1], 0xb); if (sub(gi[i], fl) < 0) gi[i] = fl; }
    if (sub(gi[0], -6) < 0) gi[0] = -6;
    if (sub(gi[0], 24) > 0) gi[0] = 24;
    widths[0] = 5; codes[0] = add(gi[0], 7); let used = 5;
    for (let s = 1; s < ns; s++) { if (sub(gi[s], -15) < 0) gi[s] = -15; if (sub(gi[s], 24) > 0) gi[s] = 24; }
    let base = 24;
    for (let s = 0; s < ns - 1; s++) {
      const bd = sub(sub(gi[s + 1], gi[s]), -12), cl = bd < 0 ? 0 : bd;
      gi[s + 1] = add(add(gi[s], cl), -12);
      const w = T.GAIN_HUFFMAN_BIT_WIDTHS[cl + base];
      codes[s + 1] = T.GAIN_HUFFMAN_CODES[cl + base]; widths[s + 1] = w; used = add(used, w);
      base += 24;
    }
    return used;
  }
  function selectFrameParam(alloc, scratch, ns, budget) {
    let cost = 0; const w = alloc.slice(0, ns);
    for (let i = 0; i < ns; i++) cost = add(cost, T.BIT_ALLOC_COST[alloc[i]]);
    if (sub(cost, budget) <= 0) return 0;
    for (let k = 0; k < 15; k++) {
      const s = scratch[k];
      if (s >= ns) break;
      if (sub(w[s], 7) < 0) { cost = sub(cost, T.BIT_ALLOC_COST[w[s]]); w[s] = add(w[s], 1); cost = add(cost, T.BIT_ALLOC_COST[w[s]]); }
      if (sub(cost, budget) <= 0) return add(k, 1);
    }
    return 15;
  }
  function fwdQuantize(sb, pos, nl, step, gain) {
    const mxl = T.QUANT_INV_STEP[step], div = add(mxl, 1), rnd = T.QUANT_ROUNDING[step];
    const sbg = gain >= 0 && gain < 64 ? T.QUANT_SCALE_BY_GAIN[gain] : 0;
    const qs = extractL(lShr(lShr(lAdd(lShr(lMult(T.QUANT_SCALE_FACTOR[step], sbg), 1), 0x1000), 0xd), 2));
    let sym = 0, signs = 0, ns = 0;
    for (let j = 0; j < nl; j++) {
      const smp = sb[pos + j];
      let lvl = extractL(lShr(lAdd(lShr(lMult(absS(smp), qs), 1), rnd), 0xd));
      if (sub(lvl, mxl) > 0) lvl = mxl;
      if (lvl !== 0) { ns = add(ns, 1); signs = shl(signs, 1); if (smp > 0) signs = add(signs, 1); }
      sym = add(extractL(lShr(lMult(sym, div), 1)), lvl);
    }
    return [sym, signs, ns];
  }
  function Encoder(bitrate) {
    if (bitrate < 4800 || bitrate > 32000 || bitrate % 800) throw new Error('Unsupported bitrate ' + bitrate);
    this.bitrate = bitrate; this.bitsPerFrame = (bitrate / 50) | 0; this.frameWords = (bitrate / 800) | 0;
    this.ns = bitrate >= 16000 ? 14 : bitrate >= 12000 ? 12 : bitrate >= 9600 ? 10 : 8;
    this.mem = new Int16Array(320);
  }
  Encoder.prototype.encodeFrame = function (pcm, out) {
    out.fill(0);
    const ns = this.ns, sb = new Int16Array(320);
    const sp = analysis(pcm, this.mem, sb);
    const gi = new Int16Array(14), codes = new Int16Array(14), widths = new Int16Array(14);
    const used = encodeGains(sb, sp, ns, gi, codes, widths);
    const dsp = spFromGains(gi, ns);
    const rem = sub(sub(this.bitsPerFrame, used), 4);
    const alloc = new Int16Array(14), scratch = new Int16Array(32);
    computeBitAllocForFrame(rem, ns, gi, alloc, scratch);
    const fp = selectFrameParam(alloc, scratch, ns, rem);
    for (let r = fp, i = 0; r > 0; r = sub(r, 1), i++) alloc[scratch[i]] = add(alloc[scratch[i]], 1);
    // The decoder rescales the spectrum by its own shift (dsp, derived from the gains), not by the
    // analysis shift (sp). Bring the coefficients to the decoder's scale before quantising;
    // without this, frames with sp != dsp decode 6 dB too loud or too soft.
    const d = sub(dsp, sp);
    if (d > 0) for (let i = 0; i < 320; i++) sb[i] = shl(sb[i], d);
    else if (d < 0) for (let i = 0; i < 320; i++) sb[i] = shr(sb[i], negate(d));
    const off = add(shl(dsp, 1), 0x18);
    for (let i = 0; i < ns; i++) gi[i] = add(gi[i], off);
    for (let s = 0; s < ns; s++) {
      const sh = shr(sub(gi[s], 0x27), 1);
      if (sh > 0) {
        for (let j = 0; j < 20; j++) sb[s * 20 + j] = extractL(lShr(lShr(lAdd(lShl(sb[s * 20 + j], 0x10), 0x8000), sh), 0x10));
        gi[s] = sub(gi[s], shl(sh, 1));
      }
    }
    const bw = new Writer(out);
    for (let s = 0; s < ns; s++) bw.write(codes[s], widths[s]);
    bw.write(fp, 4);
    for (let s = 0; s < ns; s++) {
      const step = alloc[s];
      if (sub(step, 7) >= 0) continue;
      const nsf = T.QUANT_NUM_COEFF[step], nl = T.QUANT_LEVELS_M1[step];
      const C = T['FWD_CODEBOOK_CODES_' + step], Wd = T['FWD_CODEBOOK_WIDTHS_' + step];
      let pos = s * 20;
      for (let f = 0; f < nsf; f++) {
        const q = fwdQuantize(sb, pos, nl, step, gi[s]); pos += nl;
        bw.write(C[q[0]], Wd[q[0]]);
        if (q[2] > 0) bw.write(q[1], q[2]);
      }
    }
    bw.flush();
  };
  // Encode Int16Array PCM (16 kHz mono) to raw frames; returns Uint8Array of frame bytes.
  function encodePCM(pcm, bitrate) {
    const enc = new Encoder(bitrate), nf = Math.floor(pcm.length / 320), fw = enc.frameWords;
    const out = new Uint8Array(nf * fw * 2), words = new Int16Array(fw);
    for (let f = 0; f < nf; f++) {
      enc.encodeFrame(pcm.subarray(f * 320, f * 320 + 320), words);
      for (let j = 0; j < fw; j++) { out[(f * fw + j) * 2] = words[j] & 255; out[(f * fw + j) * 2 + 1] = (words[j] >> 8) & 255; }
    }
    return out;
  }
  // Decode raw frames (no header) back to PCM
  function decodeFrames(bytes, bitrate) {
    const dec = new Decoder(bitrate), fb = dec.frameWords * 2, nf = Math.floor(bytes.length / fb);
    const out = new Int16Array(nf * 320), words = new Int16Array(dec.frameWords), pcm = new Int16Array(320);
    for (let f = 0; f < nf; f++) {
      for (let j = 0; j < dec.frameWords; j++) words[j] = i16(bytes[f * fb + 2 * j] | (bytes[f * fb + 2 * j + 1] << 8));
      dec.decodeFrame(words, pcm); out.set(pcm, f * 320);
    }
    return out;
  }
  const GP_HEADER = [0x00,0xff,0x00,0xff,0x47,0x45,0x4e,0x45,0x52,0x41,0x4c,0x50,0x4c,0x55,0x53,0x20,0x53,0x50,0x00,0x00,0xfe,0x02,0x60,0x00,0x10,0x00,0x80,0x3e,0x00,0x00,0x80,0x3e,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x01,0x00,0x00,0x00,0x00,0x00,0x00];
  // Wrap frames as a Timio file: GENERALPLUS header + u32 (len+2) + u16 bitrate + frames
  function timioFile(frames, bitrate) {
    const out = new Uint8Array(48 + 6 + frames.length);
    out.set(GP_HEADER, 0);
    const dv = new DataView(out.buffer);
    dv.setUint32(48, frames.length + 2, true); dv.setUint16(52, bitrate, true);
    out.set(frames, 54);
    return out;
  }

  // ---- file level ----
  function decodeFile(bytes) {
    let off = 0;
    const tag = String.fromCharCode.apply(null, bytes.subarray(4, 15));
    if (bytes.length > 54 && tag === 'GENERALPLUS') off = 48; // Timio / GeneralPlus wrapper
    const dv = new DataView(bytes.buffer, bytes.byteOffset + off);
    if (bytes.length - off < 6) throw new Error('File too small');
    const dataLen = dv.getUint32(0, true), bitrate = dv.getUint16(4, true);
    const dec = new Decoder(bitrate), fb = dec.frameWords * 2;
    const payload = bytes.length - off - 6, len = Math.min(payload, dataLen), nf = Math.floor(len / fb);
    if (nf < 1) throw new Error('No audio frames found');
    const out = new Int16Array(nf * 320), words = new Int16Array(dec.frameWords), pcm = new Int16Array(320);
    for (let f = 0; f < nf; f++) {
      const base = off + 6 + f * fb;
      for (let j = 0; j < dec.frameWords; j++) words[j] = i16(bytes[base + 2 * j] | (bytes[base + 2 * j + 1] << 8));
      dec.decodeFrame(words, pcm);
      out.set(pcm, f * 320);
    }
    return { samples: out, sampleRate: 16000, bitrate, timio: off === 48 };
  }
  function toWav(samples, rate) {
    const buf = new ArrayBuffer(44 + samples.length * 2), v = new DataView(buf);
    const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); w(8, 'WAVEfmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    w(36, 'data'); v.setUint32(40, samples.length * 2, true);
    new Int16Array(buf, 44).set(samples);
    return new Uint8Array(buf);
  }
  function init(tables) {
    T = {};
    for (const k in tables) T[k] = Int16Array.from(tables[k], (x) => i16(x));
  }
  const A18 = { init, decodeFile, toWav, encodePCM, decodeFrames, timioFile };
  if (typeof module !== 'undefined') module.exports = A18; else root.A18 = A18;
})(this);
