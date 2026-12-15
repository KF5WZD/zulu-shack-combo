/* Zulu Shack: data-mode modem engine (no UI).
   PSK31 / PSK63 / PSK125 (BPSK and QPSK) and RTTY (Baudot, 45.45 / 50 / 75 baud).
   Built to the same on-air formats FLDIGI uses, so contacts with FLDIGI stations work.
   Works in the browser (window.DM) and in Node (module.exports) for testing. */
(function (root) {
  "use strict";
  var TAU = Math.PI * 2;

  /* ---------------- PSK varicode (G3PLX) ---------------- */
  var VARI = ["1010101011","1011011011","1011101101","1101110111","1011101011","1101011111","1011101111","1011111101","1011111111","11101111","11101","1101101111","1011011101","11111","1101110101","1110101011","1011110111","1011110101","1110101101","1110101111","1101011011","1101101011","1101101101","1101010111","1101111011","1101111101","1110110111","1101010101","1101011101","1110111011","1011111011","1101111111","1","111111111","101011111","111110101","111011011","1011010101","1010111011","101111111","11111011","11110111","101101111","111011111","1110101","110101","1010111","110101111","10110111","10111101","11101101","11111111","101110111","101011011","101101011","110101101","110101011","110110111","11110101","110111101","111101101","1010101","111010111","1010101111","1010111101","1111101","11101011","10101101","10110101","1110111","11011011","11111101","101010101","1111111","111111101","101111101","11010111","10111011","11011101","10101011","11010101","111011101","10101111","1101111","1101101","101010111","110110101","101011101","101110101","101111011","1010101101","111110111","111101111","111111011","1010111111","101101101","1011011111","1011","1011111","101111","101101","11","111101","1011011","101011","1101","111101011","10111111","11011","111011","1111","111","111111","110111111","10101","10111","101","110111","1111011","1101011","11011111","1011101","111010101","1010110111","110111011","1010110101","1011010111","1110110101"];
  var VDEC = {}; VARI.forEach(function (c, i) { VDEC[parseInt(c, 2)] = i; });

  function parity(x) { x ^= x >> 16; x ^= x >> 8; x ^= x >> 4; x ^= x >> 2; x ^= x >> 1; return x & 1; }
  var K_POLY1 = 0x17, K_POLY2 = 0x19; // K=5 convolutional code used by FLDIGI QPSK
  function convOut(sh) { return parity(sh & K_POLY1) | (parity(sh & K_POLY2) << 1); }

  /* QPSK: encoder symbol -> phase change (radians). Same table FLDIGI uses (USB, not reversed). */
  var QROT = [Math.PI, -Math.PI / 2, 0, Math.PI / 2];

  function pskBits(text) {
    var out = [];
    for (var i = 0; i < text.length; i++) {
      var c = text.charCodeAt(i); if (c === 10) { pushCode(out, VARI[13]); c = 10; }
      if (c > 127) c = 63;
      pushCode(out, VARI[c]);
    }
    return out;
  }
  function pushCode(out, code) { for (var j = 0; j < code.length; j++) out.push(code.charCodeAt(j) - 48); out.push(0, 0); }

  function pskPreLen(baud) { return Math.round(32 * baud / 31.25); }

  /* Build the transmit audio for a PSK message. opts: {baud, qpsk, freq, sr, amp} */
  function pskTx(text, o) {
    var sr = o.sr, baud = o.baud || 31.25, f = o.freq || 1000, amp = o.amp == null ? 0.8 : o.amp;
    var n = pskPreLen(baud) * (o.qpsk ? 2 : 1), bits = [], i;
    for (i = 0; i < n; i++) bits.push(0);          // preamble: phase reversals
    bits = bits.concat(pskBits(text));
    for (i = 0; i < n; i++) bits.push(0);          // flush decoder
    var syms = [], sh = 0, ph = 0;                 // syms = absolute phase per symbol
    for (i = 0; i < bits.length; i++) {
      var rot;
      if (o.qpsk) { sh = ((sh << 1) | bits[i]) & 0x1f; rot = QROT[convOut(sh)]; }
      else rot = bits[i] ? 0 : Math.PI;
      ph += rot; syms.push(ph);
    }
    for (i = 0; i < n; i++) syms.push(ph);        // postamble: steady carrier
    var sps = sr / baud, total = Math.ceil((syms.length + 1) * sps), out = new Float32Array(total);
    var w = TAU * f / sr, prevI = 0, prevQ = 0, s, k = 0;
    for (s = 0; s <= syms.length; s++) {
      var curI, curQ;
      if (s < syms.length) { curI = Math.cos(syms[s]); curQ = Math.sin(syms[s]); } else { curI = 0; curQ = 0; }
      if (s === 0) { prevI = 0; prevQ = 0; }
      var end = Math.min(total, Math.round((s + 1) * sps)), start = k, len = end - start;
      for (; k < end; k++) {
        var t = (k - start) / len, a = 0.5 + 0.5 * Math.cos(Math.PI * t);
        var bi = prevI * a + curI * (1 - a), bq = prevQ * a + curQ * (1 - a);
        out[k] = amp * (bi * Math.cos(w * k) - bq * Math.sin(w * k));
      }
      prevI = curI; prevQ = curQ;
    }
    return out;
  }

  /* ---------------- shared DSP helpers ---------------- */
  function firLow(n, fc) { // fc = cutoff as fraction of sample rate
    var h = new Float64Array(n), m = (n - 1) / 2, sum = 0;
    for (var i = 0; i < n; i++) {
      var x = i - m, v = x === 0 ? 2 * fc : Math.sin(TAU * fc * x) / (Math.PI * x);
      v *= 0.42 - 0.5 * Math.cos(TAU * i / (n - 1)) + 0.08 * Math.cos(2 * TAU * i / (n - 1));
      h[i] = v; sum += v;
    }
    for (i = 0; i < n; i++) h[i] /= sum; return h;
  }
  function CFir(h) { this.h = h; this.n = h.length; this.bi = new Float64Array(h.length * 2); this.bq = new Float64Array(h.length * 2); this.p = 0; }
  CFir.prototype.run = function (i, q) {
    var n = this.n, p = this.p; this.bi[p] = this.bi[p + n] = i; this.bq[p] = this.bq[p + n] = q;
    this.p = (p + 1) % n; var si = 0, sq = 0, h = this.h, o = this.p;
    for (var k = 0; k < n; k++) { si += h[k] * this.bi[o + k]; sq += h[k] * this.bq[o + k]; }
    this.oi = si; this.oq = sq;
  };

  /* two cascaded running-sum (boxcar) filters: cheap low-pass before decimating */
  function Box2(n) { this.n = n; this.a = new Float64Array(n * 4); this.p = 0; this.s = [0, 0, 0, 0]; }
  Box2.prototype.run = function (i, q) {
    var n = this.n, a = this.a, p = this.p, s = this.s;
    s[0] += i - a[p]; a[p] = i; s[1] += q - a[n + p]; a[n + p] = q;
    var i1 = s[0] / n, q1 = s[1] / n;
    s[2] += i1 - a[2 * n + p]; a[2 * n + p] = i1; s[3] += q1 - a[3 * n + p]; a[3 * n + p] = q1;
    this.p = (p + 1) % n; this.oi = s[2] / n; this.oq = s[3] / n;
  };

  /* ---------------- PSK receiver ---------------- */
  function PskRx(o) {
    this.sr = o.sr; this.onChar = o.onChar || function () {}; this.onStat = o.onStat || function () {};
    this.afc = o.afc !== false; this.sql = o.sql == null ? (o.qpsk ? 0.2 : 0.3) : o.sql;
    this.setMode(o.baud || 31.25, !!o.qpsk); this.setFreq(o.freq || 1000);
  }
  PskRx.prototype.setMode = function (baud, qpsk) {
    this.baud = baud; this.qpsk = qpsk; this.ds = this.sr / (baud * 16); // input samples per sub-sample
    this.acc = 0; this.ai = 0; this.aq = 0; this.an = 0;
    this.pre = new Box2(Math.max(1, Math.round(this.ds)));
    this.fir = new CFir(firLow(65, 1.05 / 16)); // ~baud wide at 16 samples/symbol
    this.sync = new Float64Array(16); this.bin = 0; this.clk = 0; this.best = 8;
    this.prevI = 1; this.prevQ = 0; this.q = 0; this.sh = 0; this.lastBit = 1;
    this.vit = qpsk ? new Viterbi() : null; this.amp = 0; this.noise = 1e-6;
  };
  PskRx.prototype.setFreq = function (f) { this.freq = f; this.f0 = f; this.ph = this.ph || 0; };
  PskRx.prototype.process = function (x) {
    var w = TAU * this.freq / this.sr, ph = this.ph, ds = this.ds, pre = this.pre;
    for (var k = 0; k < x.length; k++) {
      var s = x[k]; pre.run(s * Math.cos(ph), -s * Math.sin(ph));
      ph += w; if (ph > TAU) ph -= TAU;
      this.acc += 1;
      if (this.acc >= ds) { this.acc -= ds; this.sub(pre.oi, pre.oq); w = TAU * this.freq / this.sr; }
    }
    this.ph = ph;
  };
  PskRx.prototype.sub = function (i, q) {
    this.fir.run(i, q); var zi = this.fir.oi, zq = this.fir.oq, a = Math.sqrt(zi * zi + zq * zq);
    var b = this.bin; this.sync[b] = 0.95 * this.sync[b] + 0.05 * a;
    this.bin = (b + 1) & 15;
    if (b === this.best) this.symbol(zi, zq, a);
  };
  PskRx.prototype.symbol = function (zi, zq, a) {
    // pick the strongest timing bin (slowly), with hysteresis
    var mx = 0, mb = this.best;
    for (var j = 0; j < 16; j++) if (this.sync[j] > mx) { mx = this.sync[j]; mb = j; }
    if (mb !== this.best && this.sync[mb] > this.sync[this.best] * 1.05) this.best = (this.best + (((mb - this.best + 24) & 15) - 8 > 0 ? 1 : -1) + 16) & 15;
    var di = zi * this.prevI + zq * this.prevQ, dq = zq * this.prevI - zi * this.prevQ; // z * conj(prev)
    this.prevI = zi; this.prevQ = zq;
    var m = Math.sqrt(di * di + dq * dq) + 1e-12, ci = di / m, cq = dq / m, pi, pq;
    // squaring (BPSK) or 4th power (QPSK) removes the data and leaves the frequency error
    var c2i = ci * ci - cq * cq, c2q = 2 * ci * cq;
    if (this.qpsk) { pi = c2i * c2i - c2q * c2q; pq = 2 * c2i * c2q; } else { pi = c2i; pq = c2q; }
    this.Ai = 0.9 * (this.Ai || 0) + 0.1 * pi; this.Aq = 0.9 * (this.Aq || 0) + 0.1 * pq;
    var conf = Math.sqrt(this.Ai * this.Ai + this.Aq * this.Aq), err = Math.atan2(this.Aq, this.Ai) / (this.qpsk ? 4 : 2);
    this.Si = 0.97 * (this.Si || 0) + 0.03 * pi; this.Sq = 0.97 * (this.Sq || 0) + 0.03 * pq;
    this.q = Math.sqrt(this.Si * this.Si + this.Sq * this.Sq); // signal quality 0..1 (noise sits near 0.1)
    this.amp = 0.9 * this.amp + 0.1 * a;
    if (this.afc) {
      var lim = this.baud * (this.qpsk ? 0.12 : 0.24);
      this.freq = Math.max(this.f0 - lim, Math.min(this.f0 + lim, this.freq + err * this.baud / TAU * 0.06 * conf));
    }
    var open = this.q >= this.sql;
    this.onStat(this.q, this.freq);
    if (this.qpsk) { var bit = this.vit.step(ci, cq); if (bit >= 0 && open) this.bit(bit); else if (!open) this.sh = 0; }
    else if (open) this.bit(ci > 0 ? 1 : 0); else this.sh = 0;
  };
  PskRx.prototype.bit = function (b) {
    this.sh = (this.sh << 1) | b;
    if ((this.sh & 3) === 0) {
      var code = this.sh >> 2; this.sh = 0;
      if (code && VDEC[code] != null) { var c = VDEC[code]; if (c !== 13) this.onChar(c === 10 ? "\n" : String.fromCharCode(c)); }
    } else if (this.sh > 0xfffff) this.sh = 0;
  };

  /* Viterbi decoder for the K=5 code, soft decisions from the phase change */
  function Viterbi() {
    this.D = 48; this.pm = new Float64Array(16); this.hist = []; // each entry: Int8Array(16) predecessor bit info
    for (var s = 1; s < 16; s++) this.pm[s] = -1e3;
    this.rotI = QROT.map(Math.cos); this.rotQ = QROT.map(Math.sin);
  }
  Viterbi.prototype.step = function (ci, cq) {
    var nm = new Float64Array(16).fill(-1e30), from = new Int8Array(16);
    for (var s = 0; s < 16; s++) for (var b = 0; b < 2; b++) {
      var sh = (s << 1) | b, ns = sh & 15, o = convOut(sh);
      var m = this.pm[s] + ci * this.rotI[o] + cq * this.rotQ[o];
      if (m > nm[ns]) { nm[ns] = m; from[ns] = s; }
    }
    var mx = -1e30, best = 0; for (s = 0; s < 16; s++) if (nm[s] > mx) { mx = nm[s]; best = s; }
    for (s = 0; s < 16; s++) nm[s] -= mx;
    this.pm = nm; this.hist.push(from);
    if (this.hist.length < this.D) return -1;
    var st = best; for (var k = this.hist.length - 1; k > 0; k--) st = this.hist[k][st];
    this.hist.shift();
    return st & 1;
  };

  /* ---------------- RTTY (ITA2 / US TTY) ---------------- */
  var LTRS = ["\0","E","\n","A"," ","S","I","U","\r","D","R","J","N","F","C","K","T","Z","L","W","H","Y","P","Q","O","B","G","",  "M","X","V",""];
  var FIGS = ["\0","3","\n","-"," ","\x07","8","7","\r","$","4","'",",","!",":","(","5","\"",")","2","#","6","0","1","9","?","&","",".","/",";",""];
  var C_FIGS = 27, C_LTRS = 31;
  var ENC_L = {}, ENC_F = {};
  LTRS.forEach(function (c, i) { if (c && c !== "\0") ENC_L[c] = i; });
  FIGS.forEach(function (c, i) { if (c && c !== "\0" && ENC_L[c] == null) ENC_F[c] = i; });

  function rttyCodes(text) {
    var out = [C_LTRS, C_LTRS], fig = false; text = text.toUpperCase().replace(/\r?\n/g, "\r\n");
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (ENC_L[c] != null) {
        if (c !== " " && c !== "\r" && c !== "\n" && fig) { out.push(C_LTRS); fig = false; }
        out.push(ENC_L[c]); if (c === " ") fig = false; // receivers unshift on space
      } else if (ENC_F[c] != null) { if (!fig) { out.push(C_FIGS); fig = true; } out.push(ENC_F[c]); }
    }
    out.push(C_LTRS); return out;
  }

  /* opts: {baud, shift, freq (centre), sr, amp, rev} */
  function rttyTx(text, o) {
    var sr = o.sr, baud = o.baud || 45.45, sh = o.shift || 170, f = o.freq || 1000, amp = o.amp == null ? 0.8 : o.amp;
    var mk = f + (o.rev ? -sh / 2 : sh / 2), sp = f - (o.rev ? -sh / 2 : sh / 2);
    var bits = [], i, j; // in half-bit units: 1 = mark
    var lead = Math.round((o.lead == null ? 0.4 : o.lead) * baud * 2);
    for (i = 0; i < lead; i++) bits.push(1);
    rttyCodes(text).forEach(function (c) { bits.push(0, 0); for (j = 0; j < 5; j++) { var v = (c >> j) & 1; bits.push(v, v); } bits.push(1, 1, 1); });
    for (i = 0; i < 6; i++) bits.push(1);
    // Two steady tones keyed with a smoothed (raised-cosine edge) envelope, like FLDIGI.
    var hs = sr / baud / 2, total = Math.ceil(bits.length * hs), out = new Float32Array(total);
    var sm = Math.max(1, Math.round(sr / baud / (o.smooth || 6))), ramp = Math.round(sr * 0.008);
    var wm = TAU * mk / sr, ws = TAU * sp / sr, buf = new Float64Array(sm).fill(1), sum = sm, p = 0;
    for (var k = 0; k < total; k++) {
      var v = bits[Math.min(bits.length - 1, Math.floor(k / hs))];
      sum += v - buf[p]; buf[p] = v; p = (p + 1) % sm;
      var e = sum / sm; e = 0.5 - 0.5 * Math.cos(Math.PI * e); // 1 = mark
      var g = Math.min(1, k / ramp, (total - k) / ramp);
      out[k] = amp * g * (e * Math.sin(wm * k) + (1 - e) * Math.sin(ws * k));
    }
    return out;
  }

  function Tone(sr, f, len) { this.w = TAU * f / sr; this.ph = 0; this.len = len; this.bi = new Float64Array(len); this.bq = new Float64Array(len); this.p = 0; this.si = 0; this.sq = 0; }
  Tone.prototype.run = function (s) {
    var i = s * Math.cos(this.ph), q = s * Math.sin(this.ph); this.ph += this.w; if (this.ph > TAU) this.ph -= TAU;
    this.si += i - this.bi[this.p]; this.sq += q - this.bq[this.p]; this.bi[this.p] = i; this.bq[this.p] = q; this.p = (this.p + 1) % this.len;
    return this.si * this.si + this.sq * this.sq;
  };

  function RttyRx(o) {
    this.sr = o.sr; this.onChar = o.onChar || function () {}; this.onStat = o.onStat || function () {};
    this.sql = o.sql == null ? 0.25 : o.sql; this.usos = o.usos !== false;
    this.setup(o.baud || 45.45, o.shift || 170, o.freq || 1000, !!o.rev);
  }
  RttyRx.prototype.setup = function (baud, shift, freq, rev) {
    this.baud = baud; this.shift = shift; this.freq = freq; this.rev = rev;
    var bl = Math.round(this.sr / baud);
    var mk = freq + (rev ? -shift / 2 : shift / 2), sp = freq - (rev ? -shift / 2 : shift / 2);
    this.m = new Tone(this.sr, mk, bl); this.s = new Tone(this.sr, sp, bl);
    this.ds = this.sr / baud / 16; this.acc = 0; this.mp = 1e-9; this.spk = 1e-9; this.st = 0; this.cnt = 0; this.code = 0; this.nb = 0;
    this.fig = false; this.q = 0; this.qs = 0; this.last = 1; this.fl = 0;
  };
  RttyRx.prototype.setFreq = function (f) { this.setup(this.baud, this.shift, f, this.rev); };
  RttyRx.prototype.process = function (x) {
    for (var k = 0; k < x.length; k++) {
      var m = this.m.run(x[k]), s = this.s.run(x[k]);
      if (++this.acc >= this.ds) { this.acc -= this.ds; this.sub(Math.sqrt(m), Math.sqrt(s)); }
    }
  };
  RttyRx.prototype.sub = function (m, s) {
    // automatic threshold correction: track each tone's peak level
    this.mp = m > this.mp ? 0.9 * this.mp + 0.1 * m : this.mp * 0.9993;
    this.spk = s > this.spk ? 0.9 * this.spk + 0.1 * s : this.spk * 0.9993;
    var v = m / (this.mp + 1e-12) - s / (this.spk + 1e-12), bit = v > 0 ? 1 : 0;
    this.q = 0.995 * this.q + 0.005 * Math.min(1, Math.abs(m - s) / (m + s + 1e-12));
    this.qs = Math.max(0, Math.min(1, (this.q - 0.3) / 0.35)); // 0 = noise only, 1 = strong clean signal
    if (++this.fl >= 16) { this.fl = 0; this.onStat(this.qs, this.freq); }
    switch (this.st) {
      case 0: if (this.last === 1 && bit === 0) { this.st = 1; this.cnt = 0; } break;            // start edge
      case 1: if (++this.cnt === 8) { if (bit === 0) { this.st = 2; this.cnt = 0; this.code = 0; this.nb = 0; } else this.st = 0; } break;
      case 2: if (++this.cnt === 16) { this.cnt = 0; this.code |= bit << this.nb; if (++this.nb === 5) this.st = 3; } break;
      case 3: if (++this.cnt === 16) { this.st = 0; if (bit === 1) this.char(this.code); } break; // stop bit
    }
    this.last = bit;
  };
  RttyRx.prototype.char = function (c) {
    if (this.qs < this.sql) return;
    if (c === C_FIGS) { this.fig = true; return; } if (c === C_LTRS) { this.fig = false; return; }
    var ch = (this.fig ? FIGS : LTRS)[c];
    if (c === 4 && this.usos) this.fig = false;
    if (!ch || ch === "\0" || ch === "\r") return;
    this.onChar(ch);
  };

  var MODES = {
    BPSK31: { kind: "psk", baud: 31.25, qpsk: false, bw: 62 }, BPSK63: { kind: "psk", baud: 62.5, qpsk: false, bw: 125 },
    BPSK125: { kind: "psk", baud: 125, qpsk: false, bw: 250 }, QPSK31: { kind: "psk", baud: 31.25, qpsk: true, bw: 62 },
    QPSK63: { kind: "psk", baud: 62.5, qpsk: true, bw: 125 }, QPSK125: { kind: "psk", baud: 125, qpsk: true, bw: 250 },
    "RTTY 45": { kind: "rtty", baud: 45.45, shift: 170, bw: 250 }, "RTTY 50": { kind: "rtty", baud: 50, shift: 170, bw: 260 },
    "RTTY 75": { kind: "rtty", baud: 75, shift: 170, bw: 290 }
  };
  function makeRx(name, o) { var M = MODES[name]; o.baud = M.baud; if (M.kind === "psk") { o.qpsk = M.qpsk; return new PskRx(o); } o.shift = M.shift; return new RttyRx(o); }
  function makeTx(name, text, o) { var M = MODES[name]; o.baud = M.baud; if (M.kind === "psk") { o.qpsk = M.qpsk; return pskTx(text, o); } o.shift = M.shift; return rttyTx(text, o); }

  var DM = { MODES: MODES, makeRx: makeRx, makeTx: makeTx, pskTx: pskTx, rttyTx: rttyTx, PskRx: PskRx, RttyRx: RttyRx, _VARI: VARI, _QROT: QROT };
  if (typeof module !== "undefined" && module.exports) module.exports = DM; else root.DM = DM;
})(this);
