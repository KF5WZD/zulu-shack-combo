/* Zulu Shack: Send Morse (audio tone + CAT push-to-talk).
   Desktop Chrome / Edge only (Web Serial + audio output choice).
   Yaesu FT-450D: "TX1;" puts the radio in transmit by CAT, "TX0;" returns to receive. "FA;" reads the frequency. */
(function () {
  "use strict";
  var Z = window.ZS, CW = window.CW; if (!Z) return;
  var D = Z.D, $ = Z.$, save = Z.save, esc = Z.esc;
  var card = $("tx_card"); if (!card) return;
  var SUPPORTED = !!(navigator.serial && window.AudioContext);
  var T = D.tx = D.tx || {}; var def = { baud: 4800, stop: 2, wpm: 18, hz: 700, vol: 30, lead: 200, out: "", inDev: "", auto: 1, sq: 11, gain: 0, autoMode: 1, sendMode: "C", shift: 1 };
  Object.keys(def).forEach(function (k) { if (T[k] == null) T[k] = def[k]; });
  var MAXSEC = 180;

  var port = null, writer = null, reader = null, rbuf = "", freqTxt = "", connected = false;
  var autoIv = 0, ctx = null, nodes = [], txOn = false, endTimer = 0, progTimer = 0, tStart = 0, tLen = 0, armed = false;

  var S = 'style="font-size:calc(13px*var(--ts,1))"';
  function opts(list, cur) { return list.map(function (o) { var v = o[0], l = o[1]; return '<option value="' + v + '"' + (String(v) === String(cur) ? " selected" : "") + ">" + l + "</option>"; }).join(""); }

  if (!SUPPORTED) {
    card.innerHTML = '<div class="row"><span class="lbl">Send Morse</span></div><div class="dim" style="margin-top:8px;line-height:1.5">Sending needs a computer with Chrome or Edge. It does not work on phones or in Safari.</div>';
    window.TX = { leave: function () {} }; return;
  }

  card.innerHTML =
    '<div class="row"><span class="lbl">Send Morse</span><span class="dim" id="tx_st" ' + S + '>Not connected</span></div>' +
    '<div class="dim" ' + S + ' style="margin-top:6px;line-height:1.5">Plays Morse as a tone into your radio and keys the transmitter through the serial cable. Put the radio in a data or USB mode. Try it first into a dummy load. Send only where your licence allows.</div>' +
    '<div class="row" style="margin-top:10px;gap:8px;justify-content:flex-start;flex-wrap:wrap;align-items:center"><button id="tx_con" class="on" style="padding:10px 16px">Connect radio</button><span id="tx_fq" style="font-weight:700"></span><span id="tx_md" class="dim" ' + S + '></span></div>' +
    '<div class="row" style="margin-top:10px;gap:8px;justify-content:flex-start;flex-wrap:wrap;align-items:center"><button id="rx_go">Start listening</button><label ' + S + ' style="display:flex;align-items:center;gap:4px"><input id="rx_auto" type="checkbox">Auto-tune</label><span id="rx_info" class="dim" ' + S + '></span><span id="rx_lamp" style="width:14px;height:14px;border-radius:50%;background:#33404f;display:inline-block;margin-left:auto" title="Lights when a tone is heard"></span></div>' +
    '<div id="rx_wf" style="position:relative;margin-top:8px;border-radius:10px;overflow:hidden;background:#0a1220;touch-action:none;cursor:crosshair;border:2px solid transparent"><canvas id="rx_cv" width="600" height="130" style="display:block;width:100%;height:130px"></canvas>' +
    '<div id="rx_band" style="position:absolute;top:0;bottom:0;background:rgba(127,178,229,.18);border-left:1px solid rgba(127,178,229,.5);border-right:1px solid rgba(127,178,229,.5);pointer-events:none"></div>' +
    '<div id="rx_mk" style="position:absolute;top:0;bottom:0;width:2px;background:#f2c879;pointer-events:none" title="Decoder tone"></div>' +
    '<div id="rx_tk" style="position:absolute;top:0;bottom:0;width:0;border-left:2px dashed #e06a6a;pointer-events:none;display:none" title="Your sending tone"></div>' +
    '<div class="dim" style="position:absolute;left:6px;bottom:2px;font-size:calc(11px*var(--ts,1));pointer-events:none">200 Hz</div><div class="dim" style="position:absolute;right:6px;bottom:2px;font-size:calc(11px*var(--ts,1));pointer-events:none">1400 Hz</div></div>' +
    '<div class="dim" ' + S + ' style="margin-top:3px;text-align:center">Tap the waterfall to lock the decoder onto a tone. The red dashes mark the tone you send.</div>' +
    '<div id="rx_out" aria-live="polite" style="margin-top:8px;min-height:90px;max-height:200px;overflow-y:auto;background:var(--bg);border:1px solid var(--line);border-radius:10px;padding:10px;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:calc(17px*var(--ts,1));line-height:1.4;white-space:pre-wrap;word-break:break-word"></div>' +
    '<div class="row" style="margin-top:6px;gap:8px;justify-content:flex-start;flex-wrap:wrap"><span id="rx_calls" class="row" style="gap:8px"></span><button id="rx_clr" style="margin-left:auto">Clear</button></div>' +
    '<div id="au" style="margin-top:12px;padding:10px 12px;border:1px solid var(--line);border-radius:10px"><div class="dim" ' + S + ' style="letter-spacing:1px">AUDIO</div>' +
    '<div class="row" style="margin-top:8px;gap:8px;justify-content:flex-start;flex-wrap:wrap;align-items:center"><label class="dim" ' + S + ' for="rx_dev">Listen from</label><select id="rx_dev" style="flex:1;min-width:0"><option value="">Default microphone / line in</option></select><button id="tx_names" title="Asks the browser for permission so devices are listed by name">Show names</button></div>' +
    '<div id="au_in" ' + S + ' style="margin:4px 0;line-height:1.4"></div>' +
    '<div class="row" style="gap:8px;justify-content:flex-start;flex-wrap:wrap;align-items:center"><span class="dim" ' + S + '>Input gain</span><input id="rx_gain" type="range" min="-12" max="30" step="1" style="flex:1;min-width:120px"><span id="rx_gv" class="dim" ' + S + ' style="min-width:48px"></span></div>' +
    '<div style="display:flex;align-items:center;gap:8px;margin-top:6px"><span class="dim" ' + S + ' style="width:78px">Input level</span><div style="flex:1;height:8px;border-radius:5px;background:var(--bg);overflow:hidden"><div id="rx_lvl" style="height:100%;width:0;background:var(--ok)"></div></div></div>' +
    '<div class="row" style="margin-top:12px;gap:8px;justify-content:flex-start;flex-wrap:wrap;align-items:center"><label class="dim" ' + S + ' for="tx_out">Sound out to</label><select id="tx_out" style="flex:1;min-width:0"><option value="">Default speaker</option></select></div>' +
    '<div id="au_out" ' + S + ' style="margin:4px 0;line-height:1.4"></div>' +
    '<div class="row" style="gap:8px;justify-content:flex-start;flex-wrap:wrap;align-items:center"><span class="dim" ' + S + '>Send level</span><input id="tx_vol" type="range" min="1" max="100" step="1" style="flex:1;min-width:120px"><span id="tx_vv" class="dim" ' + S + ' style="min-width:40px"></span></div>' +
    '<div id="mt" style="margin-top:8px"></div>' +
    '<div class="row" style="margin-top:8px;gap:8px;justify-content:flex-start;flex-wrap:wrap"><button id="tx_auto" title="Raises the tone step by step until the radio shows ALC, then backs off">Auto-set send level</button><button id="tx_tune" title="Sends a steady tone for 3 seconds">Tune 3 s</button></div>' +
    '<div class="dim" ' + S + ' style="margin-top:6px;line-height:1.45">The FT-450D\'s DATA jack has a fixed, small input level (about 60 mV) and no adjustment, so the level has to be set here and on the computer. Turn the computer\'s volume for the USB audio device well down (try 10 to 25%), then use Send level. Keep the ALC low: it should barely move. Too much level makes a distorted signal. Both buttons transmit, so use a dummy load or a clear frequency.</div></div>' +
    '<details id="tx_adv" style="margin-top:10px"><summary style="cursor:pointer;font-weight:600;font-size:calc(13px*var(--ts,1))">Radio and audio settings</summary>' +
    '<div class="row" style="margin-top:8px;gap:8px;justify-content:flex-start;flex-wrap:wrap;align-items:center"><label class="dim" ' + S + ' for="tx_baud">Serial speed</label><select id="tx_baud">' + opts([[4800, "4800"], [9600, "9600"], [19200, "19200"], [38400, "38400"]], T.baud) + '</select>' +
    '<label class="dim" ' + S + ' for="tx_stop">Stop bits</label><select id="tx_stop">' + opts([[2, "2"], [1, "1"]], T.stop) + '</select></div>' +
    '<div class="dim" ' + S + ' style="margin:4px 0">Must match the radio\'s CAT RATE (menu 009). Try 2 stop bits first.</div>' +
    '<div ' + S + ' style="margin-top:10px;font-weight:600">Radio mode while sending</div>' +
    '<label class="nf-row" style="padding:6px 0;border:0"><input id="tx_am" type="checkbox"><span ' + S + '>Switch the radio\'s mode by itself. It changes to the data mode to send, then back to the mode it was in.</span></label>' +
    '<div class="row" style="gap:8px;justify-content:flex-start;flex-wrap:wrap;align-items:center"><label class="dim" ' + S + ' for="tx_sm">Send in</label><select id="tx_sm">' + opts([["C", "Data upper sideband (USER-U)"], ["2", "Upper sideband (USB)"]], T.sendMode) + '</select></div>' +
    '<label class="nf-row" style="padding:6px 0;border:0"><input id="tx_sh" type="checkbox"><span ' + S + '>Move the dial down by the tone pitch while sending, so the signal lands on the same frequency CW mode would use. It goes back afterwards. Works on VFO A.</span></label>' +
    '<div class="row" style="margin-top:8px;gap:8px;justify-content:flex-start;flex-wrap:wrap;align-items:center"><label class="dim" ' + S + ' for="tx_lead">Delay before tone</label><select id="tx_lead">' + opts([[100, "0.1 s"], [200, "0.2 s"], [400, "0.4 s"], [800, "0.8 s"]], T.lead) + '</select></div></details>' +
    '<div class="row" style="margin-top:10px;gap:8px;justify-content:flex-start;flex-wrap:wrap;align-items:center"><span class="dim" ' + S + '>Speed</span><input id="tx_wpm" type="range" min="4" max="60" step="1" style="flex:1;min-width:120px"><span id="tx_wv" class="dim" ' + S + ' style="min-width:64px"></span></div>' +
    '<div class="row" style="margin-top:6px;gap:8px;justify-content:flex-start;flex-wrap:wrap;align-items:center"><span class="dim" ' + S + '>Tone</span><input id="tx_hz" type="number" inputmode="numeric" min="300" max="1200" step="10" style="width:78px"><span class="dim" ' + S + '>Hz</span></div>' +
    '<textarea id="tx_txt" rows="3" placeholder="Type what to send" autocomplete="off" autocorrect="off" autocapitalize="characters" spellcheck="false" style="width:100%;margin-top:6px;box-sizing:border-box;background:var(--bg);color:var(--tx);border:1px solid var(--line);border-radius:10px;padding:10px;font:inherit;font-family:ui-monospace,Menlo,Consolas,monospace;text-transform:uppercase"></textarea>' +
    '<div class="row" style="margin-top:6px;gap:8px;justify-content:flex-start;flex-wrap:wrap"><button id="tx_m1">CQ</button><button id="tx_m2">My call</button><button id="tx_m3">73</button><button id="tx_m4">AR</button><button id="tx_m5">SK</button><button id="tx_clr">Clear</button></div>' +
    '<label style="display:flex;gap:8px;align-items:flex-start;margin-top:12px;line-height:1.4"><input id="tx_ok" type="checkbox" style="width:24px;height:24px;flex:none"><span ' + S + '>I am licensed, I am on a frequency I may use (or a dummy load), and I am ready to transmit.</span></label>' +
    '<div class="row" style="margin-top:10px;gap:8px;justify-content:flex-start;flex-wrap:wrap"><button id="tx_go" class="on" style="padding:12px 22px;font-weight:700">Send</button>' +
    '<button id="tx_stop_b" style="padding:12px 22px;font-weight:700;background:#8a2b2b;border-color:#c25b5b;color:#fff">STOP</button></div>' +
    '<div style="height:8px;border-radius:5px;background:var(--bg);margin-top:10px;overflow:hidden"><div id="tx_pr" style="height:100%;width:0;background:var(--acc)"></div></div>' +
    '<div id="tx_msg" class="dim" ' + S + ' style="margin-top:6px;min-height:20px"></div>';

  function status(s) { $("tx_st").textContent = s; }
  function msg(s) { $("tx_msg").textContent = s || ""; }
  function refreshLabels() { $("tx_wv").textContent = T.wpm + " WPM"; $("tx_vv").textContent = T.vol + "%"; }
  $("tx_wpm").value = T.wpm; $("tx_hz").value = T.hz; $("tx_vol").value = T.vol; refreshLabels();
  $("tx_txt").value = T.txt || "";

  /* ---------- serial ---------- */
  function wr(s) { return writer ? writer.write(new TextEncoder().encode(s)) : Promise.resolve(); }
  function readLoop() {
    var dec = new TextDecoder();
    (function pump() {
      if (!reader) return;
      reader.read().then(function (r) {
        if (r.done) return;
        rbuf += dec.decode(r.value); var i;
        while ((i = rbuf.indexOf(";")) >= 0) { var m = rbuf.slice(0, i + 1); rbuf = rbuf.slice(i + 1); onCat(m); }
        if (rbuf.length > 200) rbuf = "";
        pump();
      }).catch(function () { lost(); });
    })();
  }
  var meters = { alc: null, po: null, swr: null }, peaks = { alc: 0, po: 0, swr: 0 }, pollIv = 0;
  var MT = [["alc", "ALC", "RM4;"], ["po", "Power", "RM5;"], ["swr", "SWR", "RM6;"]];
  $("mt").innerHTML = MT.map(function (m) { return '<div style="display:flex;align-items:center;gap:8px;margin-top:4px"><span class="dim" ' + S + ' style="width:78px">' + m[1] + '</span><div style="flex:1;height:8px;border-radius:5px;background:var(--bg);overflow:hidden"><div id="mt_' + m[0] + '" style="height:100%;width:0;background:var(--acc)"></div></div><span id="mp_' + m[0] + '" class="dim" ' + S + ' style="min-width:92px;text-align:right"></span></div>'; }).join("");
  function meterShow() { MT.forEach(function (m) { var k = m[0], v = meters[k]; $("mt_" + k).style.width = (v == null ? 0 : Math.min(100, v / 255 * 100)) + "%"; $("mp_" + k).textContent = peaks[k] ? "peak " + peaks[k] : ""; }); }
  function meterReset() { meters = { alc: null, po: null, swr: null }; peaks = { alc: 0, po: 0, swr: 0 }; meterShow(); }
  function startPoll() { clearInterval(pollIv); pollIv = setInterval(function () { if (!txOn) return; MT.forEach(function (m) { wr(m[2]); }); }, 220); }
  function onCat(m) {
    var r = m.match(/^RM([456])(\d{3});$/);
    if (r) { var k = r[1] === "4" ? "alc" : r[1] === "5" ? "po" : "swr", v = parseInt(r[2], 10); meters[k] = v; if (v > peaks[k]) peaks[k] = v; meterShow(); return; }
    var md = m.match(/^MD0([0-9A-D]);$/);
    if (md) { modeNow = md[1]; $("tx_md").textContent = " " + (MODES[md[1]] || md[1]); return; }
    var f = m.match(/FA(\d{7,9});/);
    if (f) { var hz = parseInt(f[1], 10); freqHz = hz; freqTxt = (hz / 1e6).toFixed(6).replace(/(\d)(\d{3})$/, "$1.$2"); $("tx_fq").textContent = freqTxt + " MHz"; if (connected !== true) { connected = true; status("Connected"); msg("The radio answered. Ready."); } }
  }
  function lost() { if (connected || port) { connected = false; port = null; writer = null; reader = null; $("tx_fq").textContent = ""; status("Connection lost"); abortTx(); } }
  function connect() {
    msg(""); status("Connecting...");
    return navigator.serial.requestPort().then(function (p) {
      T.baud = +$("tx_baud").value; T.stop = +$("tx_stop").value; save();
      return p.open({ baudRate: T.baud, dataBits: 8, stopBits: T.stop, parity: "none", flowControl: "none" }).then(function () {
        port = p; writer = p.writable.getWriter(); reader = p.readable.getReader(); rbuf = ""; readLoop();
        return wr("TX0;FA;MD0;");
      }).then(function () {
        setTimeout(function () { if (port && !freqTxt) { status("Connected, no answer"); msg("The radio did not answer. Check the serial speed and stop bits in Radio and audio settings, and the radio's CAT RATE."); $("tx_adv").open = true; } }, 1500);
        $("tx_con").textContent = "Disconnect"; if (!rstream) rxStart();
      });
    }).catch(function (e) { status("Not connected"); if (e && e.name !== "NotFoundError") msg("Could not open the port: " + (e.message || e)); port = null; });
  }
  function disconnect() {
    abortTx(); var r = reader, w = writer, p = port; reader = writer = port = null; connected = false; freqTxt = "";
    $("tx_fq").textContent = ""; $("tx_con").textContent = "Connect radio"; status("Not connected");
    Promise.resolve().then(function () { return r && r.cancel(); }).catch(function () { })
      .then(function () { if (r) r.releaseLock(); if (w) { try { w.releaseLock(); } catch (e) { } } return p && p.close(); }).catch(function () { });
  }
  $("tx_con").onclick = function () { if (port) disconnect(); else connect(); };
  window.addEventListener("pagehide", function () { if (writer && txOn) { try { writer.write(new TextEncoder().encode("TX0;")); } catch (e) { } } });

  /* ---------- audio devices ---------- */
  function listOut() {
    navigator.mediaDevices.enumerateDevices().then(function (l) {
      var sel = $("tx_out"), outs = l.filter(function (d) { return d.kind === "audiooutput"; });
      sel.innerHTML = '<option value="">Default speaker</option>' + outs.map(function (d, i) { return '<option value="' + esc(d.deviceId) + '">' + esc(d.label || "Output " + (i + 1)) + "</option>"; }).join("");
      sel.value = T.out || "";
      var rs = $("rx_dev"), ins = l.filter(function (d) { return d.kind === "audioinput"; });
      rs.innerHTML = '<option value="">Default microphone / line in</option>' + ins.map(function (d, i) { return '<option value="' + esc(d.deviceId) + '">' + esc(d.label || "Input " + (i + 1)) + "</option>"; }).join("");
      rs.value = T.inDev || ""; if (rs.value !== (T.inDev || "")) rs.value = "";
      outLine();
    }).catch(function () { });
  }
  $("tx_names").onclick = function () {
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (s) { s.getTracks().forEach(function (t) { t.stop(); }); listOut(); msg("Devices listed."); }).catch(function () { msg("Permission was refused, so only generic names are shown."); listOut(); });
  };
  listOut();
  $("tx_out").onchange = function () { T.out = this.value; save(); outLine(); };
  $("tx_baud").onchange = $("tx_stop").onchange = function () { T.baud = +$("tx_baud").value; T.stop = +$("tx_stop").value; save(); };
  $("tx_lead").onchange = function () { T.lead = +this.value; save(); };
  $("tx_wpm").oninput = function () { T.wpm = +this.value; refreshLabels(); save(); };
  $("tx_hz").onchange = function () { var v = Math.max(300, Math.min(1200, +this.value || 700)); T.hz = v; this.value = v; save(); markers(); };
  $("tx_vol").oninput = function () { T.vol = +this.value; refreshLabels(); save(); };
  $("tx_txt").oninput = function () { T.txt = this.value; save(); };
  function add(s) { var t = $("tx_txt"); t.value = (t.value && !/\s$/.test(t.value) ? t.value + " " : t.value) + s; T.txt = t.value; save(); }
  $("tx_m1").onclick = function () { add("CQ CQ CQ DE " + (D.call || "") + " " + (D.call || "") + " K"); };
  $("tx_m2").onclick = function () { add("DE " + (D.call || "")); };
  $("tx_m3").onclick = function () { add("73"); };
  $("tx_m4").onclick = function () { add("<AR>"); };
  $("tx_m5").onclick = function () { add("<SK>"); };
  $("tx_clr").onclick = function () { $("tx_txt").value = ""; T.txt = ""; save(); };
  $("tx_ok").onchange = function () { armed = this.checked; };

  /* ---------- listening: waterfall + decoder ---------- */
  var rgain = null, FMIN = 200, FMAX = 1400, rctx = null, rstream = null, rsrc = null, rana = null, rproc = null, rmute = null, rdec = null, rraf = 0, rfbuf = null, rimg = null, rlast = 0, rcand = 0, rlastc = 0, rtick = 0, rmx = 0, routText = "", rspace = true;
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  var cv = $("rx_cv"), rout = $("rx_out");
  $("rx_auto").checked = !!T.auto;
  function markers() {
    var bw = 120, w = $("rx_wf").clientWidth || 1, x = function (f) { return (f - FMIN) / (FMAX - FMIN) * w; };
    var f = rdec ? rdec.f : (T.rxHz || T.hz);
    $("rx_mk").style.left = x(f) - 1 + "px"; $("rx_band").style.left = x(f - bw / 2) + "px"; $("rx_band").style.width = (bw / (FMAX - FMIN) * w) + "px";
    var tk = $("rx_tk"); tk.style.display = ""; tk.style.left = x(T.hz) + "px";
  }
  function rxChar(c, unc) {
    if (c === " ") { if (rspace) return; rspace = true; routText += " "; rout.appendChild(document.createTextNode(" ")); }
    else if (c === "\n") { if (routText.slice(-1) === "\n") return; rspace = true; routText += "\n"; rout.appendChild(document.createTextNode("\n")); }
    else {
      rspace = false; routText += c; var near = rout.scrollHeight - rout.scrollTop - rout.clientHeight < 40;
      if (unc) { var sp = document.createElement("span"); sp.textContent = c; sp.style.cssText = c === "_" ? "color:var(--bad)" : "opacity:.55;font-style:italic"; rout.appendChild(sp); } else rout.appendChild(document.createTextNode(c));
      if (near) rout.scrollTop = rout.scrollHeight;
    }
    if (routText.length > 3000) { routText = routText.slice(-2000); while (rout.childNodes.length > 2000) rout.removeChild(rout.firstChild); }
    rxCalls();
  }
  function rxCalls() {
    var tail = routText.slice(-400), re = /(?:^|\s)((?:[A-Z]{1,2}|[0-9][A-Z])[0-9][A-Z]{1,4})(?=\s|$)/g, m, seen = [], own = String(D.call || "").toUpperCase();
    while ((m = re.exec(tail))) { if (m[1] !== own && seen.indexOf(m[1]) < 0) seen.push(m[1]); re.lastIndex = m.index + m[0].length - 1; }
    seen = seen.slice(-4); var key = seen.join(","), box = $("rx_calls"); if (box.dataset.k === key) return; box.dataset.k = key;
    box.innerHTML = seen.length ? '<span class="dim" ' + S + '>Heard:</span>' + seen.map(function (c) { return '<button data-c="' + esc(c) + '" style="padding:4px 10px">Log ' + esc(c) + "</button>"; }).join("") : "";
  }
  $("rx_calls").onclick = function (e) { var c = e.target.dataset && e.target.dataset.c; if (c) Z.log(c); };
  $("rx_clr").onclick = function () { rout.textContent = ""; routText = ""; rspace = true; $("rx_calls").dataset.k = ""; rxCalls(); };
  function rxDraw() {
    if (!rana) return;
    var W = cv.width, g = cv.getContext("2d"), nb = rana.frequencyBinCount, hz = rctx.sampleRate / rana.fftSize, b0 = Math.floor(FMIN / hz), b1 = Math.ceil(FMAX / hz), i, x;
    if (!rfbuf || rfbuf.length !== nb) rfbuf = new Float32Array(nb);
    rana.getFloatFrequencyData(rfbuf);
    var seg = Array.prototype.slice.call(rfbuf, b0, b1).sort(function (a, b) { return a - b; }), med = seg[seg.length >> 1];
    if (!rimg) rimg = g.createImageData(W, 1); var px = rimg.data;
    for (x = 0; x < W; x++) {
      var f = FMIN + x / (W - 1) * (FMAX - FMIN), bi = f / hz, i0 = Math.floor(bi), fr = bi - i0, db = rfbuf[i0] * (1 - fr) + rfbuf[Math.min(nb - 1, i0 + 1)] * fr;
      var v = clamp((db - med) / 38, 0, 1), o = x * 4;
      px[o] = clamp(v * 2.2 * 255 - 120, 0, 255); px[o + 1] = clamp(v * 2 * 255 - 60, 0, 255); px[o + 2] = clamp(40 + v * 200, 0, 255); px[o + 3] = 255;
    }
    g.drawImage(cv, 0, 1); g.putImageData(rimg, 0, 0);
    if (T.auto && rdec) {
      var lo = Math.floor(300 / hz), hi = Math.ceil(1300 / hz), pb = lo, pv = -1e9;
      for (i = lo; i <= hi; i++) if (rfbuf[i] > pv) { pv = rfbuf[i]; pb = i; }
      if (pv - med > 18) {
        var a = rfbuf[pb - 1], b = rfbuf[pb], c = rfbuf[pb + 1], d = a - 2 * b + c, off = d ? 0.5 * (a - c) / d : 0, cand = (pb + clamp(off, -0.5, 0.5)) * hz;
        if (Math.abs(cand - rlastc) < 30) rcand++; else rcand = 1; rlastc = cand;
        if (rcand >= 8 && Math.abs(cand - rdec.f) > 12) { rdec.forget(); rdec.f = T.rxHz = Math.round(clamp(rdec.f + (cand - rdec.f) * 0.5, FMIN, FMAX)); save(); markers(); }
      } else rcand = 0;
    }
  }
  function rxUi() {
    if (!rstream) return; var now = performance.now();
    if (now - rlast > 45) { rlast = now; rxDraw(); }
    $("rx_lamp").style.background = rdec && rdec.st ? "#7fd4a0" : "#33404f";
    if (now - rtick > 250) {
      rtick = now; var s = "Listening"; var lv = $("rx_lvl"); lv.style.width = clamp(rmx, 0, 1) * 100 + "%"; lv.style.background = rmx > 0.95 ? "var(--bad)" : rmx > 0.7 ? "#e3b341" : "var(--ok)";
      if (rmx > 0.004) rheard = now;
      if (rmx > 0.99 && rdec && !rdec.sig) s = "Input is clipping"; else if (now - rheard > 5000) s = "No sound heard. Check the input";
      else if (rdec && rdec.sig) s = "Decoding " + rdec.wpmNow() + " WPM"; else s = "Listening";
      $("rx_info").textContent = s; rmx = 0;
    }
    $("rx_wf").style.borderColor = txOn ? "#e06a6a" : "transparent";
    rraf = requestAnimationFrame(rxUi);
  }
  var rlast0 = 0, rheard = 0;
  function rxStart() {
    rxStop(); if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { $("rx_info").textContent = "This browser can't use the audio input."; return; }
    var a = { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 }; if (T.inDev) a.deviceId = { exact: T.inDev };
    navigator.mediaDevices.getUserMedia({ audio: a }).then(function (st) {
      rstream = st; rctx = new window.AudioContext(); if (rctx.state === "suspended") rctx.resume();
      rana = rctx.createAnalyser(); rana.fftSize = 8192; rana.smoothingTimeConstant = 0.4; rana.minDecibels = -120;
      rproc = rctx.createScriptProcessor(2048, 1, 1); rmute = rctx.createGain(); rmute.gain.value = 0;
      rdec = new CW.Dec(rctx.sampleRate, rxChar); rdec.f = T.rxHz || T.hz; rdec.setBw(120); rdec.sq = T.sq || 11; rdec.auto = true;
      rproc.onaudioprocess = function (e) { var x = e.inputBuffer.getChannelData(0), i, m = 0, v; for (i = 0; i < x.length; i++) { v = x[i] < 0 ? -x[i] : x[i]; if (v > m) m = v; } if (m > rmx) rmx = m; rdec.process(x); };
      rgain = rctx.createGain(); rgain.gain.value = Math.pow(10, (T.gain || 0) / 20); rgain.connect(rana); rgain.connect(rproc);
      rsrc = rctx.createMediaStreamSource(st); rsrc.connect(rgain); rproc.connect(rmute); rmute.connect(rctx.destination);
      cv.getContext("2d").clearRect(0, 0, cv.width, cv.height); rimg = null; rlast0 = rheard = performance.now(); markers();
      $("rx_go").textContent = "Stop listening"; inLine(st.getAudioTracks()[0] && st.getAudioTracks()[0].label); rraf = requestAnimationFrame(rxUi); listOut();
    }).catch(function (e) { var n = e && e.name; $("rx_info").textContent = n === "NotAllowedError" ? "Audio input blocked. Allow it in the browser's site settings." : "Could not open the audio input."; });
  }
  function rxStop() {
    cancelAnimationFrame(rraf); try { if (rproc) rproc.onaudioprocess = null; } catch (e) { }
    if (rstream) { rstream.getTracks().forEach(function (t) { t.stop(); }); rstream = null; }
    if (rctx) { var c = rctx; rctx = null; try { c.close(); } catch (e) { } }
    rana = rproc = rmute = rsrc = rdec = rgain = null; $("rx_lvl").style.width = "0"; inLine(); $("rx_go").textContent = "Start listening"; $("rx_info").textContent = ""; $("rx_lamp").style.background = "#33404f"; $("rx_wf").style.borderColor = "transparent";
  }
  $("rx_go").onclick = function () { if (rstream) rxStop(); else rxStart(); };
  function inLine(label) {
    var el = $("au_in");
    if (!label) { el.innerHTML = '<span class="dim">Not listening. Tap Start listening to see which input is in use.</span>'; return; }
    var usb = /usb/i.test(label);
    el.innerHTML = 'Listening to: <b>' + esc(label) + '</b> ' + (usb ? '<span style="color:var(--ok)">(USB audio device)</span>' : '<br><span style="color:#e3b341">This does not look like a USB audio device. If your radio is on a USB sound card, choose it in Listen from.</span>');
  }
  function outLine() {
    var sel = $("tx_out"), el = $("au_out"), t = sel.options[sel.selectedIndex] ? sel.options[sel.selectedIndex].text : "";
    if (!T.out) el.innerHTML = 'Sending to: <b>your computer\'s default speaker</b><br><span style="color:#e3b341">Choose the radio\'s USB audio device above, or the tone will not reach the radio.</span>';
    else el.innerHTML = 'Sending to: <b>' + esc(t) + '</b> ' + (/usb/i.test(t) ? '<span style="color:var(--ok)">(USB audio device)</span>' : "");
  }
  inLine();
  $("rx_gain").value = T.gain; $("rx_gv").textContent = (T.gain > 0 ? "+" : "") + T.gain + " dB";
  $("rx_gain").oninput = function () { T.gain = +this.value; $("rx_gv").textContent = (T.gain > 0 ? "+" : "") + T.gain + " dB"; if (rgain) rgain.gain.value = Math.pow(10, T.gain / 20); save(); };
  $("rx_auto").onchange = function () { T.auto = this.checked ? 1 : 0; save(); };
  $("rx_dev").onchange = function () { T.inDev = this.value; save(); if (rstream) rxStart(); };
  $("rx_wf").addEventListener("pointerdown", function (e) {
    if (!rdec) return; var r = this.getBoundingClientRect(), f = Math.round(FMIN + clamp((e.clientX - r.left) / r.width, 0, 1) * (FMAX - FMIN));
    rdec.forget(); rdec.f = T.rxHz = f; T.auto = 0; $("rx_auto").checked = false; save(); markers();
  });
  new ResizeObserver(function () { markers(); }).observe($("rx_wf"));

  /* ---------- keying ---------- */
  function events(text, wpm) {
    var dit = 1.2 / wpm, ev = [], t = 0, bad = "";
    var toks = text.toUpperCase().match(/<[A-Z]{2}>|\s+|./g) || [], first = true;
    toks.forEach(function (tok) {
      if (/^\s+$/.test(tok)) { if (!first) t += 7 * dit; first = true; return; }
      var p = CW && CW.REV ? CW.REV[tok] : null;
      if (!p) { bad += tok; return; }
      if (!first) t += 3 * dit; first = false;
      for (var i = 0; i < p.length; i++) { var d = (p[i] === "." ? 1 : 3) * dit; ev.push([t, t + d]); t += d + dit; }
      t -= dit;
    });
    return { ev: ev, len: t, bad: bad };
  }
  function releaseAudio() { nodes.forEach(function (n) { try { n.stop && n.stop(); n.disconnect(); } catch (e) { } }); nodes = []; if (ctx) { var c = ctx; ctx = null; setTimeout(function () { try { c.close(); } catch (e) { } }, 300); } }
  /* ---------- radio mode switching (MD / FA) ---------- */
  var MODES = { "1": "LSB", "2": "USB", "3": "CW", "4": "FM", "5": "AM", "6": "DATA-L", "7": "CW-R", "8": "USER-L", "9": "DATA-U", "B": "FM-N", "C": "USER-U" };
  var prepTok = 0, prepActive = false, modeNow = null, freqHz = null, modeDirty = false, freqDirty = false, prevMode = null, origFreq = 0;
  function pad8(n) { return String(Math.max(30000, Math.round(n))).padStart(8, "0"); }
  function sendCode() { return T.sendMode === "2" ? "2" : "C"; }
  function lockUI(on) { $("tx_go").disabled = $("tx_tune").disabled = $("tx_auto").disabled = on; }
  function prepare(cb) {
    if (!T.autoMode) { cb(); return; }
    var tok = ++prepTok, step = 0, tries = 0, target = null; prepActive = true; lockUI(true);
    status("Switching mode"); msg("Switching the radio to its data mode...");
    modeNow = null; freqHz = null; wr("FA;MD0;");
    function fail(m) { prepTok++; prepActive = false; releaseAudio(); restoreRadio(); lockUI(false); status(connected ? "Connected" : "Not connected"); msg(m); }
    (function loop() {
      setTimeout(function () {
        if (tok !== prepTok) return;
        tries++;
        if (step === 0) {
          if (modeNow != null && freqHz != null) {
            prevMode = modeNow; origFreq = freqHz; var sc = sendCode();
            if (modeNow !== sc) { wr("MD0" + sc + ";"); modeDirty = true; }
            if (T.shift) { target = origFreq - T.hz; wr("FA" + pad8(target) + ";"); freqDirty = true; }
            step = 1; tries = 0; modeNow = null; freqHz = null; wr("FA;MD0;"); loop(); return;
          }
          if (tries > 8) { fail("The radio did not answer, so the mode was not changed. Nothing was sent."); return; }
          if (tries % 3 === 0) wr("FA;MD0;");
          loop(); return;
        }
        var okm = modeNow === sendCode(), okf = !T.shift || (freqHz != null && Math.abs(freqHz - target) < 2);
        if (okm && okf) { setTimeout(function () { if (tok !== prepTok) return; prepActive = false; cb(); }, 200); return; }
        if (tries > 10) { fail("The radio did not confirm the mode change. Nothing was sent. Check that the radio is set up for the data mode."); return; }
        wr("FA;MD0;"); loop();
      }, 200);
    })();
  }
  function restoreRadio() {
    if (!(modeDirty || freqDirty)) return;
    var pm = prevMode || "3", of = origFreq, md = modeDirty, fd = freqDirty; modeDirty = freqDirty = false;
    setTimeout(function () {
      if (md) wr("MD0" + pm + ";");
      if (fd) setTimeout(function () { wr("FA" + pad8(of) + ";"); }, 150);
      setTimeout(function () { wr("FA;MD0;"); }, 800);
    }, 250);
  }
  setInterval(function () { if (port && connected && !txOn && !prepActive) wr("FA;MD0;"); }, 1500);
  $("tx_am").checked = !!T.autoMode; $("tx_sh").checked = !!T.shift;
  $("tx_am").onchange = function () { T.autoMode = this.checked ? 1 : 0; save(); };
  $("tx_sh").onchange = function () { T.shift = this.checked ? 1 : 0; save(); };
  $("tx_sm").onchange = function () { T.sendMode = this.value; save(); };

  function pttOff() { txOn = false; return wr("TX0;"); }
  function endTx(note) {
    clearTimeout(endTimer); clearInterval(progTimer); clearInterval(pollIv); clearInterval(autoIv); releaseAudio();
    prepTok++; prepActive = false;
    if (txOn) { pttOff(); setTimeout(function () { wr("TX0;"); }, 150); }
    restoreRadio();
    $("tx_pr").style.width = "0"; $("tx_go").disabled = $("tx_tune").disabled = $("tx_auto").disabled = false; status(connected ? "Connected" : "Not connected"); if (note) msg(note);
  }
  function abortTx() { if (txOn || ctx || prepActive) endTx("Stopped."); }
  function makeCtx() {
    var AC = window.AudioContext, o = {}; if (T.out) o.sinkId = T.out;
    try { return new AC(o); } catch (e) { if (T.out) { msg("Could not use the chosen output device. Choose it again in Sound out to. Nothing was sent."); return null; } return new AC(); }
  }
  function begin(evs, len, label) {
    if (!connected) { msg("Connect the radio first."); return; }
    if (!armed) { msg("Tick the box to confirm you are ready to transmit."); return; }
    if (len > MAXSEC) { msg("That message is too long (limit " + MAXSEC + " seconds)."); return; }
    ctx = makeCtx(); if (!ctx) return;
    prepare(function () {
    if (!ctx) return; if (ctx.state === "suspended") ctx.resume();
    var lead = T.lead / 1000, vol = Math.pow(T.vol / 100, 2) * 0.9;
    var g = ctx.createGain(); g.gain.value = 0; g.connect(ctx.destination); nodes.push(g);
    var osc = ctx.createOscillator(); osc.type = "sine"; osc.frequency.value = T.hz; osc.connect(g); nodes.push(osc);
    var t0 = ctx.currentTime + lead + 0.05, r = 0.005;
    evs.forEach(function (e) { g.gain.setTargetAtTime(vol, t0 + e[0], r / 3); g.gain.setTargetAtTime(0, t0 + e[1], r / 3); });
    osc.start();
    $("tx_go").disabled = $("tx_tune").disabled = $("tx_auto").disabled = true;
    txOn = true; status("TRANSMITTING"); msg(label);
    meterReset(); wr("TX1;"); startPoll();
    tLen = lead + 0.05 + len + 0.3; tStart = performance.now();
    progTimer = setInterval(function () { $("tx_pr").style.width = Math.min(100, (performance.now() - tStart) / 10 / tLen) + "%"; }, 100);
    endTimer = setTimeout(function () { endTx("Done."); }, tLen * 1000 + 100);
    });
  }
  $("tx_go").onclick = function () {
    var text = $("tx_txt").value.trim(); if (!text) { msg("Type something to send."); return; }
    var e = events(text, T.wpm); if (!e.ev.length) { msg("Nothing there can be sent as Morse."); return; }
    begin(e.ev, e.len, "Sending at " + T.wpm + " WPM" + (freqTxt ? " on " + freqTxt + " MHz" : "") + (e.bad ? ". Skipped: " + e.bad : ""));
  };
  $("tx_auto").onclick = function () {
    if (!connected) { msg("Connect the radio first."); return; }
    if (!armed) { msg("Tick the box to confirm you are ready to transmit."); return; }
    ctx = makeCtx(); if (!ctx) return;
    prepare(function () {
    if (!ctx) return; if (ctx.state === "suspended") ctx.resume();
    var g = ctx.createGain(); g.gain.value = 0; g.connect(ctx.destination); nodes.push(g);
    var osc = ctx.createOscillator(); osc.type = "sine"; osc.frequency.value = T.hz; osc.connect(g); osc.start(); nodes.push(osc);
    var set = function (p) { g.gain.setTargetAtTime(Math.pow(p / 100, 2) * 0.9, ctx.currentTime, 0.015); };
    $("tx_go").disabled = $("tx_tune").disabled = $("tx_auto").disabled = true;
    meterReset(); txOn = true; status("TRANSMITTING"); msg("Finding the send level..."); wr("TX1;"); startPoll();
    var lv = [1, 2, 3, 4, 5, 7, 10, 14, 20, 28, 40, 56, 80];
    var i = -1, base = null, left = 0;
    endTimer = setTimeout(function () { endTx("Stopped."); }, 14000);
    autoIv = setInterval(function () {
      if (!txOn) { clearInterval(autoIv); return; }
      var a = meters.alc;
      if (i === -1) {
        if (a == null) { if (++left > 3) { endTx("The radio did not report its ALC meter, so the level can't be set automatically. Use Tune 3 s and watch the radio's ALC meter."); } return; }
        base = a; i = 0; set(lv[0]); return;
      }
      if (a != null && a >= base + 10) { var L = lv[i]; var nv = Math.max(1, Math.round(L * 0.8)); endTx("ALC began to rise at " + L + "%. Send level set to " + nv + "%."); setVol(nv); return; }
      i++; if (i >= lv.length) { endTx("ALC did not move up to 80%. Send level set to 50%. If the power looks low, raise your computer's volume for the USB audio device."); setVol(50); return; }
      set(lv[i]); $("tx_msg").textContent = "Finding the send level... " + lv[i] + "%";
    }, 450);
    });
  };
  function setVol(v) { T.vol = v; $("tx_vol").value = v; refreshLabels(); save(); }
  $("tx_tune").onclick = function () { begin([[0, 3]], 3, "Tuning tone for 3 seconds"); };
  $("tx_stop_b").onclick = function () { abortTx(); wr("TX0;"); msg("Stopped."); };
  document.addEventListener("visibilitychange", function () { if (document.hidden && txOn) abortTx(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && txOn) abortTx(); });

  window.TX = { leave: function () { if (txOn) abortTx(); rxStop(); }, events: events, dbg: function () { return { connected: connected, txOn: txOn, freq: freqTxt }; }, _test: { setPort: function (w) { writer = w; connected = true; armed = true; } } };
})();
