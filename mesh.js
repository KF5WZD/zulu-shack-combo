/* Zulu Shack: Mesh tab. Talks to a mesh radio over USB (Web Serial) or Bluetooth (Web Bluetooth).
   Works with any Meshtastic radio, and with MeshCore radios running Companion firmware.
   Chat on channels and direct messages, a list and map of mesh nodes, spot yourself over the mesh,
   and log a mesh station in the logbook. Radio protocols are written here with no libraries. */
(function () {
  "use strict";
  var Z = window.ZS; if (!Z) return;
  var D = Z.D, $ = Z.$, esc = Z.esc;
  var cC = $("mh_card"), cN = $("mh_nodes"), cS = $("mh_spot"); if (!cC || !cN || !cS) return;
  var HAS_SER = !!navigator.serial, HAS_BLE = !!navigator.bluetooth;
  var S13 = "font-size:calc(13px*var(--ts,1))", S12 = "font-size:calc(12px*var(--ts,1))";
  var TE = new TextEncoder(), TDc = new TextDecoder();
  var PNAME = { mt: "Meshtastic", mc: "MeshCore" };

  /* ---------------- saved state ---------------- */
  var K = "hc_mesh", M;
  function load() { try { M = JSON.parse(localStorage.getItem(K) || "null"); } catch (e) { M = null; }
    if (!M || typeof M !== "object") M = {};
    M.nodes = M.nodes || {}; M.msgs = Array.isArray(M.msgs) ? M.msgs : []; M.chans = Array.isArray(M.chans) ? M.chans : [];
    M.me = M.me || {}; M.proto = M.proto || "auto"; M.to = M.to || "ch:0"; M.spot = M.spot || {}; M.unread = M.unread || 0; }
  load();
  var svT = 0;
  function persist() { if (svT) return; svT = setTimeout(flush, 400); }
  function flush() { clearTimeout(svT); svT = 0;
    if (M.msgs.length > 300) M.msgs = M.msgs.slice(-300);
    var ks = Object.keys(M.nodes); if (ks.length > 400) { ks.sort(function (a, b) { return (M.nodes[a].last || 0) - (M.nodes[b].last || 0); }); ks.slice(0, ks.length - 400).forEach(function (k) { delete M.nodes[k]; }); }
    try { localStorage.setItem(K, JSON.stringify(M)); } catch (e) {} }
  window.addEventListener("pagehide", function () { if (svT) flush(); });
  document.addEventListener("visibilitychange", function () { if (document.hidden && svT) flush(); });

  /* ---------------- small helpers ---------------- */
  function now() { return Math.floor(Date.now() / 1000); }
  function hex(b) { var s = ""; for (var i = 0; i < b.length; i++) s += (b[i] < 16 ? "0" : "") + b[i].toString(16); return s; }
  function unhex(s) { var a = []; for (var i = 0; i + 1 < s.length; i += 2) a.push(parseInt(s.substr(i, 2), 16)); return a; }
  function u32(b, o) { return (b[o] | b[o + 1] << 8 | b[o + 2] << 16 | b[o + 3] << 24) >>> 0; }
  function i32(b, o) { return b[o] | b[o + 1] << 8 | b[o + 2] << 16 | b[o + 3] << 24; }
  function le32(n) { n = n >>> 0; return [n & 255, n >>> 8 & 255, n >>> 16 & 255, n >>> 24 & 255]; }
  function cstr(b, o, n) { var e = o; while (e < o + n && e < b.length && b[e]) e++; return TDc.decode(b.subarray(o, e)).trim(); }
  var dv = new DataView(new ArrayBuffer(4));
  function f32(u) { dv.setUint32(0, u >>> 0, true); return dv.getFloat32(0, true); }
  function ago(t) { if (!t) return "never"; var s = now() - t; if (s < 0) s = 0;
    return s < 60 ? "just now" : s < 3600 ? Math.floor(s / 60) + " min ago" : s < 86400 ? Math.floor(s / 3600) + " h ago" : Math.floor(s / 86400) + " d ago"; }
  function myPos() { var la = parseFloat(D.lat), lo = parseFloat(D.lon);
    if (!isNaN(la) && !isNaN(lo)) return [la, lo];
    if (M.me.lat != null && M.me.lon != null) return [M.me.lat, M.me.lon]; return null; }
  function distBrg(a, b) { var R = Math.PI / 180, dl = (b[1] - a[1]) * R, p1 = a[0] * R, p2 = b[0] * R,
      h = Math.sin((b[0] - a[0]) * R / 2), h2 = Math.sin(dl / 2), c = 2 * Math.asin(Math.min(1, Math.sqrt(h * h + Math.cos(p1) * Math.cos(p2) * h2 * h2))),
      km = 6371 * c, y = Math.sin(dl) * Math.cos(p2), x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
    return { km: km, brg: (Math.atan2(y, x) / R + 360) % 360 }; }
  function fmtDist(km) { var mi = D.u === "F", v = mi ? km * 0.621371 : km, u = mi ? " mi" : " km";
    return (v < 10 ? v.toFixed(1) : Math.round(v)) + u; }
  var CALLRE = /\b(?:[A-Z]{1,2}|[0-9][A-Z]|[A-Z][0-9])[0-9][A-Z]{1,4}\b/;
  function callIn(s) { var m = String(s || "").toUpperCase().match(CALLRE); return m ? m[0] : ""; }
  function curP() { return LINK && LINK.drv ? LINK.drv.p : (M.me.p || ""); }
  function nodeName(k) { var n = M.nodes[k]; return n ? (n.name || n.short || k) : k; }

  /* ---------------- protobuf (just what Meshtastic needs) ---------------- */
  function vint(a, n) { n = n >>> 0; while (n > 127) { a.push((n & 127) | 128); n >>>= 7; } a.push(n); }
  function pk(a, f, w) { vint(a, f * 8 + w); }
  function pU(a, f, v) { pk(a, f, 0); vint(a, v); }
  function pX(a, f, v) { pk(a, f, 5); Array.prototype.push.apply(a, le32(v)); }
  function pB(a, f, b) { pk(a, f, 2); vint(a, b.length); for (var i = 0; i < b.length; i++) a.push(b[i]); }
  function pdec(b) { var o = {}, i = 0, n = b.length;
    function rv() { var r = 0, s = 0, lo = 0, c; do { c = b[i++]; if (s < 32) lo |= (c & 127) << s; r += (c & 127) * Math.pow(2, s); s += 7; } while ((c & 128) && i < n); return r < 4294967296 ? r : (lo | 0); }
    try { while (i < n) { var k = rv(), f = Math.floor(k / 8), w = k & 7, v;
      if (w === 0) v = rv(); else if (w === 5) { v = u32(b, i); i += 4; } else if (w === 1) { v = 0; i += 8; }
      else if (w === 2) { var L = rv(); v = b.subarray(i, i + L); i += L; } else break;
      if (!f || i > n) break; (o[f] = o[f] || []).push(v); } } catch (e) {}
    return o; }
  function g(o, f) { return o[f] ? o[f][o[f].length - 1] : undefined; }
  function gm(o, f) { var v = g(o, f); return v && v.subarray ? pdec(v) : {}; }
  function gs(o, f) { var v = g(o, f); return v && v.subarray ? TDc.decode(v) : ""; }

  /* ---------------- Meshtastic driver ---------------- */
  var BCAST = 0xffffffff;
  function rndId() { var v; do { v = (Math.random() * 4294967295) >>> 0; } while (!v || le32(v).indexOf(0x3c) >= 0); return v; }
  function mtKey(n) { return "!" + ("0000000" + (n >>> 0).toString(16)).slice(-8); }
  function MT(io) {
    var me = { p: "mt", cfgId: rndId(), ready: false, max: 200 }, hb = 0;
    me.hello = function () { var a = []; pU(a, 3, me.cfgId); io.send(a); };
    me.start = function (said) { if (!said) me.hello(); hb = setInterval(function () { io.send([0x3a, 0]); }, 60000); };
    me.stop = function () { clearInterval(hb); };
    function node(num) { var k = mtKey(num), n = M.nodes[k]; if (!n) n = M.nodes[k] = { p: "mt", num: num >>> 0 }; return n; }
    function user(n, u) { var ln = gs(u, 2), sn = gs(u, 3); if (ln) n.name = ln; if (sn) n.short = sn; if (g(u, 6)) n.lic = 1; }
    function pos(n, p) { var la = g(p, 1), lo = g(p, 2); if (la != null && lo != null && (la | 0) !== 0 && (lo | 0) !== 0) { n.lat = (la | 0) / 1e7; n.lon = (lo | 0) / 1e7; } }
    me.onFrame = function (b) {
      var fr = pdec(b), v;
      if ((v = g(fr, 3)) && v.subarray) { var mi = pdec(v), num = g(mi, 1); if (num) { M.me.key = mtKey(num); M.me.num = num >>> 0; M.me.p = "mt"; } }
      if ((v = g(fr, 4)) && v.subarray) { var ni = pdec(v), nn = g(ni, 1);
        if (nn) { var n = node(nn); user(n, gm(ni, 2)); pos(n, gm(ni, 3)); var sn = g(ni, 4); if (sn != null) n.snr = Math.round(f32(sn) * 10) / 10;
          var lh = g(ni, 5); if (lh) n.last = lh; var dm = gm(ni, 6); if (g(dm, 1) != null) n.batt = g(dm, 1); var ha = g(ni, 9); if (ha != null) n.hops = ha;
          if (M.me.num === (nn >>> 0)) { M.me.name = n.name; M.me.short = n.short; if (n.lat != null) { M.me.lat = n.lat; M.me.lon = n.lon; } if (n.batt != null) M.me.batt = n.batt; } } }
      if ((v = g(fr, 10)) && v.subarray) { var ch = pdec(v), idx = g(ch, 1) || 0, role = g(ch, 3) || 0, st = gm(ch, 2), nm = gs(st, 3);
        M.chans = M.chans.filter(function (c) { return c.i !== idx; });
        if (role) M.chans.push({ i: idx, name: nm || (idx === 0 ? "Primary" : "Channel " + idx) });
        M.chans.sort(function (a, b) { return a.i - b.i; }); }
      if (g(fr, 7) != null && g(fr, 7) === me.cfgId) { me.ready = true; status("Connected", true); }
      if ((v = g(fr, 2)) && v.subarray) packet(pdec(v));
      redraw();
    };
    function packet(p) {
      var from = g(p, 1) >>> 0, to = g(p, 2), ch = g(p, 3) || 0, d = gm(p, 4), port = g(d, 1) || 0, pl = g(d, 2);
      if (!from) return; var n = node(from), mine = from === M.me.num;
      if (!mine) { n.last = g(p, 7) || now(); var sn = g(p, 8); if (sn != null && sn !== 0) n.snr = Math.round(f32(sn) * 10) / 10;
        var rs = g(p, 12); if (rs) n.rssi = rs; var hs = g(p, 15), hl = g(p, 9); if (hs) n.hops = Math.max(0, hs - (hl || 0)); }
      if (port === 1 && pl && pl.subarray) {
        var dm = to != null && (to >>> 0) !== BCAST;
        if (dm && (to >>> 0) !== M.me.num) return;
        addMsg({ from: mtKey(from), to: dm ? "dm:" + mtKey(from) : "ch:" + ch, text: TDc.decode(pl), snr: n.snr, hops: n.hops, t: g(p, 7) || now() });
      } else if (port === 3 && pl && pl.subarray) pos(n, pdec(pl));
      else if (port === 4 && pl && pl.subarray) user(n, pdec(pl));
      else if (port === 67 && pl && pl.subarray) { var tm = pdec(pl), dmm = gm(tm, 2); if (g(dmm, 1) != null) { n.batt = g(dmm, 1); if (mine) M.me.batt = n.batt; } }
      else if (port === 5 && pl && pl.subarray) { var rid = g(d, 6), rt = pdec(pl), er = g(rt, 3) || 0;
        if (rid) M.msgs.forEach(function (m) { if (m.me && m.pid === rid >>> 0) { if (er) m.st = "fail"; else if (from === M.me.num) { if (m.st !== "ok") m.st = "heard"; } else m.st = "ok"; } }); }
      if (mine && n.lat != null) { M.me.lat = n.lat; M.me.lon = n.lon; }
      persist();
    }
    me.send = function (text, to) {
      var id = rndId(), d = [], p = [], dmk = to.indexOf("dm:") === 0 ? to.slice(3) : null, tn = dmk && M.nodes[dmk] ? M.nodes[dmk].num : BCAST;
      pU(d, 1, 1); pB(d, 2, TE.encode(text));
      pX(p, 2, tn); if (!dmk) pU(p, 3, +to.slice(3) || 0); pB(p, 4, d); pX(p, 6, id); pU(p, 10, 1);
      var a = []; pB(a, 1, p); io.send(a); return { pid: id };
    };
    return me;
  }

  /* ---------------- MeshCore driver (Companion firmware) ---------------- */
  var MCT = { 1: "Chat", 2: "Repeater", 3: "Room", 4: "Sensor" };
  function MC(io) {
    var me = { p: "mc", ready: false, max: 130, maxCh: 8 }, q = [], cur = null, tm = 0, bt = 0, ctT = 0, syncing = false;
    function cmd(bytes, expect, cb) { q.push({ b: bytes, e: expect, cb: cb }); pump(); }
    function pump() { if (cur || !q.length) return; cur = q.shift(); io.send(cur.b);
      tm = setTimeout(function () { var c = cur; cur = null; if (c && c.cb) c.cb(null); pump(); }, 6000); }
    function done(f) { if (!cur) return; var c = cur; cur = null; clearTimeout(tm); if (c.cb) c.cb(f); pump(); }
    me.hello = function () { io.send([1, 0, 0, 0, 0, 0, 0, 0].concat(Array.from(TE.encode("ZuluShack")))); };
    me.start = function () {
      cmd([22, 3], [13], function (f) { if (f && f[1] >= 3 && f.length > 3) { me.maxCh = Math.min(f[3] || 8, 16); var md = f.length >= 60 ? cstr(f, 20, 40) : ""; if (md) M.me.model = md; }
        cmd([6].concat(le32(now())), [0, 1]);
        contacts();
        M.chans = M.chans.filter(function () { return false; });
        for (var i = 0; i < me.maxCh; i++) cmd([31, i], [18, 1]);
        cmd([20], [12], function () { me.ready = true; status("Connected", true); sync(); }); });
      bt = setInterval(function () { cmd([20], [12]); }, 120000);
    };
    me.stop = function () { clearInterval(bt); clearTimeout(tm); q = []; cur = null; };
    function contacts() { cmd([4], [4]); }
    function sync() { if (syncing) return; syncing = true;
      (function next() { cmd([10], [7, 8, 16, 17, 10, 27], function (f) { if (f && f[0] !== 10) next(); else syncing = false; }); })(); }
    function contact(f) { if (f.length < 148) return; var pub = f.subarray(1, 33), k = hex(pub.subarray(0, 6)), n = M.nodes[k] || (M.nodes[k] = { p: "mc" });
      n.pre = k; n.type = f[33]; n.kind = MCT[f[33]] || ""; var pl = f[35]; n.hops = pl === 255 ? null : (pl & 63);
      n.name = cstr(f, 100, 32) || n.name; var la = i32(f, 136), lo = i32(f, 140); if (la || lo) { n.lat = la / 1e6; n.lon = lo / 1e6; }
      var ts = u32(f, 132); if (ts && ts < now() + 86400) n.last = Math.max(n.last || 0, ts); }
    function byPre(b) { return hex(b); }
    me.onFrame = function (f) {
      var c = f[0];
      if (c === 5 && f.length >= 58) { M.me.p = "mc"; M.me.key = hex(f.subarray(4, 10)); var la = i32(f, 36), lo = i32(f, 40); if (la || lo) { M.me.lat = la / 1e6; M.me.lon = lo / 1e6; }
        M.me.freq = u32(f, 48) / 1000; M.me.name = TDc.decode(f.subarray(58)).replace(/\0+$/, "").trim(); M.me.short = ""; }
      else if (c === 3 || c === 0x8a) contact(f);
      else if (c === 18 && f.length >= 34) { var ix = f[1], nm = cstr(f, 2, 32); M.chans = M.chans.filter(function (x) { return x.i !== ix; });
        if (nm) M.chans.push({ i: ix, name: nm }); M.chans.sort(function (a, b) { return a.i - b.i; }); }
      else if (c === 12 && f.length >= 3) { M.me.mv = f[1] | f[2] << 8; }
      else if (c === 7 || c === 16) { var o = c === 16 ? 4 : 1, snr = c === 16 ? ((f[1] << 24 >> 24) / 4) : null, pre = byPre(f.subarray(o, o + 6)), tt = f[o + 7], ts2 = u32(f, o + 8), tx = o + 12 + (tt === 2 ? 4 : 0);
        var n = M.nodes[pre] || (M.nodes[pre] = { p: "mc", pre: pre }); n.last = now(); if (snr != null) n.snr = snr;
        addMsg({ from: pre, to: "dm:" + pre, text: TDc.decode(f.subarray(tx)), snr: snr, t: ts2 || now() }); }
      else if (c === 8 || c === 17) { var o2 = c === 17 ? 4 : 1, snr2 = c === 17 ? ((f[1] << 24 >> 24) / 4) : null, ci = f[o2], ts3 = u32(f, o2 + 3), txt = TDc.decode(f.subarray(o2 + 7)), who = "", mm = txt.match(/^([^:\n]{1,32}):\s?([\s\S]*)$/);
        if (mm) { who = mm[1]; txt = mm[2]; }
        var fk = ""; Object.keys(M.nodes).some(function (k) { if (M.nodes[k].p === "mc" && M.nodes[k].name === who) { fk = k; return true; } });
        if (fk) { M.nodes[fk].last = now(); if (snr2 != null) M.nodes[fk].snr = snr2; }
        addMsg({ from: fk || "", fromName: who, to: "ch:" + ci, text: txt, snr: snr2, t: ts3 || now() }); }
      else if (c === 0x83) sync();
      else if (c === 0x80) { clearTimeout(ctT); ctT = setTimeout(contacts, 1500); }
      else if (c === 0x82 && f.length >= 5) { var ak = hex(f.subarray(1, 5)); M.msgs.forEach(function (m) { if (m.me && m.ack === ak) m.st = "ok"; }); }
      if (cur && (cur.e.indexOf(c) >= 0 || c === 1)) done(f);
      persist(); redraw();
    };
    me.send = function (text, to) {
      var r = { st: "sent" }, t = le32(now()), b = Array.from(TE.encode(text));
      if (to.indexOf("dm:") === 0) { var n = M.nodes[to.slice(3)]; if (!n || !n.pre) return null;
        cmd([2, 0, 0].concat(t, unhex(n.pre), b), [6, 1], function (f) { if (f && f[0] === 6) { r.ack = hex(f.subarray(2, 6)); r.st = "sent"; } else r.st = "fail"; update(r); }); }
      else cmd([3, 0, +to.slice(3) || 0].concat(t, b), [6, 0, 1], function (f) { r.st = f && f[0] !== 1 ? "sent" : "fail"; update(r); });
      r.st = "wait"; return r;
    };
    function update(r) { M.msgs.forEach(function (m) { if (m._r === r.id) { m.st = r.st; if (r.ack) m.ack = r.ack; } }); persist(); redraw(); }
    return me;
  }

  /* ---------------- transports ---------------- */
  var LINK = null; // {drv, kind:"usb"|"ble", close()}
  var MT_SVC = "6ba1b218-15a8-461f-9fa8-5dcae273eafd", MT_TO = "f75c76d2-129e-4dad-a1dd-7866124401e7", MT_FROM = "2c55e69e-4993-11ed-b878-0242ac120002", MT_NUM = "ed9da18c-a800-4f66-a670-aa7547e34453";
  var NUS = "6e400001-b5a3-f393-e0a9-e50e24dcca9e", NUS_RX = "6e400002-b5a3-f393-e0a9-e50e24dcca9e", NUS_TX = "6e400003-b5a3-f393-e0a9-e50e24dcca9e";

  async function connectUSB() {
    var port; try { port = await navigator.serial.requestPort(); } catch (e) { status("No radio picked"); return; }
    try { await port.open({ baudRate: 115200, bufferSize: 4096 }); } catch (e) { status("Could not open that port. Close other apps using the radio (like the Meshtastic web page) and try again."); return; }
    status("Talking to the radio…");
    var writer = port.writable.getWriter(), reader = null, alive = true, chain = Promise.resolve(), want = M.proto, drv = null, wd = 0;
    function raw(a) { chain = chain.then(function () { return alive ? writer.write(new Uint8Array(a)) : null; }).catch(function () {}); }
    var mtIO = { send: function (a) { raw([0x94, 0xc3, a.length >> 8 & 255, a.length & 255].concat(a)); } },
        mcIO = { send: function (a) { raw([0x3c, a.length & 255, a.length >> 8 & 255].concat(a)); } };
    var mt = MT(mtIO), mc = MC(mcIO);
    // stream parsers for both framings
    var ms = 0, mlen = 0, mbuf = null, mi = 0, cs = 0, clen = 0, cbuf = null, ci = 0;
    function pick(d) { if (drv) return; drv = d; clearTimeout(wd); M.proto = M.proto === "auto" ? "auto" : M.proto; M.me = {}; M.chans = [];
      LINK.drv = d; LINK.name = PNAME[d.p]; d.start(d === mt); persist(); redraw(); }
    function feed(b) { for (var i = 0; i < b.length; i++) { var c = b[i];
      if (!drv || drv === mt) { // Meshtastic: 0x94 0xC3 lenHi lenLo payload
        if (ms === 0) { if (c === 0x94) ms = 1; }
        else if (ms === 1) ms = c === 0xc3 ? 2 : (c === 0x94 ? 1 : 0);
        else if (ms === 2) { mlen = c << 8; ms = 3; }
        else if (ms === 3) { mlen |= c; if (mlen > 0 && mlen <= 512) { mbuf = new Uint8Array(mlen); mi = 0; ms = 4; } else ms = 0; }
        else { mbuf[mi++] = c; if (mi >= mlen) { ms = 0; var fr = mbuf;
          if (!drv) { var o = pdec(fr); if (Object.keys(o).length && (want === "auto" || want === "mt")) pick(mt); }
          if (drv === mt) mt.onFrame(fr); } } }
      if (!drv || drv === mc) { // MeshCore: '>' lenLo lenHi payload
        if (cs === 0) { if (c === 0x3e) cs = 1; }
        else if (cs === 1) { clen = c; cs = 2; }
        else if (cs === 2) { clen |= c << 8; if (clen > 0 && clen <= 300) { cbuf = new Uint8Array(clen); ci = 0; cs = 3; } else cs = 0; }
        else { cbuf[ci++] = c; if (ci >= clen) { cs = 0; var f2 = cbuf;
          if (!drv && f2[0] === 5 && f2.length >= 58 && (want === "auto" || want === "mc")) pick(mc);
          if (drv === mc) mc.onFrame(f2); } } } } }
    LINK = { kind: "usb", drv: null, name: "", close: async function () { alive = false; if (drv) drv.stop(); try { if (reader) await reader.cancel(); } catch (e) {} try { writer.releaseLock(); } catch (e) {} try { await port.close(); } catch (e) {} } };
    // say hello in both languages; the radio answers in its own
    if (want !== "mc") { raw(new Array(32).fill(0xc3)); setTimeout(function () { if (!drv) mt.hello(); }, 120); }
    if (want !== "mt") setTimeout(function () { if (!drv) mc.hello(); }, want === "mc" ? 50 : 500);
    wd = setTimeout(function () { if (!drv) { status("No answer from the radio. Check it runs Meshtastic, or MeshCore Companion (USB) firmware, and that no other app has it open."); hangUp(true); } }, 9000);
    redraw();
    (async function () {
      while (alive && port.readable) { try { reader = port.readable.getReader(); for (;;) { var r = await reader.read(); if (r.done) break; if (r.value) feed(r.value); } } catch (e) {} finally { try { reader.releaseLock(); } catch (e) {} } if (!alive) break; break; }
      if (alive) { alive = false; status("Radio disconnected"); LINK = null; redraw(); }
    })();
  }

  async function connectBLE() {
    var dev; try { dev = await navigator.bluetooth.requestDevice({ filters: [{ services: [MT_SVC] }, { services: [NUS] }, { namePrefix: "MeshCore" }, { namePrefix: "Meshtastic" }], optionalServices: [MT_SVC, NUS] }); }
    catch (e) { status(e && e.name === "NotFoundError" ? "No radio picked" : "Bluetooth isn’t available. Turn Bluetooth on and try again."); return; }
    status("Connecting to " + (dev.name || "the radio") + "… (enter the PIN if asked)");
    var gatt, svc, kind; try { gatt = await dev.gatt.connect();
      try { svc = await gatt.getPrimaryService(MT_SVC); kind = "mt"; } catch (e) { svc = await gatt.getPrimaryService(NUS); kind = "mc"; } }
    catch (e) { status("Couldn’t connect. If the radio is paired to a phone app, disconnect it there first."); try { dev.gatt.disconnect(); } catch (x) {} return; }
    var alive = true, chain = Promise.resolve(), drv;
    function bye() { if (!alive) return; alive = false; if (drv) drv.stop(); status("Radio disconnected"); LINK = null; redraw(); }
    dev.addEventListener("gattserverdisconnected", bye);
    LINK = { kind: "ble", drv: null, name: PNAME[kind], close: async function () { alive = false; if (drv) drv.stop(); try { dev.gatt.disconnect(); } catch (e) {} } };
    try {
      if (kind === "mt") {
        var toC = await svc.getCharacteristic(MT_TO), fromC = await svc.getCharacteristic(MT_FROM), numC = await svc.getCharacteristic(MT_NUM), draining = false, again = false;
        var drain = async function () { if (draining) { again = true; return; } draining = true;
          try { for (var i = 0; i < 400 && alive; i++) { var v = await fromC.readValue(); if (!v.byteLength) break; drv.onFrame(new Uint8Array(v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength))); } } catch (e) {}
          draining = false; if (again) { again = false; drain(); } };
        drv = MT({ send: function (a) { chain = chain.then(function () { return alive ? toC.writeValue(new Uint8Array(a)) : null; }).then(drain).catch(function () {}); } });
        try { await numC.startNotifications(); numC.addEventListener("characteristicvaluechanged", function () { drain(); }); } catch (e) {}
        var pollT = setInterval(function () { if (!alive) clearInterval(pollT); else drain(); }, 5000);
      } else {
        var rx = await svc.getCharacteristic(NUS_RX), tx = await svc.getCharacteristic(NUS_TX);
        drv = MC({ send: function (a) { var u = new Uint8Array(a); chain = chain.then(function () { return alive ? (rx.writeValueWithResponse ? rx.writeValueWithResponse(u) : rx.writeValue(u)) : null; }).catch(function () {}); } });
        tx.addEventListener("characteristicvaluechanged", function (e) { var v = e.target.value; drv.onFrame(new Uint8Array(v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength))); });
        await tx.startNotifications();
      }
    } catch (e) { status("Connected, but the radio didn’t respond as expected. Try again."); LINK.close(); LINK = null; return; }
    M.me = {}; M.chans = []; LINK.drv = drv; status("Talking to the radio…");
    if (kind === "mc") drv.hello();
    drv.start(); persist(); redraw();
  }
  async function hangUp(keep) { var L = LINK; LINK = null; if (L) await L.close(); if (keep !== true) status("Not connected"); redraw(); }

  /* ---------------- messages ---------------- */
  var seq = 0;
  function addMsg(m) {
    var dupe = M.msgs.some(function (x) { return !x.me && x.from === m.from && x.text === m.text && Math.abs((x.t || 0) - (m.t || 0)) < 5; });
    if (dupe) return;
    m.p = m.p || (LINK && LINK.drv ? LINK.drv.p : M.me.p);
    if (!m.t || m.t > now() + 300 || m.t < now() - 86400 * 30) m.t = now();
    M.msgs.push(m); if (!(D.tab === "mh" && !document.hidden)) { M.unread = (M.unread || 0) + 1; toast((m.fromName || nodeName(m.from) || "Mesh") + ": " + m.text); }
    persist();
  }
  function send(text) {
    if (!LINK || !LINK.drv || !LINK.drv.ready) { msgLine("Connect your mesh radio first."); return false; }
    text = String(text || "").trim(); if (!text) return false;
    var max = LINK.drv.max, bl = TE.encode(text).length; if (bl > max) { msgLine("That message is too long for the mesh (" + bl + " of " + max + " bytes). Shorten it a little."); return false; }
    var to = M.to; if (to.indexOf("dm:") === 0 && !M.nodes[to.slice(3)]) to = M.to = "ch:0";
    var r = LINK.drv.send(text, to); if (!r) { msgLine("Couldn’t send to that station."); return false; }
    var id = ++seq + "_" + Date.now(); r.id = id;
    M.msgs.push({ me: 1, p: LINK.drv.p, from: M.me.key || "", to: to, text: text, t: now(), st: r.st || "sent", pid: r.pid, _r: id });
    persist(); redraw(); return true;
  }

  /* ---------------- toast and badge ---------------- */
  function toast(s) { var t = $("mh_t"); if (!t) { t = document.createElement("div"); t.id = "mh_t"; t.setAttribute("role", "status");
      t.style.cssText = "position:fixed;left:50%;transform:translateX(-50%);bottom:20px;z-index:40;max-width:min(92vw,520px);background:var(--card);border:1px solid var(--acc);border-radius:12px;padding:10px 14px;box-shadow:0 6px 24px rgba(0,0,0,.4);cursor:pointer;" + S13;
      t.onclick = function () { t.style.display = "none"; Z.showTab("mh"); }; document.body.appendChild(t); }
    t.textContent = "\u{1F4E1} " + (s.length > 120 ? s.slice(0, 117) + "…" : s); t.style.display = "block"; clearTimeout(t._h); t._h = setTimeout(function () { t.style.display = "none"; }, 6000); }
  function badge() { var b = document.querySelector('#tabs button[data-g="msgs"]'); if (!b) return; var s = b.querySelector(".mhb");
    if (!M.unread) { if (s) s.remove(); return; }
    if (!s) { s = document.createElement("span"); s.className = "mhb"; s.style.cssText = "background:#e88a7a;color:#10202f;border-radius:999px;padding:0 6px;font-size:calc(11px*var(--ts,1));font-weight:700;margin-left:2px"; b.appendChild(s); }
    s.textContent = M.unread > 99 ? "99+" : M.unread; }

  /* ---------------- screen ---------------- */
  var btn = 'style="padding:9px 14px"';
  var noApi = !HAS_SER && !HAS_BLE;
  cC.innerHTML =
    '<div class="row"><span class="lbl">Mesh radio</span><span class="dim" id="mh_st" style="' + S13 + '">Not connected</span></div>' +
    '<div class="dim" style="' + S13 + ';margin-top:6px;line-height:1.5">Text with other mesh radios, no internet or cell service needed. Works with any <b>Meshtastic</b> radio, and with <b>MeshCore</b> radios running Companion firmware.</div>' +
    (noApi ? '<div style="margin-top:10px;line-height:1.5;' + S13 + '">This browser can’t reach a radio. Use <b>Chrome or Edge on a computer</b> (USB or Bluetooth), or <b>Chrome on Android</b> (Bluetooth). iPhone and iPad browsers can’t connect to radios; use the Meshtastic or MeshCore app there. Your saved messages and stations still show below.</div>' :
    '<div class="row" style="margin-top:10px;gap:8px;justify-content:flex-start;flex-wrap:wrap;align-items:center">' +
      (HAS_SER ? '<button id="mh_usb" class="on" ' + btn + '>Connect USB</button>' : '') +
      (HAS_BLE ? '<button id="mh_ble" ' + (HAS_SER ? '' : 'class="on" ') + btn + '>Connect Bluetooth</button>' : '') +
      '<button id="mh_off" ' + btn + ' style="padding:9px 14px;display:none">Disconnect</button>' +
      '<label class="dim" style="' + S13 + ';display:flex;flex-direction:row;gap:6px;align-items:center">Radio type <select id="mh_pr" aria-label="Radio type"><option value="auto">Find it for me</option><option value="mt">Meshtastic</option><option value="mc">MeshCore</option></select></label></div>') +
    '<div id="mh_me" class="dim" style="' + S13 + ';margin-top:8px"></div>' +
    '<div class="row" style="margin-top:12px;gap:8px;justify-content:flex-start;flex-wrap:wrap;align-items:center"><label class="dim" style="' + S13 + ';display:flex;flex-direction:row;gap:6px;align-items:center">Send to <select id="mh_to" aria-label="Send to" style="max-width:260px"></select></label><button id="mh_clr" style="padding:6px 11px;' + S12 + '">Clear chat</button></div>' +
    '<div id="mh_list" style="margin-top:8px;height:320px;overflow-y:auto;background:var(--bg);border-radius:8px;padding:8px;display:flex;flex-direction:column;gap:6px" aria-live="polite"></div>' +
    '<div class="row" style="margin-top:8px;gap:8px;align-items:stretch"><input id="mh_in" placeholder="Type a message" autocomplete="off" data-nocaps style="flex:1;min-width:0"><button id="mh_go" class="on" ' + btn + '>Send</button></div>' +
    '<div class="dim" id="mh_msg" style="' + S12 + ';margin-top:4px;min-height:1.2em"></div>';

  cN.innerHTML =
    '<div class="row"><span class="lbl">Mesh stations</span><span class="dim" id="mh_nc" style="' + S13 + '"></span></div>' +
    '<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:8px"><span class="dim" style="' + S12 + '">Map:</span><select id="mh_lb" aria-label="Map style" style="padding:3px 4px;' + S13 + ';min-width:0"><option value="">Simple</option><option value="street">Street</option><option value="sat">Satellite</option></select>' +
      '<label style="display:flex;flex-direction:row;gap:4px;align-items:center;' + S13 + '"><input type="checkbox" id="mh_ll">Borders &amp; names</label></div>' +
    '<div style="position:relative;margin-top:6px;border-radius:8px;overflow:hidden;background:#172233">' +
      '<canvas id="mh_map" width="1000" height="560" aria-label="Map of mesh stations. Scroll or pinch to zoom, drag to move." style="display:block;width:100%;height:auto;aspect-ratio:1000/560;touch-action:none;cursor:grab"></canvas>' +
      '<div style="position:absolute;right:6px;top:6px;display:flex;flex-direction:column;gap:4px"><button id="mh_zi" aria-label="Zoom in" style="padding:2px 9px">+</button><button id="mh_zo" aria-label="Zoom out" style="padding:2px 9px">−</button><button id="mh_zf" aria-label="Fit all" style="padding:2px 6px;' + S12 + '">Fit</button></div>' +
      '<div id="mh_at" style="position:absolute;left:6px;right:60px;bottom:3px;color:#cfd8e6;text-shadow:0 0 3px #000;font-size:calc(10px*var(--ts,1));white-space:nowrap;overflow:hidden;text-overflow:ellipsis"></div></div>' +
    '<div class="row" style="margin-top:8px;gap:8px;justify-content:flex-start;flex-wrap:wrap;align-items:center"><select id="mh_sort" aria-label="Sort stations"><option value="last">Newest first</option><option value="dist">Closest first</option><option value="name">By name</option></select>' +
      '<input id="mh_q" placeholder="Search" autocomplete="off" data-nocaps style="flex:1;min-width:120px"><button id="mh_nclr" style="padding:6px 11px;' + S12 + '">Forget all</button></div>' +
    '<div id="mh_nl" style="margin-top:8px;display:grid;gap:6px;max-height:420px;overflow-y:auto"></div>';

  cS.innerHTML =
    '<div class="row"><span class="lbl">Spot yourself over the mesh</span></div>' +
    '<div class="dim" style="' + S13 + ';margin-top:6px;line-height:1.5">Tell local mesh users where you are on the air. Handy at a park with no cell service. The details fill in from your current activation.</div>' +
    '<div class="grid" style="margin-top:10px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px">' +
      '<label class="dim" style="' + S12 + '">Frequency (MHz)<input id="ms_f" inputmode="decimal" autocomplete="off" style="width:100%"></label>' +
      '<label class="dim" style="' + S12 + '">Mode<select id="ms_m" style="width:100%"></select></label>' +
      '<label class="dim" style="' + S12 + '">Park (optional)<input id="ms_p" autocomplete="off" placeholder="US-1234" style="width:100%"></label>' +
      '<label class="dim" style="' + S12 + '">Note (optional)<input id="ms_n" autocomplete="off" placeholder="QRT 1900Z" style="width:100%"></label></div>' +
    '<div style="margin-top:8px;background:var(--bg);border-radius:8px;padding:8px 10px;' + S13 + '"><span class="dim">Sends:</span> <b id="ms_pv"></b> <span class="dim" id="ms_len"></span></div>' +
    '<div class="row" style="margin-top:8px;gap:8px;justify-content:flex-start;flex-wrap:wrap;align-items:center"><label class="dim" style="' + S13 + ';display:flex;flex-direction:row;gap:6px;align-items:center">Channel <select id="ms_ch"></select></label><button id="ms_fill" style="padding:6px 11px;' + S12 + '">Fill from activation</button><button id="ms_go" class="on" ' + btn + '>Send spot</button></div>' +
    '<div class="dim" id="ms_msg" style="' + S12 + ';margin-top:4px;min-height:1.2em"></div>';

  function status(s, ok) { M.status = s; var e = $("mh_st"); if (e) { e.textContent = s; e.style.color = ok ? "var(--acc)" : ""; } }
  function msgLine(s) { var e = $("mh_msg"); if (e) e.textContent = s; }
  if ($("mh_pr")) { $("mh_pr").value = M.proto; $("mh_pr").onchange = function () { M.proto = this.value; persist(); }; }
  if ($("mh_usb")) $("mh_usb").onclick = function () { if (LINK) hangUp().then(connectUSB); else connectUSB(); };
  if ($("mh_ble")) $("mh_ble").onclick = function () { if (LINK) hangUp().then(connectBLE); else connectBLE(); };
  if ($("mh_off")) $("mh_off").onclick = function () { hangUp(); };
  $("mh_go").onclick = function () { if (send($("mh_in").value)) { $("mh_in").value = ""; msgLine(""); } };
  $("mh_in").onkeydown = function (e) { if (e.key === "Enter") { e.preventDefault(); $("mh_go").onclick(); } };
  $("mh_in").oninput = function () { var n = TE.encode(this.value).length, mx = LINK && LINK.drv ? LINK.drv.max : 200; msgLine(n > mx * 0.8 ? n + " of " + mx + " bytes" : ""); };
  $("mh_to").onchange = function () { M.to = this.value; persist(); redraw(); };
  $("mh_clr").onclick = function () { if (!confirm("Clear all mesh messages saved on this device? The radio keeps its own copy.")) return; M.msgs = []; persist(); redraw(); };
  $("mh_nclr").onclick = function () { if (!confirm("Forget every mesh station on this list? They come back as the radio hears them again.")) return; M.nodes = {}; persist(); redraw(); };
  $("mh_sort").value = M.sortBy || "last"; $("mh_sort").onchange = function () { M.sortBy = this.value; persist(); redraw(); };
  $("mh_q").oninput = redraw;

  /* message list actions */
  $("mh_list").onclick = function (e) { var b = e.target.closest("button"); if (!b) return;
    if (b.dataset.dm) { M.to = "dm:" + b.dataset.dm; persist(); redraw(); $("mh_in").focus(); }
    else if (b.dataset.lg != null) { var m = M.msgs[+b.dataset.lg]; if (m) logFromMsg(m); } };
  $("mh_nl").onclick = function (e) { var b = e.target.closest("button"), row = e.target.closest("[data-nk]"); if (!row) return; var k = row.dataset.nk;
    if (b && b.dataset.a === "dm") { M.to = "dm:" + k; persist(); redraw(); $("mh_in").focus(); cC.scrollIntoView({ behavior: "smooth", block: "start" }); }
    else if (b && b.dataset.a === "log") logNode(k);
    else { SEL = SEL === k ? null : k; if (SEL) centerOn(k); redraw(); } };

  /* logging */
  function meshFreqHz() { return M.me.p === "mc" && M.me.freq ? Math.round(M.me.freq * 1e6) : 0; }
  function nodeNote(n) { var p = [PNAME[n.p] || "Mesh"]; if (n.name) p.push(n.name); if (n.snr != null) p.push("SNR " + n.snr + " dB"); if (n.hops != null) p.push(n.hops + (n.hops === 1 ? " hop" : " hops"));
    var me = myPos(); if (me && n.lat != null) p.push(fmtDist(distBrg(me, [n.lat, n.lon]).km)); return p.join(", "); }
  function openLog(call, mode, fHz, note) { Z.log(call, mode, fHz); setTimeout(function () { var c = $("lg_cm"); if (c && !c.value) c.value = note; if (!call && $("lg_call")) $("lg_call").focus(); }, 30); }
  function logNode(k) { var n = M.nodes[k]; if (!n) return; openLog(callIn(n.name) || callIn(n.short), "OTHER", meshFreqHz(), nodeNote(n)); }
  function logFromMsg(m) { // a spot posted on the mesh ("W5ABC 14.062 CW ...") logs that station; otherwise log the sender
    var t = String(m.text).toUpperCase(), fm = t.match(/\b(\d{1,4}\.\d{1,4})\b/), md = t.match(/\b(CW|SSB|USB|LSB|FM|AM|FT8|FT4|RTTY|PSK31|SSTV|JS8)\b/), c = callIn(t), n = M.nodes[m.from];
    if (c && fm) { openLog(c, md ? md[1] : "SSB", Math.round(parseFloat(fm[1]) * 1e6), "Heard spot on the mesh from " + (m.fromName || nodeName(m.from))); return; }
    if (n) logNode(m.from); else openLog(callIn(m.fromName) || c, "OTHER", meshFreqHz(), (PNAME[M.me.p] || "Mesh") + ", " + (m.fromName || "")); }

  /* spot card */
  var LGM = ["SSB", "CW", "FM", "AM", "FT8", "FT4", "RTTY", "PSK31", "SSTV", "JS8", "DIGI", "OTHER"];
  $("ms_m").innerHTML = LGM.map(function (x) { return "<option>" + x + "</option>"; }).join("");
  function curAct() { try { var d = JSON.parse(localStorage.getItem("hc_act") || "null"); if (!d || !d.cur) return null; return (d.a || []).filter(function (a) { return a.id === d.cur; })[0] || null; } catch (e) { return null; } }
  function fillSpot(force) { var a = curAct(), sp = M.spot, tx = window.TX && TX.state ? TX.state() : null;
    if (a) { var lf = $("av_f") && parseFloat($("av_f").value) > 0 ? $("av_f").value : a.freq, lm = $("av_m") && $("av_m").value ? $("av_m").value : a.mode;
      if (force || !sp.f) sp.f = lf; if (force || !sp.m) sp.m = lm; if (force || !sp.p) sp.p = a.parks; }
    else if (tx && tx.freqHz && (force || !sp.f)) sp.f = String(+(tx.freqHz / 1e6).toFixed(4));
    $("ms_f").value = sp.f || ""; $("ms_m").value = sp.m && LGM.indexOf(sp.m) >= 0 ? sp.m : (sp.m ? "OTHER" : "SSB"); $("ms_p").value = sp.p || ""; $("ms_n").value = sp.n || ""; spotPrev(); }
  function spotText() { var call = String(D.call || "").toUpperCase() || "Me", f = parseFloat($("ms_f").value), m = $("ms_m").value, p = $("ms_p").value.trim().toUpperCase(), n = $("ms_n").value.trim();
    var s = call + " on the air" + (f > 0 ? " " + (+f.toFixed(4)) + " MHz" : "") + " " + m + (p ? " POTA " + p : ""); if (n) s += " - " + n; return s; }
  function spotPrev() { var s = spotText(), mx = LINK && LINK.drv ? LINK.drv.max : 130, n = TE.encode(s).length; $("ms_pv").textContent = s; $("ms_len").textContent = n > mx ? "(too long: " + n + "/" + mx + ")" : ""; }
  ["ms_f", "ms_p", "ms_n"].forEach(function (i) { $(i).oninput = function () { M.spot = { f: $("ms_f").value, m: $("ms_m").value, p: $("ms_p").value, n: $("ms_n").value }; persist(); spotPrev(); }; });
  $("ms_m").onchange = $("ms_f").oninput;
  $("ms_fill").onclick = function () { if (!curAct() && !(window.TX && TX.state && TX.state() && TX.state().freqHz)) { $("ms_msg").textContent = "No activation running. Type the frequency and mode yourself."; return; } fillSpot(true); M.spot = { f: $("ms_f").value, m: $("ms_m").value, p: $("ms_p").value, n: $("ms_n").value }; persist(); $("ms_msg").textContent = "Filled in."; };
  $("ms_go").onclick = function () { if (!(parseFloat($("ms_f").value) > 0)) { $("ms_msg").textContent = "Enter your frequency in MHz."; return; }
    var keep = M.to; M.to = "ch:" + ($("ms_ch").value || 0); var ok = send(spotText()); M.to = keep; persist();
    $("ms_msg").textContent = ok ? "Spot sent to the mesh at " + new Date().toISOString().slice(11, 16) + "Z." : ($("mh_msg").textContent || "Connect your mesh radio first."); redraw(); };

  /* ---------------- drawing ---------------- */
  var SEL = null, RQ = 0;
  function redraw() { if (RQ) return; RQ = requestAnimationFrame(function () { RQ = 0; render(); }); }
  function chanName(i) { var c = M.chans.filter(function (x) { return x.i === i; })[0]; return c ? c.name : (i ? "Channel " + i : "Primary"); }
  function render() {
    var on = !!(LINK && LINK.drv && LINK.drv.ready);
    if ($("mh_off")) $("mh_off").style.display = LINK ? "" : "none";
    if ($("mh_usb")) $("mh_usb").textContent = LINK && LINK.kind === "usb" ? "Reconnect USB" : "Connect USB";
    if ($("mh_ble")) $("mh_ble").textContent = LINK && LINK.kind === "ble" ? "Reconnect Bluetooth" : "Connect Bluetooth";
    if (!LINK && M.status && /Connected|Talking/.test(M.status)) status("Not connected");
    var me = M.me, bits = [];
    if (LINK && LINK.name) bits.push(LINK.name + " over " + (LINK.kind === "usb" ? "USB" : "Bluetooth"));
    if (me.name) bits.push("you are <b>" + esc(me.name) + "</b>" + (me.short ? " (" + esc(me.short) + ")" : ""));
    if (me.batt != null) bits.push("battery " + (me.batt > 100 ? "plugged in" : me.batt + "%")); else if (me.mv) bits.push("battery " + (me.mv / 1000).toFixed(2) + " V");
    if (me.freq) bits.push(me.freq.toFixed(3) + " MHz"); if (me.model) bits.push(esc(me.model));
    $("mh_me").innerHTML = bits.join(" · ");
    /* channel picker */
    var chs = M.chans.length ? M.chans : [{ i: 0, name: "Primary" }], o = chs.map(function (c) { return '<option value="ch:' + c.i + '">' + esc("Channel: " + c.name) + "</option>"; });
    var cp = curP(), dms = {}; M.msgs.forEach(function (m) { if (m.to.indexOf("dm:") === 0 && (!cp || !m.p || m.p === cp)) dms[m.to.slice(3)] = 1; }); if (M.to.indexOf("dm:") === 0) dms[M.to.slice(3)] = 1;
    Object.keys(dms).forEach(function (k) { o.push('<option value="dm:' + esc(k) + '">' + esc("Direct: " + nodeName(k)) + "</option>"); });
    $("mh_to").innerHTML = o.join(""); $("mh_to").value = M.to; if ($("mh_to").value !== M.to) { M.to = "ch:" + chs[0].i; $("mh_to").value = M.to; }
    $("ms_ch").innerHTML = chs.map(function (c) { return '<option value="' + c.i + '">' + esc(c.name) + "</option>"; }).join("");
    $("mh_go").disabled = !on; $("ms_go").disabled = !on;
    /* messages for the selected conversation */
    var L = $("mh_list"), atEnd = L.scrollHeight - L.scrollTop - L.clientHeight < 40, h = "";
    M.msgs.forEach(function (m, i) { if (m.to !== M.to || (cp && m.p && m.p !== cp)) return;
      var who = m.me ? "You" : (m.fromName || nodeName(m.from) || "Someone"), tm = new Date((m.t || 0) * 1000), ts = ("0" + tm.getUTCHours()).slice(-2) + ":" + ("0" + tm.getUTCMinutes()).slice(-2) + "Z",
        st = m.me ? ({ wait: "sending…", sent: "sent", heard: "✓ relayed", ok: "✓ delivered", fail: "✗ not delivered" }[m.st] || "") : [m.snr != null ? "SNR " + m.snr : "", m.hops != null ? m.hops + " hop" + (m.hops === 1 ? "" : "s") : ""].filter(Boolean).join(" · ");
      h += '<div style="align-self:' + (m.me ? "flex-end" : "flex-start") + ';max-width:88%;background:' + (m.me ? "var(--acc)" : "var(--card)") + ";color:" + (m.me ? "#10202f" : "inherit") + ';border-radius:10px;padding:6px 10px;line-height:1.35">' +
        '<div style="' + S12 + ';opacity:.8">' + esc(who) + " · " + ts + (st ? " · " + esc(st) : "") + "</div>" +
        '<div style="white-space:pre-wrap;word-break:break-word">' + esc(m.text) + "</div>" +
        (m.me ? "" : '<div style="margin-top:4px;display:flex;gap:6px">' + (m.from && M.to.indexOf("ch:") === 0 ? '<button data-dm="' + esc(m.from) + '" style="padding:2px 8px;' + S12 + '">Reply directly</button>' : "") + '<button data-lg="' + i + '" style="padding:2px 8px;' + S12 + '">Log</button></div>') + "</div>"; });
    L.innerHTML = h || '<div class="dim" style="' + S13 + ';margin:auto;text-align:center;padding:20px">' + (on ? "No messages here yet. Say hello!" : "Connect your mesh radio to start.") + "</div>";
    if (atEnd) L.scrollTop = L.scrollHeight;
    if (D.tab === "mh" && !document.hidden && M.unread) { M.unread = 0; persist(); }
    badge();
    /* station list */
    var mp = myPos(), qv = ($("mh_q").value || "").toLowerCase(), ks = Object.keys(M.nodes).filter(function (k) { if (k === M.me.key) return false; var n = M.nodes[k]; if (cp && n.p && n.p !== cp) return false; return !qv || (String(n.name || "") + " " + (n.short || "") + " " + k).toLowerCase().indexOf(qv) >= 0; });
    var by = M.sortBy || "last";
    ks.forEach(function (k) { var n = M.nodes[k]; n._d = mp && n.lat != null ? distBrg(mp, [n.lat, n.lon]) : null; });
    ks.sort(function (a, b) { var A = M.nodes[a], B = M.nodes[b]; if (by === "name") return String(A.name || a).localeCompare(String(B.name || b));
      if (by === "dist") return (A._d ? A._d.km : 1e9) - (B._d ? B._d.km : 1e9); return (B.last || 0) - (A.last || 0); });
    $("mh_nc").textContent = ks.length + (ks.length === 1 ? " station" : " stations");
    $("mh_nl").innerHTML = ks.length ? ks.slice(0, 200).map(function (k) { var n = M.nodes[k], d = n._d, cs = callIn(n.name) || callIn(n.short);
      var info = [n.kind ? n.kind : "", d ? fmtDist(d.km) + " " + Math.round(d.brg) + "°" : "", n.snr != null ? "SNR " + n.snr : "", n.hops != null ? n.hops + " hop" + (n.hops === 1 ? "" : "s") : "", n.batt != null ? (n.batt > 100 ? "powered" : "bat " + n.batt + "%") : "", "heard " + ago(n.last)].filter(Boolean).join(" · ");
      return '<div data-nk="' + esc(k) + '" style="background:var(--bg);border-radius:8px;padding:8px 10px;cursor:pointer;border:1px solid ' + (SEL === k ? "var(--acc)" : "transparent") + '">' +
        '<div style="display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap"><span><b>' + esc(n.name || k) + "</b>" + (n.short ? ' <span class="dim">' + esc(n.short) + "</span>" : "") + (cs ? ' <span style="color:var(--acc);' + S12 + '">' + esc(cs) + "</span>" : "") + "</span>" +
        '<span style="display:flex;gap:6px">' + (n.kind && n.kind !== "Chat" ? "" : '<button data-a="dm" style="padding:2px 8px;' + S12 + '">Message</button>') + '<button data-a="log" style="padding:2px 8px;' + S12 + '">Log</button></span></div>' +
        '<div class="dim" style="' + S12 + ';margin-top:2px">' + esc(info) + "</div></div>"; }).join("") :
      '<div class="dim" style="' + S13 + ';text-align:center;padding:14px">' + (on ? "No other stations heard yet. They show up as your radio hears them, which can take a few minutes." : "Stations your radio hears show up here.") + "</div>";
    spotPrev(); drawMap();
  }

  /* ---------------- map: Simple (state borders), Street, Satellite, plus Borders & names ----------------
     Same layers as the Spots map. Zoom with the mouse wheel, a pinch, a double-click or double-tap, or the buttons. */
  var MV = null, TC = {}, TN = 0, MANUAL = false, LASTN = -1, ZMIN = 2, ZMAX = 18;
  var LAY = { street: { u: "https://tile.openstreetmap.org/{z}/{x}/{y}.png", at: "© OpenStreetMap contributors", max: 19 },
    sat: { u: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", at: "Imagery © Esri, Maxar, Earthstar Geographics and the GIS User Community", max: 18 },
    lab: { u: "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}", at: "Labels © Esri", max: 18 } };
  M.map = M.map || { b: "", l: true };
  function mapAtt() { var a = []; if (M.map.b && LAY[M.map.b]) a.push(LAY[M.map.b].at); if (M.map.l) a.push(LAY.lab.at); if (!M.map.b && !a.length) a.push("State lines: US Census via us-atlas"); $("mh_at").textContent = a.join(" · "); }
  $("mh_lb").value = M.map.b || ""; $("mh_ll").checked = !!M.map.l; mapAtt();
  $("mh_lb").onchange = function () { M.map.b = this.value; flush(); mapAtt(); redraw(); };
  $("mh_ll").onchange = function () { M.map.l = this.checked; flush(); mapAtt(); redraw(); };
  /* state border lines, shared with the Spots map's cache */
  var BD = null, BDS = 0, BDU = "https://cdn.jsdelivr.net/npm/us-atlas@3/states-10m.json";
  function topo(t) { var tf = t.transform, sc = tf ? tf.scale : [1, 1], tr = tf ? tf.translate : [0, 0], o = [];
    (t.arcs || []).forEach(function (a) { var x = 0, y = 0, p = [], b = [180, 90, -180, -90]; a.forEach(function (q) { if (tf) { x += q[0]; y += q[1]; } else { x = q[0]; y = q[1]; } var lo = x * sc[0] + tr[0], la = y * sc[1] + tr[1]; p.push(lo, la);
      if (lo < b[0]) b[0] = lo; if (la < b[1]) b[1] = la; if (lo > b[2]) b[2] = lo; if (la > b[3]) b[3] = la; }); o.push({ p: Float32Array.from(p), b: b }); }); return o; }
  function bdLoad() { if (BD || BDS) return; var c = null; try { c = localStorage.getItem("hc_bd"); } catch (e) {}
    if (c) { try { BD = topo(JSON.parse(c)); BDS = 1; return; } catch (e) {} }
    BDS = 2; fetch(BDU).then(function (r) { if (!r.ok) throw 1; return r.text(); }).then(function (tx) { BD = topo(JSON.parse(tx)); BDS = 1; try { localStorage.setItem("hc_bd", tx); } catch (e) {} redraw(); }).catch(function () { BDS = -1; }); }
  function wx(lo, z) { return (lo + 180) / 360 * 256 * Math.pow(2, z); }
  function wy(la, z) { var R = Math.PI / 180, s = Math.min(85.05, Math.max(-85.05, la)) * R; return (1 - Math.log(Math.tan(s) + 1 / Math.cos(s)) / Math.PI) / 2 * 256 * Math.pow(2, z); }
  function unx(x, z) { return x / (256 * Math.pow(2, z)) * 360 - 180; }
  function uny(y, z) { var n = 256 * Math.pow(2, z); return Math.atan(Math.sinh(Math.PI * (1 - 2 * y / n))) * 180 / Math.PI; }
  function pts() { var p = [], me = myPos(); if (me) p.push({ me: 1, la: me[0], lo: me[1] });
    var cp = curP(); Object.keys(M.nodes).forEach(function (k) { var n = M.nodes[k]; if (k !== M.me.key && (!cp || !n.p || n.p === cp) && n.lat != null && Math.abs(n.lat) <= 85) p.push({ k: k, la: n.lat, lo: n.lon, n: n }); }); return p; }
  function fit() { var p = pts(), c = $("mh_map"), W = c.width, H = c.height; if (!p.length) { MV = { la: 39, lo: -96, z: 3 }; return; }
    var la1 = 90, la2 = -90, lo1 = 180, lo2 = -180; p.forEach(function (q) { la1 = Math.min(la1, q.la); la2 = Math.max(la2, q.la); lo1 = Math.min(lo1, q.lo); lo2 = Math.max(lo2, q.lo); });
    var z = 15; while (z > ZMIN && (wx(lo2, z) - wx(lo1, z) > W * 0.7 || wy(la1, z) - wy(la2, z) > H * 0.66)) z--;
    MV = { la: (la1 + la2) / 2, lo: (lo1 + lo2) / 2, z: Math.min(z, p.length === 1 ? 11 : 15) }; }
  function centerOn(k) { var n = M.nodes[k]; if (n && n.lat != null) { if (!MV) fit(); MANUAL = true; MV.la = n.lat; MV.lo = n.lon; } }
  /* zoom to z keeping the map point under canvas pixel (px,py) still */
  function zoomAt(px, py, z) { if (!MV) fit(); var c = $("mh_map"), W = c.width, H = c.height; z = Math.max(ZMIN, Math.min(ZMAX, z)); if (Math.abs(z - MV.z) < 1e-4) return;
    var oz = MV.z, ox = wx(MV.lo, oz) - W / 2, oy = wy(MV.la, oz) - H / 2, lo = unx(ox + px, oz), la = uny(oy + py, oz);
    MV.z = z; MV.lo = unx(wx(lo, z) - (px - W / 2), z); MV.la = uny(wy(la, z) - (py - H / 2), z); MANUAL = true; redraw(); }
  function panBy(dx, dy) { if (!MV) fit(); var z = MV.z; MV.lo = unx(wx(MV.lo, z) - dx, z); MV.la = uny(wy(MV.la, z) - dy, z); MANUAL = true; redraw(); }
  function tile(lay, z, x, y) { var n = Math.pow(2, z); x = ((x % n) + n) % n; if (y < 0 || y >= n) return null; var key = lay + "/" + z + "/" + x + "/" + y, t = TC[key]; if (t) return t.ok ? t.im : null;
    if (TN > 400) { TC = {}; TN = 0; } TN++; var im = new Image(); t = TC[key] = { im: im, ok: false }; im.onload = function () { t.ok = true; redraw(); }; im.onerror = function () {};
    im.src = LAY[lay].u.replace("{z}", z).replace("{x}", x).replace("{y}", y); return null; }
  /* draw one tile layer at a fractional zoom: fetch the nearest whole zoom, scale to fit, and fill gaps from the zoom below while loading */
  function drawTiles(x, lay, W, H) { var L = LAY[lay], tz = Math.max(0, Math.min(L.max, Math.round(MV.z))), sc = Math.pow(2, MV.z - tz), ts = 256 * sc,
      ox = wx(MV.lo, MV.z) - W / 2, oy = wy(MV.la, MV.z) - H / 2;
    for (var ty = Math.floor(oy / ts); ty * ts < oy + H; ty++) for (var tx = Math.floor(ox / ts); tx * ts < ox + W; tx++) {
      var im = tile(lay, tz, tx, ty), dx = tx * ts - ox, dy = ty * ts - oy;
      if (im) x.drawImage(im, Math.floor(dx), Math.floor(dy), Math.ceil(ts) + 1, Math.ceil(ts) + 1);
      else if (tz > 0) { var p = TC[lay + "/" + (tz - 1) + "/" + (((tx >> 1) % Math.pow(2, tz - 1)) + Math.pow(2, tz - 1)) % Math.pow(2, tz - 1) + "/" + (ty >> 1)];
        if (p && p.ok) x.drawImage(p.im, (tx & 1) * 128, (ty & 1) * 128, 128, 128, Math.floor(dx), Math.floor(dy), Math.ceil(ts) + 1, Math.ceil(ts) + 1); } } }
  function drawBorders(x, W, H) { if (!BD) { bdLoad(); return; } var z = MV.z, ox = wx(MV.lo, z) - W / 2, oy = wy(MV.la, z) - H / 2,
      lo1 = unx(ox, z), lo2 = unx(ox + W, z), la2 = uny(oy, z), la1 = uny(oy + H, z);
    x.save(); x.lineJoin = "round"; x.strokeStyle = "rgba(219,229,240,.55)"; x.lineWidth = 2.2;
    BD.forEach(function (a) { var b = a.b; if (b[2] < lo1 || b[0] > lo2 || b[3] < la1 || b[1] > la2) return; var p = a.p; x.beginPath();
      for (var i = 0; i < p.length; i += 2) { var X = wx(p[i], z) - ox, Y = wy(p[i + 1], z) - oy; if (i) x.lineTo(X, Y); else x.moveTo(X, Y); } x.stroke(); });
    x.restore(); }
  function drawMap() {
    var c = $("mh_map"); if (!c || c.offsetParent === null) return; var x = c.getContext("2d"), W = c.width, H = c.height, np = pts().length; if (!MV || (!MANUAL && np !== LASTN)) { fit(); LASTN = np; }
    var z = MV.z, ox = wx(MV.lo, z) - W / 2, oy = wy(MV.la, z) - H / 2, base = M.map.b && LAY[M.map.b] ? M.map.b : "";
    x.fillStyle = "#172233"; x.fillRect(0, 0, W, H);
    if (base) { drawTiles(x, base, W, H); if (base === "street") { x.fillStyle = "rgba(10,16,28,.28)"; x.fillRect(0, 0, W, H); } }
    else drawBorders(x, W, H);
    if (M.map.l) drawTiles(x, "lab", W, H);
    var P = pts(), me = P.filter(function (p) { return p.me; })[0];
    x.font = "bold 30px system-ui,sans-serif"; x.textBaseline = "middle";
    P.forEach(function (p) { var px = wx(p.lo, z) - ox, py = wy(p.la, z) - oy; if (px < -40 || py < -40 || px > W + 40 || py > H + 40) return;
      if (me && !p.me && SEL === p.k) { x.strokeStyle = "rgba(255,255,255,.8)"; x.setLineDash([10, 7]); x.lineWidth = 3; x.beginPath(); x.moveTo(wx(me.lo, z) - ox, wy(me.la, z) - oy); x.lineTo(px, py); x.stroke(); x.setLineDash([]); }
      var r = p.me ? 15 : SEL === p.k ? 17 : 13; x.beginPath(); x.arc(px, py, r, 0, 7); x.fillStyle = p.me ? "#5fb3ff" : p.n.kind === "Repeater" || p.n.kind === "Room" ? "#b98cff" : (now() - (p.n.last || 0) < 7200 ? "#ffd166" : "#9aa7b8"); x.fill();
      x.lineWidth = 4; x.strokeStyle = "#10202f"; x.stroke();
      var lb = p.me ? "You" : (p.n.short || p.n.name || "").slice(0, 10); if (lb) { var lx = px + r + 6 + x.measureText(lb).width > W - 70 ? px - r - 6 - x.measureText(lb).width : px + r + 6; x.lineWidth = 6; x.strokeStyle = "rgba(0,0,0,.75)"; x.strokeText(lb, lx, py); x.fillStyle = "#fff"; x.fillText(lb, lx, py); } });
    if (!P.length) { x.fillStyle = "#cfd8e6"; x.font = "30px system-ui,sans-serif"; x.textAlign = "center"; x.fillText("Stations that share their position show up here.", W / 2, H / 2); x.textAlign = "start"; }
    $("mh_zi").disabled = MV.z >= ZMAX - 0.01; $("mh_zo").disabled = MV.z <= ZMIN + 0.01;
  }
  function midZoom(d) { var c = $("mh_map"); zoomAt(c.width / 2, c.height / 2, Math.round((MV ? MV.z : 3) + d)); }
  $("mh_zi").onclick = function () { if (!MV) fit(); midZoom(1); };
  $("mh_zo").onclick = function () { if (!MV) fit(); midZoom(-1); };
  $("mh_zf").onclick = function () { SEL = null; MANUAL = false; fit(); redraw(); };
  (function () { var c = $("mh_map"), P = {}, moved = false, lastTap = 0, pinch = null;
    function cpt(e) { var r = c.getBoundingClientRect(), k = c.width / r.width; return [(e.clientX - r.left) * k, (e.clientY - r.top) * k]; }
    function two() { var ids = Object.keys(P); return ids.length >= 2 ? [P[ids[0]], P[ids[1]]] : null; }
    function pinfo(t) { return { d: Math.hypot(t[0][0] - t[1][0], t[0][1] - t[1][1]) || 1, m: [(t[0][0] + t[1][0]) / 2, (t[0][1] + t[1][1]) / 2] }; }
    c.addEventListener("wheel", function (e) { e.preventDefault(); if (!MV) fit(); var q = cpt(e), dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
      zoomAt(q[0], q[1], MV.z - Math.max(-1, Math.min(1, dy * 0.0025))); }, { passive: false });
    c.addEventListener("dblclick", function (e) { e.preventDefault(); var q = cpt(e); if (!MV) fit(); zoomAt(q[0], q[1], Math.round(MV.z) + (e.shiftKey ? -1 : 1)); });
    c.addEventListener("pointerdown", function (e) { P[e.pointerId] = cpt(e); try { c.setPointerCapture(e.pointerId); } catch (x) {} c.style.cursor = "grabbing";
      var t = two(); if (t) { pinch = pinfo(t); moved = true; } else moved = false; });
    c.addEventListener("pointermove", function (e) { if (!P[e.pointerId] || !MV) return; var q = cpt(e), o = P[e.pointerId];
      var t = two(); if (t && pinch) { P[e.pointerId] = q; var ni = pinfo(two()); zoomAt(ni.m[0], ni.m[1], MV.z + Math.log(ni.d / pinch.d) / Math.LN2); panBy(ni.m[0] - pinch.m[0], ni.m[1] - pinch.m[1]); pinch = ni; return; }
      var dx = q[0] - o[0], dy = q[1] - o[1]; if (!moved && Math.abs(dx) + Math.abs(dy) < 8) return; moved = true; P[e.pointerId] = q; panBy(dx, dy); });
    function end(e) { if (!P[e.pointerId]) return; var q = cpt(e); delete P[e.pointerId]; c.style.cursor = "grab";
      if (Object.keys(P).length) { pinch = null; return; } if (pinch) { pinch = null; return; }
      if (moved || !MV || e.type === "pointercancel") return;
      var tnow = Date.now(); if (e.pointerType !== "mouse" && tnow - lastTap < 320) { lastTap = 0; zoomAt(q[0], q[1], Math.round(MV.z) + 1); return; } lastTap = tnow;
      var z = MV.z, ox = wx(MV.lo, z) - c.width / 2, oy = wy(MV.la, z) - c.height / 2, best = null, bd = 34 * 34;
      pts().forEach(function (p) { if (p.me) return; var dx = wx(p.lo, z) - ox - q[0], dy = wy(p.la, z) - oy - q[1], d = dx * dx + dy * dy; if (d < bd) { bd = d; best = p.k; } });
      SEL = best; redraw(); if (best) { var row = document.querySelector('#mh_nl [data-nk="' + best.replace(/"/g, "") + '"]'); if (row) row.scrollIntoView({ block: "nearest" }); } }
    c.addEventListener("pointerup", end); c.addEventListener("pointercancel", end); })();

  fillSpot(false); status(noApi ? "Needs Chrome or Edge" : "Not connected");
  setInterval(function () { if (D.tab === "mh") redraw(); }, 30000);
  document.addEventListener("visibilitychange", function () { if (!document.hidden && D.tab === "mh") redraw(); });
  window.addEventListener("beforeunload", function () { if (LINK) LINK.close(); });
  window.MH = { enter: function () { if (!$("ms_f").value) fillSpot(false); M.unread = 0; persist(); redraw(); }, leave: function () {}, badge: badge,
    _test: { MT: MT, MC: MC, M: function () { return M; }, mv: function () { return MV; }, geo: { wx: wx, wy: wy }, link: function (l) { LINK = l; redraw(); }, pdec: pdec, pB: pB, pU: pU, pX: pX, send: send } };
  badge();
})();
