/* Zulu Shack Morse trainer.
   Copy practice: plays Morse (Koch method, Farnsworth spacing) and scores what you type.
   Send practice: listens to your radio's sidetone while you work a straight key, decodes it,
   compares it with the text you were asked to send, and reports your timing.
   Everything runs on this device. */
(function () {
  var Z = window.ZS, CWm = window.CW;
  if (!Z || !CWm) return;
  var $ = Z.$, D = Z.D, esc = Z.esc, Dec = CWm.Dec, REV = CWm.REV;
  var C = D.cw = D.cw || {};
  var T = D.tr = D.tr || {};
  var defs = { vm: "after", co: false, m: "copy", k: "groups", lv: 4, n: 10, w: 18, e: 10, p: 650, sk: "chars", sa: "1", sw: 12, st: {} };
  Object.keys(defs).forEach(function (k) { if (T[k] == null) T[k] = defs[k]; });
  if (C.gain == null) C.gain = 0;

  var KOCH = "KMRSUAPTLOWI.NJEF0Y,VG5/Q9ZH38B?427C1D6X";
  var WORDS = ["THE", "AND", "FOR", "ARE", "BUT", "NOT", "YOU", "ALL", "CAN", "HER", "WAS", "ONE", "OUR", "OUT", "DAY", "GET", "HAS", "HIM", "HOW", "NEW", "NOW", "SEE", "TWO", "WAY", "WHO", "ANT", "RIG", "KEY", "WX", "RAIN", "SUN", "BAND", "LOG", "POWER", "RADIO", "ANTENNA", "SIGNAL", "TEST", "NAME", "QTH", "FINE", "GOOD", "THANK", "HAM", "CODE", "WIRE", "TUNE", "WATT", "FREQ", "WORK", "HOME", "OPEN", "PARK", "TREE", "HILL", "LAKE", "CAMP", "MORSE", "LEARN", "SPEED", "CLEAR", "AGAIN", "SLOW", "DOWN", "FIRST", "LOCAL", "NORTH", "SOUTH", "EAST", "WEST"];
  var NAMES = ["BOB", "JIM", "TOM", "BILL", "MIKE", "DAVE", "JOHN", "MARY", "ANN", "SAM", "ED", "AL", "KEN", "RON", "DON", "LEE", "JOE", "PAUL", "FRED", "TIM", "RICK", "GARY", "SUE"];
  var QTHS = ["COLUMBUS", "TULSA", "DENVER", "BOISE", "MIAMI", "ATLANTA", "DALLAS", "OMAHA", "RENO", "TAMPA", "AUSTIN", "MOBILE", "FARGO"];
  var PFX = ["K", "W", "N", "KA", "KB", "KC", "KD", "KE", "KF", "KG", "WA", "WB", "WD", "AA", "AB", "AC", "AD", "AE", "AF", "NA", "NC", "ND", "NE"];
  var L26 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

  function rnd(n) { return Math.floor(Math.random() * n); }
  function pick(a) { return a[rnd(a.length)]; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function med(a) { var r = a.slice().sort(function (x, y) { return x - y; }); return r.length ? r[r.length >> 1] : 0; }
  function learned() { return KOCH.slice(0, clamp(T.lv, 2, KOCH.length)); }
  function call() { var n = 2 + rnd(2), s = pick(PFX) + (1 + rnd(9)), i; for (i = 0; i < n; i++) s += L26[rnd(26)]; return s; }

  function makeText(kind, count) {
    var set = learned(), out = [], i, j, g, w;
    if (kind === "groups") { for (i = 0; i < count; i++) { g = ""; for (j = 0; j < 5; j++) g += set[rnd(set.length)]; out.push(g); } return out.join(" "); }
    if (kind === "words") {
      w = WORDS.filter(function (x) { return x.split("").every(function (c) { return set.indexOf(c) >= 0; }); });
      if (w.length < 4) return makeText("groups", count);
      for (i = 0; i < count; i++) out.push(pick(w)); return out.join(" ");
    }
    if (kind === "calls") { for (i = 0; i < Math.max(3, count >> 1); i++) out.push(call()); return out.join(" "); }
    if (kind === "qso") { for (i = 0; i < Math.max(1, Math.round(count / 10)); i++) out.push("UR RST " + pick(["579", "599", "449", "559"]) + " NAME " + pick(NAMES) + " QTH " + pick(QTHS)); return out.join(" "); }
    if (kind === "cq") return "CQ DE " + (String(D.call || "").toUpperCase() || call()) + " K";
    return "";
  }

  /* ---------- Morse player (also used offline for tests) ---------- */
  function schedule(ctx, dest, text, o, t0) {
    var dit = 1.2 / o.wpm, ta = 0, i, j, c, p, w, t = t0, ramp = 0.005, osc = ctx.createOscillator(), g = ctx.createGain(), vol = o.vol == null ? 0.5 : o.vol;
    if (o.eff && o.eff < o.wpm) ta = (60 * o.wpm - 37.2 * o.eff) / (o.wpm * o.eff);
    var cg = ta ? 3 * ta / 19 : 3 * dit, wg = ta ? 7 * ta / 19 : 7 * dit;
    osc.frequency.value = o.pitch; g.gain.setValueAtTime(0, t0);
    var chars = [], cs, el, es;
    for (i = 0; i < text.length; i++) {
      c = text[i]; if (c === " ") continue;
      p = REV[c]; if (!p) continue;
      cs = t; el = [];
      for (j = 0; j < p.length; j++) {
        w = (p[j] === "." ? 1 : 3) * dit; es = t;
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + ramp);
        g.gain.setValueAtTime(vol, t + w - ramp); g.gain.linearRampToValueAtTime(0, t + w);
        el.push({ s: es, e: es + w }); t += w + (j < p.length - 1 ? dit : 0);
      }
      chars.push({ c: c, p: p, s: cs, e: el[el.length - 1].e, el: el, sp: text[i + 1] === " " });
      t += text[i + 1] === " " ? wg : cg;
    }
    osc.connect(g); g.connect(dest); osc.start(t0); osc.stop(t + 0.2);
    return { end: t, osc: osc, gain: g, chars: chars };
  }

  /* ---------- comparison ---------- */
  function align(target, typed) {
    var m = target.length, n = typed.length, d = [], i, j, res = [], extra = [], ok = 0;
    for (i = 0; i <= m; i++) { d[i] = [i]; }
    for (j = 1; j <= n; j++) d[0][j] = j;
    for (i = 1; i <= m; i++) for (j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (target[i - 1] === typed[j - 1] ? 0 : 1));
    i = m; j = n;
    while (i > 0 || j > 0) {
      if (i > 0 && j > 0 && d[i][j] === d[i - 1][j - 1] + (target[i - 1] === typed[j - 1] ? 0 : 1)) { res.unshift({ c: target[i - 1], st: target[i - 1] === typed[j - 1] ? "ok" : "bad", got: typed[j - 1] }); if (target[i - 1] === typed[j - 1]) ok++; i--; j--; }
      else if (i > 0 && d[i][j] === d[i - 1][j] + 1) { res.unshift({ c: target[i - 1], st: "miss" }); i--; }
      else { extra.unshift(typed[j - 1]); j--; }
    }
    return { res: res, extra: extra, ok: ok };
  }
  function showAlign(a, text) {
    var k = 0, h = "";
    function cell(r) {
      if (r.st === "ok") return esc(r.c);
      if (r.st === "bad") return '<span style="color:var(--bad);text-decoration:underline" title="You wrote ' + esc(r.got) + '">' + esc(r.c) + '</span>';
      return '<span style="color:var(--bad);opacity:.7;border-bottom:1px dotted var(--bad)" title="Missed">' + esc(r.c) + '</span>';
    }
    if (text) { String(text).toUpperCase().split("").forEach(function (c) { if (/\s/.test(c)) h += " "; else if (a.res[k]) h += cell(a.res[k++]); }); while (k < a.res.length) h += cell(a.res[k++]); }
    else h = a.res.map(cell).join("");
    if (a.extra.length) h += ' <span class="dim" style="font-size:calc(13px*var(--ts,1))">extra: ' + esc(a.extra.join("")) + '</span>';
    return h;
  }
  function norm(s) { return String(s).toUpperCase().replace(/\s+/g, ""); }

  /* ---------- UI ---------- */
  var card = $("tr_card");
  function opts(a, sel, f) { return a.map(function (v) { var val = f ? f(v)[0] : v, lab = f ? f(v)[1] : v; return '<option value="' + val + '"' + (String(val) === String(sel) ? " selected" : "") + ">" + lab + "</option>"; }).join(""); }
  var range = function (a, b, st) { var r = []; for (var i = a; i <= b; i += st) r.push(i); return r; };
  var BTN = 'style="padding:10px 16px"';
  card.innerHTML =
    '<div class="row"><span class="lbl">Morse trainer</span><span class="dim" id="tr_st" style="font-size:calc(12px*var(--ts,1))"></span></div>' +
    '<div class="row" style="gap:8px;justify-content:flex-start;margin-top:8px"><button id="tr_mc" ' + BTN + '>Copy (listen)</button><button id="tr_ms" ' + BTN + '>Send (straight key)</button></div>' +
    /* copy panel */
    '<div id="tr_pc">' +
    '<div class="row" style="margin-top:10px;gap:8px;justify-content:flex-start;flex-wrap:wrap;align-items:center">' +
    '<select id="tr_ck" aria-label="What to practice">' + opts([["groups", "Random characters"], ["words", "Words (needs more characters)"], ["calls", "Callsigns"], ["qso", "QSO phrases"]], T.k, function (x) { return x; }) + '</select>' +
    '<label class="dim" style="font-size:calc(13px*var(--ts,1))" for="tr_lv">Characters</label><select id="tr_lv">' + opts(range(2, KOCH.length, 1), T.lv) + '</select>' +
    '<label class="dim" style="font-size:calc(13px*var(--ts,1))" for="tr_n">Length</label><select id="tr_n">' + opts([5, 10, 15, 20, 30], T.n) + '</select></div>' +
    '<div id="tr_lrn" class="dim" style="font-size:calc(13px*var(--ts,1));margin-top:6px;letter-spacing:2px;word-break:break-all"></div>' +
    '<details id="tr_adv_c" style="margin-top:10px"><summary style="cursor:pointer;font-weight:600;font-size:calc(13px*var(--ts,1))">Speed, pitch and display</summary>' +
    '<div class="row" style="margin-top:8px;gap:8px;justify-content:flex-start;flex-wrap:wrap;align-items:center">' +
    '<label class="dim" style="font-size:calc(13px*var(--ts,1))" for="tr_w">Letter speed</label><select id="tr_w">' + opts(range(10, 35, 1), T.w) + '</select><span class="dim" style="font-size:calc(13px*var(--ts,1))">WPM</span>' +
    '<label class="dim" style="font-size:calc(13px*var(--ts,1))" for="tr_e">Overall speed</label><select id="tr_e">' + opts(range(5, 35, 1), T.e) + '</select><span class="dim" style="font-size:calc(13px*var(--ts,1))">WPM</span>' +
    '<label class="dim" style="font-size:calc(13px*var(--ts,1))" for="tr_p">Pitch</label><input id="tr_p" type="number" inputmode="numeric" min="300" max="1000" step="10" value="' + T.p + '" style="width:74px"><span class="dim" style="font-size:calc(13px*var(--ts,1))">Hz</span></div>' +
    '<div class="row" style="margin-top:10px;gap:8px;justify-content:flex-start;flex-wrap:wrap;align-items:center"><label class="dim" style="font-size:calc(13px*var(--ts,1))" for="tr_vm">Show letters</label><select id="tr_vm"><option value="after">After each sound</option><option value="during">While it plays</option><option value="off">Hidden</option></select></div>' +
    '</details>' +
    '<div class="row" style="margin-top:10px;gap:8px;justify-content:flex-start;flex-wrap:wrap"><button id="tr_play" class="on" ' + BTN + '>Play</button><button id="tr_rep">Replay</button><button id="tr_stop">Stop</button></div>' +
    '<div id="tr_np" style="position:relative;margin-top:8px;text-align:center;background:var(--bg);border:1px solid var(--line);border-radius:10px;padding:8px 32px;min-height:120px">' +
    '<span id="tr_nlamp" style="position:absolute;top:10px;right:10px;width:14px;height:14px;border-radius:50%;background:#33404f" title="Lights with each dit and dah"></span>' +
    '<div id="tr_npl" style="font-size:calc(46px*var(--ts,1));font-weight:700;line-height:56px;min-height:56px"></div>' +
    '<div id="tr_npp" style="min-height:26px;display:flex;justify-content:center;align-items:center;gap:7px"></div>' +
    '<div id="tr_npt" class="dim" style="font-size:calc(14px*var(--ts,1));letter-spacing:2px;min-height:20px;margin-top:6px;word-break:break-all"></div></div>' +
    '<details id="tr_cd" style="margin-top:8px"><summary style="cursor:pointer;font-weight:600;font-size:calc(13px*var(--ts,1))">Character chart</summary><div class="dim" style="font-size:calc(12px*var(--ts,1));margin:6px 0">Tap a character to hear it. Border colors show your accuracy: green 90% or better, yellow 70 to 89, red below 70. Dim characters are not learned yet.</div><div id="tr_chart" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(62px,1fr));gap:6px"></div></details>' +
    '<textarea id="tr_ans" rows="4" placeholder="Type what you hear" autocomplete="off" autocorrect="off" autocapitalize="characters" spellcheck="false" style="width:100%;margin-top:10px;box-sizing:border-box;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:calc(18px*var(--ts,1));text-transform:uppercase;background:var(--bg);color:var(--tx);border:1px solid var(--line);border-radius:10px;padding:10px"></textarea>' +
    '<div class="row" style="margin-top:8px;gap:8px;justify-content:flex-start;flex-wrap:wrap"><button id="tr_chk" ' + BTN + '>Check</button><button id="tr_nx">Next</button></div>' +
    '<div id="tr_res" style="margin-top:10px"></div><div id="tr_tc" style="margin-top:10px"></div></div>' +
    /* send panel */
    '<div id="tr_ps" style="display:none">' +
    '<div class="dim" style="font-size:calc(13px*var(--ts,1));margin-top:10px;line-height:1.5">Plug your key into the radio, put it on a dummy load or low power, and let this phone or computer hear the radio\'s sidetone, either from its audio output or with the mic near the speaker. The app decodes your keying and compares it with the text below.</div>' +
    '<div class="row" style="margin-top:10px;gap:8px;justify-content:flex-start;flex-wrap:wrap;align-items:center"><button id="tr_go" class="on" ' + BTN + '>Start listening</button><button id="tr_demo">Demo</button>' +
    '<span id="tr_lamp" style="width:14px;height:14px;border-radius:50%;background:#33404f;display:inline-block" title="Lights while the app hears your key down"></span><span id="tr_tone" class="dim" style="font-size:calc(13px*var(--ts,1))"></span></div>' +
    '<div style="display:flex;align-items:center;gap:8px;margin-top:6px"><span class="dim" style="font-size:calc(12px*var(--ts,1));width:78px">Input level</span><div style="flex:1;height:8px;border-radius:5px;background:var(--bg);overflow:hidden"><div id="tr_lvl" style="height:100%;width:0;background:var(--ok);transition:width .12s"></div></div></div>' +
    '<div class="row" style="margin-top:10px;gap:8px;justify-content:flex-start;flex-wrap:wrap;align-items:center"><select id="tr_sk" aria-label="What to send">' + opts([["chars", "Send: your letters"], ["words", "Send: words"], ["calls", "Send: callsigns"], ["cq", "Send: CQ DE me K"], ["free", "Free keying"]], T.sk, function (x) { return x; }) + '</select>' +
    '</div>' +
    '<details id="tr_adv_s" style="margin-top:10px"><summary style="cursor:pointer;font-weight:600;font-size:calc(13px*var(--ts,1))">Advanced settings (input, gain, speed)</summary>' +
    '<div class="row" style="margin-top:8px;gap:8px;justify-content:flex-start;flex-wrap:wrap;align-items:center"><span class="dim" style="font-size:calc(13px*var(--ts,1))">Input</span><select id="tr_dev" style="flex:1;min-width:0"><option value="">Default microphone / line in</option></select></div>' +
    '<div class="row" style="margin-top:8px;gap:8px;justify-content:flex-start;flex-wrap:wrap;align-items:center"><span class="dim" style="font-size:calc(13px*var(--ts,1))">Input gain</span><input id="tr_gain" type="range" min="-12" max="24" step="1" style="flex:1;min-width:120px"><span id="tr_gv" class="dim" style="font-size:calc(13px*var(--ts,1));min-width:48px"></span></div>' +
    '<div class="row" style="margin-top:8px;gap:8px;justify-content:flex-start;flex-wrap:wrap;align-items:center"><select id="tr_sa" aria-label="Speed"><option value="1">Speed: auto</option><option value="0">Speed: fixed</option></select><input id="tr_sw" type="number" inputmode="numeric" min="5" max="40" value="' + T.sw + '" style="width:60px;display:none"></div>' +
    '</details>' +
    '<div class="dim" style="font-size:calc(12px*var(--ts,1));margin-top:10px">SEND THIS</div><div id="tr_tgt" style="font-family:ui-monospace,Menlo,Consolas,monospace;font-size:calc(22px*var(--ts,1));letter-spacing:1px;min-height:30px;word-break:break-word"></div>' +
    '<div class="dim" style="font-size:calc(12px*var(--ts,1));margin-top:10px">WHAT THE APP HEARD</div><div id="tr_dec" style="font-family:ui-monospace,Menlo,Consolas,monospace;font-size:calc(20px*var(--ts,1));min-height:60px;background:var(--bg);border:1px solid var(--line);border-radius:10px;padding:10px;white-space:pre-wrap;word-break:break-word"></div>' +
    '<div class="dim" style="font-size:calc(12px*var(--ts,1));margin-top:10px">YOUR KEYING (top row: key down, bottom row: key up)</div><canvas id="tr_scope" width="600" height="110" style="display:block;width:100%;height:110px;margin-top:4px;background:var(--bg);border:1px solid var(--line);border-radius:10px"></canvas><div class="dim" style="font-size:calc(12px*var(--ts,1));margin-top:4px">Each bar is one dit, dah or pause, drawn to scale. The outline shows the ideal length. Green is close, yellow is a little off, red is well off.</div>' +
    '<div class="row" style="margin-top:8px;gap:8px;justify-content:flex-start;flex-wrap:wrap"><button id="tr_sc" ' + BTN + '>Check</button><button id="tr_sn">New text</button><button id="tr_scl">Clear</button></div>' +
    '<div id="tr_sr" style="margin-top:10px"></div></div>' +
    '<details style="margin-top:12px"><summary style="cursor:pointer;font-weight:600;font-size:calc(13px*var(--ts,1))">How this works</summary><div class="dim" style="font-size:calc(12px*var(--ts,1));margin:6px 0;line-height:1.5">' +
    '<b>Koch method:</b> start with just two characters at full speed (20 WPM letters is a good start) with wide spacing. When you copy about 90% right, add the next character. Letter speed sets how fast each character sounds. Overall speed sets how much space there is between them, so keep the letter speed up and stretch the spacing while you learn.<br>' +
    '<b>Sending:</b> aim for dahs three times as long as dits, gaps inside a letter one dit, between letters three dits, between words seven dits. The report tells you which of these to work on. Everything runs on this device, and nothing is recorded or sent anywhere.</div></details>';

  var st = $("tr_st");
  function status(s) { st.textContent = s; }
  function save() { Z.save(); }
  function setMode(m) {
    T.m = m; save();
    $("tr_pc").style.display = m === "copy" ? "" : "none"; $("tr_ps").style.display = m === "send" ? "" : "none";
    $("tr_mc").classList.toggle("on", m === "copy"); $("tr_ms").classList.toggle("on", m === "send");
    if (m !== "send") stopSend();
    if (m !== "copy") stopPlay();
    status("");
  }
  $("tr_mc").onclick = function () { setMode("copy"); }; $("tr_ms").onclick = function () { setMode("send"); };

  /* ---------- copy practice ---------- */
  var pctx = null, pnode = null, pTimer = 0, cur = null;
  function learnedLine() { $("tr_lrn").textContent = "Learned: " + learned().split("").join(" "); }
  var npRaf = 0, npLast = -2, pview = "after", cells = {}, npOn = null;
  function patSpans(p, state) {
    return p.split("").map(function (e, i) {
      var st = state(i), col = st === 2 ? "var(--utc)" : st === 1 ? "var(--acc)" : "var(--line)";
      return '<span style="display:inline-block;height:12px;width:' + (e === "." ? 12 : 36) + 'px;border-radius:6px;background:' + col + '"></span>';
    }).join("");
  }
  function npIdle() { $("tr_npl").textContent = ""; $("tr_npp").innerHTML = ""; $("tr_npt").textContent = ""; $("tr_npl").innerHTML = '<span class="dim" style="font-size:calc(14px*var(--ts,1));font-weight:400;line-height:20px;display:block">Press Play, or tap a character in the chart to hear it.</span>'; }
  function npShow() { $("tr_np").style.display = T.vm === "off" ? "none" : ""; }
  function npLoop() {
    if (!pctx || !pnode) return;
    var now = pctx.currentTime, ch = pnode.chars, i, cu = -1, dn = -1, tone = false, show;
    for (i = 0; i < ch.length; i++) { if (ch[i].s <= now) cu = i; if (ch[i].e <= now) dn = i; }
    if (cu >= 0) for (i = 0; i < ch[cu].el.length; i++) if (ch[cu].el[i].s <= now && now < ch[cu].el[i].e) tone = true;
    $("tr_nlamp").style.background = tone ? "var(--utc)" : "#33404f";
    show = pview === "during" ? cu : pview === "after" ? dn : -1;
    if (pview !== "off") {
      if (show >= 0) {
        var c = ch[show], st = function (k) { return pview === "after" || now >= c.el[k].e ? 1 : (now >= c.el[k].s ? 2 : 0); };
        if (show !== npLast) { $("tr_npl").textContent = c.c; npLast = show; }
        $("tr_npp").innerHTML = patSpans(c.p, st);
        var tr = "", k; for (k = Math.max(0, (pview === "after" ? dn : cu) - 11); k <= (pview === "after" ? dn : cu); k++) tr += ch[k].c + (ch[k].sp ? "  " : " ");
        $("tr_npt").textContent = tr;
      } else if (npLast !== -1) { $("tr_npl").textContent = ""; $("tr_npp").innerHTML = ""; $("tr_npt").textContent = ""; npLast = -1; }
    }
    var hc = cu >= 0 && now < ch[cu].e + 0.15 ? ch[cu].c : null;
    if (hc !== npOn) { if (npOn && cells[npOn]) cells[npOn].style.background = ""; if (hc && cells[hc]) cells[hc].style.background = "var(--line)"; npOn = hc; }
    npRaf = requestAnimationFrame(npLoop);
  }
  function stopPlay() {
    cancelAnimationFrame(npRaf); $("tr_nlamp").style.background = "#33404f"; if (npOn && cells[npOn]) cells[npOn].style.background = ""; npOn = null;
    clearTimeout(pTimer);
    if (pnode) { try { pnode.osc.stop(); } catch (e) {} try { pnode.gain.gain.cancelScheduledValues(0); pnode.gain.gain.value = 0; } catch (e) {} pnode = null; }
    if (pctx) { try { pctx.close(); } catch (e) {} pctx = null; }
    $("tr_play").textContent = "Play";
  }
  function playText(text, force) {
    stopPlay(); pview = force || T.vm; $("tr_np").style.display = pview === "off" ? "none" : ""; npLast = -2;
    var AC = window.AudioContext || window.webkitAudioContext; pctx = new AC();
    if (pctx.state === "suspended") pctx.resume();
    var o = { wpm: T.w, eff: Math.min(T.e, T.w), pitch: T.p, vol: 0.5 };
    pnode = schedule(pctx, pctx.destination, text, o, pctx.currentTime + 0.5);
    status("Listening. Type what you hear."); if (pview !== "off") { $("tr_npl").textContent = ""; $("tr_npp").innerHTML = ""; $("tr_npt").textContent = ""; npRaf = requestAnimationFrame(npLoop); }
    var ms = (pnode.end - pctx.currentTime) * 1000 + 300;
    pTimer = setTimeout(function () { stopPlay(); status("Done. Press Check when you are ready."); }, ms);
  }
  function renderChart() {
    var S = T.st || {}, lv = clamp(T.lv, 2, KOCH.length), h = "";
    KOCH.split("").forEach(function (c, i) {
      var s = S[c], col = "var(--line)";
      if (s && s.n >= 3) { var a = 1 - s.m / s.n; col = a >= 0.9 ? "var(--ok)" : a >= 0.7 ? "#e3b341" : "var(--bad)"; }
      h += '<button data-c="' + esc(c) + '" style="padding:6px 2px;border:2px solid ' + col + ';opacity:' + (i < lv ? 1 : 0.4) + ';display:flex;flex-direction:column;align-items:center;gap:2px"><span style="font-size:calc(20px*var(--ts,1));font-weight:700">' + esc(c) + '</span><span class="dim" style="font-size:calc(14px*var(--ts,1));letter-spacing:1px">' + REV[c].replace(/\./g, "\u00b7").replace(/-/g, "\u2013") + '</span></button>';
    });
    var ch = $("tr_chart"); ch.innerHTML = h; cells = {}; [].forEach.call(ch.children, function (b) { cells[b.dataset.c] = b; });
  }
  $("tr_chart").onclick = function (e) { var b = e.target.closest ? e.target.closest("button") : null; if (b && b.dataset.c) { playText(b.dataset.c, "during"); $("tr_play").textContent = "Pause"; status("Playing " + b.dataset.c); } };
  $("tr_cd").open = !!T.co; $("tr_cd").ontoggle = function () { T.co = this.open; save(); };
  $("tr_vm").value = T.vm; $("tr_vm").onchange = function () { T.vm = this.value; save(); npShow(); if (!pctx) npIdle(); };
  function intro(c) { playText(c + " " + c + " " + c, "during"); $("tr_play").textContent = "Pause"; status("New character: " + c); }
  function newItem() {
    cur = { text: makeText(T.k, T.n), scored: false };
    $("tr_ans").value = ""; $("tr_res").innerHTML = ""; return cur;
  }
  $("tr_play").onclick = function () { if (pctx) { stopPlay(); status("Stopped"); return; } if (!cur || cur.scored) newItem(); $("tr_res").innerHTML = ""; playText(cur.text); $("tr_play").textContent = "Pause"; $("tr_ans").focus(); };
  $("tr_rep").onclick = function () { if (cur) { playText(cur.text); $("tr_play").textContent = "Pause"; } };
  $("tr_stop").onclick = function () { stopPlay(); status("Stopped"); };
  $("tr_nx").onclick = function () { stopPlay(); newItem(); playText(cur.text); $("tr_play").textContent = "Pause"; $("tr_ans").focus(); };
  ["k", "lv", "n", "w", "e"].forEach(function (k) {
    var el = $("tr_" + (k === "k" ? "ck" : k)); el.onchange = function () { T[k] = k === "k" ? this.value : +this.value; if (k === "w" && T.e > T.w) { T.e = T.w; $("tr_e").value = T.e; } save(); if (k === "lv") { learnedLine(); renderChart(); } if (k === "k" || k === "lv" || k === "n") { cur = null; } };
  });
  $("tr_p").onchange = function () { T.p = clamp(parseFloat(this.value) || 650, 300, 1000); this.value = T.p; save(); };
  function trouble() {
    var S = T.st || {}, rows = Object.keys(S).filter(function (c) { return S[c].n >= 3 && S[c].m / S[c].n > 0.2; }).sort(function (a, b) { return S[b].m / S[b].n - S[a].m / S[a].n; }).slice(0, 8);
    $("tr_tc").innerHTML = rows.length ? '<div class="dim" style="font-size:calc(12px*var(--ts,1))">TROUBLE CHARACTERS</div><div style="font-family:ui-monospace,Menlo,Consolas,monospace;font-size:calc(16px*var(--ts,1));margin-top:4px">' + rows.map(function (c) { return esc(c) + ' <span class="dim" style="font-size:calc(12px*var(--ts,1))">' + Math.round(100 * (1 - S[c].m / S[c].n)) + '%</span>'; }).join("&nbsp;&nbsp; ") + '</div><button id="tr_rst" style="margin-top:6px;padding:4px 10px">Reset scores</button>' : "";
    var b = $("tr_rst"); if (b) b.onclick = function () { T.st = {}; save(); trouble(); renderChart(); };
  }
  $("tr_chk").onclick = function () {
    if (!cur) { status("Press Play first."); return; }
    stopPlay();
    var a = align(norm(cur.text).split(""), norm($("tr_ans").value).split("")), n = a.res.length, acc = n ? a.ok / n : 0;
    if (!cur.scored) {
      cur.scored = true; var S = T.st = T.st || {};
      a.res.forEach(function (r) { var o = S[r.c] = S[r.c] || { n: 0, m: 0 }; o.n++; if (r.st !== "ok") o.m++; });
      save();
    }
    var msg = Math.round(acc * 100) + "% correct (" + a.ok + " of " + n + " characters)";
    var more = acc >= 0.9 && T.k === "groups" && T.lv < KOCH.length ? ' <button id="tr_up" style="padding:4px 10px;margin-left:6px">Add the next character</button>' : "";
    $("tr_res").innerHTML = '<div style="font-weight:600">' + msg + more + '</div><div class="dim" style="font-size:calc(12px*var(--ts,1));margin-top:8px">WHAT WAS SENT</div><div style="font-family:ui-monospace,Menlo,Consolas,monospace;font-size:calc(18px*var(--ts,1));word-break:break-word">' + showAlign(a, cur.text) + '</div>';
    var up = $("tr_up"); if (up) up.onclick = function () { T.lv++; $("tr_lv").value = T.lv; save(); learnedLine(); cur = null; $("tr_res").innerHTML = '<div class="dim">Added <b>' + esc(KOCH[T.lv - 1]) + '</b>. Listen to it a few times, then press Play for a new set.</div>'; renderChart(); intro(KOCH[T.lv - 1]); };
    trouble(); renderChart(); status("");
  };

  /* ---------- send practice ---------- */
  var ctx = null, stream = null, src = null, gainN = null, bus = null, ana = null, proc = null, mute = null, dec = null, running = false, mx = 0, iv = 0, fbuf = null,
      candN = 0, lastCand = 0, decArr = [], marks = [], gaps = [], target = "", lastKey = 0, checked = false, startedAt = 0, demoSrc = null;

  function stopSend() {
    var was = running; running = false; clearInterval(iv);
    try { if (demoSrc) demoSrc.stop(); } catch (e) {} demoSrc = null;
    if (stream) { stream.getTracks().forEach(function (t) { t.stop(); }); stream = null; }
    try { if (proc) proc.onaudioprocess = null; } catch (e) {}
    if (ctx) { try { ctx.close(); } catch (e) {} }
    ctx = src = gainN = bus = ana = proc = mute = null; dec = null; fbuf = null;
    $("tr_go").textContent = "Start listening"; $("tr_go").classList.add("on"); $("tr_lamp").style.background = "#33404f"; $("tr_lvl").style.width = "0";
    if (was) status("Stopped");
  }
  function newTarget() {
    target = T.sk === "free" ? "" : makeText(T.sk === "chars" ? "groups" : T.sk, T.sk === "chars" ? 3 : T.sk === "words" ? 3 : 4);
    $("tr_tgt").textContent = target || "Key anything you like.";
    clearAttempt();
  }
  var tl = [];
  function drawScope() {
    var cv = $("tr_scope"), g = cv.getContext("2d"), W = cv.width, H = cv.height, i, total = 0, x, sk = 0, d, ideal, r, col, y;
    g.clearRect(0, 0, W, H);
    if (!tl.length) { g.fillStyle = "#8fa3bd"; g.font = "14px sans-serif"; g.fillText("Key a few letters to see your timing here.", 12, H / 2 + 5); return; }
    tl.forEach(function (s) { total += s.d; });
    var view = Math.max(3000, Math.min(total, 14000)), scale = (W - 8) / view; sk = Math.max(0, total - view);
    var thr = dec ? dec.thr : 150, dits = marks.filter(function (m) { return m < thr; }), unit = dits.length >= 2 ? med(dits) : (dec ? dec.dit : 80), wthr = Math.max(5.5 * unit, 0);
    var acc = 0;
    function color(rt) { return rt >= 0.75 && rt <= 1.3 ? "#7fd4a0" : rt >= 0.55 && rt <= 1.6 ? "#e3b341" : "#e58a8a"; }
    g.strokeStyle = "rgba(143,163,189,.35)"; g.lineWidth = 1; g.beginPath(); g.moveTo(0, 54.5); g.lineTo(W, 54.5); g.stroke();
    for (i = 0; i < tl.length; i++) {
      d = tl[i].d; x = (acc - sk) * scale + 4; acc += d;
      if (x + d * scale < 0) continue;
      if (tl[i].t === "m") { ideal = (d >= thr ? 3 : 1) * unit; y = 12; r = d / ideal; }
      else { ideal = d < 2 * unit ? unit : d < wthr ? 3 * unit : 7 * unit; y = 62; r = d / ideal; }
      col = color(r);
      g.fillStyle = col; g.globalAlpha = tl[i].t === "m" ? 1 : 0.8; g.fillRect(x, y, Math.max(2, d * scale), tl[i].t === "m" ? 34 : 24); g.globalAlpha = 1;
      g.strokeStyle = "rgba(230,237,245,.75)"; g.lineWidth = 1; g.setLineDash([3, 2]); g.strokeRect(x + 0.5, y - 3 + 0.5, Math.max(2, ideal * scale), (tl[i].t === "m" ? 34 : 24) + 6); g.setLineDash([]);
    }
  }
  function clearAttempt() {
    tl = []; drawScope();
    decArr = []; marks = []; gaps = []; checked = false; $("tr_dec").textContent = ""; $("tr_sr").innerHTML = "";
    if (dec) dec.forget();
  }
  function showDecoded() { $("tr_dec").innerHTML = decArr.map(function (x) { return x.c === " " ? " " : x.u ? '<span style="opacity:.55;font-style:italic">' + esc(x.c) + '</span>' : esc(x.c); }).join(""); }
  function onChar(c, unc) {
    if (c === "\n") c = " ";
    if (c === " " && (!decArr.length || decArr[decArr.length - 1].c === " ")) return;
    decArr.push({ c: c, u: unc }); showDecoded();
  }
  function onEv(t, d) {
    if (checked) return;
    lastKey = performance.now();
    if (t === "m") marks.push(d); else if (marks.length) gaps.push(d);
    if (t === "m" || marks.length) { tl.push({ t: t, d: d }); drawScope(); }
  }
  function buildSend() {
    var AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC(); bus = ctx.createGain(); gainN = ctx.createGain(); gainN.gain.value = Math.pow(10, (C.gain || 0) / 20); gainN.connect(bus);
    ana = ctx.createAnalyser(); ana.fftSize = 8192; ana.smoothingTimeConstant = 0.4; ana.minDecibels = -120;
    proc = ctx.createScriptProcessor(2048, 1, 1); mute = ctx.createGain(); mute.gain.value = 0;
    dec = new Dec(ctx.sampleRate, onChar); dec.f = C.tone || 650; dec.setBw(120); dec.sq = 9; dec.onEv = onEv;
    applySpeed();
    proc.onaudioprocess = function (e) {
      var x = e.inputBuffer.getChannelData(0), i, m = 0, v; for (i = 0; i < x.length; i++) { v = x[i] < 0 ? -x[i] : x[i]; if (v > m) m = v; }
      if (m > mx) mx = m; dec.process(x);
    };
    bus.connect(ana); bus.connect(proc); proc.connect(mute); mute.connect(ctx.destination);
  }
  function applySpeed() {
    if (!dec) return; dec.auto = T.sa === "1"; dec.wpm = T.sw; if (!dec.auto) { dec.dit = 1200 / T.sw; dec.thr = 1.9 * dec.dit; dec.wthr = 5.5 * dec.dit; }
    $("tr_sw").style.display = dec.auto ? "none" : "";
  }
  function begin() {
    running = true; startedAt = performance.now(); mx = 0; candN = 0; lastKey = performance.now();
    $("tr_go").textContent = "Stop listening"; $("tr_go").classList.remove("on");
    clearInterval(iv); iv = setInterval(tick, 120);
    if (!target && T.sk !== "free") newTarget(); else clearAttempt();
  }
  function tick() {
    if (!running || !dec) return;
    var now = performance.now();
    $("tr_lamp").style.background = dec.st ? "#7fd4a0" : "#33404f";
    var lv = $("tr_lvl"); lv.style.width = clamp(mx, 0, 1) * 100 + "%"; lv.style.background = mx > 0.95 ? "var(--bad)" : mx > 0.7 ? "#e3b341" : "var(--ok)";
    if (ana) tune();
    var s = "Listening";
    if (now - startedAt < 800) s = "Getting ready..."; else if (now - startedAt > 4000 && mx < 0.004) s = "No sound heard. Check the input"; else if (!dec.sig) s = "Listening. Key up to start"; else s = "Hearing you";
    if (!demoSrc) status(s); mx = 0;
    $("tr_tone").textContent = Math.round(dec.f) + " Hz" + (dec.sig ? " | " + dec.wpmNow() + " WPM" : "");
    /* score automatically after a long pause */
    if (!checked && decArr.length && marks.length >= 3 && now - lastKey > 6000 && !dec.st) finish();
  }
  function tune() {
    var hz = ctx.sampleRate / ana.fftSize, nb = ana.frequencyBinCount, i;
    if (!fbuf || fbuf.length !== nb) fbuf = new Float32Array(nb);
    ana.getFloatFrequencyData(fbuf);
    var lo = Math.floor(300 / hz), hi = Math.ceil(1300 / hz), pb = lo, pv = -1e9, seg = Array.prototype.slice.call(fbuf, lo, hi).sort(function (a, b) { return a - b; }), m = seg[seg.length >> 1];
    for (i = lo; i <= hi; i++) if (fbuf[i] > pv) { pv = fbuf[i]; pb = i; }
    if (pv - m > 18) {
      var a = fbuf[pb - 1], b = fbuf[pb], c = fbuf[pb + 1], d = a - 2 * b + c, off = d ? 0.5 * (a - c) / d : 0, cand = (pb + clamp(off, -0.5, 0.5)) * hz;
      if (Math.abs(cand - lastCand) < 30) candN++; else candN = 1;
      lastCand = cand;
      if (candN >= 3 && Math.abs(cand - dec.f) > 12) { dec.forget(); dec.f = clamp(Math.round(cand), 300, 1300); C.tone = dec.f; }
    } else candN = 0;
  }
  function fillDevices() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
    navigator.mediaDevices.enumerateDevices().then(function (l) {
      var sel = $("tr_dev"), cur2 = C.dev || "", ins = l.filter(function (d) { return d.kind === "audioinput"; });
      sel.innerHTML = '<option value="">Default microphone / line in</option>' + ins.map(function (d, i) { return '<option value="' + esc(d.deviceId) + '">' + esc(d.label || "Input " + (i + 1)) + '</option>'; }).join("");
      sel.value = cur2; if (sel.value !== cur2) sel.value = "";
    }).catch(function () {});
  }
  function startSend() {
    stopSend();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.isSecureContext) { status("This browser can't use the microphone here. Open the app over https."); return; }
    if (window.CW && CW.stop) CW.stop();
    status("Asking for the microphone...");
    var a = { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 }; if (C.dev) a.deviceId = { exact: C.dev };
    navigator.mediaDevices.getUserMedia({ audio: a }).then(function (s) {
      stream = s; buildSend(); if (ctx.state === "suspended") ctx.resume();
      src = ctx.createMediaStreamSource(s); src.connect(gainN); begin(); fillDevices();
    }).catch(function (e) {
      var n = e && e.name;
      status(n === "NotAllowedError" || n === "SecurityError" ? "Microphone blocked. Allow it in your browser's site settings, then try again." : n === "NotFoundError" || n === "OverconstrainedError" ? "That input was not found. Choose another." : "Could not open the audio input.");
      if (n === "OverconstrainedError") { C.dev = ""; save(); $("tr_dev").value = ""; }
    });
  }

  /* timing report */
  function report() {
    var thr = dec ? dec.thr : 150, dits = marks.filter(function (m) { return m < thr; }), dahs = marks.filter(function (m) { return m >= thr; });
    if (dits.length < 4 || dahs.length < 2) return { enough: false };
    var dm = med(dits), hm = med(dahs), ratio = hm / dm, wthr = Math.max(5.5 * dm, dec && dec.wthr ? Math.min(dec.wthr, 12 * dm) : 0);
    var intra = gaps.filter(function (g) { return g < 2.0 * dm; }), chr = gaps.filter(function (g) { return g >= 2.0 * dm && g < wthr; }), word = gaps.filter(function (g) { return g >= wthr; });
    var near = dits.filter(function (m) { return m > 0.5 * dm && m < 1.8 * dm; }), mean = near.reduce(function (a, b) { return a + b; }, 0) / (near.length || 1);
    var sd = Math.sqrt(near.reduce(function (a, b) { return a + (b - mean) * (b - mean); }, 0) / (near.length || 1));
    return { enough: true, wpm: 1200 / dm, dit: dm, ratio: ratio, intra: intra.length >= 3 ? med(intra) / dm : null, chr: chr.length >= 2 ? med(chr) / dm : null, word: word.length >= 1 ? med(word) / dm : null, cv: mean ? sd / mean : 0, nd: dits.length, nh: dahs.length };
  }
  function tips(r) {
    var t = [];
    if (r.ratio < 2.4) t.push("Your dahs are only " + r.ratio.toFixed(1) + "x a dit. Hold them longer, about three times a dit.");
    else if (r.ratio > 3.8) t.push("Your dahs are " + r.ratio.toFixed(1) + "x a dit. They can be shorter, about three times a dit.");
    if (r.intra != null && r.intra > 1.7) t.push("The gaps inside letters are long (" + r.intra.toFixed(1) + " dits). Keep them to about one dit.");
    if (r.intra != null && r.intra < 0.6) t.push("The gaps inside letters are very short. Let each dit and dah stand apart.");
    if (r.chr != null && r.chr < 2.3) t.push("Letters are running together (" + r.chr.toFixed(1) + " dits between them). Pause about three dits between letters.");
    else if (r.chr != null && r.chr > 5) t.push("Long pauses between letters (" + r.chr.toFixed(1) + " dits). That is fine while learning. Tighten them as you get comfortable.");
    if (r.word != null && r.word < 5) t.push("Words are close together (" + r.word.toFixed(1) + " dits). Pause about seven dits between words.");
    if (r.cv > 0.25) t.push("Your dits vary in length. Aim for the same short tap each time.");
    if (!t.length) t.push("Nice, steady timing.");
    return t;
  }
  function f1(v) { return v == null ? "n/a" : v.toFixed(1); }
  function finish() {
    if (checked) return; checked = true;
    var words = decArr.map(function (x) { return x.c; }).filter(function (c) { return c !== " "; }), html = "";
    if (target) {
      var a = align(norm(target).split(""), words.join("").split("")), n = a.res.length, acc = n ? a.ok / n : 0;
      html += '<div style="font-weight:600">' + Math.round(acc * 100) + "% correct (" + a.ok + " of " + n + ' characters)</div><div class="dim" style="font-size:calc(12px*var(--ts,1));margin-top:8px">WHAT YOU WERE ASKED TO SEND</div><div style="font-family:ui-monospace,Menlo,Consolas,monospace;font-size:calc(18px*var(--ts,1));word-break:break-word">' + showAlign(a, target) + '</div>';
    }
    var r = report();
    if (r.enough) {
      html += '<div class="dim" style="font-size:calc(12px*var(--ts,1));margin-top:10px">YOUR TIMING</div><div style="font-size:calc(14px*var(--ts,1));line-height:1.6">Speed about <b>' + Math.round(r.wpm) + ' WPM</b> (dit ' + Math.round(r.dit) + ' ms). Dah / dit: <b>' + f1(r.ratio) + '</b> (aim 3). Gap inside letters: <b>' + f1(r.intra) + '</b> (aim 1). Between letters: <b>' + f1(r.chr) + '</b> (aim 3). Between words: <b>' + f1(r.word) + '</b> (aim 7).</div><ul style="margin:6px 0 0 18px;padding:0;font-size:calc(14px*var(--ts,1));line-height:1.5">' + tips(r).map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ul>";
    } else html += '<div class="dim" style="margin-top:8px;font-size:calc(13px*var(--ts,1))">Not enough keying to measure timing yet. Send a few more letters.</div>';
    $("tr_sr").innerHTML = html; status("Checked");
    TR.last = { r: r, text: words.join("") };
  }
  fillDevices();
  if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener("devicechange", fillDevices);
  $("tr_go").onclick = function () { running ? stopSend() : startSend(); };
  $("tr_sc").onclick = function () { if (!running && !decArr.length) { status("Start listening, then send something."); return; } if (!decArr.length) { $("tr_sr").innerHTML = '<div class="dim">Nothing heard yet.</div>'; return; } checked = false; finish(); };
  $("tr_sn").onclick = function () { newTarget(); };
  $("tr_scl").onclick = function () { clearAttempt(); };
  $("tr_sk").onchange = function () { T.sk = this.value; save(); newTarget(); };
  $("tr_sa").onchange = function () { T.sa = this.value; save(); applySpeed(); };
  $("tr_sw").onchange = function () { T.sw = clamp(parseFloat(this.value) || 12, 5, 40); this.value = T.sw; save(); applySpeed(); };
  $("tr_dev").onchange = function () { C.dev = this.value; save(); if (running && stream) startSend(); };
  $("tr_gain").oninput = function () { C.gain = +this.value; save(); $("tr_gv").textContent = (C.gain > 0 ? "+" : "") + C.gain + " dB"; if (gainN) gainN.gain.value = Math.pow(10, C.gain / 20); };

  /* demo: plays an example of imperfect straight-key sending into the decoder, so you can see the feedback without a radio */
  function runDemo(text, go) {
    go.lead = Math.max(go.lead || 0, 1.5);
    stopSend(); buildSend(); if (ctx.state === "suspended") ctx.resume();
    var sr = ctx.sampleRate, d = CWm.gen(text, go.wpm || 11, 650, sr, go), b = ctx.createBuffer(1, d.length, sr);
    b.copyToChannel(d, 0); demoSrc = ctx.createBufferSource(); demoSrc.buffer = b; demoSrc.connect(bus); demoSrc.start();
    demoSrc.onended = function () { setTimeout(function () { if (running && demoSrc) { finish(); } }, 1200); };
    begin(); if (target) $("tr_tgt").textContent = target; status("Demo: playing an example of sending");
  }
  $("tr_demo").onclick = function () {
    var text = target || "CQ DE " + (String(D.call || "").toUpperCase() || "KF5WZD") + " K";
    runDemo(text, { noise: 0.02, amp: 0.5, jitter: 0.22, dahr: 2.2, cg: 0.7, lead: 0.6, wpm: 11 });
  };

  /* ---------- init ---------- */
  $("tr_gain").value = C.gain; $("tr_gv").textContent = (C.gain > 0 ? "+" : "") + C.gain + " dB";
  $("tr_sa").value = T.sa; $("tr_sw").style.display = T.sa === "1" ? "none" : "";
  learnedLine(); trouble(); renderChart(); npShow(); npIdle(); drawScope(); setMode(T.m);
  newTarget();

  window.TR = {
    stop: function () { stopPlay(); stopSend(); },
    align: align, schedule: schedule, makeText: makeText, last: null,
    render: function (text, o, sr) {
      var len = Math.ceil((text.length / 5 * 60 / Math.min(o.eff || o.wpm, o.wpm) * 1.5 + 4) * sr), oc = new OfflineAudioContext(1, len, sr), n = schedule(oc, oc.destination, text, o, 0.3);
      return oc.startRendering().then(function (buf) { return buf.getChannelData(0); });
    },
    dbg: function () { return { marks: marks.slice(), gaps: gaps.slice(), dec: decArr.map(function (x) { return x.c; }).join(""), target: target, d: dec && { thr: dec.thr, dit: dec.dit } }; },
    cur: function () { return cur; }, finish: finish, runDemo: runDemo, setTarget: function (t) { target = t; $("tr_tgt").textContent = t; }
  };
})();
