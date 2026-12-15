/* Zulu Shack: Data tab. Keyboard data modes like FLDIGI (PSK31/63/125, QPSK, RTTY).
   Receive: audio input -> waterfall + decoder (modem.js). Send: audio through tx.js (CAT push-to-talk or VOX). */
(function () {
  "use strict";
  var Z = window.ZS, DM = window.DM; if (!Z) return;
  var D = Z.D, $ = Z.$, save = Z.save, esc = Z.esc;
  var card = $("dt_card"); if (!card) return;
  var S = 'style="font-size:calc(13px*var(--ts,1))"', S12 = "font-size:calc(12px*var(--ts,1))";
  if (!DM || !window.AudioContext) {
    card.innerHTML = '<div class="row"><span class="lbl">Data modes</span></div><div class="dim" style="margin-top:8px;line-height:1.5">Data modes need Chrome or Edge on a computer.</div>';
    window.DT = { enter: function () {}, leave: function () {} }; return;
  }
  var G = D.dt = D.dt || {};
  var DEF = { mode: "BPSK31", hz: 1500, afc: 1, rev: 0, vol: 30, vox: 0, call: "", name: "", qth: "", txt: "", inDev: "", sq: { psk: 30, qpsk: 20, rtty: 25 }, fmax: 3000 };
  Object.keys(DEF).forEach(function (k) { if (G[k] == null) G[k] = DEF[k]; });
  if (!DM.MODES[G.mode]) G.mode = "BPSK31";
  function M() { return DM.MODES[G.mode]; }
  function kind() { var m = M(); return m.kind === "rtty" ? "rtty" : m.qpsk ? "qpsk" : "psk"; }
  function logMode() { var n = G.mode; return n.indexOf("RTTY") === 0 ? "RTTY" : n === "BPSK31" ? "PSK31" : n.replace("BPSK", "PSK"); }
  function opts(list, cur) { return list.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(cur) ? " selected" : "") + ">" + esc(o[1]) + "</option>"; }).join(""); }
  var MODE_LIST = [["BPSK31", "BPSK31"], ["BPSK63", "BPSK63"], ["BPSK125", "BPSK125"], ["QPSK31", "QPSK31"], ["QPSK63", "QPSK63"], ["QPSK125", "QPSK125"], ["RTTY 45", "RTTY 45.45 baud"], ["RTTY 50", "RTTY 50 baud"], ["RTTY 75", "RTTY 75 baud"]];
  var btn = 'style="padding:6px 11px"';

  card.innerHTML =
    '<div class="row"><span class="lbl">Data modes</span><span class="dim" id="dt_st" ' + S + '>Not listening</span></div>' +
    '<div class="dim" ' + S + ' style="margin-top:6px;line-height:1.5">Keyboard-to-keyboard data like FLDIGI. Set the radio to USB (or its DATA-U mode), tap Start listening, then tap a signal on the waterfall.</div>' +
    '<div class="row" style="margin-top:10px;gap:8px;justify-content:flex-start;flex-wrap:wrap;align-items:center">' +
      '<select id="dt_mode" aria-label="Mode">' + opts(MODE_LIST, G.mode) + '</select>' +
      '<button id="dt_go" class="on" style="padding:9px 14px">Start listening</button>' +
      '<button id="dt_con" style="padding:9px 14px">Connect radio</button><span id="dt_rad" class="dim" ' + S + '></span></div>' +
    '<div style="position:relative;margin-top:10px;border-radius:8px;overflow:hidden;background:#000;touch-action:manipulation">' +
      '<canvas id="dt_wf" width="1000" height="170" style="display:block;width:100%;height:170px;cursor:crosshair"></canvas>' +
      '<canvas id="dt_ov" width="1000" height="170" style="position:absolute;left:0;top:0;width:100%;height:170px;pointer-events:none"></canvas></div>' +
    '<canvas id="dt_sc" width="1000" height="18" style="display:block;width:100%;height:18px"></canvas>' +
    '<div class="row" style="margin-top:6px;gap:10px;justify-content:flex-start;flex-wrap:wrap;align-items:center">' +
      '<span ' + S + '>Tuned to <b id="dt_hz"></b></span>' +
      '<span class="dim" ' + S + '>Signal</span><div style="width:110px;height:8px;border-radius:5px;background:var(--bg);overflow:hidden"><div id="dt_q" style="height:100%;width:0;background:var(--acc)"></div></div>' +
      '<label class="dim" ' + S + ' style="display:flex;flex-direction:row;gap:5px;align-items:center"><input type="checkbox" id="dt_afc"> AFC</label>' +
      '<label class="dim" ' + S + ' style="display:flex;flex-direction:row;gap:5px;align-items:center" id="dt_revl"><input type="checkbox" id="dt_rev"> Reverse</label>' +
      '<label class="dim" ' + S + ' style="display:flex;flex-direction:row;white-space:nowrap;gap:6px;align-items:center">Squelch <input type="range" id="dt_sq" min="0" max="90" style="width:110px"></label>' +
      '<button id="dt_snap" ' + btn + ' title="Move to the strongest signal near the cursor">Find signal</button></div>' +
    '<div class="row" style="margin-top:10px"><span class="dim" ' + S + '>Received (tap a callsign to use it)</span><button id="dt_rclr" ' + btn + '>Clear</button></div>' +
    '<div id="dt_rx" style="margin-top:6px;height:190px;overflow:auto;white-space:pre-wrap;word-break:break-word;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:calc(14px*var(--ts,1));line-height:1.45;padding:8px 10px;border:1px solid var(--line);border-radius:10px;background:var(--bg)"></div>' +
    '<div class="row" style="margin-top:10px;gap:8px;justify-content:flex-start;flex-wrap:wrap;align-items:center">' +
      '<label class="dim" ' + S + ' for="dt_call">Their call</label><input id="dt_call" data-nocaps autocomplete="off" style="width:110px;text-transform:uppercase">' +
      '<label class="dim" ' + S + ' for="dt_oname">Name</label><input id="dt_oname" data-nocaps autocomplete="off" style="width:110px">' +
      '<button id="dt_log" ' + btn + '>Log contact</button></div>' +
    '<div class="row" style="margin-top:12px"><span class="dim" ' + S + '>Send</span><span class="dim" id="dt_left" ' + S + '></span></div>' +
    '<textarea id="dt_txt" data-nocaps rows="3" style="width:100%;margin-top:6px;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:calc(14px*var(--ts,1))" placeholder="Type here, or tap a button below"></textarea>' +
    '<div class="row" style="margin-top:6px;gap:6px;justify-content:flex-start;flex-wrap:wrap">' +
      '<button data-mac="cq" ' + btn + '>CQ</button><button data-mac="ans" ' + btn + '>Answer</button><button data-mac="rep" ' + btn + '>Reply</button><button data-mac="btu" ' + btn + '>Back to you</button><button data-mac="73" ' + btn + '>73</button><button id="dt_clr" ' + btn + '>Clear</button></div>' +
    '<div class="row" style="margin-top:10px;gap:8px;justify-content:flex-start;flex-wrap:wrap;align-items:center">' +
      '<button id="dt_send" class="on" style="padding:10px 18px">Send</button><button id="dt_stop" style="padding:10px 14px">Stop</button>' +
      '<label class="dim" ' + S + ' style="display:flex;flex-direction:row;white-space:nowrap;gap:6px;align-items:center">Level <input type="range" id="dt_vol" min="1" max="100" style="width:120px"><span id="dt_volv"></span></label>' +
      '<label class="dim" ' + S + ' style="display:flex;flex-direction:row;gap:5px;align-items:center"><input type="checkbox" id="dt_ok"> I am ready to transmit</label></div>' +
    '<div style="margin-top:8px;height:6px;border-radius:4px;background:var(--bg);overflow:hidden"><div id="dt_pr" style="height:100%;width:0;background:#e06a6a"></div></div>' +
    '<div class="dim" id="dt_msg" ' + S + ' style="margin-top:6px;min-height:1.2em"></div>' +
    '<details id="dt_adv" style="margin-top:10px"><summary style="cursor:pointer;font-weight:600;' + S12 + '">Data settings</summary><div style="display:grid;gap:8px;margin-top:8px">' +
      '<label class="dim" ' + S + '>Sound in from <select id="dt_in" style="max-width:100%"></select></label>' +
      '<label class="dim" ' + S + '>Waterfall shows up to <select id="dt_fmax">' + opts([[2500, "2500 Hz"], [3000, "3000 Hz"], [4000, "4000 Hz"]], G.fmax) + '</select></label>' +
      '<label class="dim" ' + S + ' style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="dt_vox"> Use VOX (send audio without a CAT connection; the radio keys itself)</label>' +
      '<label class="dim" ' + S + '>My name for macros <input id="dt_myname" data-nocaps autocomplete="off" style="width:140px"></label>' +
      '<label class="dim" ' + S + '>My QTH for macros <input id="dt_myqth" data-nocaps autocomplete="off" style="width:200px"></label>' +
      '<div class="dim" style="' + S12 + ';line-height:1.5">Sound goes out through the device chosen on the Radio tab (Sound out to). Keep the radio\'s ALC low: raise Level only until the power stops rising. RTTY here is sent as audio tones (AFSK) on USB, the same as FLDIGI; tick Reverse if the other station uses LSB or reversed tones.</div>' +
    '</div></details>';

  /* ---------- settings controls ---------- */
  var rx = null, actx = null, stream = null, srcN = null, ana = null, proc = null, mute = null, raf = 0, listening = false;
  var spec = null, avg = null, img = null, lastDraw = 0, qNow = 0, fNow = G.hz, sending = false;
  function msg(s) { $("dt_msg").textContent = s || ""; }
  function st(s) { $("dt_st").textContent = s; }
  function sqv() { return (G.sq[kind()] == null ? DEF.sq[kind()] : G.sq[kind()]); }
  function refresh() {
    $("dt_afc").checked = !!G.afc; $("dt_rev").checked = !!G.rev; $("dt_sq").value = sqv(); $("dt_vol").value = G.vol; $("dt_volv").textContent = G.vol + "%";
    $("dt_revl").style.display = kind() === "rtty" ? "flex" : "none"; $("dt_afc").parentNode.style.display = kind() === "rtty" ? "none" : "flex";
    $("dt_vox").checked = !!G.vox; $("dt_myname").value = G.name; $("dt_myqth").value = G.qth; $("dt_call").value = G.call; $("dt_oname").value = G.oname || "";
    $("dt_txt").value = G.txt || ""; hzText(); overlay();
  }
  function hzText() { $("dt_hz").textContent = (Math.round(fNow * 10) / 10).toFixed(kind() === "rtty" ? 0 : 1) + " Hz"; }
  $("dt_mode").onchange = function () { G.mode = this.value; save(); fNow = G.hz; refresh(); newRx(); };
  $("dt_afc").onchange = function () { G.afc = this.checked ? 1 : 0; save(); if (rx) rx.afc = !!G.afc; };
  $("dt_rev").onchange = function () { G.rev = this.checked ? 1 : 0; save(); newRx(); };
  $("dt_sq").oninput = function () { G.sq[kind()] = +this.value; save(); if (rx) rx.sql = +this.value / 100; };
  $("dt_vol").oninput = function () { G.vol = +this.value; $("dt_volv").textContent = G.vol + "%"; save(); };
  $("dt_vox").onchange = function () { G.vox = this.checked ? 1 : 0; save(); radioLine(); };
  $("dt_myname").oninput = function () { G.name = this.value.trim(); save(); };
  $("dt_myqth").oninput = function () { G.qth = this.value.trim(); save(); };
  $("dt_call").oninput = function () { G.call = this.value.trim().toUpperCase(); save(); };
  $("dt_oname").oninput = function () { G.oname = this.value.trim(); save(); };
  $("dt_txt").oninput = function () { G.txt = this.value; save(); };
  $("dt_fmax").onchange = function () { G.fmax = +this.value; save(); img = null; scale(); overlay(); };
  $("dt_in").onchange = function () { G.inDev = this.value; save(); if (listening) start(); };

  /* ---------- macros ---------- */
  var MAC = {
    cq: "CQ CQ CQ de {MY} {MY} {MY} pse k",
    ans: "{CALL} {CALL} de {MY} {MY} {MY} kn",
    rep: "{CALL} de {MY} - Thanks for the call. Your report is 599. Name is {NAME}, QTH is {QTH}. How copy? {CALL} de {MY} kn",
    btu: "{CALL} de {MY} - btu {ONAME}. {CALL} de {MY} kn",
    "73": "{CALL} de {MY} - Thanks for the contact{ONAMEC}. 73 and good DX! {CALL} de {MY} sk"
  };
  function fill(t) {
    var my = (D.call || "NOCALL").toUpperCase(), c = G.call || "", on = G.oname || "";
    return t.replace(/\{MY\}/g, my).replace(/\{CALL\}/g, c || "???").replace(/\{NAME\}/g, G.name || "?").replace(/\{QTH\}/g, G.qth || (D.grid ? "grid " + D.grid : "?"))
      .replace(/\{ONAMEC\}/g, on ? ", " + on : "").replace(/\{ONAME\}/g, on || "om");
  }
  card.addEventListener("click", function (e) {
    var b = e.target.closest("button[data-mac]"); if (!b) return;
    var k = b.dataset.mac, t = fill(MAC[k]);
    if (k !== "cq" && !G.call) msg("Fill in Their call first (tap their callsign in the received text).");
    var ta = $("dt_txt"); ta.value = (ta.value && !/\s$/.test(ta.value) ? ta.value + " " : ta.value) + t; G.txt = ta.value; save(); ta.focus();
  });
  $("dt_clr").onclick = function () { $("dt_txt").value = ""; G.txt = ""; save(); };

  /* ---------- receive text ---------- */
  var rxEl = $("dt_rx"), MAXTXT = 30000;
  function append(t, cls) {
    var stick = rxEl.scrollTop + rxEl.clientHeight >= rxEl.scrollHeight - 30;
    var last = rxEl.lastChild;
    if (last && last.nodeType === 1 && last.dataset.k === (cls || "rx")) last.textContent += t;
    else { var sp = document.createElement("span"); sp.dataset.k = cls || "rx"; if (cls === "tx") sp.style.color = "#e88a7a"; sp.textContent = t; rxEl.appendChild(sp); }
    if (rxEl.textContent.length > MAXTXT) { while (rxEl.firstChild && rxEl.textContent.length > MAXTXT * 0.8) rxEl.removeChild(rxEl.firstChild); }
    if (stick) rxEl.scrollTop = rxEl.scrollHeight;
  }
  $("dt_rclr").onclick = function () { rxEl.innerHTML = ""; };
  var CALLRE = /^(?:[A-Z0-9]{1,3}\/)?[A-Z0-9]{1,3}[0-9][A-Z]{1,4}(?:\/[A-Z0-9]{1,4})?$/;
  rxEl.addEventListener("click", function (e) {
    var r = document.caretRangeFromPoint ? document.caretRangeFromPoint(e.clientX, e.clientY) : null;
    if (!r || !r.startContainer || r.startContainer.nodeType !== 3) return;
    var t = r.startContainer.textContent, i = r.startOffset, a = i, b = i;
    while (a > 0 && /[A-Za-z0-9\/]/.test(t[a - 1])) a--; while (b < t.length && /[A-Za-z0-9\/]/.test(t[b])) b++;
    var w = t.slice(a, b).toUpperCase();
    if (CALLRE.test(w) && w !== (D.call || "").toUpperCase()) { G.call = w; $("dt_call").value = w; save(); msg("Their call set to " + w + "."); }
  });
  $("dt_log").onclick = function () {
    var c = ($("dt_call").value || "").trim().toUpperCase(); if (!c) { msg("Fill in Their call first."); return; }
    var s = window.TX && TX.state ? TX.state() : null, f = s && s.freqHz ? s.freqHz + Math.round(G.hz) : 0;
    Z.log(c, logMode(), f);
  };

  /* ---------- waterfall ---------- */
  var wf = $("dt_wf"), ov = $("dt_ov"), sc = $("dt_sc"), W = wf.width, H = wf.height;
  function x2f(x) { return x / W * G.fmax; }
  function f2x(f) { return f / G.fmax * W; }
  function scale() {
    var c = sc.getContext("2d"); c.clearRect(0, 0, W, 18); c.fillStyle = getComputedStyle(document.body).color || "#ccc"; c.globalAlpha = 0.7; c.font = "11px sans-serif"; c.textAlign = "center";
    for (var f = 500; f < G.fmax; f += 500) { var x = f2x(f); c.fillRect(x, 0, 1, 4); c.fillText(f, x, 15); }
  }
  function overlay() {
    var c = ov.getContext("2d"); c.clearRect(0, 0, W, H); var m = M(), x = f2x(fNow);
    if (m.kind === "rtty") {
      var sh = m.shift / 2; c.fillStyle = "rgba(255,210,60,.18)"; c.fillRect(f2x(fNow - sh - 25), 0, f2x(m.shift + 50), H);
      c.fillStyle = "#ffd23c"; c.fillRect(Math.round(f2x(fNow + (G.rev ? -sh : sh))), 0, 1, H); c.fillStyle = "#4fc3ff"; c.fillRect(Math.round(f2x(fNow - (G.rev ? -sh : sh))), 0, 1, H);
    } else { c.fillStyle = "rgba(255,210,60,.18)"; c.fillRect(f2x(fNow - m.bw / 2), 0, f2x(m.bw), H); c.fillStyle = "#ff4040"; c.fillRect(Math.round(x), 0, 1, H); }
  }
  var PAL = (function () { var p = []; for (var i = 0; i < 256; i++) { var v = i / 255, r, g, b; if (v < 0.25) { r = 0; g = 0; b = v * 4 * 180; } else if (v < 0.5) { r = 0; g = (v - 0.25) * 4 * 220; b = 180; } else if (v < 0.75) { r = (v - 0.5) * 4 * 255; g = 220; b = 180 * (1 - (v - 0.5) * 4); } else { r = 255; g = 220 + (v - 0.75) * 4 * 35; b = (v - 0.75) * 4 * 255; } p.push([r | 0, g | 0, b | 0]); } return p; })();
  function drawRow() {
    if (!ana) return; var n = ana.frequencyBinCount; if (!spec || spec.length !== n) { spec = new Float32Array(n); avg = new Float32Array(n).fill(-120); }
    ana.getFloatFrequencyData(spec); for (var i = 0; i < n; i++) avg[i] = 0.85 * avg[i] + 0.15 * (isFinite(spec[i]) ? spec[i] : -140);
    var c = wf.getContext("2d"); if (!img) { c.fillStyle = "#000"; c.fillRect(0, 0, W, H); img = true; }
    c.drawImage(wf, 0, 0, W, H - 1, 0, 1, W, H - 1);
    var row = c.createImageData(W, 1), d = row.data, binHz = actx.sampleRate / ana.fftSize;
    // noise floor (median-ish) so the colours adapt to the input level
    var lo = Math.floor(200 / binHz), hi = Math.min(n - 1, Math.floor(G.fmax / binHz)), s = [];
    for (i = lo; i < hi; i += 4) s.push(spec[i]); s.sort(function (a, b) { return a - b; }); var floor = s.length ? s[s.length >> 1] : -100;
    for (var x = 0; x < W; x++) {
      var b0 = Math.floor(x2f(x) / binHz), b1 = Math.max(b0 + 1, Math.floor(x2f(x + 1) / binHz)), mx = -200;
      for (var k = b0; k < b1 && k < n; k++) if (spec[k] > mx) mx = spec[k];
      var v = Math.max(0, Math.min(255, Math.round((mx - floor + 6) * 6.5))), p = PAL[v];
      d[x * 4] = p[0]; d[x * 4 + 1] = p[1]; d[x * 4 + 2] = p[2]; d[x * 4 + 3] = 255;
    }
    c.putImageData(row, 0, 0);
  }
  /* find the centre of the signal near f (energy centroid above the noise floor) */
  function snap(f, span) {
    if (!avg || !actx) return f; var binHz = actx.sampleRate / ana.fftSize, m = M(), w = span || (m.kind === "rtty" ? m.shift / 2 + 40 : Math.max(25, m.bw * 0.8));
    for (var it = 0; it < 3; it++) {
      var a = Math.max(1, Math.floor((f - w) / binHz)), b = Math.ceil((f + w) / binHz), s = [], i;
      for (i = a; i <= b; i++) s.push(avg[i]); s.sort(function (p, q) { return p - q; });
      var fl = s[Math.floor(s.length * 0.3)], sw = 0, sf = 0;
      for (i = a; i <= b; i++) { var p = Math.pow(10, (avg[i] - fl) / 10) - 1; if (p > 0.5) { sw += p; sf += p * i * binHz; } }
      if (sw <= 0) return f; f = sf / sw; w = Math.max(m.kind === "rtty" ? m.shift / 2 + 25 : m.bw * 0.6, w * 0.6);
    }
    return f;
  }
  function tuneTo(f) { f = Math.max(150, Math.min(G.fmax - 100, f)); G.hz = fNow = f; save(); if (rx) rx.setFreq(f); hzText(); overlay(); }
  wf.addEventListener("click", function (e) {
    var r = wf.getBoundingClientRect(), f = x2f((e.clientX - r.left) / r.width * W);
    tuneTo(listening ? snap(f) : f);
  });
  $("dt_snap").onclick = function () { if (!listening) { msg("Start listening first."); return; } tuneTo(snap(fNow, 120)); };

  /* ---------- receiver ---------- */
  function newRx() {
    if (!actx) { overlay(); return; }
    rx = DM.makeRx(G.mode, { sr: actx.sampleRate, freq: G.hz, afc: !!G.afc, rev: !!G.rev, sql: sqv() / 100,
      onChar: function (c) { if (!sending) append(c); },
      onStat: function (q, f) { qNow = q; fNow = f; } });
    fNow = G.hz; overlay(); hzText();
  }
  function listIn() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
    navigator.mediaDevices.enumerateDevices().then(function (l) {
      var ins = l.filter(function (d) { return d.kind === "audioinput"; }), s = $("dt_in");
      s.innerHTML = '<option value="">Same as Radio tab (or default)</option>' + ins.map(function (d, i) { return '<option value="' + esc(d.deviceId) + '">' + esc(d.label || "Input " + (i + 1)) + "</option>"; }).join("");
      s.value = G.inDev || ""; if (s.value !== (G.inDev || "")) s.value = "";
    }).catch(function () { });
  }
  function start(noDev) {
    stop(true);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { msg("This browser can't use the audio input."); return; }
    var dev = noDev === true ? "" : G.inDev || (window.TX && TX.state ? TX.state().inDev : "");
    var a = { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 }; if (dev) a.deviceId = { exact: dev };
    st("Starting...");
    navigator.mediaDevices.getUserMedia({ audio: a }).then(function (s) {
      stream = s; actx = new window.AudioContext(); if (actx.state === "suspended") actx.resume();
      ana = actx.createAnalyser(); ana.fftSize = 8192; ana.smoothingTimeConstant = 0; ana.minDecibels = -140; ana.maxDecibels = 0;
      proc = actx.createScriptProcessor(4096, 1, 1); mute = actx.createGain(); mute.gain.value = 0;
      proc.onaudioprocess = function (e) { if (rx && !sending) rx.process(e.inputBuffer.getChannelData(0)); };
      srcN = actx.createMediaStreamSource(s); srcN.connect(ana); srcN.connect(proc); proc.connect(mute); mute.connect(actx.destination);
      listening = true; img = null; newRx(); $("dt_go").textContent = "Stop listening";
      var tr = s.getAudioTracks()[0]; st("Listening" + (tr && tr.label ? " to " + tr.label : "")); listIn();
      raf = requestAnimationFrame(ui);
    }).catch(function (e) {
      var n = e && e.name;
      if ((n === "OverconstrainedError" || n === "NotFoundError") && dev) { G.inDev = ""; save(); msg("The chosen sound input was not found, so the default is used."); setTimeout(function () { start(true); }, 10); return; }
      st("Not listening"); msg(n === "NotAllowedError" ? "Audio input blocked. Allow the microphone for this site in the browser settings." : "Could not open the audio input.");
    });
  }
  function stop(quiet) {
    cancelAnimationFrame(raf); listening = false;
    try { if (proc) proc.onaudioprocess = null; } catch (e) { }
    if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
    if (actx) { var c = actx; setTimeout(function () { try { c.close(); } catch (e) { } }, 50); }
    stream = actx = ana = proc = srcN = mute = null; rx = null; qNow = 0;
    $("dt_go").textContent = "Start listening"; $("dt_q").style.width = "0"; if (!quiet) st("Not listening");
  }
  $("dt_go").onclick = function () { if (listening) stop(); else start(); };
  function ui(t) {
    raf = requestAnimationFrame(ui);
    if (t - lastDraw < 50) return; lastDraw = t;
    if (!sending) drawRow();
    $("dt_q").style.width = Math.round(Math.min(1, qNow) * 100) + "%";
    $("dt_q").style.background = qNow >= sqv() / 100 ? "var(--acc)" : "#777";
    if (Math.abs(fNow - (ui.lf || 0)) > 0.05) { ui.lf = fNow; hzText(); overlay(); }
    if (Math.abs(fNow - G.hz) > 0.5 && !sending) { G.hz = fNow; }
  }

  /* ---------- radio + sending ---------- */
  function radioLine() {
    var s = window.TX && TX.state ? TX.state() : null;
    if (!s || !TX.connect) { $("dt_con").style.display = "none"; $("dt_rad").textContent = G.vox ? "VOX: the radio keys itself on audio." : "Radio control needs Chrome or Edge on a computer. Tick Use VOX in Data settings to send without it."; return; }
    $("dt_con").textContent = s.port ? "Disconnect" : "Connect radio";
    $("dt_rad").textContent = s.connected ? (s.radio + (s.freq ? " · " + s.freq + " MHz" : "") + (s.mode ? " · " + s.mode : "")) : s.port ? "Waiting for the radio..." : G.vox ? "Not connected · VOX on" : "Not connected (" + s.radio + ", change it on the Radio tab)";
  }
  $("dt_con").onclick = function () { var s = TX.state(); if (s.port) TX.disconnect(); else TX.connect(); setTimeout(radioLine, 300); };
  var radIv = 0;
  function txHooks(on) {
    if (!window.TX) return;
    TX.onMsg = on ? function (m) { if (m && m !== "Done.") msg(m); } : null;
    TX.onStatus = on ? function () { radioLine(); } : null;
  }
  $("dt_send").onclick = function () {
    var raw = $("dt_txt").value.replace(/\s+$/, ""); if (!raw.trim()) { msg("Type something to send."); return; }
    if (!$("dt_ok").checked) { msg("Tick I am ready to transmit first."); return; }
    if (!window.TX || !TX.dataSend) { msg("Sending needs Chrome or Edge on a computer."); return; }
    var s = TX.state(); if (s.busy) { msg("Wait until sending has finished."); return; }
    if (!s.connected && !G.vox) { msg("Connect the radio first, or tick Use VOX in Data settings."); return; }
    var mode = G.mode, f = Math.round(fNow), text = "\n" + raw + "\n", m = M();
    if (f - m.bw / 2 < 200 || f + m.bw / 2 > 3000) { msg("Move the cursor between about 300 and 2800 Hz before sending, so the signal stays inside the radio's audio filter."); return; }
    var est = estimateSec(text);
    var ok = TX.dataSend(function (sr) { return DM.makeTx(mode, text, { sr: sr, freq: f, amp: 1, rev: !!G.rev }); },
      "Sending " + mode + " at " + f + " Hz" + (s.freq ? " (" + s.freq + " MHz)" : "") + ", about " + Math.ceil(est) + " s",
      { vol: G.vol, vox: !!G.vox && !s.connected,
        prog: function (p) { $("dt_pr").style.width = p * 100 + "%"; },
        done: function (note) { sending = false; $("dt_pr").style.width = "0"; $("dt_send").disabled = false; st(listening ? "Listening" : "Not listening"); if (note) msg(note === "Done." ? "Sent." : note); if (rx) rx.setFreq(fNow); } });
    if (!ok) return;
    sending = true; $("dt_send").disabled = true; st("TRANSMITTING");
    append((rxEl.textContent && !/\n$/.test(rxEl.textContent) ? "\n" : "") + raw + "\n", "tx");
    $("dt_txt").value = ""; G.txt = ""; save();
  };
  function estimateSec(text) {
    var m = M(); if (m.kind === "rtty") return (text.length * 1.15 + 6) * 7.5 / m.baud + 0.5;
    var bits = 0; for (var i = 0; i < text.length; i++) { var c = text.charCodeAt(i); bits += (DM._VARI[c < 128 ? c : 63] || "").length + 2; }
    return (bits + 3 * 32 * m.baud / 31.25) / m.baud;
  }
  $("dt_stop").onclick = function () { if (window.TX && TX.stop) TX.stop(); sending = false; $("dt_send").disabled = false; msg("Stopped."); };
  $("dt_txt").addEventListener("keydown", function (e) { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); $("dt_send").onclick(); } });
  $("dt_txt").addEventListener("input", function () { var t = this.value; $("dt_left").textContent = t.trim() ? "about " + Math.ceil(estimateSec("\n" + t + "\n")) + " s to send" : ""; });

  function enter() { txHooks(true); radioLine(); clearInterval(radIv); radIv = setInterval(radioLine, 1500); scale(); overlay(); listIn(); }
  function leave() { clearInterval(radIv); txHooks(false); if (sending && window.TX && TX.stop) TX.stop(); sending = false; $("dt_send").disabled = false; stop(); }
  refresh(); scale();
  window.DT = { enter: enter, leave: leave, dbg: function () { return { listening: listening, mode: G.mode, hz: fNow, q: qNow, sending: sending }; }, _feed: function (x) { if (rx) rx.process(x); } };
})();
