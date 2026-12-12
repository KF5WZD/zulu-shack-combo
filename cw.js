/* Zulu Shack CW decoder.
   Listens to an audio input (phone mic near a speaker, or a sound card wired to a radio),
   finds the Morse tone, times the dits and dahs, and prints the text.
   Everything runs on this device. No audio leaves the phone or computer. */
(function () {
  var Z = window.ZS;
  if (!Z) return;
  var $ = Z.$, D = Z.D, esc = Z.esc;

  var MORSE = {
    ".-": "A", "-...": "B", "-.-.": "C", "-..": "D", ".": "E", "..-.": "F", "--.": "G", "....": "H", "..": "I", ".---": "J",
    "-.-": "K", ".-..": "L", "--": "M", "-.": "N", "---": "O", ".--.": "P", "--.-": "Q", ".-.": "R", "...": "S", "-": "T",
    "..-": "U", "...-": "V", ".--": "W", "-..-": "X", "-.--": "Y", "--..": "Z",
    "-----": "0", ".----": "1", "..---": "2", "...--": "3", "....-": "4", ".....": "5", "-....": "6", "--...": "7", "---..": "8", "----.": "9",
    ".-.-.-": ".", "--..--": ",", "..--..": "?", "-..-.": "/", "-...-": "=", "-....-": "-", "-.--.-": ")", "---...": ":",
    ".----.": "'", ".-..-.": "\"", ".--.-.": "@", "-.-.--": "!", "-.-.-.": ";",
    ".-.-.": "<AR>", "...-.-": "<SK>", ".-...": "<AS>", "-.--.": "<KN>", "...-.": "<VE>"
  };
  var REV = {};
  Object.keys(MORSE).forEach(function (k) { REV[MORSE[k]] = k; });

  /* ---------------- decoder ---------------- */
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  function Dec(sr, cb) {
    this.sr = sr; this.cb = cb;
    this.f = 700; this.ph = 0;
    this.dn = Math.max(1, Math.round(sr / 1000));
    this.dt = this.dn * 1000 / sr;            /* ms per envelope frame */
    this.setBw(120);
    this.sq = 11;                             /* squelch, dB between signal peak and noise floor */
    this.auto = true; this.wpm = 18;          /* auto speed or fixed speed */
    this.reset();
  }
  Dec.prototype.setBw = function (bw) { this.a = 1 - Math.exp(-2 * Math.PI * (0.78 * bw) / this.sr); };
  Dec.prototype.reset = function () {
    this.I1 = this.Q1 = this.I2 = this.Q2 = 0; this.n = 0; this.t = 0;
    this.pk = 0; this.fl = null; this.nf = 0; this.gaps = []; this.wthr = 5.5 * 80;
    this.st = false; this.cnt = 0; this.sig = false;
    this.dit = 80; this.ring = []; this.thr = 1.9 * 80;
    this.buf = []; this.markStart = 0; this.lastOff = null; this.charDone = true; this.wordDone = true; this.nlDone = true; this.fgDone = true;
    this.env = 0; this.snr = 0;
  };
  Dec.prototype.process = function (x) {
    var step = 2 * Math.PI * this.f / this.sr, a = this.a, ph = this.ph, I1 = this.I1, Q1 = this.Q1, I2 = this.I2, Q2 = this.Q2, n = this.n, dn = this.dn, i, v, c, s, TP = 2 * Math.PI;
    for (i = 0; i < x.length; i++) {
      v = x[i]; ph += step; if (ph > TP) ph -= TP;
      c = Math.cos(ph); s = Math.sin(ph);
      I1 += a * (v * c - I1); Q1 += a * (v * s - Q1);
      I2 += a * (I1 - I2); Q2 += a * (Q1 - Q2);
      if (++n >= dn) { n = 0; this.frame(Math.sqrt(I2 * I2 + Q2 * Q2)); }
    }
    this.ph = ph; this.I1 = I1; this.Q1 = Q1; this.I2 = I2; this.Q2 = Q2; this.n = n;
  };
  Dec.prototype.frame = function (env) {
    var dt = this.dt, t = (this.t += dt), N, raw, lo, hi, ratio;
    this.env = env;
    this.nf++;
    if (this.nf < 3) return;                                  /* let the filters settle */
    if (this.fl === null) { this.fl = env; this.pk = env; }
    if (env > this.pk) this.pk = env; else this.pk += (env - this.pk) * (dt / 600);
    /* The noise floor learns only from samples well below the signal peak, so a signal that is already
       present when listening starts can't be mistaken for noise. */
    if (this.nf < 400) this.fl += (env - this.fl) / (this.nf - 2);
    else if (env < this.fl + 0.5 * (this.pk - this.fl)) this.fl += (env - this.fl) * (dt / 800);
    ratio = this.pk / Math.max(this.fl, 1e-7);
    this.snr = 20 * Math.log(ratio) / Math.LN10;
    var was = this.sig;
    this.sig = this.nf > 150 && this.pk > 2e-4 && ratio >= Math.pow(10, this.sq / 20);
    if (this.sig && !was && this.lastOff !== null && t - this.lastOff > 1500) this.forget();
    lo = this.fl + (this.pk - this.fl) * 0.40; hi = this.fl + (this.pk - this.fl) * 0.55;
    raw = this.sig && (this.st ? env > lo : env > hi);
    N = clamp(Math.round(this.dit * 0.15 / dt), 2, 8);
    if (raw !== this.st) {
      if (++this.cnt >= N) { var tt = t - (this.cnt - 1) * dt; this.st = raw; this.cnt = 0; this.edge(raw, tt); }
    } else this.cnt = 0;
    if (!this.st && this.lastOff !== null) {
      var q = t - this.lastOff;
      if (!this.charDone && q >= 2.4 * this.dit) this.endChar();
      if (!this.wordDone && q >= this.wthr) { this.wordDone = true; this.cb(" ", false); }
      if (!this.nlDone && q >= Math.max(2500, 2.2 * this.wthr)) { this.nlDone = true; this.cb("\n", false); }
      if (!this.fgDone && q >= Math.max(8000, 3.5 * this.wthr)) { this.fgDone = true; this.ring.length = 0; this.gaps.length = 0; this.wthr = 5.5 * this.dit; }
    }
  };
  Dec.prototype.edge = function (on, tt) {
    if (on) {
      if (this.lastOff !== null) {
        var g = tt - this.lastOff;
        if (this.onEv) this.onEv("g", g);
        if (!this.charDone && g >= 2.4 * this.dit) this.endChar();
        if (!this.wordDone && g >= this.wthr) { this.wordDone = true; this.cb(" ", false); }
        if (g >= 2.4 * this.dit) { this.gaps.push(g); if (this.gaps.length > 16) this.gaps.shift(); this.learnGaps(); }
      }
      this.markStart = tt; this.charDone = this.wordDone = this.nlDone = false; this.fgDone = false;
      /* the character is only "open" while marks are being added */
    } else {
      var d = tt - this.markStart;
      if (d < 18) { this.charDone = this.buf.length ? this.charDone : true; return; }   /* a blip, not Morse: ignore it */
      this.lastOff = tt;
      if (d > 2500) { this.buf.length = 0; this.charDone = true; return; }   /* a carrier, not Morse */
      if (this.onEv) this.onEv("m", d);
      this.buf.push(d); this.ring.push(d); if (this.ring.length > 28) this.ring.shift();
      this.learn();
      this.charDone = false; this.wordDone = false; this.nlDone = false; this.fgDone = false;
    }
  };
  /* Work out the dit length from recent marks: two clusters (dits and dahs) when both are present. */
  Dec.prototype.learn = function () {
    if (!this.auto) { this.dit = 1200 / this.wpm; this.thr = 1.9 * this.dit; return; }
    if (!this.ring.length) return;
    var r = this.ring.slice().sort(function (a, b) { return a - b; }), c1 = r[0], c2 = r[r.length - 1], i, j, s1, n1, s2, n2, m;
    if (r.length >= 2 && c2 > 1.7 * c1) {
      for (i = 0; i < 6; i++) {
        s1 = n1 = s2 = n2 = 0; m = Math.sqrt(c1 * c2);
        for (j = 0; j < r.length; j++) if (r[j] < m) { s1 += r[j]; n1++; } else { s2 += r[j]; n2++; }
        if (!n1 || !n2) break; c1 = s1 / n1; c2 = s2 / n2;
      }
    }
    if (r.length >= 2 && c2 > 2.0 * c1) { this.dit = clamp((c1 + c2 / 3) / 2, 18, 300); this.thr = Math.sqrt(c1 * c2); }
    else {
      var med = r[r.length >> 1];
      if (med > 2.0 * this.dit) this.dit = clamp(med / 3, 18, 300); else this.dit = clamp(med, 18, 300);
      this.thr = 1.9 * this.dit;
    }
  };
  /* Letter gaps and word gaps: normally 3 and 7 dits, but with Farnsworth spacing both are longer. */
  Dec.prototype.learnGaps = function () {
    var def = 5.5 * this.dit;
    if (!this.auto || this.gaps.length < 4) { this.wthr = def; return; }
    var r = this.gaps.slice().sort(function (a, b) { return a - b; }), c1 = r[0], c2 = r[r.length - 1], i, j, s1, n1, s2, n2, m;
    if (c2 > 1.9 * c1) {
      for (i = 0; i < 6; i++) {
        s1 = n1 = s2 = n2 = 0; m = Math.sqrt(c1 * c2);
        for (j = 0; j < r.length; j++) if (r[j] < m) { s1 += r[j]; n1++; } else { s2 += r[j]; n2++; }
        if (!n1 || !n2) break; c1 = s1 / n1; c2 = s2 / n2;
      }
      this.wthr = Math.max(def, Math.sqrt(c1 * c2));
    } else {
      var med = r[r.length >> 1];
      this.wthr = med > def ? med * 1.5 : def;
    }
  };
  Dec.prototype.endChar = function () {
    this.charDone = true;
    if (!this.buf.length) return;
    var p = "", unc = false, i, d, thr = this.thr;
    for (i = 0; i < this.buf.length; i++) {
      d = this.buf[i]; p += d < thr ? "." : "-";
      if (d > 0.75 * thr && d < 1.3 * thr) unc = true;
    }
    this.buf.length = 0;
    var ch = MORSE[p];
    if (ch === undefined) { ch = "_"; unc = true; }
    this.cb(ch, unc);
  };
  Dec.prototype.forget = function () { this.ring.length = 0; this.gaps.length = 0; this.buf.length = 0; this.wthr = 5.5 * this.dit; this.charDone = this.wordDone = this.nlDone = true; };
  Dec.prototype.wpmNow = function () { return Math.round(1200 / this.dit); };

  /* ---------------- test signal generator ---------------- */
  /* opts: noise (rms), amp, fade (0..1 depth of slow fading), jitter (0..1 human timing wobble), farn (extra gap multiplier), lead (seconds of silence) */
  function gen(text, wpm, f, sr, opts) {
    opts = opts || {};
    var dit = 1.2 / wpm, amp = opts.amp == null ? 0.5 : opts.amp, jit = opts.jitter || 0, farn = opts.farn || 1;
    var ev = [], t = opts.lead == null ? 0.6 : opts.lead, i, j, ch, p, w;
    function J() { return 1 + (Math.random() * 2 - 1) * jit; }
    text.toUpperCase().split("").forEach(function (c) {
      if (c === " ") { t += 4 * dit * farn * J(); return; }          /* 3 after char + 4 = 7 */
      p = REV[c]; if (!p) return;
      for (j = 0; j < p.length; j++) {
        w = (p[j] === "." ? 1 : (opts.dahr || 3)) * dit * J(); ev.push([t, t + w]); t += w + dit * J();
      }
      t += 2 * dit * farn * (opts.cg || 1) * J();
    });
    var total = Math.ceil((t + 1.0) * sr), out = new Float32Array(total), rise = Math.round(0.005 * sr), k, a, ph = 0, step = 2 * Math.PI * f / sr, fd = opts.fade || 0, fp = Math.random() * 6;
    for (i = 0; i < ev.length; i++) {
      var s0 = Math.round(ev[i][0] * sr), s1 = Math.round(ev[i][1] * sr);
      for (k = s0; k < s1 && k < total; k++) {
        a = 1; if (k - s0 < rise) a = 0.5 - 0.5 * Math.cos(Math.PI * (k - s0) / rise); else if (s1 - k < rise) a = 0.5 - 0.5 * Math.cos(Math.PI * (s1 - k) / rise);
        out[k] = a;
      }
    }
    for (k = 0; k < total; k++) {
      ph += step; var env = out[k];
      if (fd) env *= 1 - fd * (0.5 + 0.5 * Math.sin(2 * Math.PI * 0.35 * k / sr + fp));
      out[k] = amp * env * Math.sin(ph);
    }
    if (opts.noise) {
      var nz = opts.noise;
      for (k = 0; k < total; k++) out[k] += nz * (Math.random() + Math.random() + Math.random() + Math.random() - 2) * 1.732;
    }
    return out;
  }

  /* ---------------- user interface ---------------- */
  var C = D.cw = D.cw || {};
  if (C.tone == null) C.tone = 700;
  if (C.auto == null) C.auto = true;
  if (C.bw == null) C.bw = 120;
  if (C.sq == null) C.sq = 11;
  if (C.wa == null) C.wa = true;
  if (C.wpm == null) C.wpm = 18;
  if (C.gain == null) C.gain = 0;
  if (C.as == null) C.as = false;
  var FMIN = 200, FMAX = 1400;

  var card = $("cw_card");
  card.innerHTML =
    '<div class="row"><span class="lbl">CW decoder</span><span class="dim" id="cw_st" style="font-size:calc(12px*var(--ts,1))">Stopped</span></div>' +
    '<div class="row" style="margin-top:8px;gap:8px;justify-content:flex-start;flex-wrap:wrap">' +
    '<button id="cw_go" class="on" style="padding:10px 16px">Start listening</button>' +
    '<button id="cw_test">Self-test</button><button id="cw_clr">Clear</button><button id="cw_cp">Copy</button></div>' +
    '<div class="row" style="margin-top:8px;gap:8px;justify-content:flex-start;flex-wrap:wrap;align-items:center"><span class="dim" style="font-size:calc(13px*var(--ts,1))">Input gain</span>' +
    '<input id="cw_gain" type="range" min="-12" max="24" step="1" style="flex:1;min-width:120px"><span id="cw_gv" class="dim" style="font-size:calc(13px*var(--ts,1));min-width:48px"></span>' +
    '<label style="font-size:calc(13px*var(--ts,1));display:flex;align-items:center;gap:4px"><input id="cw_as" type="checkbox">Start when I open this tab</label></div>' +
    '<div style="display:flex;align-items:center;gap:8px;margin-top:6px"><span class="dim" style="font-size:calc(12px*var(--ts,1));width:78px">Input level</span><div style="flex:1;height:8px;border-radius:5px;background:var(--bg);overflow:hidden" title="How loud the sound entering the app is. Aim for the middle."><div id="cw_lvl" style="height:100%;width:0;background:var(--ok);transition:width .12s"></div></div></div>' +
    '<div id="cw_wf" style="position:relative;margin-top:10px;border-radius:10px;overflow:hidden;background:#0a1220;touch-action:none;cursor:crosshair">' +
    '<canvas id="cw_cv" width="600" height="150" style="display:block;width:100%;height:150px"></canvas>' +
    '<div id="cw_band" style="position:absolute;top:0;bottom:0;background:rgba(127,178,229,.18);border-left:1px solid rgba(127,178,229,.5);border-right:1px solid rgba(127,178,229,.5);pointer-events:none"></div>' +
    '<div id="cw_mk" style="position:absolute;top:0;bottom:0;width:2px;background:#f2c879;pointer-events:none"></div>' +
    '<div class="dim" style="position:absolute;left:6px;bottom:2px;font-size:calc(11px*var(--ts,1));pointer-events:none">200 Hz</div><div class="dim" style="position:absolute;right:6px;bottom:2px;font-size:calc(11px*var(--ts,1));pointer-events:none">1400 Hz</div></div>' +
    '<div class="dim" style="font-size:calc(12px*var(--ts,1));margin-top:4px;text-align:center">Tap the waterfall on the Morse tone to lock onto it.</div>' +
    '<details id="cw_adv" style="margin-top:10px"><summary style="cursor:pointer;font-weight:600;font-size:calc(13px*var(--ts,1))">Advanced settings (input, tone, filter, speed)</summary>' +
    '<div class="row" style="margin-top:8px;gap:8px;justify-content:flex-start;flex-wrap:wrap"><label class="dim" for="cw_dev" style="font-size:calc(13px*var(--ts,1))">Input</label>' +
    '<select id="cw_dev" style="flex:1;min-width:0"><option value="">Default microphone / line in</option></select></div>' +
    '<div class="row" style="margin-top:10px;gap:8px;justify-content:flex-start;flex-wrap:wrap;align-items:center">' +
    '<span class="dim" style="font-size:calc(13px*var(--ts,1))">Tone</span><input id="cw_hz" type="number" inputmode="numeric" min="200" max="1400" step="5" style="width:78px"><span class="dim" style="font-size:calc(13px*var(--ts,1))">Hz</span>' +
    '<label style="font-size:calc(13px*var(--ts,1));display:flex;align-items:center;gap:4px"><input id="cw_auto" type="checkbox">Auto-tune</label>' +
    '<select id="cw_bw" aria-label="Filter width"><option value="60">Narrow filter</option><option value="120">Normal filter</option><option value="250">Wide filter</option></select>' +
    '<select id="cw_sq" aria-label="Noise squelch"><option value="9">Squelch: loose</option><option value="11">Squelch: normal</option><option value="14">Squelch: strict</option><option value="18">Squelch: very strict</option></select></div>' +
    '<div class="row" style="margin-top:8px;gap:8px;justify-content:flex-start;flex-wrap:wrap;align-items:center">' +
    '<select id="cw_wa" aria-label="Speed"><option value="1">Speed: auto</option><option value="0">Speed: fixed</option></select>' +
    '<input id="cw_wpm" type="number" inputmode="numeric" min="5" max="50" style="width:64px"><span class="dim" style="font-size:calc(13px*var(--ts,1))">WPM</span>' +
    '</details>' +
    '<div class="row" style="margin-top:8px;gap:8px;justify-content:flex-start;flex-wrap:wrap;align-items:center">' +
    '<span id="cw_lamp" style="width:14px;height:14px;border-radius:50%;background:#33404f;display:inline-block;margin-left:6px" title="Lights when a tone is heard"></span>' +
    '<span id="cw_rd" class="dim" style="font-size:calc(13px*var(--ts,1));min-width:92px"></span></div>' +
    '<div style="height:8px;border-radius:5px;background:var(--bg);margin-top:8px;overflow:hidden" title="Signal strength above the background noise"><div id="cw_meter" style="height:100%;width:0;background:var(--ok);transition:width .15s"></div></div>' +
    '<div id="cw_out" aria-live="polite" style="margin-top:10px;min-height:150px;max-height:300px;overflow-y:auto;background:var(--bg);border:1px solid var(--line);border-radius:10px;padding:10px;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:calc(18px*var(--ts,1));line-height:1.4;white-space:pre-wrap;word-break:break-word"></div>' +
    '<div id="cw_calls" class="row" style="margin-top:8px;gap:8px;justify-content:flex-start;flex-wrap:wrap"></div>' +
    '<details style="margin-top:10px"><summary style="cursor:pointer;font-weight:600;font-size:calc(13px*var(--ts,1))">Tips for a clean decode</summary><div class="dim" style="font-size:calc(12px*var(--ts,1));margin:6px 0;line-height:1.5">' +
    '<b>Phone near the radio:</b> set the radio to a comfortable volume, put the phone mic about 2 to 4 inches from the speaker, and keep the room quiet. Watch the meter: it should jump when a signal keys.<br>' +
    '<b>Cable to the radio:</b> plug the radio audio out (speaker or data jack) into your computer line in or a USB audio adapter, then pick that input above. Keep the level moderate so it does not clip.<br>' +
    '<b>Speed:</b> auto works for most signals. If a very slow or very fast station is garbled, switch to fixed and type its speed.<br>' +
    '<b>Reading the text:</b> dim characters are best guesses, and an underscore means the pattern did not match a letter. Strong, steady, machine-sent code decodes best. Hand-sent code in noise or fading will have errors, so always confirm a callsign by ear before you log it.<br>' +
    'Audio is processed on this device only and is never recorded or sent anywhere. Listening stops when you leave this tab.</div></details>';

  var gainN = null, ctx = null, stream = null, src = null, bus = null, ana = null, proc = null, mute = null, dec = null, running = false, rafT = 0, tick = 0, testSrc = null,
      fbuf = null, lastCand = 0, candN = 0, mx = 0, startedAt = 0, lastSample = 0, wf = null, wfimg = null, outText = "", lastWasSpace = true;
  var out = $("cw_out"), cv = $("cw_cv"), lastPM = 0;

  function save() { Z.save(); }
  function status(s) { $("cw_st").textContent = s; }
  function shownTone() {
    var f = dec ? dec.f : C.tone, pc = (f - FMIN) / (FMAX - FMIN) * 100, w = C.bw / (FMAX - FMIN) * 100;
    $("cw_mk").style.left = pc + "%"; var b = $("cw_band"); b.style.left = (pc - w / 2) + "%"; b.style.width = w + "%";
    if (document.activeElement !== $("cw_hz")) $("cw_hz").value = Math.round(f);
  }
  function setTone(f, manual) {
    f = clamp(Math.round(f), FMIN, FMAX); C.tone = f; if (dec) dec.f = f;
    if (manual) { C.auto = false; $("cw_auto").checked = false; }
    save(); shownTone();
  }
  function applySettings() {
    $("cw_hz").value = C.tone; $("cw_auto").checked = !!C.auto; $("cw_bw").value = String(C.bw); $("cw_sq").value = String(C.sq);
    $("cw_gain").value = C.gain; $("cw_gv").textContent = (C.gain > 0 ? "+" : "") + C.gain + " dB"; $("cw_as").checked = !!C.as;
    if (gainN) gainN.gain.value = Math.pow(10, C.gain / 20);
    $("cw_wa").value = C.wa ? "1" : "0"; $("cw_wpm").value = C.wpm; $("cw_wpm").style.display = C.wa ? "none" : "";
    if (dec) { dec.f = C.tone; dec.setBw(C.bw); dec.sq = C.sq; dec.auto = !!C.wa; dec.wpm = C.wpm; dec.learn(); if (!(dec.dit > 0)) dec.dit = 80; }
    shownTone();
  }

  /* decoded text */
  function onChar(c, unc) {
    if (c === " ") { if (lastWasSpace) return; lastWasSpace = true; outText += " "; out.appendChild(document.createTextNode(" ")); }
    else if (c === "\n") { if (outText.slice(-1) === "\n") return; lastWasSpace = true; outText += "\n"; out.appendChild(document.createTextNode("\n")); }
    else {
      lastWasSpace = false; outText += c;
      var near = out.scrollHeight - out.scrollTop - out.clientHeight < 40;
      if (unc) { var sp = document.createElement("span"); sp.textContent = c; sp.style.cssText = c === "_" ? "color:var(--bad)" : "opacity:.55;font-style:italic"; out.appendChild(sp); }
      else out.appendChild(document.createTextNode(c));
      if (near) out.scrollTop = out.scrollHeight;
    }
    if (outText.length > 4000) { outText = outText.slice(-3000); while (out.childNodes.length > 3000) out.removeChild(out.firstChild); }
    calls();
  }
  var OWN = function () { return String(D.call || "").toUpperCase(); };
  function calls() {
    var tail = outText.slice(-500), re = /(?:^|\s)((?:[A-Z]{1,2}|[0-9][A-Z])[0-9][A-Z]{1,4})(?=\s|$)/g, m, seen = [], own = OWN();
    while ((m = re.exec(tail))) { if (m[1] !== own && seen.indexOf(m[1]) < 0) seen.push(m[1]); re.lastIndex = m.index + m[0].length - 1; }
    seen = seen.slice(-4);
    var key = seen.join(","), box = $("cw_calls");
    if (box.dataset.k === key) return; box.dataset.k = key;
    box.innerHTML = seen.length ? '<span class="dim" style="font-size:calc(12px*var(--ts,1))">Heard:</span>' + seen.map(function (c) { return '<button data-c="' + esc(c) + '" style="padding:4px 10px">Log ' + esc(c) + '</button>'; }).join("") : "";
  }
  $("cw_calls").onclick = function (e) { var c = e.target.dataset && e.target.dataset.c; if (c) Z.log(c); };
  $("cw_clr").onclick = function () { out.textContent = ""; outText = ""; lastWasSpace = true; $("cw_calls").dataset.k = ""; calls(); };
  $("cw_cp").onclick = function () {
    var b = $("cw_cp"), done = function (ok) { b.textContent = ok ? "Copied" : "Copy failed"; setTimeout(function () { b.textContent = "Copy"; }, 1400); };
    try { navigator.clipboard.writeText(outText).then(function () { done(true); }, function () { done(false); }); } catch (e) { done(false); }
  };

  /* waterfall */
  function drawWf() {
    if (!ana) return;
    var W = cv.width, H = cv.height, g = cv.getContext("2d"), nb = ana.frequencyBinCount, hz = ctx.sampleRate / ana.fftSize, b0 = Math.floor(FMIN / hz), b1 = Math.ceil(FMAX / hz), i, x;
    if (!fbuf || fbuf.length !== nb) fbuf = new Float32Array(nb);
    ana.getFloatFrequencyData(fbuf);
    /* noise level = median in view */
    var seg = Array.prototype.slice.call(fbuf, b0, b1).sort(function (a, b) { return a - b; }), med = seg[seg.length >> 1];
    if (!wfimg) wfimg = g.createImageData(W, 1);
    var px = wfimg.data;
    for (x = 0; x < W; x++) {
      var f = FMIN + x / (W - 1) * (FMAX - FMIN), bi = f / hz, i0 = Math.floor(bi), fr = bi - i0, db = fbuf[i0] * (1 - fr) + fbuf[Math.min(nb - 1, i0 + 1)] * fr;
      var v = clamp((db - med) / 38, 0, 1), o = x * 4;
      px[o] = clamp(v * 2.2 * 255 - 120, 0, 255); px[o + 1] = clamp(v * 2 * 255 - 60, 0, 255); px[o + 2] = clamp(40 + v * 200, 0, 255); px[o + 3] = 255;
    }
    g.drawImage(cv, 0, 1); g.putImageData(wfimg, 0, 0);
    /* auto-tune: strongest steady peak well above the noise */
    if (C.auto && dec) {
      var lo = Math.floor(300 / hz), hi = Math.ceil(1300 / hz), pb = lo, pv = -1e9;
      for (i = lo; i <= hi; i++) if (fbuf[i] > pv) { pv = fbuf[i]; pb = i; }
      if (pv - med > 18) {
        var a = fbuf[pb - 1], b = fbuf[pb], c = fbuf[pb + 1], d = a - 2 * b + c, off = d ? 0.5 * (a - c) / d : 0, cand = (pb + clamp(off, -0.5, 0.5)) * hz;
        if (Math.abs(cand - lastCand) < 30) candN++; else candN = 1;
        lastCand = cand;
        if (candN >= 8 && Math.abs(cand - dec.f) > 12) { dec.forget(); dec.f = C.tone = Math.round(clamp(dec.f + (cand - dec.f) * 0.5, FMIN, FMAX)); shownTone(); }
      } else candN = 0;
      lastPM = pv - med;
    }
  }
  function ui() {
    if (!running) return;
    var now = performance.now();
    if (now - lastSample > 45) { lastSample = now; drawWf(); }
    var snr = dec ? dec.snr : 0;
    $("cw_meter").style.width = clamp(snr / 30, 0, 1) * 100 + "%";
    $("cw_lamp").style.background = dec && dec.st ? "#7fd4a0" : "#33404f";
    if (now - tick > 250) {
      tick = now;
      $("cw_rd").textContent = dec && dec.sig ? dec.wpmNow() + " WPM" : "";
      var s = "Listening";
      var lv = $("cw_lvl"); lv.style.width = clamp(mx, 0, 1) * 100 + "%"; lv.style.background = mx > 0.95 ? "var(--bad)" : mx > 0.7 ? "#e3b341" : "var(--ok)";
      if (mx > 0.99 && dec && !dec.sig) s = "Input is clipping. Lower the radio volume or the gain"; else if (now - startedAt > 4000 && mx < 0.004) s = "No sound heard. Check the input";
      else if (dec && !dec.sig) s = "Listening. No clear signal"; else if (dec) s = "Decoding";
      status(s); mx = 0;
    }
    rafT = requestAnimationFrame(ui);
  }

  /* audio graph */
  function build(sr) {
    var AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC(); bus = ctx.createGain(); gainN = ctx.createGain(); gainN.gain.value = Math.pow(10, (C.gain || 0) / 20); gainN.connect(bus);
    ana = ctx.createAnalyser(); ana.fftSize = 8192; ana.smoothingTimeConstant = 0.4; ana.minDecibels = -120;
    proc = ctx.createScriptProcessor(2048, 1, 1); mute = ctx.createGain(); mute.gain.value = 0;
    dec = new Dec(ctx.sampleRate, onChar); applySettings();
    proc.onaudioprocess = function (e) {
      var x = e.inputBuffer.getChannelData(0), i, m = 0, v;
      for (i = 0; i < x.length; i++) { v = x[i] < 0 ? -x[i] : x[i]; if (v > m) m = v; }
      if (m > mx) mx = m;
      dec.process(x);
    };
    bus.connect(ana); bus.connect(proc); proc.connect(mute); mute.connect(ctx.destination);
  }
  function begin() {
    running = true; startedAt = performance.now(); mx = 0; wfimg = null; candN = 0;
    $("cw_go").textContent = "Stop listening"; $("cw_go").classList.remove("on");
    cv.getContext("2d").clearRect(0, 0, cv.width, cv.height);
    rafT = requestAnimationFrame(ui);
  }
  function radioIn() { return (D.tx && D.tx.inDev) || ""; }
  function inId() { return C.dev || radioIn(); }
  function fillDevices() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
    navigator.mediaDevices.enumerateDevices().then(function (l) {
      var sel = $("cw_dev"), cur = C.dev || "", ins = l.filter(function (d) { return d.kind === "audioinput"; });
      sel.innerHTML = '<option value="">' + (radioIn() ? "Same input as the Radio tab" : "Default microphone / line in") + '</option>' + ins.map(function (d, i) { return '<option value="' + esc(d.deviceId) + '">' + esc(d.label || "Input " + (i + 1)) + '</option>'; }).join("");
      sel.value = cur; if (sel.value !== cur) sel.value = "";
    }).catch(function () {});
  }
  function start() {
    stop();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.isSecureContext) { status("This browser can't use the microphone here. Open the app over https."); return; }
    status("Asking for the microphone...");
    var a = { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 };
    var want = inId(); if (want) a.deviceId = { exact: want };
    navigator.mediaDevices.getUserMedia({ audio: a }).then(function (s) {
      stream = s; build();
      if (ctx.state === "suspended") ctx.resume();
      src = ctx.createMediaStreamSource(s); src.connect(gainN);
      begin(); fillDevices();
    }).catch(function (e) {
      var n = e && e.name;
      status(n === "NotAllowedError" || n === "SecurityError" ? "Microphone blocked. Allow it in your browser's site settings, then try again." :
        n === "NotFoundError" || n === "OverconstrainedError" ? "That input was not found. Choose another." : "Could not open the audio input.");
      if (n === "OverconstrainedError") { if (C.dev) C.dev = ""; else if (D.tx) D.tx.inDev = ""; save(); $("cw_dev").value = ""; fillDevices(); status("The saved input was not found (unplugged, or moved to another USB port). Choose your USB sound card in Input."); }
    });
  }
  function stop() {
    var was = running || ctx;
    running = false; cancelAnimationFrame(rafT);
    try { if (testSrc) testSrc.stop(); } catch (e) {} testSrc = null;
    if (stream) { stream.getTracks().forEach(function (t) { t.stop(); }); stream = null; }
    try { if (proc) proc.onaudioprocess = null; } catch (e) {}
    if (ctx) { try { ctx.close(); } catch (e) {} }
    ctx = src = bus = gainN = ana = proc = mute = null; fbuf = null;
    if (dec) { dec.endChar(); }
    dec = null;
    $("cw_go").textContent = "Start listening"; $("cw_go").classList.add("on");
    $("cw_lamp").style.background = "#33404f"; $("cw_meter").style.width = "0"; $("cw_lvl").style.width = "0"; $("cw_rd").textContent = "";
    if (was) status("Stopped");
    shownTone();
  }
  function selfTest() {
    stop(); build();
    if (ctx.state === "suspended") ctx.resume();
    var sr = ctx.sampleRate, msg = "CQ CQ DE " + (OWN() || "KF5WZD") + " " + (OWN() || "KF5WZD") + " K",
        d = gen(msg, 18, 650, sr, { noise: 0.04, amp: 0.5, lead: 0.8 }), b = ctx.createBuffer(1, d.length, sr);
    b.copyToChannel(d, 0); testSrc = ctx.createBufferSource(); testSrc.buffer = b; testSrc.connect(bus);
    testSrc.onended = function () { setTimeout(function () { if (testSrc) { status("Self-test finished"); } }, 400); };
    testSrc.start(); begin(); status("Self-test: playing a sample signal into the decoder");
  }

  fillDevices();
  if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener("devicechange", fillDevices);
  $("cw_go").onclick = function () { running ? stop() : start(); };
  $("cw_test").onclick = selfTest;
  $("cw_dev").onchange = function () { C.dev = this.value; save(); if (running && stream) start(); };
  $("cw_gain").oninput = function () { C.gain = +this.value; save(); applySettings(); };
  $("cw_as").onchange = function () { C.as = this.checked; save(); };
  $("cw_hz").onchange = function () { var v = parseFloat(this.value); if (v > 0) setTone(v, true); else shownTone(); };
  $("cw_auto").onchange = function () { C.auto = this.checked; save(); };
  $("cw_bw").onchange = function () { C.bw = +this.value; save(); applySettings(); };
  $("cw_sq").onchange = function () { C.sq = +this.value; save(); applySettings(); };
  $("cw_wa").onchange = function () { C.wa = this.value === "1"; save(); applySettings(); };
  $("cw_wpm").onchange = function () { var v = clamp(parseFloat(this.value) || 18, 5, 50); C.wpm = v; this.value = v; save(); applySettings(); };
  $("cw_wf").addEventListener("pointerdown", function (e) {
    var r = this.getBoundingClientRect(); setTone(FMIN + (e.clientX - r.left) / r.width * (FMAX - FMIN), true);
  });
  applySettings();

  window.CW = { MORSE: MORSE, REV: REV, enter: function () { fillDevices(); if (C.as && !running) start(); }, feed: function (s) { s.split("").forEach(function (c) { onChar(c, false); }); }, stop: stop, start: start, selfTest: selfTest, Dec: Dec, gen: gen, text: function () { return outText; }, dbg: function () { return dec && { f: dec.f, pk: dec.pk, fl: dec.fl, env: dec.env, snr: dec.snr, sig: dec.sig, st: dec.st, nf: dec.nf, dit: dec.dit, sq: dec.sq, sr: dec.sr, pm: lastPM, ring: dec.ring.slice(-12).map(Math.round), thr: dec.thr, wthr: dec.wthr, auto: dec.auto, wpm: dec.wpm, bw: 1 / dec.a, state: ctx && ctx.state }; } };
})();
