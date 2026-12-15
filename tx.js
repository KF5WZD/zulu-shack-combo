/* Zulu Shack: Send Morse (audio tone + CAT push-to-talk).
   Desktop Chrome / Edge only (Web Serial + audio output choice).
   Yaesu FT-450D: "TX1;" puts the radio in transmit by CAT, "TX0;" returns to receive. "FA;" reads the frequency. */
(function () {
  "use strict";
  var Z = window.ZS, CW = window.CW; if (!Z) return;
  var D = Z.D, $ = Z.$, save = Z.save, esc = Z.esc;
  var card = $("tx_card"); if (!card) return;
  var SUPPORTED = !!(navigator.serial && window.AudioContext);
  var T = D.tx = D.tx || {}; var def = { baud: 4800, stop: 2, wpm: 18, hz: 700, vol: 30, lead: 200, out: "", inDev: "", auto: 1, sq: 11, gain: 0, autoMode: 1, sendMode: "", shift: 1, radio: "ft450d", pitch: 700, step: 100, tap: "", xtal: {} };
  Object.keys(def).forEach(function (k) { if (T[k] == null) T[k] = def[k]; });
  var MAXSEC = 180;
  var P = window.RADIO_BY_ID ? window.RADIO_BY_ID(T.radio) : null;
  if (!P) { card.innerHTML = '<div class="dim">The radio list (radios.js) did not load. Update the app and try again.</div>'; window.TX = { leave: function () {} }; return; }
  function pad(n, w) { return String(Math.max(30000, Math.round(n))).padStart(w, "0"); }
  function fmt(t, v) { return t.replace("{f8}", pad(v, 8)).replace("{f9}", pad(v, 9)).replace("{m}", v); }
  function RD() { return P.cmd.readFreq + P.cmd.readMode; }

  var port = null, writer = null, reader = null, rbuf = "", freqTxt = "", connected = false;
  var autoIv = 0, ctx = null, nodes = [], txOn = false, endTimer = 0, progTimer = 0, tStart = 0, tLen = 0, armed = false;

  var S = 'style="font-size:calc(13px*var(--ts,1))"';
  function opts(list, cur) { return list.map(function (o) { var v = o[0], l = o[1]; return '<option value="' + v + '"' + (String(v) === String(cur) ? " selected" : "") + ">" + l + "</option>"; }).join(""); }

  if (!SUPPORTED) {
    card.innerHTML = '<div class="row"><span class="lbl">Radio</span></div><div class="dim" style="margin-top:8px;line-height:1.5">Sending needs a computer with Chrome or Edge. It does not work on phones or in Safari.</div>';
  window.TX = { leave: function () {} }; return;
  }

  card.innerHTML =
    '<div class="row"><span class="lbl">Radio</span><span class="dim" id="tx_st" ' + S + '>Not connected</span></div>' +
    '<div class="dim" ' + S + ' style="margin-top:6px;line-height:1.5">Tune your radio, watch the waterfall, read Morse, and send Morse. Try sending into a dummy load first, and send only where your licence allows.</div>' +
    '<div class="row" style="margin-top:10px;gap:8px;justify-content:flex-start;flex-wrap:wrap;align-items:center"><button id="tx_con" class="on" style="padding:10px 16px">Connect radio</button><span id="tx_fq" style="font-weight:700"></span><span id="tx_md" class="dim" ' + S + '></span></div>' +
    '<div id="vfo" style="margin-top:12px;padding:10px 12px;border:1px solid var(--line);border-radius:10px"><div class="row"><span class="dim" ' + S + ' style="letter-spacing:1px">VFO</span><span id="vf_tag" class="dim" ' + S + '></span></div>' +
    '<div id="vf_f" style="font-size:calc(36px*var(--ts,1));font-weight:700;font-variant-numeric:tabular-nums;letter-spacing:1px;margin:2px 0">--.---.---</div>' +
    '<div class="row" style="gap:8px;justify-content:flex-start;flex-wrap:wrap;align-items:center"><button id="vf_dn" style="padding:10px 16px;font-weight:700">-</button><select id="vf_step">' + opts([[10, "10 Hz"], [100, "100 Hz"], [500, "500 Hz"], [1000, "1 kHz"], [10000, "10 kHz"]], T.step) + '</select><button id="vf_up" style="padding:10px 16px;font-weight:700">+</button>' +
    '<input id="vf_in" type="text" inputmode="decimal" placeholder="kHz" data-nocaps="1" style="width:92px"><button id="vf_go">Go</button></div>' +
    '<div id="vf_bands" class="row" style="margin-top:8px;gap:6px;justify-content:flex-start;flex-wrap:wrap"></div>' +
    '<div id="vf_modes" class="row" style="margin-top:8px;gap:6px;justify-content:flex-start;flex-wrap:wrap"></div>' +
    '<div id="vf_smw" style="display:flex;align-items:center;gap:8px;margin-top:8px"><span class="dim" ' + S + ' style="width:78px">Signal</span><div style="flex:1;height:8px;border-radius:5px;background:var(--bg);overflow:hidden"><div id="vf_sm" style="height:100%;width:0;background:var(--ok)"></div></div></div>' +
    '<div class="row" style="margin-top:8px;gap:8px;justify-content:flex-start;flex-wrap:wrap;align-items:center"><label class="dim" ' + S + ' for="vf_tap">Tap on the waterfall</label><select id="vf_tap">' + opts([["tune", "Tunes the radio"], ["lock", "Locks the decoder"]], T.tap || "tune") + '</select></div>' +
    '<div id="cap_note" ' + S + ' style="margin-top:8px;line-height:1.45;color:#e3b341"></div></div>' +
    '<div class="row" style="margin-top:10px;gap:8px;justify-content:flex-start;flex-wrap:wrap;align-items:center"><button id="rx_go">Start listening</button><label ' + S + ' style="display:flex;align-items:center;gap:4px"><input id="rx_auto" type="checkbox">Auto-tune</label><span id="rx_info" class="dim" ' + S + '></span><span id="rx_lamp" style="width:14px;height:14px;border-radius:50%;background:#33404f;display:inline-block;margin-left:auto" title="Lights when a tone is heard"></span></div>' +
    '<div id="rx_wf" style="position:relative;margin-top:8px;border-radius:10px;overflow:hidden;background:#0a1220;touch-action:none;cursor:crosshair;border:2px solid transparent"><canvas id="rx_cv" width="600" height="130" style="display:block;width:100%;height:130px"></canvas>' +
    '<div id="rx_band" style="position:absolute;top:0;bottom:0;background:rgba(127,178,229,.18);border-left:1px solid rgba(127,178,229,.5);border-right:1px solid rgba(127,178,229,.5);pointer-events:none"></div>' +
    '<div id="rx_mk" style="position:absolute;top:0;bottom:0;width:2px;background:#f2c879;pointer-events:none" title="Decoder tone"></div>' +
    '<div id="rx_tk" style="position:absolute;top:0;bottom:0;width:0;border-left:2px dashed #e06a6a;pointer-events:none;display:none" title="Your sending tone"></div>' +
    '<div class="dim" style="position:absolute;left:6px;bottom:2px;font-size:calc(11px*var(--ts,1));pointer-events:none">200 Hz</div><div class="dim" style="position:absolute;right:6px;bottom:2px;font-size:calc(11px*var(--ts,1));pointer-events:none">1400 Hz</div></div>' +
    '<div class="dim" ' + S + ' style="margin-top:3px;text-align:center">Tap the waterfall to lock the decoder onto a tone. The red dashes mark the tone you send.</div>' +
    '<div id="vf_ro" ' + S + ' style="margin-top:4px;text-align:center;min-height:18px"></div>' +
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
    '<div class="dim" ' + S + ' style="margin-top:6px;line-height:1.45"><span id="au_note"></span> Set the computer\'s volume for the USB audio device once and leave it, then use Send level here. Keep the ALC low: it should barely move. Too much level makes a distorted signal. Both buttons transmit, so use a dummy load or a clear frequency.</div></div>' +
    '<details id="tx_adv" style="margin-top:10px"><summary style="cursor:pointer;font-weight:600;font-size:calc(13px*var(--ts,1))">Radio and audio settings</summary>' +
    '<div class="row" style="margin-top:8px;gap:8px;justify-content:flex-start;flex-wrap:wrap;align-items:center"><label class="dim" ' + S + ' for="tx_radio">Radio model</label><select id="tx_radio" style="flex:1;min-width:0">' + window.RADIOS.map(function (r) { return '<option value="' + r.id + '"' + (r.id === T.radio ? " selected" : "") + ">" + r.name + "</option>"; }).join("") + '</select></div>' +
    '<div id="tx_rinfo" ' + S + ' style="margin:6px 0;line-height:1.45"></div>' +
    '<div class="row" style="margin-top:8px;gap:8px;justify-content:flex-start;flex-wrap:wrap;align-items:center"><label class="dim" ' + S + ' for="tx_baud">Serial speed</label><select id="tx_baud"></select>' +
    '<label class="dim" ' + S + ' for="tx_stop">Stop bits</label><select id="tx_stop">' + opts([[2, "2"], [1, "1"]], T.stop) + '</select></div>' +
    '<div class="dim" ' + S + ' style="margin:4px 0">Must match the radio\'s CAT RATE menu.</div>' +
    '<div class="row" style="margin-top:8px;gap:8px;justify-content:flex-start;flex-wrap:wrap;align-items:center"><label class="dim" ' + S + ' for="tx_pitch">Radio\'s CW pitch</label><input id="tx_pitch" type="number" inputmode="numeric" min="300" max="1200" step="10" style="width:78px"><span class="dim" ' + S + '>Hz</span><span id="tx_xtw" style="display:none;align-items:center;gap:8px"><label class="dim" ' + S + ' for="tx_xt">Crystal</label><input id="tx_xt" type="number" inputmode="numeric" step="1" style="width:110px"><span class="dim" ' + S + '>Hz</span></span></div>' +
    '<div id="tx_mh" ' + S + ' style="margin-top:10px;font-weight:600">Radio mode while sending</div>' +
    '<label class="nf-row" style="padding:6px 0;border:0"><input id="tx_am" type="checkbox"><span ' + S + '>Switch the radio\'s mode by itself. It changes to the data mode to send, then back to the mode it was in.</span></label>' +
    '<div class="row" style="gap:8px;justify-content:flex-start;flex-wrap:wrap;align-items:center"><label class="dim" ' + S + ' for="tx_sm">Send in</label><select id="tx_sm"></select></div>' +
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

  function status(s) { $("tx_st").textContent = s; if (window.TX && TX.onStatus) TX.onStatus(s); }
  function msg(s) { $("tx_msg").textContent = s || ""; if (window.TX && TX.onMsg) TX.onMsg(s || ""); }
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
  function meterList() { var m = (P.cmd && P.cmd.meters) || {}; return [["alc", "ALC", m.alc], ["po", "Power", m.po], ["swr", "SWR", m.swr]].filter(function (x) { return x[2]; }); }
  var MT = meterList();
  function buildMeters() { $("mt").innerHTML = MT.map(function (m) { return '<div style="display:flex;align-items:center;gap:8px;margin-top:4px"><span class="dim" ' + S + ' style="width:78px">' + m[1] + '</span><div style="flex:1;height:8px;border-radius:5px;background:var(--bg);overflow:hidden"><div id="mt_' + m[0] + '" style="height:100%;width:0;background:var(--acc)"></div></div><span id="mp_' + m[0] + '" class="dim" ' + S + ' style="min-width:92px;text-align:right"></span></div>'; }).join(""); }
  buildMeters();
  function meterShow() { MT.forEach(function (m) { var k = m[0], v = meters[k]; $("mt_" + k).style.width = (v == null ? 0 : Math.min(100, v / 255 * 100)) + "%"; $("mp_" + k).textContent = peaks[k] ? "peak " + peaks[k] : ""; }); }
  function meterReset() { meters = { alc: null, po: null, swr: null }; peaks = { alc: 0, po: 0, swr: 0 }; meterShow(); }
  function startPoll() { clearInterval(pollIv); pollIv = setInterval(function () { if (!txOn) return; MT.forEach(function (m) { wr(m[2]); }); }, 220); }
  function onCat(m) {
    var r = m.match(new RegExp(P.reply.meter));
    if (r && P.reply.meterKeys[r[1]]) { var k = P.reply.meterKeys[r[1]], v = parseInt(r[2], 10); meters[k] = v; if (v > peaks[k]) peaks[k] = v; meterShow(); return; }
    var sm = P.reply.smeter && m.match(new RegExp(P.reply.smeter));
    if (sm) { $("vf_sm").style.width = Math.min(100, parseInt(sm[1], 10) / 255 * 100) + "%"; return; }
    var md = m.match(new RegExp(P.reply.mode));
    if (md) { modeNow = md[1]; $("tx_md").textContent = " " + (P.modes[md[1]] || md[1]); vfoRefresh(); return; }
    var f = m.match(new RegExp(P.reply.freq));
    if (f) { var hz = parseInt(f[1], 10); freqHz = hz; vfoRefresh(); freqTxt = (hz / 1e6).toFixed(6).replace(/(\d)(\d{3})$/, "$1.$2"); $("tx_fq").textContent = freqTxt + " MHz"; if (connected !== true) { connected = true; status("Connected"); msg("The radio answered. Ready."); } }
  }
  function lost() { if (connected || port) { connected = false; port = null; writer = null; reader = null; $("tx_fq").textContent = ""; status("Connection lost"); abortTx(); } }
  function connect(noRx) {
    msg(""); status("Connecting...");
    return navigator.serial.requestPort().then(function (p) {
      T.baud = +$("tx_baud").value; T.stop = +$("tx_stop").value; save();
      return p.open({ baudRate: T.baud, dataBits: 8, stopBits: T.stop, parity: "none", flowControl: "none" }).then(function () {
        port = p; writer = p.writable.getWriter(); reader = p.readable.getReader(); rbuf = ""; readLoop();
        return wr(P.cmd.pttOff + P.cmd.readFreq + P.cmd.readMode);
      }).then(function () {
        setTimeout(function () { if (port && !freqTxt) { status("Connected, no answer"); msg("The radio did not answer. Check the serial speed and stop bits in Radio and audio settings, and the radio's CAT RATE."); $("tx_adv").open = true; } }, 1500);
        $("tx_con").textContent = "Disconnect"; if (!rstream && noRx !== true) rxStart();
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
  var noShift = false, dataHook = null; // set while the Data tab is sending
  window.addEventListener("pagehide", function () { if (writer && txOn) { try { writer.write(new TextEncoder().encode(P.cmd.pttOff)); } catch (e) { } } });

  /* ---------- audio devices ---------- */
  function listOut() {
    navigator.mediaDevices.enumerateDevices().then(function (l) {
      var sel = $("tx_out"), outs = l.filter(function (d) { return d.kind === "audiooutput"; });
      sel.innerHTML = '<option value="">Default speaker</option>' + outs.map(function (d, i) { return '<option value="' + esc(d.deviceId) + '">' + esc(d.label || "Output " + (i + 1)) + "</option>"; }).join("");
      sel.value = T.out || "";
      var rs = $("rx_dev"), ins = l.filter(function (d) { return d.kind === "audioinput"; });
      rs.innerHTML = '<option value="">Default microphone / line in</option>' + ins.map(function (d, i) { return '<option value="' + esc(d.deviceId) + '">' + esc(d.label || "Input " + (i + 1)) + "</option>"; }).join("");
      rs.value = T.inDev || ""; if (rs.value !== (T.inDev || "")) rs.value = "";
      var named = l.some(function (d) { return d.deviceId; });
      outGone = !!(named && T.out && !outs.some(function (d) { return d.deviceId === T.out; }));
      inGone = !!(named && T.inDev && !ins.some(function (d) { return d.deviceId === T.inDev; }));
      outLine(); if (!rstream) inLine();
    }).catch(function () { });
  }
  $("tx_names").onclick = function () {
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (s) { s.getTracks().forEach(function (t) { t.stop(); }); listOut(); msg("Devices listed."); }).catch(function () { msg("Permission was refused, so only generic names are shown."); listOut(); });
  };
  var outGone = false, inGone = false;
  listOut();
  if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener("devicechange", function () { listOut(); });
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
    var tk = $("rx_tk"); tk.style.display = P.caps.send ? "" : "none"; tk.style.left = x(T.hz) + "px";
    if (isFixed()) readout(f);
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
    }).catch(function (e) {
      var n = e && e.name;
      if ((n === "OverconstrainedError" || n === "NotFoundError") && T.inDev) { T.inDev = ""; save(); $("rx_dev").value = ""; inGone = false; $("rx_info").textContent = "The saved input was not found (unplugged, or moved to another USB port). Choose your USB sound card again in Listen from."; listOut(); return; }
      $("rx_info").textContent = n === "NotAllowedError" ? "Audio input blocked. Allow it in the browser's site settings." : "Could not open the audio input.";
    });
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
    if (!label) { el.innerHTML = inGone ? '<span style="color:var(--bad)">The input chosen earlier is not plugged in now. Plug in the USB sound card, or choose it again in Listen from.</span>' : '<span class="dim">Not listening. Tap Start listening to see which input is in use.</span>'; return; }
    var usb = /usb/i.test(label);
    el.innerHTML = 'Listening to: <b>' + esc(label) + '</b> ' + (usb ? '<span style="color:var(--ok)">(USB audio device)</span>' : '<br><span style="color:#e3b341">This does not look like a USB audio device. If your radio is on a USB sound card, choose it in Listen from.</span>');
  }
  function outLine() {
    var sel = $("tx_out"), el = $("au_out"), t = sel.options[sel.selectedIndex] ? sel.options[sel.selectedIndex].text : "";
    if (T.out && outGone) el.innerHTML = '<span style="color:var(--bad)">The output chosen earlier is not plugged in now, so nothing will be sent. Plug in the USB sound card, or choose it again in Sound out to.</span>';
    else if (!T.out) el.innerHTML = 'Sending to: <b>your computer\'s default speaker</b><br><span style="color:#e3b341">Choose the radio\'s USB audio device above, or the tone will not reach the radio.</span>';
    else el.innerHTML = 'Sending to: <b>' + esc(t) + '</b> ' + (/usb/i.test(t) ? '<span style="color:var(--ok)">(USB audio device)</span>' : "");
  }
  inLine();
  $("rx_gain").value = T.gain; $("rx_gv").textContent = (T.gain > 0 ? "+" : "") + T.gain + " dB";
  $("rx_gain").oninput = function () { T.gain = +this.value; $("rx_gv").textContent = (T.gain > 0 ? "+" : "") + T.gain + " dB"; if (rgain) rgain.gain.value = Math.pow(10, T.gain / 20); save(); };
  $("rx_auto").onchange = function () { T.auto = this.checked ? 1 : 0; save(); };
  $("rx_dev").onchange = function () { T.inDev = this.value; save(); if (rstream) rxStart(); };
  $("rx_wf").addEventListener("pointerdown", function (e) {
    var r = this.getBoundingClientRect(), f = Math.round(FMIN + clamp((e.clientX - r.left) / r.width, 0, 1) * (FMAX - FMIN));
    readout(f);
    if ((T.tap || "tune") === "tune" && canTapTune()) { tuneByTone(f); return; }
    if (!rdec) return;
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
  /* ---------- radio model ---------- */
  var CHK = { none: "This radio can't be controlled by the computer.", field: "Tested on a real radio.", manual: "Commands come from the maker's manual and are not yet confirmed on a real radio.", guess: "Not checked. These commands are copied from a similar radio, so go carefully." };
  function showRadio() {
    var bs = $("tx_baud");
    if (P.serial) { bs.innerHTML = opts(P.serial.bauds.map(function (b) { return [b, b]; }), T.baud); if (P.serial.bauds.indexOf(+T.baud) < 0) { T.baud = P.serial.baud; bs.value = T.baud; } }
    else bs.innerHTML = "";
    var sm = $("tx_sm"); sm.innerHTML = opts(P.dataModes, sendCode()); sm.value = sendCode(); T.sendMode = sm.value;
    var h = "<b>" + esc(P.name) + "</b>. " + esc(CHK[P.checked] || "");
    var dot = function (t) { return /[.!?]$/.test(t) ? t : t + "."; };
    if (P.tested && P.tested.length) h += "<br>Works so far: " + dot(P.tested.map(esc).join("; "));
    if (P.untested && P.untested.length) h += "<br>Not yet tried: " + dot(P.untested.map(esc).join("; "));
    if (P.notes && P.notes.length) h += "<br>Set on the radio:<ul style='margin:4px 0 0 18px;padding:0'>" + P.notes.map(function (n) { return "<li>" + esc(n) + "</li>"; }).join("") + "</ul>";
    $("tx_rinfo").innerHTML = h; applyCaps(); vfoRefresh();
    var au = $("au_note"); if (au) au.textContent = P.audio || "";
    $("tx_md").textContent = "";
  }
  $("tx_radio").onchange = function () {
    if (port) disconnect(); T.radio = this.value; var np = window.RADIO_BY_ID(T.radio); if (np.serial) { T.stop = np.serial.stop; T.baud = np.serial.baud; } T.sendMode = ""; T.tap = ""; freqHz = null; modeNow = null; save();
    P = np; showRadio(); if (P.serial) $("tx_stop").value = T.stop;
    MT = meterList(); buildMeters(); meterReset();
    msg(P.caps.cat ? "Radio changed to " + P.name + ". Tap Connect radio." : "Radio changed to " + P.name + ". Tap Start listening.");
  };

  /* ---------- VFO, bands and what each radio can do ---------- */
  var BANDS = [["160", 1810000], ["80", 3560000], ["40", 7030000], ["30", 10106000], ["20", 14060000], ["17", 18096000], ["15", 21060000], ["12", 24906000], ["10", 28060000], ["6", 50090000]];
  var HAM = [[1800000, 2000000], [3500000, 4000000], [5330500, 5406500], [7000000, 7300000], [10100000, 10150000], [14000000, 14350000], [18068000, 18168000], [21000000, 21450000], [24890000, 24990000], [28000000, 29700000], [50000000, 54000000], [144000000, 148000000], [420000000, 450000000]];
  function inHam(hz) { return HAM.some(function (b) { return hz >= b[0] && hz <= b[1]; }); }
  function fmtHz(hz) { var m = Math.floor(hz / 1e6), k = Math.floor((hz % 1e6) / 1e3), h = hz % 1000; return m + "." + String(k).padStart(3, "0") + "." + String(h).padStart(3, "0"); }
  function isFixed() { return !!P.fixed; }
  function xtal() { return +(T.xtal && T.xtal[P.id]) || (P.fixed && P.fixed.freq) || 0; }
  function bandOK() {
    if (!P.caps.cat || freqHz == null || inHam(freqHz)) return true;
    msg("The radio is at " + fmtHz(freqHz) + " MHz, which is outside the amateur bands. Nothing was sent."); return false;
  }
  function busy() { if (txOn || prepActive) { msg("Wait until sending has finished."); return true; } return false; }
  function setDial(hz) {
    if (!P.caps.tune || !connected || busy()) return;
    hz = Math.round(hz); var r = P.range || [30000, 56000000]; if (hz < r[0] || hz > r[1]) { msg("That frequency is outside this radio's range."); return; }
    freqHz = hz; vfoRefresh(); wr(fmt(P.cmd.setFreq, hz)); setTimeout(function () { wr(RD()); }, 200);
  }
  function setModeCode(code) { if (!P.caps.mode || !connected || busy()) return; wr(fmt(P.cmd.setMode, code)); setTimeout(function () { wr(RD()); }, 250); }
  function vfoRefresh() {
    var f = isFixed() ? xtal() : freqHz;
    $("vf_f").textContent = f ? fmtHz(f) : "--.---.---";
    $("vf_tag").textContent = isFixed() ? "Fixed by crystal" : connected ? "" : "Not connected";
    [].forEach.call($("vf_modes").children, function (b) { b.classList.toggle("on", b.dataset.m === modeNow); });
    [].forEach.call($("vf_bands").children, function (b) { var bf = +b.dataset.f; b.classList.toggle("on", freqHz != null && freqHz >= bf - 60000 && freqHz <= bf + 60000); });
  }
  function canTapTune() { return P.caps.tune && connected && freqHz != null && modeNow != null && !txOn && !prepActive; }
  function tuneByTone(f) {
    var pitch = T.pitch || 700, side = (P.lsbModes || []).indexOf(modeNow) >= 0 ? -1 : 1;
    setDial(freqHz + (f - pitch) * side);
    if (rdec) { rdec.forget(); rdec.f = T.rxHz = pitch; markers(); }
  }
  function readout(f) {
    if (!isFixed()) { $("vf_ro").textContent = ""; return; }
    var x = xtal(); $("vf_ro").textContent = Math.round(f) + " Hz tone = " + fmtHz(x + f) + " or " + fmtHz(x - f) + " MHz";
  }
  function buildVfo() {
    $("vf_bands").innerHTML = BANDS.filter(function (b) { var r = P.range || [0, 1e12]; return b[1] >= r[0] && b[1] <= r[1]; }).map(function (b) { return '<button data-f="' + b[1] + '" style="padding:8px 12px">' + b[0] + " m</button>"; }).join("");
    $("vf_modes").innerHTML = (P.modeButtons || []).map(function (m) { return '<button data-m="' + m[1] + '" style="padding:8px 14px">' + esc(m[0]) + "</button>"; }).join("");
  }
  function off(el, on) { if (!el) return; if ("disabled" in el) el.disabled = on; el.style.opacity = on ? ".4" : ""; if (!("disabled" in el)) el.style.pointerEvents = on ? "none" : ""; }
  function applyCaps() {
    var C = P.caps || {};
    buildVfo();
    ["vf_dn", "vf_up", "vf_step", "vf_in", "vf_go", "vf_tap"].forEach(function (i) { off($(i), !C.tune); });
    off($("vf_bands"), !C.tune); off($("vf_modes"), !C.mode); off($("vf_smw"), !C.smeter); off($("mt"), !C.meters);
    ["tx_go", "tx_tune", "tx_auto", "tx_stop_b", "tx_wpm", "tx_hz", "tx_vol", "tx_txt", "tx_m1", "tx_m2", "tx_m3", "tx_m4", "tx_m5", "tx_clr", "tx_ok", "tx_out"].forEach(function (i) { off($(i), !C.send); });
    $("tx_con").disabled = !C.cat; $("tx_con").style.opacity = C.cat ? "" : ".4";
    $("tx_con").textContent = !C.cat ? "No connection needed" : port ? "Disconnect" : "Connect radio";
    $("vf_sm").style.width = "0";
    [$("tx_baud").parentNode, $("tx_baud").parentNode.nextSibling, $("tx_mh"), $("tx_am").parentNode, $("tx_sm").parentNode, $("tx_sh").parentNode].forEach(function (el) { if (el && el.style) el.style.display = C.cat ? "" : "none"; });
    $("tx_xtw").style.display = P.fixed ? "inline-flex" : "none"; if (P.fixed) $("tx_xt").value = xtal();
    $("vf_tap").value = C.tune ? (T.tap || "tune") : "lock";
    $("cap_note").innerHTML = (P.capNotes || []).map(function (n) { return esc(n); }).join("<br>");
    if (!C.send) $("vf_ro").textContent = "";
    vfoRefresh();
  }
  $("vf_dn").onclick = function () { if (freqHz != null) setDial(freqHz - T.step); };
  $("vf_up").onclick = function () { if (freqHz != null) setDial(freqHz + T.step); };
  $("vf_step").onchange = function () { T.step = +this.value; save(); };
  $("vf_tap").onchange = function () { T.tap = this.value; save(); };
  $("vf_go").onclick = function () { var v = parseFloat(String($("vf_in").value).replace(",", ".")); if (v > 0) { setDial(v * 1000); $("vf_in").value = ""; } };
  $("vf_in").onkeydown = function (e) { if (e.key === "Enter") $("vf_go").onclick(); };
  $("vf_bands").onclick = function (e) { var b = e.target.closest("button[data-f]"); if (b) setDial(+b.dataset.f); };
  $("vf_modes").onclick = function (e) { var b = e.target.closest("button[data-m]"); if (b) setModeCode(b.dataset.m); };
  $("tx_pitch").value = T.pitch; $("tx_pitch").onchange = function () { T.pitch = Math.max(300, Math.min(1200, +this.value || 700)); this.value = T.pitch; save(); };
  $("tx_xt").onchange = function () { if (!T.xtal) T.xtal = {}; T.xtal[P.id] = Math.max(1000000, +this.value || (P.fixed && P.fixed.freq)); this.value = T.xtal[P.id]; save(); vfoRefresh(); };

  /* ---------- radio mode switching (MD / FA) ---------- */
  var prepTok = 0, prepActive = false, modeNow = null, freqHz = null, modeDirty = false, freqDirty = false, prevMode = null, origFreq = 0;
  function sendCode() { return P.dataModes.some(function (d) { return d[0] === T.sendMode; }) ? T.sendMode : P.dataDefault; }
  function lockUI(on) { $("tx_go").disabled = $("tx_tune").disabled = $("tx_auto").disabled = on; }
  function prepare(cb) {
    if (!T.autoMode) { cb(); return; }
    var tok = ++prepTok, step = 0, tries = 0, target = null; prepActive = true; lockUI(true);
    status("Switching mode"); msg("Switching the radio to its data mode...");
    modeNow = null; freqHz = null; wr(RD());
    function fail(m) { prepTok++; prepActive = false; releaseAudio(); restoreRadio(); lockUI(false); status(connected ? "Connected" : "Not connected"); msg(m); }
    (function loop() {
      setTimeout(function () {
        if (tok !== prepTok) return;
        tries++;
        if (step === 0) {
          if (modeNow != null && freqHz != null) {
            prevMode = modeNow; origFreq = freqHz; var sc = sendCode();
            if (!inHam(origFreq)) { fail("The radio is at " + fmtHz(origFreq) + " MHz, which is outside the amateur bands. Nothing was sent."); return; }
            if (modeNow !== sc) { wr(fmt(P.cmd.setMode, sc)); modeDirty = true; }
            if (T.shift && !noShift) { target = origFreq - T.hz; wr(fmt(P.cmd.setFreq, target)); freqDirty = true; }
            step = 1; tries = 0; modeNow = null; freqHz = null; wr(RD()); loop(); return;
          }
          if (tries > 8) { fail("The radio did not answer, so the mode was not changed. Nothing was sent."); return; }
          if (tries % 3 === 0) wr(RD());
          loop(); return;
        }
        var okm = modeNow === sendCode(), okf = !T.shift || noShift || (freqHz != null && Math.abs(freqHz - target) < 2);
        if (okm && okf) { setTimeout(function () { if (tok !== prepTok) return; prepActive = false; cb(); }, 200); return; }
        if (tries > 10) { fail("The radio did not confirm the mode change. Nothing was sent. Check that the radio is set up for the data mode."); return; }
        wr(RD()); loop();
      }, 200);
    })();
  }
  function restoreRadio() {
    if (!(modeDirty || freqDirty)) return;
    var pm = prevMode || P.modeCw, of = origFreq, md = modeDirty, fd = freqDirty; modeDirty = freqDirty = false;
    setTimeout(function () {
      if (md) wr(fmt(P.cmd.setMode, pm));
      if (fd) setTimeout(function () { wr(fmt(P.cmd.setFreq, of)); }, 150);
      setTimeout(function () { wr(RD()); }, 800);
    }, 250);
  }
  setInterval(function () { if (port && connected && !txOn && !prepActive) wr(RD()); }, 1500);
  setInterval(function () { if (port && connected && !txOn && !prepActive && P.cmd && P.cmd.smeter) wr(P.cmd.smeter); }, 400);
  $("tx_am").checked = !!T.autoMode; $("tx_sh").checked = !!T.shift;
  $("tx_am").onchange = function () { T.autoMode = this.checked ? 1 : 0; save(); };
  $("tx_sh").onchange = function () { T.shift = this.checked ? 1 : 0; save(); };
  $("tx_sm").onchange = function () { T.sendMode = this.value; save(); };

  function pttOff() { txOn = false; return wr(P.cmd.pttOff); }
  function endTx(note) {
    clearTimeout(endTimer); clearInterval(progTimer); clearInterval(pollIv); clearInterval(autoIv); releaseAudio();
    prepTok++; prepActive = false;
    if (txOn) { pttOff(); setTimeout(function () { wr(P.cmd.pttOff); }, 150); }
    restoreRadio(); noShift = false;
    if (dataHook) { var dh = dataHook; dataHook = null; try { dh(note || ""); } catch (e) { } }
    $("tx_pr").style.width = "0"; $("tx_go").disabled = $("tx_tune").disabled = $("tx_auto").disabled = false; status(connected ? "Connected" : "Not connected"); if (note) msg(note);
  }
  function abortTx() { if (txOn || ctx || prepActive) endTx("Stopped."); }
  function makeCtx() {
    var AC = window.AudioContext, o = {}, c;
    if (T.out) {
      if (!("sinkId" in AC.prototype)) { msg("This browser can't send sound to a chosen device, so the tone would play from your speakers. Update Chrome or Edge. Nothing was sent."); return null; }
      if (outGone) { msg("The USB sound card chosen in Sound out to is not plugged in. Nothing was sent."); return null; }
      o.sinkId = T.out;
    }
    try { c = new AC(o); } catch (e) { if (T.out) { msg("Could not use the chosen output device. Choose it again in Sound out to. Nothing was sent."); return null; } return new AC(); }
    if (T.out && c.sinkId !== T.out) { try { c.close(); } catch (e) { } msg("The browser did not switch to the chosen output device. Choose it again in Sound out to. Nothing was sent."); return null; }
    c.onerror = function () { if (ctx === c) endTx("The sound card stopped working while sending, so transmit was stopped. Check the USB cable."); };
    return c;
  }
  function begin(evs, len, label) {
    noShift = false;
    if (!connected) { msg("Connect the radio first."); return; }
    if (!armed) { msg("Tick the box to confirm you are ready to transmit."); return; }
    if (len > MAXSEC) { msg("That message is too long (limit " + MAXSEC + " seconds)."); return; }
    if (!bandOK()) return;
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
    meterReset(); wr(P.cmd.pttOn); startPoll();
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
    if (!bandOK()) return;
    ctx = makeCtx(); if (!ctx) return;
    prepare(function () {
    if (!ctx) return; if (ctx.state === "suspended") ctx.resume();
    var g = ctx.createGain(); g.gain.value = 0; g.connect(ctx.destination); nodes.push(g);
    var osc = ctx.createOscillator(); osc.type = "sine"; osc.frequency.value = T.hz; osc.connect(g); osc.start(); nodes.push(osc);
    var set = function (p) { g.gain.setTargetAtTime(Math.pow(p / 100, 2) * 0.9, ctx.currentTime, 0.015); };
    $("tx_go").disabled = $("tx_tune").disabled = $("tx_auto").disabled = true;
    meterReset(); txOn = true; status("TRANSMITTING"); msg("Finding the send level..."); wr(P.cmd.pttOn); startPoll();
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
  $("tx_stop_b").onclick = function () { abortTx(); wr(P.cmd.pttOff); msg("Stopped."); };
  document.addEventListener("visibilitychange", function () { if (document.hidden && txOn) abortTx(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && txOn) abortTx(); });

  /* ---------- sending data-mode audio for the Data tab ----------
     gen(sampleRate) returns the audio (Float32Array, peak 1). o: {vol 0-100, vox, prog(frac), done(note)} */
  function dataSend(gen, label, o) {
    o = o || {};
    if (txOn || prepActive) { msg("Wait until sending has finished."); return false; }
    var vox = !connected && !!o.vox;
    if (!connected && !vox) { msg("Connect the radio first, or tick Use VOX."); return false; }
    if (connected && !bandOK()) return false;
    ctx = makeCtx(); if (!ctx) return false;
    noShift = true; dataHook = o.done || null;
    var go = function () {
      if (!ctx) return; if (ctx.state === "suspended") ctx.resume();
      var sr = ctx.sampleRate, data = gen(sr);
      if (!data || !data.length) { endTx("Nothing to send."); return; }
      if (data.length / sr > 900) { endTx("That message is too long (limit 15 minutes). Nothing was sent."); return; }
      var buf = ctx.createBuffer(1, data.length, sr); buf.copyToChannel(data, 0);
      var g = ctx.createGain(); g.gain.value = Math.pow((o.vol == null ? T.vol : o.vol) / 100, 2) * 0.9; g.connect(ctx.destination); nodes.push(g);
      var src = ctx.createBufferSource(); src.buffer = buf; src.connect(g); nodes.push(src);
      var lead = (connected ? T.lead : 50) / 1000;
      lockUI(true); txOn = true; status("TRANSMITTING"); msg(label);
      if (connected) { meterReset(); wr(P.cmd.pttOn); startPoll(); }
      src.start(ctx.currentTime + lead + 0.05);
      tLen = lead + 0.05 + data.length / sr + 0.15; tStart = performance.now();
      progTimer = setInterval(function () { var f = Math.min(1, (performance.now() - tStart) / 1000 / tLen); $("tx_pr").style.width = f * 100 + "%"; if (o.prog) o.prog(f); }, 100);
      endTimer = setTimeout(function () { endTx("Done."); }, tLen * 1000 + 100);
    };
    if (connected) prepare(go); else go();
    return true;
  }

  showRadio();
  window.TX = { leave: function () { if (txOn) abortTx(); rxStop(); },
    connect: function () { return connect(true); }, disconnect: disconnect, dataSend: dataSend, stop: function () { abortTx(); wr(P.cmd.pttOff); },
    state: function () { return { connected: connected, port: !!port, txOn: txOn, busy: txOn || prepActive, freqHz: freqHz, freq: freqTxt, mode: modeNow ? (P.modes[modeNow] || modeNow) : "", radio: P.name, inDev: T.inDev || "", out: T.out || "" }; }, events: events, dbg: function () { return { connected: connected, txOn: txOn, freq: freqTxt }; }, _test: { setPort: function (w) { writer = w; connected = true; armed = true; } } };
})();
