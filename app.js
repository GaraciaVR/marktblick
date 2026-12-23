/* Marktblick. Bewusst in älterem JavaScript, damit es auf alten iPads läuft. */
(function () {
  "use strict";
  var CFG = MARKTBLICK, SIGN = { eur: "€", usd: "$" }, MIN = 60000, DAY = 86400000;
  function $(id) { return document.getElementById(id); }
  function load(k, d) { try { var v = JSON.parse(localStorage.getItem("mb_" + k)); return v === null ? d : v; } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem("mb_" + k, JSON.stringify(v)); } catch (e) {} }
  var cur = load("cur", CFG.startWaehrung); if (!SIGN[cur]) cur = "eur";
  var D = load("data", {});     // D.fear, D.dom … = {t: Zeit, v: Werte}
  var P = load("prices", {});   // P["BTC/EUR"] = {p, c, hi, lo}
  var live = false, open = null;

  /* ---------- Hilfen ---------- */
  function num(v, d) { return v.toLocaleString("de-DE", { minimumFractionDigits: d, maximumFractionDigits: d }).replace("-", "−"); }
  function money(p) { return num(p, p >= 10000 ? 0 : p >= 1 ? 2 : 4) + "\u00a0" + SIGN[cur]; }
  function pct(v, d) { return (v > 0 ? "+" : "") + num(v, d === undefined ? 2 : d) + "\u00a0%"; }
  function two(n) { return (n < 10 ? "0" : "") + n; }
  function clock(t) { var d = new Date(t); return two(d.getHours()) + ":" + two(d.getMinutes()); }
  function text(id, s) { var e = $(id); if (e.textContent !== s) e.textContent = s; }
  function sign(id, v, d) { var r = v == null ? 0 : +v.toFixed(d === undefined ? 2 : d) || 0; text(id, v == null ? "" : (r > 0 ? "▲ " : r < 0 ? "▼ " : "") + pct(r, d)); $(id).className = "chg" + (r > 0 ? " pos" : r < 0 ? " neg" : ""); }
  function facts(id, rows) {
    var box = $(id); box.textContent = "";
    rows.forEach(function (r) {
      var s = document.createElement("span"), a = document.createElement("em"), b = document.createElement("span");
      if (r[2]) { var k = document.createElement("s"); k.style.background = r[2]; a.appendChild(k); }
      a.appendChild(document.createTextNode(r[0])); b.textContent = r[1]; s.appendChild(a); s.appendChild(b); box.appendChild(s);
    });
  }
  function mark(id, share) { var m = $(id); m.style.left = Math.max(1, Math.min(99, share * 100)) + "%"; m.style.visibility = "visible"; }
  function last(a) { return a[a.length - 1]; }
  function mean(a) { return a.reduce(function (x, y) { return x + y; }, 0) / a.length; }
  function rate() { var q = P["EUR/USD"]; return q ? q.p : D.usd ? D.usd.v.eurusd : 0; }
  function big(usd, d) {                       // große Dollarbeträge in der gewählten Währung
    var v = cur === "usd" ? usd : rate() ? usd / rate() : 0;
    if (!v) return "…";
    return v >= 1e12 ? num(v / 1e12, 2) + " Bio. " + SIGN[cur] : num(v / 1e9, d || 0) + " Mrd. " + SIGN[cur];
  }
  function getJSON(url, ok, bad) {
    var x = new XMLHttpRequest(); x.open("GET", url); x.timeout = 25000;
    x.onload = function () { var j; if (x.status !== 200) return bad(); try { j = JSON.parse(x.responseText); } catch (e) { return bad(); } try { ok(j); } catch (e) { bad(); } };
    x.onerror = x.ontimeout = bad; x.send();
  }

  /* ---------- Live-Kurse: Kraken ---------- */
  var SYMS = [];
  ["BTC"].concat(CFG.leiste.map(function (c) { return c.kraken; })).forEach(function (k) { SYMS.push(k + "/EUR", k + "/USD"); });
  SYMS.push("EUR/USD");
  var ws = null, seen = 0, wait = 2000, timer;
  function connect() {
    clearTimeout(timer);
    if (ws) { ws.onclose = ws.onmessage = null; try { ws.close(); } catch (e) {} }
    live = false; seen = Date.now();
    try { ws = new WebSocket("wss://ws.kraken.com/v2"); } catch (e) { return again(); }
    ws.onopen = function () { ws.send(JSON.stringify({ method: "subscribe", params: { channel: "ticker", symbol: SYMS } })); };
    ws.onmessage = function (e) {
      seen = Date.now(); var m; try { m = JSON.parse(e.data); } catch (x) { return; }
      if (m.channel !== "ticker" || !m.data) return;
      live = true; wait = 2000;
      m.data.forEach(function (d) { P[d.symbol] = { p: d.last, c: d.change_pct, hi: d.high, lo: d.low, t: seen }; });
      queue();
    };
    ws.onclose = again;
  }
  function again() { live = false; queue(); clearTimeout(timer); timer = setTimeout(connect, wait); wait = Math.min(60000, wait * 2); }
  setInterval(function () { if (Date.now() - seen > 20000 && ws && ws.readyState < 2) { ws.onclose = null; again(); } }, 5000);
  function rest() {                         // Ersatz, falls die Live-Verbindung fehlt
    if (live || document.hidden) return;
    SYMS.forEach(function (s, i) {
      setTimeout(function () {
        if (live) return;
        getJSON("https://api.kraken.com/0/public/Ticker?pair=" + s.replace("BTC", "XBT").replace("/", ""), function (j) {
          for (var n in j.result) { var r = j.result[n]; P[s] = { p: +r.c[0], c: (r.c[0] / r.o - 1) * 100, hi: +r.h[1], lo: +r.l[1], t: Date.now() }; }
          queue();
        }, function () {});
      }, i * 400);
    });
  }

  /* ---------- Übrige Daten ---------- */
  function candles(pair, mins, n, ok, bad) {
    getJSON("https://api.kraken.com/0/public/OHLC?pair=" + pair + "&interval=" + mins, function (j) {
      var l = null; for (var k in j.result) if (k !== "last") l = j.result[k];
      if (!l || l.length < 2) return bad();
      ok(l.slice(-n).map(function (e) { return [e[0] * 1000, +e[4]]; }));
    }, bad);
  }
  function iso(t) { return new Date(t).toISOString().slice(0, 10); }
  function rsi(c, n) {
    var up = 0, dn = 0, i, d;
    for (i = 1; i <= n; i++) { d = c[i] - c[i - 1]; if (d > 0) up += d; else dn -= d; }
    up /= n; dn /= n;
    for (; i < c.length; i++) { d = c[i] - c[i - 1]; up = (up * (n - 1) + Math.max(d, 0)) / n; dn = (dn * (n - 1) + Math.max(-d, 0)) / n; }
    return dn === 0 ? 100 : 100 - 100 / (1 + up / dn);
  }
  // Keine echten Altcoins: Stablecoins, verpackte und gestakte Coins, Gold und Fonds
  var NOALT = /^(btc|usd.*|.*usd|.*usd.|dai|usds|usde|susde|eurc|frax|tusd|paxg|xaut|figr_heloc|buidl|ousg|w?btc.*|.*btc|w?st?eth|.*eth\d?|.*sol|wbnb|wtrx)$/i;
  function isAlt(c) {
    if (c.symbol === "eth" || c.symbol === "sol") return true;
    if (NOALT.test(c.symbol) || /wrapped|staked|bridged|restaked|treasury|fund|heloc/i.test(c.name)) return false;
    var m = c.price_change_percentage_30d_in_currency;
    return !(Math.abs(c.current_price - 1) < 0.03 && Math.abs(m || 0) < 1.5);
  }
  var JOBS = {
    week: { every: 10 * MIN, run: function (ok, bad) {
      candles("XBTEUR", 60, 168, function (e) { candles("XBTUSD", 60, 168, function (u) { ok({ eur: e, usd: u }); }, bad); }, bad);
    } },
    fear: { every: 60 * MIN, run: function (ok, bad) {
      getJSON("https://api.alternative.me/fng/?limit=31", function (j) { ok(j.data.map(function (d) { return [d.timestamp * 1000, +d.value]; }).reverse()); }, bad);
    } },
    dom: { every: 10 * MIN, run: function (ok, bad) {
      getJSON("https://api.coingecko.com/api/v3/global", function (j) {
        var m = j.data.market_cap_percentage, st = (m.usdt || 0) + (m.usdc || 0);
        ok({ btc: m.btc, eth: m.eth, st: st, rest: 100 - m.btc - m.eth - st, cap: j.data.total_market_cap.usd, chg: j.data.market_cap_change_percentage_24h_usd });
      }, bad);
    } },
    alt: { every: 30 * MIN, run: function (ok, bad) {
      getJSON("https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=100&page=1&price_change_percentage=30d", function (j) {
        var btc = j.filter(function (c) { return c.id === "bitcoin"; })[0].price_change_percentage_30d_in_currency;
        var l = j.filter(function (c) { return c.id !== "bitcoin" && isAlt(c) && c.price_change_percentage_30d_in_currency != null; }).slice(0, 50)
          .map(function (c) { return [c.symbol.toUpperCase(), c.price_change_percentage_30d_in_currency]; }).sort(function (a, b) { return b[1] - a[1]; });
        if (l.length < 20) return bad();
        ok({ btc: btc, n: l.length, win: l.filter(function (c) { return c[1] > btc; }).length, list: l });
      }, bad);
    } },
    usd: { every: 120 * MIN, run: function (ok, bad) {
      getJSON("https://api.frankfurter.dev/v1/" + iso(Date.now() - 190 * DAY) + "..?base=USD&symbols=EUR,JPY,GBP,CAD,SEK,CHF", function (j) {
        var l = Object.keys(j.rates).sort().map(function (d) {
          var r = j.rates[d];                // amtliche Gewichte des Dollar-Index
          return [Date.parse(d), 50.14348112 * Math.pow(r.EUR, 0.576) * Math.pow(r.JPY, 0.136) * Math.pow(r.GBP, 0.119) * Math.pow(r.CAD, 0.091) * Math.pow(r.SEK, 0.042) * Math.pow(r.CHF, 0.036)];
        });
        ok({ l: l, eurusd: 1 / j.rates[Object.keys(j.rates).sort().pop()].EUR });
      }, bad);
    } },
    cyc: { every: 60 * MIN, run: function (ok, bad) {
      candles("XBTUSD", 1440, 720, function (d) {
        candles("XBTUSD", 10080, 200, function (w) {
          var c = d.map(function (e) { return e[1]; }), line = [];
          for (var i = Math.max(199, d.length - 365); i < d.length; i++) line.push([d[i][0], mean(c.slice(i - 199, i + 1))]);
          ok({ d: d.slice(-line.length), ma: line, w200: mean(w.map(function (e) { return e[1]; })), rsi: rsi(c, 14) });
        }, bad);
      }, bad);
    } },
    liq: { every: 360 * MIN, run: function (ok, bad) {
      getJSON("https://stablecoins.llama.fi/stablecoincharts/all", function (j) {
        ok(j.slice(-181).map(function (e) { var s = 0; for (var k in e.totalCirculatingUSD) s += +e.totalCirculatingUSD[k] || 0; return [e.date * 1000, s]; }));
      }, bad);
    } },
    fut: { every: 10 * MIN, run: function (ok, bad) {       // Bitcoin-Terminmarkt an der Börse OKX
      var O = "https://www.okx.com/api/v5/";
      getJSON(O + "public/funding-rate?instId=BTC-USDT-SWAP", function (j) {
        var f = j.data[0], v = { f: +f.fundingRate * 100, h: Math.round((f.nextFundingTime - f.fundingTime) / 36e5) || 8, oi: null, ls: null };
        if (isNaN(v.f)) return bad();
        getJSON(O + "rubik/stat/contracts/open-interest-volume?ccy=BTC&period=1D", function (k) {
          v.oi = k.data.slice(0, 90).map(function (e) { return [+e[0], +e[1]]; }).reverse(); ratio();
        }, ratio);
        function ratio() {
          getJSON(O + "rubik/stat/contracts/long-short-account-ratio?ccy=BTC&period=1D", function (k) { var r = +k.data[0][1]; if (r > 0) v.ls = r / (1 + r) * 100; ok(v); }, function () { ok(v); });
        }
      }, bad);
    } },
    halv: { every: 120 * MIN, run: function (ok, bad) { getJSON("https://mempool.space/api/blocks/tip/height", function (h) { if (!(h > 0)) return bad(); ok(h); }, bad); } },
    news: { every: 20 * MIN, run: function (ok, bad) {
      var left = CFG.nachrichten.length, all = [];
      function done() { if (--left) return; if (!all.length) return bad(); all.sort(function (a, b) { return b.t - a.t; }); ok(all.slice(0, 24)); }
      CFG.nachrichten.forEach(function (f) {
        getJSON("https://api.rss2json.com/v1/api.json?rss_url=" + encodeURIComponent(f.rss), function (j) {
          j.items.forEach(function (i) {
            if (!/^https?:/.test(i.link)) return;
            var a = document.createElement("textarea"); a.innerHTML = i.title;   // &amp; usw. auflösen
            all.push({ s: f.name, h: a.value, u: i.link, t: Date.parse(i.pubDate.replace(" ", "T") + "Z") });
          });
          done();
        }, done);
      });
    } }
  };
  var tried = {}, busy = {};
  function work() {
    if (document.hidden) return;
    var gap = 0;
    Object.keys(JOBS).forEach(function (k) {
      var j = JOBS[k], now = Date.now();
      if (busy[k] || (D[k] && now - D[k].t < j.every) || now - (tried[k] || 0) < 90000) return;
      busy[k] = true; tried[k] = now;
      setTimeout(function () {
        j.run(function (v) { busy[k] = false; D[k] = { t: Date.now(), v: v }; save("data", D); if (k === "news" && !at) head(); queue(); }, function () { busy[k] = false; queue(); });
      }, gap); gap += 350;
    });
  }

  /* ---------- Linien ---------- */
  function plot(cv, lines, o) {
    o = o || {}; var W = cv.clientWidth, H = cv.clientHeight, r = window.devicePixelRatio || 1; if (!W || !H) return;
    if (cv.width !== Math.round(W * r) || cv.height !== Math.round(H * r)) { cv.width = Math.round(W * r); cv.height = Math.round(H * r); }
    var g = cv.getContext("2d"); g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, W, H);
    var lo = Infinity, hi = -Infinity, R = o.axis ? 84 : 0, B = o.axis ? 26 : 4, T = 6;
    lines.forEach(function (l) { l.d.forEach(function (p) { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); }); });
    if (o.min !== undefined) { lo = o.min; hi = o.max; }
    if (hi === lo) { hi += 1; lo -= 1; }
    var t0 = lines[0].d[0][0], t1 = last(lines[0].d)[0];
    function X(t) { return (t - t0) / (t1 - t0) * (W - R); }
    function Y(v) { return T + (hi - v) / (hi - lo) * (H - T - B); }
    if (o.axis) {
      g.font = "15px -apple-system,Roboto,sans-serif"; g.fillStyle = "#5b668c"; g.strokeStyle = "#cdd3e6"; g.textBaseline = "middle";
      for (var i = 0; i < 4; i++) {
        var v = lo + (hi - lo) * i / 3, y = Y(v);
        g.beginPath(); g.moveTo(0, y); g.lineTo(W - R, y); g.stroke(); g.textAlign = "left"; g.fillText(o.axis(v), W - R + 10, y);
      }
      g.textAlign = "center";
      for (i = 0; i < 4; i++) { var d = new Date(t0 + (t1 - t0) * (i + 0.5) / 4); g.fillText(d.getDate() + "." + (d.getMonth() + 1) + ".", (W - R) * (i + 0.5) / 4, H - 9); }
    }
    lines.forEach(function (l) {
      g.beginPath(); l.d.forEach(function (p) { g.lineTo(X(p[0]), Y(p[1])); });
      g.lineWidth = o.axis ? 3 : 2.5; g.lineJoin = "round"; g.strokeStyle = l.c; g.stroke();
      if (l.fill) { g.lineTo(W - R, H - B); g.lineTo(0, H - B); g.closePath(); g.fillStyle = l.fill; g.fill(); }
    });
  }

  /* ---------- Anzeige ---------- */
  var pend = false;
  function queue() { if (!pend) { pend = true; setTimeout(function () { pend = false; draw(); }, 300); } }
  function fearWord(v) { return v < 25 ? "Extreme Angst" : v < 45 ? "Angst" : v < 56 ? "Neutral" : v < 76 ? "Gier" : "Extreme Gier"; }
  function altWord(v) { return v <= 25 ? "Bitcoin-Saison" : v >= 75 ? "Altcoin-Saison" : "Gemischt"; }
  function mayerWord(v) { return v < 0.8 ? "Niedrig" : v < 1.1 ? "Neutral" : v < 1.9 ? "Erhöht" : "Überhitzt"; }
  function mayer() { var b = P["BTC/USD"]; return D.cyc ? (b ? b.p : last(D.cyc.v.d)[1]) / last(D.cyc.v.ma)[1] : null; }
  function futWord(v) { return v < -0.005 ? "Fallend erwartet" : v <= 0.015 ? "Neutral" : v <= 0.04 ? "Erhöht" : "Überhitzt"; }
  function moodWord(v) { return v < 35 ? "Vorsichtig" : v <= 65 ? "Gemischt" : "Mutig"; }
  function lim(v) { return Math.max(0, Math.min(100, v)); }
  // Eigene Note aus vier gleich gewichteten Teilen, jeweils 0 (schlecht) bis 100 (gut)
  function mood() {
    if (!D.usd || !D.cyc || !D.fear || !D.liq) return null;
    var u = D.usd.v.l.map(function (e) { return e[1]; }), s = D.liq.v, dev = (last(u) / mean(u.slice(-50)) - 1) * 100;
    var tr = (mayer() - 1) * 100, fe = last(D.fear.v)[1], li = (last(s)[1] / s[Math.max(0, s.length - 31)][1] - 1) * 100;
    var p = [["Trend", pct(tr, 0), lim(50 + tr / 30 * 50), "Bitcoin zum 200-Tage-Schnitt"], ["Dollar", pct(dev, 1), lim(50 - dev / 3 * 50), "Dollar-Index zum 50-Tage-Schnitt"],
      ["Stimmung", String(fe), fe, "Angst und Gier"], ["Stablecoins", pct(li, 1), lim(50 + li / 2 * 50), "Stablecoins, 30 Tage"]];
    return { v: Math.round(mean(p.map(function (e) { return e[2]; }))), p: p };
  }
  // Große Zahl verkleinern, bis die Zeile in die Kachel passt
  function fit() {
    [].forEach.call(document.querySelectorAll(".tile .row"), function (r) {
      var b = r.firstChild, key = r.textContent + r.clientWidth; if (r.fitKey === key) return; r.fitKey = key;
      b.style.fontSize = ""; var s = parseFloat(getComputedStyle(b).fontSize), min = s * 0.6;
      while (r.scrollWidth > r.clientWidth && s > min) { s -= 2; b.style.fontSize = s + "px"; }
    });
  }
  function fill(share) { return "rgba(170,179,209," + share + ")"; }
  function age(id, k) {
    var d = D[k], s = "";
    if (d && Date.now() - d.t > JOBS[k].every * 2 + 10 * MIN) { var n = Math.floor((Date.now() - d.t) / DAY); s = n ? "vor " + n + (n > 1 ? " Tagen" : " Tag") : "Stand " + clock(d.t); }
    text(id + "-age", s);
  }
  function draw() {
    var k = cur.toUpperCase(), b = P["BTC/" + k], now = Date.now();
    text("clock", new Date().toLocaleDateString("de-DE", { weekday: "short", day: "numeric", month: "long" }) + ", " + clock(now) + " Uhr");
    text("status", live ? "Live" : b ? (now - b.t < 3 * MIN ? "Stand " + clock(b.t) + " Uhr" : "Keine Verbindung, Stand " + clock(b.t) + " Uhr") : "Verbinde …");
    if (b) { text("btc-p", money(b.p)); sign("btc-c", b.c); text("btc-r", "24 Stunden: " + money(b.lo) + " bis " + money(b.hi)); }
    if (D.week) {
      var l = D.week.v[cur].slice(); if (b && b.t > last(l)[0]) l.push([b.t, b.p]);
      plot($("btc-g"), [{ d: l, c: "#f1f3fb", fill: fill(0.14) }]); age("btc", "week");
    }
    if (D.fear) {
      var f = D.fear.v, n = f.length, v = last(f)[1];
      text("fear-v", String(v)); text("fear-w", fearWord(v)); mark("fear-m", v / 100); age("fear", "fear");
      facts("fear-f", [["Gestern", String(f[n - 2][1])], ["Vor 7 Tagen", String(f[Math.max(0, n - 8)][1])], ["Vor 30 Tagen", String(f[0][1])]]);
    }
    if (D.dom) {
      var m = D.dom.v, parts = [["Ethereum", m.eth, "#8fb6ff"], ["Stablecoins", m.st, "#7fe3b4"], ["Übrige", m.rest, "#7480ab"]], st = $("dom-s");
      text("dom-v", num(m.btc, 1) + "\u00a0%"); st.textContent = "";
      [["", m.btc, "#f7b955"]].concat(parts).forEach(function (p) { var s = document.createElement("span"); s.style.width = p[1] + "%"; s.style.background = p[2]; st.appendChild(s); });
      facts("dom-f", parts.map(function (p) { return [p[0], num(p[1], 1) + "\u00a0%", p[2]]; }).concat([["Gesamtmarkt", big(m.cap)]])); age("dom", "dom");
    }
    if (D.usd) {
      var u = D.usd.v.l.slice(-90), c = last(u)[1], a50 = mean(D.usd.v.l.slice(-50).map(function (e) { return e[1]; }));
      text("usd-v", num(c, 1)); sign("usd-c", (c / u[u.length - 2][1] - 1) * 100);
      text("usd-r", "1 € = " + num(rate(), 4) + " $, " + (c > a50 ? "über" : "unter") + " dem 50-Tage-Schnitt");
      plot($("usd-g"), [{ d: u, c: "#8fb6ff", fill: fill(0.12) }]); age("usd", "usd");
    }
    if (D.alt) {
      var a = D.alt.v, q = Math.round(a.win / a.n * 100);
      text("alt-v", String(q)); text("alt-w", altWord(q)); mark("alt-m", q / 100); age("alt", "alt");
      facts("alt-f", [["Bitcoin, 30 Tage", pct(a.btc, 0)]].concat(a.list.slice(0, 2).map(function (x) { return [x[0], pct(x[1], 0)]; })));
    }
    if (D.cyc) {
      var y = mayer(), z = D.cyc.v, bp = P["BTC/USD"] ? P["BTC/USD"].p : last(z.d)[1];
      text("cyc-v", num(y, 2)); text("cyc-w", mayerWord(y)); mark("cyc-m", (y - 0.4) / 2); age("cyc", "cyc");
      facts("cyc-f", [["200-Wochen-Schnitt", pct((bp / z.w200 - 1) * 100, 0)], ["RSI, 14 Tage", num(z.rsi, 0)]].concat(D.halv ? [["Halving in", num(Math.max(0, halving()), 0) + " Tagen"]] : []));
    }
    if (D.liq) {
      var s = D.liq.v, e = last(s)[1], old = s[Math.max(0, s.length - 31)][1];
      text("liq-v", big(e).replace(/ (Mrd|Bio)\. .$/, "")); text("liq-r", (/Bio/.test(big(e)) ? "Billionen " : "Milliarden ") + SIGN[cur] + ", Veränderung in 30 Tagen"); sign("liq-c", (e / old - 1) * 100, 1);
      plot($("liq-g"), [{ d: s, c: "#7fe3b4", fill: fill(0.12) }]); age("liq", "liq");
    }
    var o = mood();
    if (o) { text("mood-v", String(o.v)); text("mood-w", moodWord(o.v)); mark("mood-m", o.v / 100); facts("mood-f", o.p.slice(0, 3).map(function (e) { return [e[0], e[1], e[2] < 35 ? "#ff8f83" : e[2] > 65 ? "#5fd6a0" : "#c9cfe6"]; })); }
    if (D.fut) {
      var x = D.fut.v, oi = x.oi, bar = $("fut-s"); bar.textContent = ""; age("fut", "fut");
      text("fut-v", (x.f > 0 ? "+" : "") + num(x.f, 3) + "\u00a0%"); text("fut-w", futWord(x.f));
      if (x.ls) {
        [[x.ls, "#7fe3b4"], [100 - x.ls, "#ff8f83"]].forEach(function (e) { var i = document.createElement("span"); i.style.width = e[0] + "%"; i.style.background = e[1]; bar.appendChild(i); });
        text("fut-l", "steigend " + num(x.ls, 0) + "\u00a0%"); text("fut-k", num(100 - x.ls, 0) + "\u00a0% fallend");
      }
      facts("fut-f", oi ? [["Offene Wetten", big(last(oi)[1], 1)], ["Seit 7 Tagen", pct((last(oi)[1] / oi[Math.max(0, oi.length - 8)][1] - 1) * 100, 1)]] : []);
    }
    BAR.forEach(function (x) {
      var p = P[x.k + "/" + k]; if (!p) return;
      var t = money(p.p); x.d.className = p.c >= 0 ? "up" : "dn"; if (x.v.textContent !== t) x.v.textContent = t;
      x.c.textContent = pct(p.c, 1); x.c.className = p.c >= 0 ? "pos" : "neg";
    });
    fit();
  }
  function halving() { return (210000 - D.halv.v % 210000) * 10 / 1440 - (Date.now() - D.halv.t) / DAY; }
  var BAR = CFG.leiste.map(function (c) { return { n: c.name, k: c.kraken }; });
  BAR.forEach(function (x) {
    var d = document.createElement("div"), n = document.createElement("b"); n.textContent = x.n;
    x.v = document.createElement("i"); x.v.style.fontStyle = "normal"; x.v.textContent = "…"; x.c = document.createElement("span");
    x.d = d; d.appendChild(n); d.appendChild(x.v); d.appendChild(x.c); $("bar").appendChild(d);
  });

  /* ---------- Nachrichten ---------- */
  var at = 0;
  function head() {
    var l = D.news && D.news.v; if (!l || !l.length) return;
    var i = l[at++ % Math.min(10, l.length)]; text("news-s", i.s); text("news-t", i.h);
  }
  setInterval(head, Math.max(5, CFG.nachrichtSekunden) * 1000);

  /* ---------- Einzelansicht ---------- */
  function para(s) { var p = document.createElement("p"); p.textContent = s; $("p-b").appendChild(p); }
  function chart(lines, axis, o) { var c = document.createElement("canvas"); $("p-b").appendChild(c); o = o || {}; o.axis = axis; plot(c, lines, o); }
  function table(rows) {
    var t = document.createElement("table");
    rows.forEach(function (r) { var tr = t.insertRow(), a = tr.insertCell(), b = tr.insertCell(); a.textContent = r[0]; b.textContent = r[1]; if (r[2]) b.className = r[2]; });
    $("p-b").appendChild(t);
  }
  var INFO = {
    btc: ["Bitcoin in den letzten 7 Tagen", function () {
      if (D.week) chart([{ d: D.week.v[cur], c: "#1b2444", fill: "rgba(27,36,68,.08)" }], money);
      para("Der Kurs kommt live von der Börse Kraken. Die Prozentzahl zeigt die Veränderung in den letzten 24 Stunden.");
    }],
    mood: ["Marktlage", function () {
      var o = mood();
      if (o) table([["Gesamtnote", o.v + " von 100"]].concat(o.p.map(function (e) { return [e[3] + ": " + e[1], num(e[2], 0) + " Punkte"]; })));
      para("Eine einfache Note aus vier Teilen, die alle gleich viel zählen. Unter 35 ist das Umfeld für Bitcoin eher ungünstig, über 65 eher günstig.");
      para("Punkte bringen: Bitcoin über seinem 200-Tage-Schnitt, ein schwacher Dollar, gute Stimmung und eine wachsende Menge an Stablecoins.");
      para("Die Note ist eine eigene Faustregel dieser App. Sie beschreibt den Moment und ist keine Vorhersage und keine Kaufempfehlung.");
    }],
    fut: ["Bitcoin-Terminmarkt", function () {
      var x = D.fut && D.fut.v;
      if (x) {
        if (x.oi) chart([{ d: x.oi.map(function (e) { return [e[0], e[1] / 1e9 / (cur === "usd" ? 1 : rate() || 1)]; }), c: "#1b2444" }], function (v) { return num(v, 1) + " Mrd."; });
        table([["Finanzierungsrate, alle " + x.h + " Stunden", pct(x.f, 4)], ["Hochgerechnet auf ein Jahr", pct(x.f * 24 / x.h * 365, 1)]].concat(x.ls ? [["Konten, die auf steigende Kurse setzen", num(x.ls, 0) + " %"]] : []));
      }
      para("Hier wetten Händler mit geliehenem Geld auf den Bitcoin-Kurs. Ist die Finanzierungsrate positiv, zahlen die Wetten auf steigende Kurse an die Gegenseite. Eine hohe Rate zeigt, dass viele auf steigende Kurse setzen.");
      para("Der Chart zeigt den Wert aller offenen Wetten in den letzten 90 Tagen" + (cur === "eur" ? ", umgerechnet zum heutigen Dollarkurs" : "") + ". Fällt er schnell, wurden viele Wetten aufgelöst.");
      para("Quelle: nur die Börse OKX, nicht der gesamte Markt.");
    }],
    fear: ["Angst und Gier", function () {
      if (D.fear) chart([{ d: D.fear.v, c: "#1b2444" }], function (v) { return num(v, 0); }, { min: 0, max: 100 });
      para("0 bedeutet extreme Angst, 100 extreme Gier. In den Wert fließen unter anderem Schwankungen, Handelsvolumen und Stimmung im Netz ein. Er wird einmal am Tag neu berechnet.");
      para("Er beschreibt die Stimmung und sagt keine Kurse voraus: Extreme Angst kann wochenlang anhalten.");
      para("Quelle: alternative.me");
    }],
    dom: ["Marktanteile", function () {
      if (D.dom) { var m = D.dom.v; table([["Bitcoin", num(m.btc, 1) + " %"], ["Ethereum", num(m.eth, 1) + " %"], ["Stablecoins (USDT und USDC)", num(m.st, 1) + " %"], ["Übrige", num(m.rest, 1) + " %"], ["Gesamter Kryptomarkt", big(m.cap)], ["Veränderung in 24 Stunden", pct(m.chg), m.chg >= 0 ? "pos" : "neg"]]); }
      para("Steigt der Anteil von Bitcoin, fließt das Geld eher dorthin als in kleinere Coins. Fällt er, holen die anderen auf.");
      para("Quelle: CoinGecko");
    }],
    usd: ["Dollar-Index", function () {
      if (D.usd) chart([{ d: D.usd.v.l, c: "#1b2444" }], function (v) { return num(v, 1); });
      para("Der Index misst den Dollar gegen sechs Währungen, der Euro zählt mit 57,6 % am meisten. Ein starker Dollar belastet Bitcoin und Aktien oft, aber nicht immer.");
      para("Berechnet aus den täglichen Referenzkursen der EZB, deshalb weicht er leicht vom Börsenwert ab.");
    }],
    alt: ["Altcoin-Saison", function () {
      para("So viel Prozent der " + (D.alt ? D.alt.v.n : 50) + " größten Altcoins liefen in den letzten 30 Tagen besser als Bitcoin. Ab 75 spricht man von Altcoin-Saison, bis 25 von Bitcoin-Saison.");
      if (D.alt) { var l = D.alt.v.list; table([["Bitcoin zum Vergleich", pct(D.alt.v.btc, 1)]].concat(l.slice(0, 8).concat(l.slice(-4)).map(function (x) { return [x[0], pct(x[1], 1), x[1] >= 0 ? "pos" : "neg"]; }))); para("Oben die acht stärksten, unten die vier schwächsten."); }
      para("Viele andere Seiten rechnen mit 90 Tagen, die Werte lassen sich deshalb nicht direkt vergleichen. Quelle: CoinGecko");
    }],
    cyc: ["Bitcoin-Zyklus", function () {
      if (D.cyc) {
        var f = function (l) { return cur === "usd" ? l : l.map(function (e) { return [e[0], e[1] / (rate() || 1)]; }); };
        chart([{ d: f(D.cyc.v.d), c: "#1b2444" }, { d: f(D.cyc.v.ma), c: "#d08a12" }], function (v) { return num(v, 0) + " " + SIGN[cur]; });
      }
      para("Dunkel der Kurs, orange der Durchschnitt der letzten 200 Tage" + (cur === "eur" ? ", umgerechnet zum heutigen Dollarkurs" : "") + ".");
      para("Die große Zahl (Mayer Multiple) ist Kurs geteilt durch diesen Durchschnitt. Unter 1 liegt Bitcoin unter seinem langfristigen Schnitt, Werte ab etwa 2,4 gab es früher nahe an Höchstständen.");
      para("RSI: über 70 gilt als überkauft, unter 30 als überverkauft. Beim Halving halbiert sich die Belohnung für neue Bitcoin, der Termin ist aus der Blockzahl geschätzt.");
    }],
    liq: ["Stablecoins im Umlauf", function () {
      if (D.liq) chart([{ d: D.liq.v.map(function (e) { return [e[0], e[1] / 1e9 / (cur === "usd" ? 1 : rate() || 1)]; }), c: "#1b2444" }], function (v) { return num(v, 0) + " Mrd."; });
      para("Stablecoins sind digitale Dollar, mit denen am Kryptomarkt gekauft wird. Wächst die Menge, kommt eher neues Geld in den Markt. Schrumpft sie, wird Geld abgezogen.");
      para("Quelle: DefiLlama");
    }],
    news: ["Nachrichten", function () {
      (D.news ? D.news.v : []).forEach(function (n) {
        var a = document.createElement("a"), s = document.createElement("small"), d = new Date(n.t);
        a.href = n.u; a.target = "_blank"; a.rel = "noopener"; a.textContent = n.h;
        s.textContent = n.s + ", " + d.getDate() + "." + (d.getMonth() + 1) + ". um " + clock(n.t) + " Uhr"; a.appendChild(s); $("p-b").appendChild(a);
      });
      if (!D.news) para("Die Nachrichten sind gerade nicht erreichbar. Neuer Versuch in etwa zwei Minuten.");
    }]
  };
  function show(k) { open = k; $("p-b").textContent = ""; text("p-h", INFO[k][0]); $("panel").hidden = false; $("panel").scrollTop = 0; INFO[k][1](); }
  function hide() { open = null; $("panel").hidden = true; }
  [].forEach.call(document.querySelectorAll(".tile"), function (t) { t.addEventListener("click", function () { show(t.getAttribute("data-t")); }); });
  $("news").addEventListener("click", function () { show("news"); });
  $("p-x").addEventListener("click", hide);
  $("panel").addEventListener("click", function (e) { if (e.target === this) hide(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") hide(); });

  /* ---------- Start ---------- */
  function setCur(c) { cur = c; save("cur", c); [].forEach.call($("cur").children, function (b) { var on = b.getAttribute("data-c") === c; b.className = on ? "on" : ""; b.setAttribute("aria-pressed", on); }); draw(); }
  $("cur").addEventListener("click", function (e) { var v = e.target.getAttribute("data-c"); if (v) setCur(v); });
  window.addEventListener("resize", function () { setTimeout(function () { draw(); if (open) show(open); }, 120); });
  document.addEventListener("visibilitychange", function () { if (!document.hidden) { wait = 2000; connect(); work(); } });
  window.addEventListener("online", function () { wait = 2000; connect(); work(); });
  setCur(cur); connect(); work(); setTimeout(rest, 6000); head();
  setInterval(work, 15000); setInterval(rest, 45000); setInterval(function () { draw(); save("prices", P); }, 20000);
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js")["catch"](function () {});
})();
