/* Liquidationskarte, Käufe und Verkäufe, Orderbuch. Öffnet sich über die Kachel „Terminmarkt“.
   Die Liquidationskarte ist eine Schätzung: Steigt die Zahl der offenen Kontrakte, nimmt das Modell an,
   dass zu diesem Preis neue Longs und gleich viele Shorts entstanden sind, verteilt auf die Hebel. Kurzfristige Händler nutzen höhere Hebel, deshalb gibt es je Zeitraum eine eigene Annahme. */
function MB_TIEF(h) {
  "use strict";
  var RESERVE = 0.004;                      // Sicherheitsabstand der Börse, bevor sie schließt
  var RED = "#e8646a", GREEN = "#35b873", GOLD = "#e0a848", INK = "#eef0f2", SOFT = "#a3acb6", LINE = "#383e45", MIN = 60000;
  var SPAN = {
    tag:   { name: "1 Tag",   per: "5m", n: 288, step: 5 * MIN,   w: 0.06, fresh: 2 * MIN, lev: h.cfg.hebelTag || [[10, 0.1], [25, 0.35], [50, 0.3], [100, 0.25]], spot: "30m", spotN: 48, spotStep: 30 * MIN },
    monat: { name: "30 Tage", per: "2h", n: 360, step: 120 * MIN, w: 0.215, fresh: 10 * MIN, lev: h.cfg.hebelMonat || [[5, 0.1], [10, 0.3], [25, 0.3], [50, 0.2], [100, 0.1]], spot: "1d",  spotN: 30, spotStep: 1440 * MIN }
  };
  var range = h.load("tiefzeit", "tag"), view = h.load("tiefbild", "balken"); if (!SPAN[range]) range = "tag";
  var box = null, C = { liq: {}, spot: {}, book: null }, timer, hover = {};

  /* ---------- Daten ---------- */
  function get(kind, key, max, load) {
    var c = kind === "book" ? C.book : C[kind][key];
    if (c && (c.busy || Date.now() - c.t < max)) return;
    var n = { busy: true, t: 0, v: c && c.v }; put(n);
    load(function (v) { put({ t: Date.now(), v: v }); draw(kind); }, function () { put({ t: Date.now() - max + 30000, v: n.v, bad: true }); draw(kind); });
    function put(x) { if (kind === "book") C.book = x; else C[kind][key] = x; }
  }
  function fetchAll() {
    if (!box || document.hidden) return; var s = SPAN[range], k = range;
    get("liq", k, s.fresh, function (ok, bad) {
      var F = "https://fapi.binance.com/";
      h.getJSON(F + "fapi/v1/klines?symbol=BTCUSDT&interval=" + s.per + "&limit=" + s.n, function (a) {
        h.getJSON(F + "futures/data/openInterestHist?symbol=BTCUSDT&period=" + s.per + "&limit=" + s.n, function (b) {
          if (a.length < 20 || b.length < 20) return bad(); ok(model(a, b, s));
        }, bad);
      }, bad);
    });
    var S = "https://data-api.binance.vision/api/v3/";
    get("spot", k, 5 * MIN, function (ok, bad) {
      h.getJSON(S + "klines?symbol=BTCUSDT&interval=" + s.spot + "&limit=" + s.spotN, function (a) {
        if (!a.length) return bad(); ok(a.map(function (e) { return { t: e[0], buy: +e[10], sell: e[7] - e[10] }; }));   // von Käufern bzw. Verkäufern ausgelöst, in Dollar
      }, bad);
    });
    get("book", "", 55000, function (ok, bad) {
      h.getJSON(S + "depth?symbol=BTCUSDT&limit=5000", function (j) {
        function side(l) { return l.map(function (e) { return [+e[0], e[0] * e[1]]; }); }
        if (!j.bids.length || !j.asks.length) return bad(); ok({ b: side(j.bids), a: side(j.asks) });
      }, bad);
    });
  }

  /* ---------- Schätzmodell ---------- */
  function model(kl, oi, s) {
    var at = {}, p = +kl[kl.length - 1][4], lo = p * (1 - s.w), hi = p * (1 + s.w), i;
    oi.forEach(function (o) { at[Math.round(o.timestamp / s.step)] = +o.sumOpenInterest; });
    kl.forEach(function (k) { lo = Math.min(lo, k[3] * 0.985); hi = Math.max(hi, k[2] * 1.015); });
    var N = 600, d = (hi - lo) / N, L = new Float64Array(N), S = new Float64Array(N), every = Math.ceil(kl.length / 120), cols = [], path = [], prev = null;
    function add(a, price, q) { var x = Math.floor((price - lo) / d); if (x >= 0 && x < N) a[x] += q; }
    kl.forEach(function (k, n) {
      var top = +k[2], low = +k[3], now = at[Math.round(k[0] / s.step) + 1], x;
      for (x = 0; x < N; x++) { var c = lo + (x + 0.5) * d; if (c >= low) L[x] = 0; if (c <= top) S[x] = 0; }   // vom Kurs erreicht: aufgelöst
      if (now && prev) {
        if (now < prev) for (x = 0; x < N; x++) { L[x] *= now / prev; S[x] *= now / prev; }                   // Positionen geschlossen
        else s.lev.forEach(function (z) {
          for (var j = 0; j < 5; j++) {                                                                     // Einstieg irgendwo in der Kerze
            var e = low + (top - low) * (j + 0.5) / 5, q = (now - prev) * z[1] / 5;
            add(L, e * (1 - 1 / z[0] + RESERVE), q); add(S, e * (1 + 1 / z[0] - RESERVE), q);
          }
        });
      }
      if (now) prev = now;
      path.push([+k[0], +k[4]]);
      if (n % every === 0 || n === kl.length - 1) { var m = new Float32Array(N); for (x = 0; x < N; x++) m[x] = L[x] + S[x]; cols.push(m); }
    });
    // Reste der laufenden Kerze auf der falschen Seite des Kurses weglassen
    for (i = 0; i < N; i++) { if (lo + i * d >= p) L[i] = 0; else S[i] = 0; }
    return { p: p, lo: lo, d: d, N: N, L: L, S: S, cols: cols, path: path };
  }

  /* ---------- Zeichnen ---------- */
  function k() { return h.cur() === "usd" ? 1 : 1 / (h.rate() || 1); }
  function mio(v, short) {                  // Dollarbetrag in der gewählten Währung
    v *= k(); var a = Math.abs(v), t = a >= 1e9 ? h.num(v / 1e9, 2) + " Mrd." : h.num(v / 1e6, a >= 1e8 ? 0 : 1) + " Mio.";
    return short ? t : t + "\u00a0" + (h.cur() === "usd" ? "$" : "€");
  }
  function price(v) { return h.num(v, 0) + "\u00a0" + (h.cur() === "usd" ? "$" : "€"); }
  function nice(x) { var e = Math.pow(10, Math.floor(Math.log(x) / Math.LN10)), m = x / e; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * e; }
  function stage(cv) {
    var W = cv.clientWidth, H = cv.clientHeight, r = window.devicePixelRatio || 1; if (!W || !H) return null;
    if (cv.width !== Math.round(W * r) || cv.height !== Math.round(H * r)) { cv.width = Math.round(W * r); cv.height = Math.round(H * r); }
    var g = cv.getContext("2d"); g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, W, H); g.font = "13px Plex,-apple-system,sans-serif"; g.textBaseline = "middle"; g.W = W; g.H = H; return g;
  }
  function note(cv, s) { var g = stage(cv); if (!g) return; g.fillStyle = SOFT; g.font = "15px Plex,-apple-system,sans-serif"; g.textAlign = "center"; g.fillText(s, g.W / 2, g.H / 2); }
  function yAxis(g, top, h2, max, W) {      // zwei Hilfslinien mit Beschriftung rechts
    var s = nice(max * k() / 2.4) / k(); g.textAlign = "left";
    for (var v = s; v <= max * 1.001; v += s) { var y = Math.round(top + h2 - v / max * h2) + 0.5; g.strokeStyle = LINE; g.lineWidth = 1; g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); g.fillStyle = SOFT; g.fillText(mio(v, true), W + 8, y); }
  }
  function xPrices(g, lo, hi, W, y) {
    var s = nice((hi - lo) / Math.max(3, W / 110)); g.textAlign = "center"; g.fillStyle = SOFT;
    for (var v = Math.ceil(lo / s) * s; v < hi; v += s) { var x = (v - lo) / (hi - lo) * W; if (x > 28 && x < W - 28) g.fillText(h.num(v, 0), x, y); }
  }
  function marker(g, x, y0, y1, label, W) {
    g.strokeStyle = GOLD; g.lineWidth = 1.5; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y1); g.stroke(); g.setLineDash([]);
    g.font = "600 13px Plex,-apple-system,sans-serif"; g.fillStyle = GOLD; g.textAlign = x > W - 90 ? "right" : "left"; g.fillText(label, x + (x > W - 90 ? -6 : 6), y0 + 7); g.font = "13px Plex,-apple-system,sans-serif";
  }
  // Feine Stufen des Modells zu runden Preisstufen in der gewählten Währung zusammenfassen
  function bins(m, w) {
    var f = k(), p = m.p * f, step = nice(2 * w * p / 110), a = Math.floor(p * (1 - w) / step), n = Math.ceil(p * (1 + w) / step) - a, o = [], i;
    for (i = 0; i < n; i++) o.push({ lo: (a + i) * step, long: 0, short: 0 });
    for (i = 0; i < m.N; i++) { var c = m.lo + (i + 0.5) * m.d, b = o[Math.floor(c * f / step) - a]; if (b) { b.long += m.L[i] * c; b.short += m.S[i] * c; } }
    var s = 0; for (i = n - 1; i >= 0; i--) { s += o[i].long; o[i].cl = s; } s = 0; for (i = 0; i < n; i++) { s += o[i].short; o[i].cs = s; }
    return { l: o, step: step, p: p, lo: a * step, hi: (a + n) * step };
  }
  function off(v, p) { var r = (v / p - 1) * 100; return (r > 0 ? "+" : "") + h.num(r, 1) + "\u00a0%"; }

  function drawLiq() {
    var c = C.liq[range], cv = box.liq; box.liqLegend.hidden = view !== "heat";
    if (!c || !c.v) { box.liqText.textContent = " "; return note(cv, c && c.bad ? "Der Terminmarkt von Binance ist gerade nicht erreichbar." : "Karte wird berechnet …"); }
    var b = bins(c.v, SPAN[range].w); say(b); if (view === "heat") return heat(cv, c.v);
    var g = stage(cv); if (!g) return; var W = g.W - 76, bot = 20, H1 = Math.round((g.H - bot) * 0.66), y2 = H1 + 24, H2 = g.H - bot - y2, max = 0, bw = W / b.l.length;
    b.l.forEach(function (e) { max = Math.max(max, e.long, e.short); }); max = max * 1.08 || 1;
    var tot = Math.max(b.l[0].cl, b.l[b.l.length - 1].cs) * 1.05 || 1;
    yAxis(g, 16, H1 - 16, max, W); yAxis(g, y2, H2, tot, W);
    b.l.forEach(function (e, i) {
      [["long", RED], ["short", GREEN]].forEach(function (s) { var v = e[s[0]]; if (!v) return; var hh = Math.max(1, v / max * (H1 - 16)); g.fillStyle = s[1]; g.globalAlpha = hover.liq === undefined || hover.liq === i ? 1 : 0.55; g.fillRect(i * bw + 0.5, H1 - hh, Math.max(1, bw - 1.5), hh); });
    });
    g.globalAlpha = 1; var px = (b.p - b.lo) / (b.hi - b.lo) * W;
    [["cl", RED, "rgba(232,100,106,.2)", 0, px], ["cs", GREEN, "rgba(53,184,115,.2)", px, W]].forEach(function (s) {
      var pts = []; b.l.forEach(function (e, i) { var x = (i + 0.5) * bw; if (e[s[0]] && x >= s[3] - bw && x <= s[4] + bw) pts.push([Math.min(s[4], Math.max(s[3], x)), y2 + H2 - e[s[0]] / tot * H2]); }); if (!pts.length) return;
      if (s[0] === "cl") pts.push([px, y2 + H2]); else pts.unshift([px, y2 + H2]);
      g.beginPath(); pts.forEach(function (q) { g.lineTo(q[0], q[1]); }); g.strokeStyle = s[1]; g.lineWidth = 2; g.lineJoin = "round"; g.stroke();
      g.lineTo(pts[pts.length - 1][0], y2 + H2); g.lineTo(pts[0][0], y2 + H2); g.closePath(); g.fillStyle = s[2]; g.fill();
    });
    g.strokeStyle = "#59626c"; g.lineWidth = 1; g.beginPath(); g.moveTo(0, H1 + 0.5); g.lineTo(W, H1 + 0.5); g.moveTo(0, y2 + H2 + 0.5); g.lineTo(W, y2 + H2 + 0.5); g.stroke();
    g.fillStyle = SOFT; g.textAlign = "left"; g.fillText("Je Preisstufe: rot Longs, grün Shorts", 0, 7); g.fillText("Zusammengezählt ab dem aktuellen Preis", 0, H1 + 13);
    marker(g, px, 0, y2 + H2, price(b.p), W); xPrices(g, b.lo, b.hi, W, g.H - 8);
    cv.pick = function (x) { var i = Math.floor(x / bw); return b.l[i] ? i : undefined; };
  }
  function say(b) {
    var t = box.liqText, i = view === "balken" ? hover.liq : undefined, e = b.l[i];
    if (e) {
      var mid = e.lo + b.step / 2, down = mid < b.p;
      t.textContent = h.num(e.lo, 0) + " bis " + price(e.lo + b.step) + " (" + off(mid, b.p) + "): " + mio(down ? e.long : e.short) + (down ? " Longs" : " Shorts") + ", bis dahin zusammen " + mio(down ? e.cl : e.cs); return;
    }
    function zone(key) { var m = -1, v = 0; b.l.forEach(function (q, j) { var s = q[key] + (b.l[j - 1] ? b.l[j - 1][key] : 0) + (b.l[j + 1] ? b.l[j + 1][key] : 0); if (s > v) { v = s; m = j; } }); return m < 0 ? "keine" : price(b.l[m].lo + b.step / 2) + " (" + off(b.l[m].lo + b.step / 2, b.p) + ")"; }
    t.textContent = "Größte Zone darunter, Longs: " + zone("long") + ". Darüber, Shorts: " + zone("short") + ".";
  }

  // Farbskala der Heatmap: dunkel = wenig, gelb = viel
  var RAMP = [[24, 27, 36], [58, 32, 92], [126, 37, 110], [196, 60, 78], [240, 122, 42], [252, 222, 90]];
  function hue(v) { v = Math.max(0, Math.min(0.9999, v)) * (RAMP.length - 1); var i = Math.floor(v), f = v - i, a = RAMP[i], b = RAMP[i + 1]; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]; }
  function heat(cv, m) {
    var g = stage(cv); if (!g) return; cv.pick = null; var W = g.W - 76, H = g.H - 20, n = m.cols.length, R = 150, q = m.N / R, img = document.createElement("canvas"), all = [], v, x, y;
    img.width = n; img.height = R; var ig = img.getContext("2d"), d = ig.createImageData(n, R), val = new Float32Array(n * R);
    for (x = 0; x < n; x++) for (y = 0; y < R; y++) { v = 0; for (var j = 0; j < q; j++) v += m.cols[x][y * q + j]; val[(R - 1 - y) * n + x] = v; if (v) all.push(v); }
    all.sort(function (a, b) { return a - b; }); var top = all[Math.floor(all.length * 0.985)] || 1;
    for (x = 0; x < n * R; x++) { var c = hue(Math.sqrt(val[x] / top)); d.data[x * 4] = c[0]; d.data[x * 4 + 1] = c[1]; d.data[x * 4 + 2] = c[2]; d.data[x * 4 + 3] = 255; }
    ig.putImageData(d, 0, 0); g.imageSmoothingEnabled = false; g.drawImage(img, 0, 0, W, H);
    var hi = m.lo + m.N * m.d, f = k(), t0 = m.path[0][0], t1 = m.path[m.path.length - 1][0]; function Y(pr) { return (hi - pr) / (hi - m.lo) * H; }
    g.beginPath(); m.path.forEach(function (e) { g.lineTo((e[0] - t0) / (t1 - t0) * W, Y(e[1])); }); g.lineJoin = "round"; g.strokeStyle = "rgba(0,0,0,.55)"; g.lineWidth = 5; g.stroke(); g.strokeStyle = "#fff"; g.lineWidth = 2; g.stroke();
    var s = nice((hi - m.lo) * f / Math.max(3, H / 46)), py = Y(m.p); g.textAlign = "left"; g.fillStyle = SOFT;
    for (v = Math.ceil(m.lo * f / s) * s; v < hi * f; v += s) { y = Y(v / f); if (y > 8 && y < H - 6 && Math.abs(y - py) > 15) g.fillText(h.num(v, 0), W + 8, y); }
    g.font = "600 13px Plex,-apple-system,sans-serif"; g.fillStyle = GOLD; g.fillText(price(m.p * f), W + 8, py); g.font = "13px Plex,-apple-system,sans-serif"; times(g, t0, t1, W, g.H - 8);
  }
  function times(g, t0, t1, W, y) {
    g.textAlign = "center"; g.fillStyle = SOFT;
    if (range === "tag") {                  // volle Stunden
      var st = W < 420 ? 6 : W < 900 ? 4 : 3, a = new Date(t0); a.setMinutes(0, 0, 0);
      for (a = a.getTime(); a <= t1; a += 60 * MIN) { var X = (a - t0) / (t1 - t0) * W; if (new Date(a).getHours() % st === 0 && X > 22 && X < W - 22) g.fillText(h.clock(a), X, y); }
      return;
    }
    var n = Math.max(3, Math.min(8, Math.floor(W / 110)));
    for (var i = 0; i < n; i++) { var d = new Date(t0 + (t1 - t0) * (i + 0.5) / n); g.fillText(d.getDate() + "." + (d.getMonth() + 1) + ".", W * (i + 0.5) / n, y); }
  }

  function drawSpot() {
    var c = C.spot[range], cv = box.spot, step = SPAN[range].spotStep;
    if (!c || !c.v) { box.spotText.textContent = " "; return note(cv, c && c.bad ? "Gerade nicht erreichbar." : "Wird geladen …"); }
    var l = c.v, B = 0, S = 0, max = 0; l.forEach(function (e) { B += e.buy; S += e.sell; max = Math.max(max, e.buy, e.sell); });
    var g = stage(cv); if (!g) return; var W = g.W - 76, H = g.H - 20, mid = Math.round(H / 2), bw = W / l.length, s = nice(max * k() / 1.4) / k(); while (s > max) s = nice(s * k() / 2.4) / k(); max *= 1.05;
    g.textAlign = "left"; [s, -s].forEach(function (v) { var y = Math.round(mid - v / max * mid) + 0.5; g.strokeStyle = LINE; g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); g.fillStyle = SOFT; g.fillText(mio(Math.abs(v), true), W + 8, y); });
    l.forEach(function (e, i) {
      g.globalAlpha = hover.spot === undefined || hover.spot === i ? 1 : 0.55; var w = Math.max(1, bw - 2);
      g.fillStyle = GREEN; g.fillRect(i * bw + 1, mid - e.buy / max * mid, w, e.buy / max * mid - 1); g.fillStyle = RED; g.fillRect(i * bw + 1, mid + 1, w, e.sell / max * mid - 1);
    });
    g.globalAlpha = 1; times(g, l[0].t, l[l.length - 1].t + step, W, g.H - 8);
    var e = l[hover.spot], d = e && new Date(e.t);
    box.spotText.textContent = e ? (range === "tag" ? h.clock(d) + " bis " + h.clock(e.t + step) + " Uhr" : d.getDate() + "." + (d.getMonth() + 1) + ".") + ": Käufe " + mio(e.buy) + ", Verkäufe " + mio(e.sell)
      : "Käufe " + mio(B) + " (" + h.num(B / (B + S) * 100, 1) + "\u00a0%), Verkäufe " + mio(S) + " (" + h.num(S / (B + S) * 100, 1) + "\u00a0%)";
    cv.pick = function (x) { var i = Math.floor(x / bw); return l[i] ? i : undefined; };
  }

  function drawBook() {
    var c = C.book, cv = box.book;
    if (!c || !c.v) { box.bookText.textContent = " "; return note(cv, c && c.bad ? "Gerade nicht erreichbar." : "Wird geladen …"); }
    var f = k(), b = c.v.b, a = c.v.a, p = (b[0][0] + a[0][0]) / 2, w = Math.min(0.02, 1 - b[b.length - 1][0] / p, a[a.length - 1][0] / p - 1), step = nice(2 * w * p * f / 60), i0 = Math.ceil(p * (1 - w) * f / step), n = Math.floor(p * (1 + w) * f / step) - i0, o = [], B = 0, S = 0, max = 0;
    for (var i = 0; i < n; i++) o.push({ lo: (i0 + i) * step, b: 0, a: 0 });
    b.forEach(function (e) { var q = o[Math.floor(e[0] * f / step) - i0]; if (q) { q.b += e[1]; B += e[1]; } }); a.forEach(function (e) { var q = o[Math.floor(e[0] * f / step) - i0]; if (q) { q.a += e[1]; S += e[1]; } });
    o.forEach(function (e) { max = Math.max(max, e.a, e.b); }); max *= 1.05;
    var g = stage(cv); if (!g) return; var W = g.W - 76, H = g.H - 20, bw = W / n, lo = i0 * step, hi = lo + n * step; yAxis(g, 16, H - 16, max, W);
    o.forEach(function (e, i) { g.globalAlpha = hover.book === undefined || hover.book === i ? 1 : 0.55; [["b", GREEN], ["a", RED]].forEach(function (s) { var hh = e[s[0]] / max * (H - 16); if (hh) { g.fillStyle = s[1]; g.fillRect(i * bw + 0.5, H - hh, Math.max(1, bw - 1.5), hh); } }); });
    g.globalAlpha = 1; marker(g, (p * f - lo) / (hi - lo) * W, 0, H, price(p * f), W); xPrices(g, lo, hi, W, g.H - 8);
    var e = o[hover.book]; box.bookText.textContent = e ? h.num(e.lo, 0) + " bis " + price(e.lo + step) + ": " + [e.b ? mio(e.b) + " Kaufaufträge" : "", e.a ? mio(e.a) + " Verkaufsaufträge" : ""].filter(Boolean).join(", ")
      : "Kaufen " + mio(B) + ", verkaufen " + mio(S) + " (±" + h.num(w * 100, 1) + "\u00a0%)";
    cv.pick = function (x) { var i = Math.floor(x / bw); return o[i] ? i : undefined; };
  }
  function draw(kind) { if (!box) return; if (!kind || kind === "liq") drawLiq(); if (!kind || kind === "spot") drawSpot(); if (!kind || kind === "book") drawBook(); }

  /* ---------- Aufbau ---------- */
  function seg(list, get, set, label) {
    var d = h.el("div", "seg"); d.setAttribute("role", "group"); d.setAttribute("aria-label", label);
    function mark() { [].forEach.call(d.children, function (b, i) { var on = list[i][0] === get(); b.className = on ? "on" : ""; b.setAttribute("aria-pressed", on); }); }
    list.forEach(function (e) { var b = h.el("button", "", e[1]); b.addEventListener("click", function () { set(e[0]); hover = {}; mark(); draw(); fetchAll(); }); d.appendChild(b); }); mark(); return d;
  }
  function card(root, cls, title, extra) {
    var s = h.el("section", cls), t = h.el("div", "cardhead"), x = h.el("div", "read"), c = document.createElement("canvas"); t.appendChild(h.el("h3", "", title)); extra.forEach(function (e) { t.appendChild(e); });
    s.appendChild(t); s.appendChild(x); s.appendChild(c); root.appendChild(s); return [x, c];
  }
  function touch(cv, key) {
    function at(e) { var i = cv.pick ? cv.pick(e.clientX - cv.getBoundingClientRect().left) : undefined; if (i !== hover[key]) { hover[key] = i; draw(key); } }
    cv.addEventListener("pointermove", at); cv.addEventListener("pointerdown", at); cv.addEventListener("pointerleave", function (e) { if (e.pointerType === "mouse") { hover[key] = undefined; draw(key); } });
  }
  function show(root) {
    hide(); var d = h.el("div", "deep"), a, b, c, leg = h.el("div", "ramp"); hover = {};
    leg.appendChild(h.el("span", "", "wenig")); leg.appendChild(h.el("i")); leg.appendChild(h.el("span", "", "viel"));
    root.appendChild(d);
    a = card(d, "map", "Liquidationskarte, Schätzung", [leg,
      seg([["balken", "Balken"], ["heat", "Heatmap"]], function () { return view; }, function (v) { view = v; h.save("tiefbild", v); }, "Darstellung"),
      seg([["tag", "1 Tag"], ["monat", "30 Tage"]], function () { return range; }, function (v) { range = v; h.save("tiefzeit", v); }, "Zeitraum")]);
    b = card(d, "", "Käufe und Verkäufe, Spot", []); c = card(d, "", "Wartende Aufträge, Spot", []);
    box = { liq: a[1], liqText: a[0], liqLegend: leg, spot: b[1], spotText: b[0], book: c[1], bookText: c[0] };
    touch(a[1], "liq"); touch(b[1], "spot"); touch(c[1], "book"); draw(); fetchAll(); timer = setInterval(fetchAll, 15000);
  }
  function hide() { clearInterval(timer); box = null; }
  return { show: show, hide: hide };
}
