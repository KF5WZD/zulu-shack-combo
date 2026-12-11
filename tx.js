/* Zulu Shack: Send Morse (audio tone + CAT push-to-talk).
   Desktop Chrome / Edge only (Web Serial + audio output choice).
   Yaesu FT-450D: "TX1;" puts the radio in transmit by CAT, "TX0;" returns to receive. "FA;" reads the frequency. */
(function () {
  "use strict";
  var Z = window.ZS, CW = window.CW; if (!Z) return;
  var D = Z.D, $ = Z.$, save = Z.save, esc = Z.esc;
  var card = $("tx_card"); if (!card) return;
  var SUPPORTED = !!(navigator.serial && window.AudioContext);
  var T = D.tx = D.tx || {}; var def = { baud: 4800, stop: 2, wpm: 18, hz: 700, vol: 30, lead: 200, out: "" };
  Object.keys(def).forEach(function (k) { if (T[k] == null) T[k] = def[k]; });
  var MAXSEC = 180;

  var port = null, writer = null, reader = null, rbuf = "", freqTxt = "", connected = false;
  var ctx = null, nodes = [], txOn = false, endTimer = 0, progTimer = 0, tStart = 0, tLen = 0, armed = false;

  var S = 'style="font-size:calc(13px*var(--ts,1))"';
  function opts(list, cur) { return list.map(function (o) { var v = o[0], l = o[1]; return '<option value="' + v + '"' + (String(v) === String(cur) ? " selected" : "") + ">" + l + "</option>"; }).join(""); }

  if (!SUPPORTED) {
    card.innerHTML = '<div class="row"><span class="lbl">Send Morse</span></div><div class="dim" style="margin-top:8px;line-height:1.5">Sending needs a computer with Chrome or Edge. It does not work on phones or in Safari.</div>';
    window.TX = { leave: function () {} }; return;
  }

  card.innerHTML =
    '<div class="row"><span class="lbl">Send Morse</span><span class="dim" id="tx_st" ' + S + '>Not connected</span></div>' +
    '<div class="dim" ' + S + ' style="margin-top:6px;line-height:1.5">Plays Morse as a tone into your radio and keys the transmitter through the serial cable. Put the radio in a data or USB mode. Try it first into a dummy load. Send only where your licence allows.</div>' +
    '<div class="row" style="margin-top:10px;gap:8px;justify-content:flex-start;flex-wrap:wrap;align-items:center"><button id="tx_con" class="on" style="padding:10px 16px">Connect radio</button><span id="tx_fq" style="font-weight:700"></span></div>' +
    '<details id="tx_adv" style="margin-top:10px"><summary style="cursor:pointer;font-weight:600;font-size:calc(13px*var(--ts,1))">Radio and audio settings</summary>' +
    '<div class="row" style="margin-top:8px;gap:8px;justify-content:flex-start;flex-wrap:wrap;align-items:center"><label class="dim" ' + S + ' for="tx_baud">Serial speed</label><select id="tx_baud">' + opts([[4800, "4800"], [9600, "9600"], [19200, "19200"], [38400, "38400"]], T.baud) + '</select>' +
    '<label class="dim" ' + S + ' for="tx_stop">Stop bits</label><select id="tx_stop">' + opts([[2, "2"], [1, "1"]], T.stop) + '</select></div>' +
    '<div class="dim" ' + S + ' style="margin:4px 0">Must match the radio\'s CAT RATE (menu 009). Try 2 stop bits first.</div>' +
    '<div class="row" style="margin-top:8px;gap:8px;justify-content:flex-start;flex-wrap:wrap;align-items:center"><label class="dim" ' + S + ' for="tx_out">Sound out to</label><select id="tx_out" style="flex:1;min-width:0"><option value="">Default speaker</option></select><button id="tx_names">Show names</button></div>' +
    '<div class="dim" ' + S + ' style="margin:4px 0">Pick the USB audio device that feeds the radio\'s DATA jack. "Show names" asks the browser for permission so the devices are listed by name.</div>' +
    '<div class="row" style="margin-top:8px;gap:8px;justify-content:flex-start;flex-wrap:wrap;align-items:center"><label class="dim" ' + S + ' for="tx_lead">Delay before tone</label><select id="tx_lead">' + opts([[100, "0.1 s"], [200, "0.2 s"], [400, "0.4 s"], [800, "0.8 s"]], T.lead) + '</select></div></details>' +
    '<div class="row" style="margin-top:10px;gap:8px;justify-content:flex-start;flex-wrap:wrap;align-items:center"><span class="dim" ' + S + '>Speed</span><input id="tx_wpm" type="range" min="4" max="60" step="1" style="flex:1;min-width:120px"><span id="tx_wv" class="dim" ' + S + ' style="min-width:64px"></span></div>' +
    '<div class="row" style="margin-top:6px;gap:8px;justify-content:flex-start;flex-wrap:wrap;align-items:center"><span class="dim" ' + S + '>Tone</span><input id="tx_hz" type="number" inputmode="numeric" min="300" max="1200" step="10" style="width:78px"><span class="dim" ' + S + '>Hz</span><span class="dim" ' + S + ' style="margin-left:8px">Level</span><input id="tx_vol" type="range" min="5" max="100" step="1" style="flex:1;min-width:100px"><span id="tx_vv" class="dim" ' + S + ' style="min-width:40px"></span></div>' +
    '<div class="dim" ' + S + ' style="margin:4px 0">Set the level so the radio\'s ALC stays low. Too much level makes a poor signal.</div>' +
    '<textarea id="tx_txt" rows="3" placeholder="Type what to send" autocomplete="off" autocorrect="off" autocapitalize="characters" spellcheck="false" style="width:100%;margin-top:6px;box-sizing:border-box;background:var(--bg);color:var(--tx);border:1px solid var(--line);border-radius:10px;padding:10px;font:inherit;font-family:ui-monospace,Menlo,Consolas,monospace;text-transform:uppercase"></textarea>' +
    '<div class="row" style="margin-top:6px;gap:8px;justify-content:flex-start;flex-wrap:wrap"><button id="tx_m1">CQ</button><button id="tx_m2">My call</button><button id="tx_m3">73</button><button id="tx_m4">AR</button><button id="tx_m5">SK</button><button id="tx_clr">Clear</button></div>' +
    '<label style="display:flex;gap:8px;align-items:flex-start;margin-top:12px;line-height:1.4"><input id="tx_ok" type="checkbox" style="width:24px;height:24px;flex:none"><span ' + S + '>I am licensed, I am on a frequency I may use (or a dummy load), and I am ready to transmit.</span></label>' +
    '<div class="row" style="margin-top:10px;gap:8px;justify-content:flex-start;flex-wrap:wrap"><button id="tx_go" class="on" style="padding:12px 22px;font-weight:700">Send</button><button id="tx_tune" title="Sends a steady tone for 3 seconds to set the level">Tune 3 s</button>' +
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
  function onCat(m) {
    var f = m.match(/FA(\d{7,9});/);
    if (f) { var hz = parseInt(f[1], 10); freqTxt = (hz / 1e6).toFixed(6).replace(/(\d)(\d{3})$/, "$1.$2"); $("tx_fq").textContent = freqTxt + " MHz"; if (connected !== true) { connected = true; status("Connected"); msg("The radio answered. Ready."); } }
  }
  function lost() { if (connected || port) { connected = false; port = null; writer = null; reader = null; $("tx_fq").textContent = ""; status("Connection lost"); abortTx(); } }
  function connect() {
    msg(""); status("Connecting...");
    return navigator.serial.requestPort().then(function (p) {
      T.baud = +$("tx_baud").value; T.stop = +$("tx_stop").value; save();
      return p.open({ baudRate: T.baud, dataBits: 8, stopBits: T.stop, parity: "none", flowControl: "none" }).then(function () {
        port = p; writer = p.writable.getWriter(); reader = p.readable.getReader(); rbuf = ""; readLoop();
        return wr("TX0;FA;");
      }).then(function () {
        setTimeout(function () { if (port && !freqTxt) { status("Connected, no answer"); msg("The radio did not answer. Check the serial speed and stop bits in Radio and audio settings, and the radio's CAT RATE."); $("tx_adv").open = true; } }, 1500);
        $("tx_con").textContent = "Disconnect";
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
    }).catch(function () { });
  }
  $("tx_names").onclick = function () {
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (s) { s.getTracks().forEach(function (t) { t.stop(); }); listOut(); msg("Devices listed."); }).catch(function () { msg("Permission was refused, so only generic names are shown."); listOut(); });
  };
  listOut();
  $("tx_out").onchange = function () { T.out = this.value; save(); };
  $("tx_baud").onchange = $("tx_stop").onchange = function () { T.baud = +$("tx_baud").value; T.stop = +$("tx_stop").value; save(); };
  $("tx_lead").onchange = function () { T.lead = +this.value; save(); };
  $("tx_wpm").oninput = function () { T.wpm = +this.value; refreshLabels(); save(); };
  $("tx_hz").onchange = function () { var v = Math.max(300, Math.min(1200, +this.value || 700)); T.hz = v; this.value = v; save(); };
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
  function pttOff() { txOn = false; return wr("TX0;"); }
  function endTx(note) {
    clearTimeout(endTimer); clearInterval(progTimer); releaseAudio();
    if (txOn) { pttOff(); setTimeout(function () { wr("TX0;"); }, 150); }
    $("tx_pr").style.width = "0"; $("tx_go").disabled = $("tx_tune").disabled = false; status(connected ? "Connected" : "Not connected"); if (note) msg(note);
  }
  function abortTx() { if (txOn || ctx) endTx("Stopped."); }
  function begin(evs, len, label) {
    if (!connected) { msg("Connect the radio first."); return; }
    if (!armed) { msg("Tick the box to confirm you are ready to transmit."); return; }
    if (len > MAXSEC) { msg("That message is too long (limit " + MAXSEC + " seconds)."); return; }
    var AC = window.AudioContext, o = {}; if (T.out) o.sinkId = T.out;
    try { ctx = new AC(o); } catch (e) { ctx = new AC(); }
    var lead = T.lead / 1000, vol = Math.pow(T.vol / 100, 2) * 0.9;
    var g = ctx.createGain(); g.gain.value = 0; g.connect(ctx.destination); nodes.push(g);
    var osc = ctx.createOscillator(); osc.type = "sine"; osc.frequency.value = T.hz; osc.connect(g); nodes.push(osc);
    var t0 = ctx.currentTime + lead + 0.05, r = 0.005;
    evs.forEach(function (e) { g.gain.setTargetAtTime(vol, t0 + e[0], r / 3); g.gain.setTargetAtTime(0, t0 + e[1], r / 3); });
    osc.start();
    $("tx_go").disabled = $("tx_tune").disabled = true;
    txOn = true; status("TRANSMITTING"); msg(label);
    wr("TX1;");
    tLen = lead + 0.05 + len + 0.3; tStart = performance.now();
    progTimer = setInterval(function () { $("tx_pr").style.width = Math.min(100, (performance.now() - tStart) / 10 / tLen) + "%"; }, 100);
    endTimer = setTimeout(function () { endTx("Done."); }, tLen * 1000 + 100);
  }
  $("tx_go").onclick = function () {
    var text = $("tx_txt").value.trim(); if (!text) { msg("Type something to send."); return; }
    var e = events(text, T.wpm); if (!e.ev.length) { msg("Nothing there can be sent as Morse."); return; }
    begin(e.ev, e.len, "Sending at " + T.wpm + " WPM" + (freqTxt ? " on " + freqTxt + " MHz" : "") + (e.bad ? ". Skipped: " + e.bad : ""));
  };
  $("tx_tune").onclick = function () { begin([[0, 3]], 3, "Tuning tone for 3 seconds"); };
  $("tx_stop_b").onclick = function () { abortTx(); wr("TX0;"); msg("Stopped."); };
  document.addEventListener("visibilitychange", function () { if (document.hidden && txOn) abortTx(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && txOn) abortTx(); });

  window.TX = { leave: function () { if (txOn) abortTx(); }, events: events, dbg: function () { return { connected: connected, txOn: txOn, freq: freqTxt }; }, _test: { setPort: function (w) { writer = w; connected = true; armed = true; } } };
})();
