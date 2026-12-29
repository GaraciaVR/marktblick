/* Marktblick. Bewusst in älterem JavaScript, damit es auf alten iPads läuft. */
(function () {
  "use strict";
  var CFG = MARKTBLICK, SIGN = { eur: "€", usd: "$" }, MIN = 60000, DAY = 86400000;
  function $(id) { return document.getElementById(id); }
  function load(k, d) { try { var v = JSON.parse(localStorage.getItem("mb_" + k)); return v === null ? d : v; } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem("mb_" + k, JSON.stringify(v)); } catch (e) {} }
  var cur = load("cur", CFG.startWaehrung); if (!SIGN[cur]) cur = "eur";
  var D = load("data2", {});     // D.fear, D.dom … = {t: Zeit, v: Werte}
  if (D.news && !D.news.v.l) delete D.news;   // alte Form ohne Zeitstempel
  var P = load("prices", {});   // P["BTC/EUR"] = {p, c, hi, lo}
  var live = false, open = null;

  /* ---------- Hilfen ---------- */
  function num(v, d) { return v.toLocaleString("de-DE", { minimumFractionDigits: d, maximumFractionDigits: d }).replace("-", "−"); }
  function money(p) { return num(p, p >= 10000 ? 0 : p >= 1 ? 2 : p >= 0.01 ? 4 : 6) + "\u00a0" + SIGN[cur]; }
  function pct(v, d) { return (v > 0 ? "+" : "") + num(v, d === undefined ? 2 : d) + "\u00a0%"; }
  function two(n) { return (n < 10 ? "0" : "") + n; }
  function clock(t) { var d = new Date(t); return two(d.getHours()) + ":" + two(d.getMinutes()); }
  function text(id, s) { var e = $(id); if (e.textContent !== s) e.textContent = s; }
  function sign(id, v, d) { var r = v == null ? 0 : +v.toFixed(d === undefined ? 2 : d) || 0; text(id, v == null ? "" : pct(r, d)); $(id).className = "chg" + (r > 0 ? " pos" : r < 0 ? " neg" : ""); }
  function facts(id, rows) {
    var box = $(id), key = JSON.stringify(rows); if (box.key === key) return; box.key = key; box.closest(".tile").fitKey = ""; box.textContent = "";
    rows.forEach(function (r) {
      var s = document.createElement("span"), a = document.createElement("em"), b = document.createElement("span");
      if (r[2]) { var k = document.createElement("s"); k.style.background = r[2]; a.appendChild(k); }
      a.appendChild(document.createTextNode(r[0])); b.textContent = r[1]; s.appendChild(a); s.appendChild(b); box.appendChild(s);
    });
  }
  function mark(id, share) { var m = $(id + "-m"); m.style.left = Math.max(1, Math.min(99, share * 100)) + "%"; m.style.visibility = "visible"; }
  function turn(id, share) { var m = $(id + "-m"); m.style.transform = "rotate(" + Math.max(0, Math.min(1, share)) * 180 + "deg)"; m.style.visibility = "visible"; }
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
  function coin(stock) { return function (c) { return { n: c.kuerzel, name: c.name, k: c.kraken, g: c.coingecko, stock: stock,
    re: new RegExp("(^|[^A-Za-zÄÖÜäöüß0-9])(" + [c.kuerzel, c.name.split(",")[0]].concat(c.auch || []).join("|") + ")s?(?![A-Za-zäöüß0-9])") }; }; }
  var LIST = { krypto: CFG.krypto.map(coin(false)), aktien: CFG.aktien.map(coin(true)) }, EVERY = LIST.krypto.concat(LIST.aktien);
  var SYMS = ["BTC/EUR", "BTC/USD", "EUR/USD"], STOCKS = LIST.aktien.map(function (c) { return c.k + "/USD"; });
  LIST.krypto.forEach(function (c) { if (c.k && c.k !== "BTC") SYMS.push(c.k + "/EUR", c.k + "/USD"); });
  // Kurs in der gewählten Währung; Aktien gibt es nur in Dollar, sie werden umgerechnet
  function quote(c) {
    if (!c.stock) return P[(c.k || c.g) + "/" + cur.toUpperCase()];
    var q = P[c.k + "/USD"]; if (!q || cur === "usd") return q;
    return rate() ? { p: q.p / rate(), c: q.c, t: q.t } : null;
  }
  function putStock(sym, last, bid, ask, chg) {   // selten gehandelt: letzten Kurs auf die aktuelle Spanne begrenzen
    var p = last, old = chg == null ? null : last / (1 + chg / 100);
    if (bid > 0 && ask > bid && ask / bid < 1.03) p = Math.min(ask, Math.max(bid, last));
    P[sym] = { p: p, c: old ? (p / old - 1) * 100 : null, t: Date.now() };
  }
  var ws = null, seen = 0, wait = 2000, timer;
  function connect() {
    clearTimeout(timer);
    if (ws) { ws.onclose = ws.onmessage = null; try { ws.close(); } catch (e) {} }
    live = false; seen = Date.now();
    try { ws = new WebSocket("wss://ws.kraken.com/v2"); } catch (e) { return again(); }
    ws.onopen = function () {
      function sub(l, how) { if (l.length) ws.send(JSON.stringify({ method: "subscribe", params: { channel: "ticker", symbol: l, event_trigger: how } })); }
      sub(SYMS, "trades"); sub(STOCKS, "bbo");
    };
    ws.onmessage = function (e) {
      seen = Date.now(); var m; try { m = JSON.parse(e.data); } catch (x) { return; }
      if (m.channel !== "ticker" || !m.data) return;
      live = true; wait = 2000;
      m.data.forEach(function (d) {
        if (STOCKS.indexOf(d.symbol) >= 0) putStock(d.symbol, d.last, d.bid, d.ask, d.change_pct);
        else P[d.symbol] = { p: d.last, c: d.change_pct, hi: d.high, lo: d.low, t: seen };
      });
      queue();
    };
    ws.onclose = again;
  }
  function again() { live = false; queue(); clearTimeout(timer); timer = setTimeout(connect, wait); wait = Math.min(60000, wait * 2); }
  setInterval(function () { if (Date.now() - seen > 20000 && ws && ws.readyState < 2) { ws.onclose = null; again(); } }, 5000);
  function rest() {                         // Ersatz, falls die Live-Verbindung fehlt
    if (live || document.hidden) return;
    var T = "https://api.kraken.com/0/public/Ticker?", names = {};
    SYMS.forEach(function (y) {             // Kraken antwortet teils mit alten Namen wie XXBTZEUR
      var a = y.split("/"), b = a[0] === "BTC" ? "XBT" : a[0] === "DOGE" ? "XDG" : a[0]; names[b + a[1]] = names["X" + b + "Z" + a[1]] = names["Z" + b + "Z" + a[1]] = y;
    });
    getJSON(T + "pair=" + SYMS.map(function (y) { return y.replace("/", ""); }).join(","), function (j) {
      if (live) return;
      for (var n in j.result) { var r = j.result[n]; if (names[n]) P[names[n]] = { p: +r.c[0], c: (r.c[0] / r.o - 1) * 100, hi: +r.h[1], lo: +r.l[1], t: Date.now() }; }
      queue();
    }, function () {});
    if (STOCKS.length) getJSON(T + "asset_class=tokenized_asset&pair=" + STOCKS.map(function (y) { return y.replace("/", ""); }).join(","), function (j) {
      if (live) return;
      for (var n in j.result) { var r = j.result[n]; putStock(n.slice(0, -3) + "/USD", +r.c[0], +r.b[0], +r.a[0], (r.c[0] / r.o - 1) * 100); }
      queue();
    }, function () {});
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
  function okx(ok, bad) {
      var O = "https://www.okx.com/api/v5/";
      getJSON(O + "public/funding-rate?instId=BTC-USDT-SWAP", function (j) {
        var f = j.data[0], v = { src: "OKX", f: +f.fundingRate * 100, h: Math.round((f.nextFundingTime - f.fundingTime) / 36e5) || 8, oi: null, ls: null };
        if (isNaN(v.f)) return bad();
        getJSON(O + "rubik/stat/contracts/open-interest-volume?ccy=BTC&period=1D", function (k) {
          v.oi = k.data.slice(0, 90).map(function (e) { return [+e[0], +e[1]]; }).reverse(); ratio();
        }, ratio);
        function ratio() {
          getJSON(O + "rubik/stat/contracts/long-short-account-ratio?ccy=BTC&period=1D", function (k) { var r = +k.data[0][1]; if (r > 0) v.ls = r / (1 + r) * 100; ok(v); }, function () { ok(v); });
        }
      }, bad);
  }
  // 80 % Krypto, 20 % Aktien: in jedem Fünferblock steht an dritter Stelle eine Aktienmeldung.
  // Innerhalb einer Art kommt die neueste zuerst, dabei wechseln die Quellen, solange der Abstand unter 12 Stunden bleibt.
  function mix(all) {
    var by = { krypto: [], aktien: [] }, before = {}, out = [];
    all.slice().sort(function (a, b) { return b.t - a.t; }).forEach(function (n) { (by[n.a] || by.krypto).push(n); });
    while (out.length < 40 && by.krypto.length + by.aktien.length) {
      var k = out.length % 5 === 2 ? "aktien" : "krypto", l = by[k], i = 0;
      if (!l.length) { if (k === "krypto") break; k = "krypto"; l = by[k]; }
      while (i < l.length && l[i].s === before[k]) i++;
      if (i >= l.length || l[0].t - l[i].t > DAY / 2) i = 0;
      before[k] = l[i].s; out.push(l.splice(i, 1)[0]);
    }
    return out;
  }
  // Ersatz, solange GitHub noch nichts gesammelt hat: je eine Quelle direkt (nur etwa täglich frisch)
  function word(l) { return l && l.length ? new RegExp("(^|[^a-zäöüß])(" + l.join("|") + ")(?![a-zäöüß])", "i") : /(?!)/; }
  function direct(ok, bad) {
    getJSON("quellen.json", function (q) {
      var l = ["krypto", "aktien"].map(function (k) { return q.quellen.filter(function (f) { return f.art === k; })[0]; }).filter(Boolean), left = l.length, all = [];
      function done() { if (--left) return; if (all.length) ok({ stand: Date.now(), l: mix(all) }); else bad(); }
      if (!left) return bad();
      l.forEach(function (f) {
        getJSON("https://api.rss2json.com/v1/api.json?rss_url=" + encodeURIComponent(f.rss), function (j) {
          (j.items || []).forEach(function (i) {
            if (!/^https?:/.test(i.link)) return;
            var a = document.createElement("textarea"); a.innerHTML = i.title;
            if (f.art === "aktien" && word(q.politik).test(a.value) && !word(q.boerse).test(a.value)) return;
            all.push({ s: f.name, a: f.art, h: a.value, u: i.link, t: Date.parse(i.pubDate.replace(" ", "T") + "Z") });
          });
          done();
        }, done);
      });
    }, bad);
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
          ok({ d: d.slice(-line.length), ma: line, w200: mean(w.map(function (e) { return e[1]; })), rsi: rsi(c, 14), pi: c.length >= 350 ? mean(c.slice(-111)) / 2 / mean(c.slice(-350)) * 100 : null });
        }, bad);
      }, bad);
    } },
    liq: { every: 360 * MIN, run: function (ok, bad) {
      getJSON("https://stablecoins.llama.fi/stablecoincharts/all", function (j) {
        ok(j.slice(-181).map(function (e) { var s = 0; for (var k in e.totalCirculatingUSD) s += +e.totalCirculatingUSD[k] || 0; return [e.date * 1000, s]; }));
      }, bad);
    } },
    fut: { every: 10 * MIN, run: function (ok, bad) {       // Bitcoin-Terminmarkt: Binance, sonst OKX
      var B = "https://fapi.binance.com/", v = { src: "Binance", h: 8, oi: null, ls: null };
      getJSON(B + "fapi/v1/premiumIndex?symbol=BTCUSDT", function (j) {
        v.f = +j.lastFundingRate * 100; if (isNaN(v.f)) return okx(ok, bad);
        getJSON(B + "futures/data/openInterestHist?symbol=BTCUSDT&period=1d&limit=30", function (k) { if (k.length > 1) v.oi = k.map(function (e) { return [+e.timestamp, +e.sumOpenInterestValue]; }); ratio(); }, ratio);
      }, function () { okx(ok, bad); });
      function ratio() {
        getJSON(B + "futures/data/globalLongShortAccountRatio?symbol=BTCUSDT&period=1h&limit=1", function (k) { if (k[0]) v.ls = +k[0].longAccount * 100; ok(v); }, function () { ok(v); });
      }
    } },
    few: { every: 2 * MIN, run: function (ok, bad) {         // Coins, die es bei Kraken nicht gibt
      var l = LIST.krypto.filter(function (c) { return !c.k && c.g; }); if (!l.length) return ok(1);
      getJSON("https://api.coingecko.com/api/v3/simple/price?ids=" + l.map(function (c) { return c.g; }).join(",") + "&vs_currencies=eur,usd&include_24hr_change=true", function (j) {
        l.forEach(function (c) { ["eur", "usd"].forEach(function (k) { var q = j[c.g]; if (q && q[k]) P[c.g + "/" + k.toUpperCase()] = { p: q[k], c: q[k + "_24h_change"], t: Date.now() }; }); });
        save("prices", P); ok(1);
      }, bad);
    } },
    eth: { every: 60 * MIN, run: function (ok, bad) { candles("ETHXBT", 1440, 91, ok, bad); } },
    halv: { every: 120 * MIN, run: function (ok, bad) { getJSON("https://mempool.space/api/blocks/tip/height", function (h) { if (!(h > 0)) return bad(); ok(h); }, bad); } },
    news: { every: 5 * MIN, run: function (ok, bad) {       // gesammelt von GitHub, siehe sammeln.py
      getJSON(CFG.nachrichtenAdresse + "?" + Math.floor(Date.now() / (5 * MIN)), function (j) {
        var l = (j.news || []).filter(function (n) { return n.h && n.t && /^https?:/.test(n.u); });
        if (l.length) ok({ stand: j.stand, l: mix(l) }); else bad();
      }, function () { if (!D.news || Date.now() - D.news.v.stand > 6 * 60 * MIN) direct(ok, bad); else bad(); });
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
        j.run(function (v) { busy[k] = false; D[k] = { t: Date.now(), v: v }; save("data2", D); if (k === "news") headlines(true); queue(); }, function () { busy[k] = false; queue(); });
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
      g.font = "14px Plex,-apple-system,sans-serif"; g.fillStyle = "#a3acb6"; g.strokeStyle = "#434b54"; g.textBaseline = "middle";
      for (var i = 0; i < 4; i++) {
        var v = lo + (hi - lo) * i / 3, y = Y(v);
        g.beginPath(); g.moveTo(0, y); g.lineTo(W - R, y); g.stroke(); g.textAlign = "left"; g.fillText(o.axis(v), W - R + 10, y);
      }
      g.textAlign = "center";
      for (i = 0; i < 4; i++) { var d = new Date(t0 + (t1 - t0) * (i + 0.5) / 4); g.fillText(d.getDate() + "." + (d.getMonth() + 1) + ".", (W - R) * (i + 0.5) / 4, H - 9); }
    }
    if (o.grid) { g.strokeStyle = "#343a41"; g.lineWidth = 1; [0.2, 0.5, 0.8].forEach(function (y) { g.beginPath(); g.moveTo(0, Math.round(H * y) + 0.5); g.lineTo(W, Math.round(H * y) + 0.5); g.stroke(); }); }
    lines.forEach(function (l) {
      g.beginPath(); l.d.forEach(function (p) { g.lineTo(X(p[0]), Y(p[1])); });
      g.lineWidth = o.axis || o.grid ? 2.4 : 1.9; g.lineJoin = "round"; g.strokeStyle = l.c; g.stroke();
      if (l.fill) { g.lineTo(W - R, H - B); g.lineTo(0, H - B); g.closePath(); g.fillStyle = l.fill; g.fill(); }
    });

  }

  /* ---------- Anzeige ---------- */
  var pend = false;
  function queue() { if (!pend) { pend = true; setTimeout(function () { pend = false; draw(); }, 600); } }
  function fearWord(v) { return v < 25 ? "Extreme Angst" : v < 45 ? "Angst" : v < 56 ? "Neutral" : v < 76 ? "Gier" : "Extreme Gier"; }
  function altWord(v) { return v <= 25 ? "Bitcoin vorn" : v >= 75 ? "Altcoins vorn" : "Gemischt"; }
  function mayerWord(v) { return v < 0.8 ? "Niedrig" : v < 1.1 ? "Neutral" : v < 1.9 ? "Erhöht" : "Überhitzt"; }
  function mayer() { var b = P["BTC/USD"]; return D.cyc ? (b ? b.p : last(D.cyc.v.d)[1]) / last(D.cyc.v.ma)[1] : null; }
  function futWord(v) { return v < -0.005 ? "Negativ" : v <= 0.015 ? "Neutral" : v <= 0.04 ? "Erhöht" : "Überhitzt"; }
  function moodWord(v) { return v < 35 ? "Vorsichtig" : v <= 65 ? "Gemischt" : "Mutig"; }
  function lim(v) { return Math.max(0, Math.min(100, v)); }
  // Eigene Note aus vier gleich gewichteten Teilen, jeweils 0 (schlecht) bis 100 (gut)
  function mood() {
    if (!D.usd || !D.cyc || !D.fear || !D.liq) return null;
    var u = D.usd.v.l.map(function (e) { return e[1]; }), s = D.liq.v, dev = (last(u) / mean(u.slice(-50)) - 1) * 100;
    var tr = (mayer() - 1) * 100, fe = last(D.fear.v)[1], li = (last(s)[1] / s[Math.max(0, s.length - 31)][1] - 1) * 100;
    var p = [["Bitcoin-Trend", pct(tr, 0), lim(50 + tr / 30 * 50), "Bitcoin zum 200-Tage-Schnitt"], ["Dollar", pct(dev, 1), lim(50 - dev / 3 * 50), "Dollar-Index zum 50-Tage-Schnitt"],
      ["Stimmung", String(fe), fe, "Angst und Gier"], ["Stablecoins", pct(li, 1), lim(50 + li / 2 * 50), "Stablecoins, 30 Tage"]];
    return { v: Math.round(mean(p.map(function (e) { return e[2]; }))), p: p };
  }
  // Zahl verkleinern, bis die Zeile passt, und Zeilen ausblenden, die unten nicht mehr hineinpassen
  function fit() {
    [].forEach.call(document.querySelectorAll(".tile"), function (t) {
      var w = t.querySelector(".row"), b = w && w.firstChild, f = t.querySelector(".facts"), key = t.textContent + t.clientWidth + "x" + t.clientHeight;
      if (t.fitKey === key) return; t.fitKey = key;
      if (w) {
        b.style.fontSize = ""; var s = parseFloat(getComputedStyle(b).fontSize), min = s * 0.6;
        while (w.scrollWidth > w.clientWidth && s > min) { s -= 1; b.style.fontSize = s + "px"; }
      }
      if (!f) return;
      var l = [].slice.call(f.children); l.forEach(function (e) { e.style.display = ""; });
      while (l.length > 1 && t.scrollHeight > t.clientHeight) l.pop().style.display = "none";
    });
  }
  function cor() {                          // Gleichlauf von Bitcoin und Dollar-Index, letzte 30 Handelstage
    if (!D.usd || !D.cyc) return null;
    var b = {}, m = [], x = [], y = []; D.cyc.v.d.forEach(function (e) { b[iso(e[0])] = e[1]; });
    D.usd.v.l.forEach(function (e) { var p = b[iso(e[0])]; if (p) m.push([e[1], p]); });
    m = m.slice(-31); if (m.length < 20) return null;
    for (var i = 1; i < m.length; i++) { x.push(m[i][0] / m[i - 1][0] - 1); y.push(m[i][1] / m[i - 1][1] - 1); }
    var mx = mean(x), my = mean(y), a = 0, c = 0, d = 0;
    x.forEach(function (v, i) { a += (v - mx) * (y[i] - my); c += (v - mx) * (v - mx); d += (y[i] - my) * (y[i] - my); });
    return a / Math.sqrt(c * d);
  }
  function fill(share) { return "rgba(201,206,212," + share + ")"; }
  function age(id, k) {
    var d = D[k], s = "";
    if (d && Date.now() - d.t > JOBS[k].every * 2 + 10 * MIN) { var n = Math.floor((Date.now() - d.t) / DAY); s = n ? "vor " + n + (n > 1 ? " Tagen" : " Tag") : "Stand " + clock(d.t); }
    text(id + "-age", s);
  }
  // Bitcoin-Preis leuchtet bei einer sichtbaren Änderung kurz grün oder rot
  var flash = load("blitz", true), was = null;
  function blink(p) {
    var e = $("btc-p"), t = money(p), old = was; was = { c: cur, t: t, p: p };
    if (!flash || !old || old.c !== cur || old.t === t || night()) return;
    e.classList.remove("up", "down"); void e.offsetWidth; e.classList.add(p > old.p ? "up" : "down");
  }
  function draw() {
    var k = cur.toUpperCase(), b = P["BTC/" + k], now = Date.now();
    text("news-age", D.news && now - D.news.v.stand > 3 * 60 * MIN ? "Stand " + when(D.news.v.stand) : "");
    text("clock", new Date().toLocaleDateString("de-DE", { weekday: "short", day: "numeric", month: "long" }) + ", " + clock(now) + " Uhr");
    text("status", live ? "Live" : b ? (now - b.t < 3 * MIN ? "Stand " + clock(b.t) + " Uhr" : "Keine Verbindung, Stand " + clock(b.t) + " Uhr") : "Verbinde …");
    if (b) { blink(b.p); text("btc-p", money(b.p)); sign("btc-c", b.c); text("btc-r", "24 Stunden: " + money(b.lo) + " bis " + money(b.hi)); }
    if (D.week) {
      var l = D.week.v[cur].slice(); if (b && b.t > last(l)[0]) l.push([b.t, b.p]);
      plot($("btc-g"), [{ d: l, c: "#cf9430", fill: "rgba(207,148,48,.09)" }], { grid: true }); age("btc", "week");
    }
    if (D.fear) {
      var f = D.fear.v, n = f.length, v = last(f)[1];
      text("fear-v", String(v)); text("fear-w", fearWord(v)); turn("fear", v / 100); age("fear", "fear");
      facts("fear-f", [["Gestern", String(f[n - 2][1])], ["Vor 7 Tagen", String(f[Math.max(0, n - 8)][1])], ["Vor 30 Tagen", String(f[0][1])]]);
    }
    if (D.dom) {
      var m = D.dom.v, parts = [["Ethereum", m.eth, "#5c8fdb"], ["Stablecoins", m.st, "#1f9f82"], ["Übrige", m.rest, "#59626c"]], st = $("dom-s");
      text("dom-v", num(m.btc, 1) + "\u00a0%"); st.textContent = "";
      [["", m.btc, "#cf9430"]].concat(parts).forEach(function (p) { var s = document.createElement("span"); s.style.width = p[1] + "%"; s.style.background = p[2]; st.appendChild(s); });
      facts("dom-f", parts.map(function (p) { return [p[0], num(p[1], 1) + "\u00a0%", p[2]]; }).concat([["Gesamtmarkt", big(m.cap)]])); age("dom", "dom");
    }
    if (D.usd) {
      var u = D.usd.v.l.slice(-90), c = last(u)[1];
      text("usd-v", num(c, 1)); sign("usd-c", (c / u[u.length - 2][1] - 1) * 100);
      plot($("usd-g"), [{ d: u, c: "#c9ced4", fill: fill(0.07) }]); age("usd", "usd");
    }
    if (D.alt) {
      var a = D.alt.v, q = Math.round(a.win / a.n * 100);
      text("alt-v", String(q)); text("alt-w", altWord(q)); mark("alt", q / 100); age("alt", "alt");
      facts("alt-f", a.list.slice(0, 1).map(function (x) { return [x[0] + ", 30 Tage", pct(x[1], 0)]; }).concat([["Bitcoin, 30 Tage", pct(a.btc, 0)]]));
    }
    if (D.cyc) {
      var y = mayer(), z = D.cyc.v, bp = P["BTC/USD"] ? P["BTC/USD"].p : last(z.d)[1];
      text("cyc-v", num(y, 2)); text("cyc-w", mayerWord(y)); mark("cyc", (y - 0.4) / 2); age("cyc", "cyc");
      facts("cyc-f", [["200-Wochen-Schnitt", pct((bp / z.w200 - 1) * 100, 0)]].concat(D.halv ? [["Halving in", num(Math.max(0, halving()), 0) + " Tagen"]] : []).concat([["RSI, 14 Tage", num(z.rsi, 0)]]));
    }
    if (D.liq) {
      var s = D.liq.v, e = last(s)[1], old = s[Math.max(0, s.length - 31)][1];
      var q2 = big(e).split(" "); text("liq-v", q2[0]); text("liq-w", q2.slice(1).join(" ")); sign("liq-c", (e / old - 1) * 100, 1);
      plot($("liq-g"), [{ d: s, c: "#c9ced4", fill: fill(0.07) }]); age("liq", "liq");
    }
    var o = mood();
    if (o) { text("mood-v", String(o.v)); text("mood-w", moodWord(o.v)); turn("mood", o.v / 100); facts("mood-f", o.p.map(function (e) { return [e[0], e[1]]; })); }
    if (D.fut) {
      var x = D.fut.v, oi = x.oi, bar = $("fut-s"); bar.textContent = ""; age("fut", "fut");
      text("fut-v", (x.f > 0 ? "+" : "") + num(x.f, 4) + "\u00a0%"); text("fut-w", futWord(x.f));
      if (x.ls) [[x.ls, "#2fb56c"], [100 - x.ls, "#e5484d"]].forEach(function (e) { var i = document.createElement("span"); i.style.width = e[0] + "%"; i.style.background = e[1]; bar.appendChild(i); });
      facts("fut-f", (x.ls ? [["Steigend " + num(x.ls, 0) + "\u00a0%", num(100 - x.ls, 0) + "\u00a0% Fallend"]] : []).concat(oi ? [["Offene Wetten, 7 Tage", pct((last(oi)[1] / oi[Math.max(0, oi.length - 8)][1] - 1) * 100, 1)], ["Gesamtwert", big(last(oi)[1], 1)]] : []));
    }
    quotes();
    fit();
  }
  function halving() { return (210000 - D.halv.v % 210000) * 10 / 1440 - (Date.now() - D.halv.t) / DAY; }

  /* ---------- Laufband und Kursliste ---------- */
  var off = load("aus", []), moving = load("lauf", !(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches)), cells = [], tab = "krypto";
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt) e.textContent = txt; return e; }
  function setCell(x) {
    var q = quote(x.c); if (!q) return;
    var t = money(q.p), g = q.c == null ? 0 : +q.c.toFixed(1) || 0, h = q.c == null ? "" : pct(g, 1);
    if (x.v.textContent !== t) x.v.textContent = t;
    if (x.g.textContent !== h) { x.g.textContent = h; x.g.className = g > 0 ? "pos" : g < 0 ? "neg" : ""; }
  }
  function quotes() { cells.forEach(setCell); rows.forEach(setCell); if (beltW !== $("belt").offsetWidth) speed(); }
  var beltW = 0, rows = [];
  function speed() { beltW = $("belt").offsetWidth; $("belt").style.animationDuration = Math.max(10, beltW / 2 / Math.max(5, CFG.laufbandTempo || 45)) + "s"; }
  function belt() {
    var box = $("belt"), l = EVERY.filter(function (c) { return off.indexOf(c.n) < 0; }); box.textContent = ""; cells = [];
    $("run").className = moving && !night() && l.length ? "" : "still"; $("run").scrollLeft = 0;
    if (!l.length) { box.appendChild(el("span", "", "Keine Kurse ausgewählt")); return; }
    function add(hide) {
      l.forEach(function (c) {
        var d = el("span"), x = { c: c, v: el("i", "", "…"), g: el("em") }; if (hide) d.setAttribute("aria-hidden", "true");
        d.appendChild(el("b", "", c.n)); d.appendChild(x.v); d.appendChild(x.g); box.appendChild(d); cells.push(x);
      });
    }
    add(false);
    if (moving && !night()) {               // zwei gleiche Hälften, jede mindestens so breit wie das Fenster
      cells.forEach(setCell); var n = Math.ceil(window.innerWidth / Math.max(60, box.offsetWidth)); 
      for (var i = 1; i < n * 2; i++) add(true);
    }
    cells.forEach(setCell); speed();
  }
  function priceList() {
    var b = $("p-b"), t = el("div", "tabs"), g = el("div", "list"), l = LIST[tab], f = el("div", "foot"); rows = [];
    b.textContent = "";
    [["krypto", "Krypto"], ["aktien", "Aktien"]].forEach(function (k) { var e = el("button", k[0] === tab ? "on" : "", k[1] + " (" + LIST[k[0]].length + ")"); e.setAttribute("aria-pressed", k[0] === tab); e.addEventListener("click", function () { tab = k[0]; priceList(); }); t.appendChild(e); });
    var full = l.every(function (c) { return off.indexOf(c.n) < 0; }), pick = el("button", "pick", full ? "Alle abwählen" : "Alle auswählen");
    pick.addEventListener("click", function () { l.forEach(function (c) { var i = off.indexOf(c.n); if (full && i < 0) off.push(c.n); if (!full && i >= 0) off.splice(i, 1); }); save("aus", off); belt(); priceList(); });
    t.appendChild(pick); b.appendChild(t);
    l.forEach(function (c) {
      var on = off.indexOf(c.n) < 0, e = el("button", on ? "on" : ""), n = el("span"), x = { c: c, v: el("i", "", "…"), g: el("em") };
      e.setAttribute("role", "checkbox"); e.setAttribute("aria-checked", on); e.setAttribute("aria-label", c.name + " im Laufband");
      n.appendChild(el("b", "", c.n)); n.appendChild(el("small", "", c.name)); e.appendChild(el("s")); e.appendChild(n); e.appendChild(x.v); e.appendChild(x.g);
      e.addEventListener("click", function () { var i = off.indexOf(c.n); if (i < 0) off.push(c.n); else off.splice(i, 1); save("aus", off); on = i >= 0; e.className = on ? "on" : ""; e.setAttribute("aria-checked", on); belt(); });
      g.appendChild(e); rows.push(x);
    });
    b.appendChild(g);
    f.appendChild(el("span", "", "Angehakte Kurse laufen unten durch.")); f.appendChild(beltSwitch()); b.appendChild(f);
    para(tab === "aktien" ? "Aktienkurse sind Token auf die Aktie an der Börse Kraken. Sie werden auch gehandelt, wenn die Börse zu hat, und können leicht vom Börsenkurs abweichen." : "Die Prozentzahl zeigt die letzten 24 Stunden. Quelle: Kraken, bei " + LIST.krypto.filter(function (c) { return !c.k; }).map(function (c) { return c.n; }).join(", ") + " CoinGecko.");
    rows.forEach(setCell);
  }

  /* ---------- Nachrichten ---------- */
  function when(t) {
    var d = new Date(t), days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / DAY);
    return days <= 0 ? clock(t) : days === 1 ? "gestern " + clock(t) : d.getDate() + "." + (d.getMonth() + 1) + ".";
  }
  // Coins und Aktien aus dem Laufband, die in der Schlagzeile vorkommen
  function mine(h) {
    return EVERY.filter(function (c) { return off.indexOf(c.n) < 0 && c.re.test(h); }).map(function (c) { return c.n; });
  }
  function story(n) {
    var a = el("a"), m = mine(n.h), k = el("small", "", n.s + ", " + when(n.t)); a.href = n.u; a.target = "_blank"; a.rel = "noopener";
    if (m.length) k.appendChild(el("b", "", m.slice(0, 3).join(" ")));
    if (m.some(function (x) { return (CFG.ohneStrich || []).indexOf(x) < 0; })) a.className = "mine";
    a.appendChild(k); a.appendChild(el("span", "", n.h)); return a;
  }
  // Alle vorrätigen Meldungen laufen langsam nach oben durch und beginnen dann von vorne.
  // Neue Meldungen werden erst am Ende eines Durchlaufs eingesetzt, damit beim Lesen nichts springt.
  var rolling = load("newslauf", !(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches)), later = false, filled = false;
  function headlines(soft) {
    var l = D.news && D.news.v.l, box = $("reel"), view = $("news-l"); if (!l || !l.length) return;
    if (soft && filled && rolling && !night()) { later = true; breaking(); return; }
    later = false; filled = true; box.textContent = ""; view.className = rolling && !night() ? "" : "still"; view.scrollTop = 0; box.style.animation = "none";
    l.forEach(function (n) { box.appendChild(story(n)); });
    if (soft) breaking();
    if (!rolling || night()) return;
    var one = box.offsetHeight, n = 2 * Math.ceil($("news").clientHeight / Math.max(1, one)); if (!one) return;
    for (var i = 1; i < n; i++) l.forEach(function (m) { var a = story(m); a.tabIndex = -1; a.setAttribute("aria-hidden", "true"); box.appendChild(a); });
    box.style.animation = ""; box.style.animationDuration = Math.round(one * n / 2 / Math.max(3, CFG.newsTempo || 14)) + "s";
  }
  $("reel").addEventListener("animationiteration", function () { if (later) headlines(); });
  var hold;
  $("news-l").addEventListener("touchstart", function () { clearTimeout(hold); $("reel").style.animationPlayState = "paused"; }, { passive: true });
  ["touchend", "touchcancel"].forEach(function (e) { $("news-l").addEventListener(e, function () { clearTimeout(hold); hold = setTimeout(function () { $("reel").style.animationPlayState = ""; }, 6000); }); });
  // Schalter: get liest den Zustand, set speichert ihn
  function toggle(id, label, get, set, extra) {
    var b = el("button", "switch", label); b.id = id; b.appendChild(el("s")); b.setAttribute("role", "switch");
    function show() { b.className = (get() ? "on switch" : "switch") + (extra || ""); b.setAttribute("aria-checked", get()); }
    b.addEventListener("click", function () { set(!get()); show(); }); show(); return b;
  }
  function beltSwitch(extra) { return toggle("belt-on", "Laufband bewegen", function () { return moving; }, function (v) { moving = v; save("lauf", v); belt(); }, extra); }
  function newsSwitch(extra) { return toggle("news-on", "Nachrichten laufen lassen", function () { return rolling; }, function (v) { rolling = v; save("newslauf", v); headlines(); }, extra); }

  /* ---------- Eilmeldung ---------- */
  var urgent = load("eil", true), shown = load("eilweg", []), eilEnd = null;
  function closeEil() { clearTimeout(eilEnd); eilEnd = null; $("eil").hidden = true; }
  function breaking() {                     // höchstens 90 Minuten alt, jede Meldung nur einmal, 2 Minuten lang
    if (!urgent || eilEnd || night() || !D.news) return;
    var re = word(CFG.eilWoerter), n = D.news.v.l.filter(function (m) { return Date.now() - m.t < 90 * MIN && shown.indexOf(m.u) < 0 && re.test(m.h); }).sort(function (a, b) { return b.t - a.t; })[0];
    if (!n) return;
    shown = [n.u].concat(shown).slice(0, 60); save("eilweg", shown);
    var a = $("eil-a"); a.textContent = ""; a.href = n.u; a.appendChild(el("small", "", "Eilmeldung, " + n.s + ", " + when(n.t))); a.appendChild(el("span", "", n.h));
    $("eil").hidden = false; eilEnd = setTimeout(function () { closeEil(); breaking(); }, 2 * MIN);
  }

  /* ---------- Nachtmodus ---------- */
  var nightMode = load("nacht", "auto"), from = load("nachtvon", CFG.nachtVon), to = load("nachtbis", CFG.nachtBis), awake = 0, calm = false;
  function night() {
    if (nightMode !== "auto") return nightMode === "an";
    var h = new Date().getHours(); return from === to ? false : from < to ? h >= from && h < to : h >= from || h < to;
  }
  function dusk() {                         // dunkler, Laufband und Nachrichten stehen; Antippen macht eine Minute lang hell
    var n = night(); document.body.className = n && Date.now() > awake ? "dim" : "";
    if (n !== calm) { calm = n; if (n) closeEil(); belt(); headlines(); }
  }
  document.addEventListener("pointerdown", function () { if (night()) { awake = Date.now() + MIN; dusk(); } }, true);

  /* ---------- Einstellungen ---------- */
  function settings() {
    var b = $("p-b"), t = el("div", "tabs"), w = el("div", "hours"), W = " wideswitch"; b.textContent = "";
    [beltSwitch(W), newsSwitch(W),
      toggle("eil-on", "Eilmeldungen oben festhalten", function () { return urgent; }, function (v) { urgent = v; save("eil", v); if (v) breaking(); else closeEil(); }, W),
      toggle("blitz-on", "Bitcoin-Preis blinkt bei Änderung", function () { return flash; }, function (v) { flash = v; save("blitz", v); }, W)
    ].forEach(function (e) { b.appendChild(e); });
    b.appendChild(el("h3", "", "Nachtmodus"));
    [["auto", "Automatisch"], ["an", "Immer an"], ["aus", "Aus"]].forEach(function (k) {
      var e = el("button", nightMode === k[0] ? "on" : "", k[1]); e.setAttribute("aria-pressed", nightMode === k[0]);
      e.addEventListener("click", function () { nightMode = k[0]; save("nacht", nightMode); dusk(); settings(); }); t.appendChild(e);
    });
    b.appendChild(t);
    if (nightMode === "auto") {
      [["von", from, function (v) { from = v; save("nachtvon", v); }], ["bis", to, function (v) { to = v; save("nachtbis", v); }]].forEach(function (k) {
        var l = el("label", "", k[0] + " "), c = document.createElement("select");
        for (var h = 0; h < 24; h++) { var o = document.createElement("option"); o.value = h; o.textContent = two(h) + ":00 Uhr"; c.appendChild(o); }
        c.value = k[1]; c.addEventListener("change", function () { k[2](+c.value); dusk(); }); l.appendChild(c); w.appendChild(l);
      });
      b.appendChild(w);
    }
    para("Nachts wird die Anzeige dunkler, Laufband und Nachrichten stehen still, und es gibt keine Eilmeldungen. Ein Tipp auf den Bildschirm macht sie eine Minute lang hell.");
  }

  /* ---------- Einzelansicht ---------- */
  function para(s) { var p = document.createElement("p"); p.textContent = s; $("p-b").appendChild(p); }
  function chart(lines, axis, o) { var c = document.createElement("canvas"); $("p-b").appendChild(c); o = o || {}; o.axis = axis; plot(c, lines, o); }
  function table(rows) {
    var t = document.createElement("table");
    rows.forEach(function (r) { var tr = t.insertRow(), a = tr.insertCell(), b = tr.insertCell(); a.textContent = r[0]; b.textContent = r[1]; if (r[2]) b.className = r[2]; });
    $("p-b").appendChild(t);
  }
  var deep = MB_TIEF({ cfg: CFG, load: load, save: save, getJSON: getJSON, rate: rate, num: num, clock: clock, el: el, cur: function () { return cur; } });
  var INFO = {
    kurse: ["Alle Kurse", priceList],
    btc: ["Bitcoin in den letzten 7 Tagen", function () {
      if (D.week) chart([{ d: D.week.v[cur], c: "#cf9430", fill: "rgba(207,148,48,.09)" }], money);
      para("Der Kurs kommt live von der Börse Kraken. Die Prozentzahl zeigt die Veränderung in den letzten 24 Stunden.");
    }],
    mood: ["Marktlage", function () {
      var o = mood();
      if (o) table([["Gesamtnote", o.v + " von 100"]].concat(o.p.map(function (e) { return [e[3] + ": " + e[1], num(e[2], 0) + " Punkte"]; })));
      para("Eine einfache Note aus vier Teilen, die alle gleich viel zählen. Unter 35 ist das Umfeld für Bitcoin eher ungünstig, über 65 eher günstig.");
      para("Punkte bringen: Bitcoin über seinem 200-Tage-Schnitt, ein schwacher Dollar, gute Stimmung und eine wachsende Menge an Stablecoins.");
      para("Die Note ist eine eigene Faustregel dieser App. Sie beschreibt den Moment und ist keine Vorhersage und keine Kaufempfehlung.");
    }],
    fut: ["Bitcoin: Terminmarkt und Aufträge", function () {
      deep.show($("p-b"));
      $("p-b").appendChild(el("h3", "", "So liest du die Karten"));
      para("Liquidationskarte: Wer mit Kredit auf steigende Kurse setzt (Long), wird zwangsweise verkauft, wenn der Kurs zu weit fällt. Wer auf fallende Kurse setzt (Short), muss zurückkaufen, wenn der Kurs zu weit steigt. Hohe Balken zeigen Preise, bei denen besonders viele solcher Positionen liegen könnten. Dort kann es ruckartig weitergehen.");
      para("Das ist eine Schätzung und kein Kaufsignal. Börsen veröffentlichen die einzelnen Positionen nicht. Das Modell nutzt nur Binance, zählt Positionen, die im gewählten Zeitraum dazugekommen sind, und nimmt Hebel an: für 1 Tag 10 bis 100, für 30 Tage 5 bis 100. Andere Seiten zeigen deshalb andere Zahlen.");
      para("Käufe und Verkäufe: Jeder Handel hat beide Seiten. Grün zählt, was Käufer sofort zum Marktpreis gekauft haben, Rot, was Verkäufer sofort verkauft haben.");
      para("Wartende Aufträge: das aktuelle Orderbuch von Binance. Die Aufträge können jederzeit zurückgezogen werden, große Wände verschwinden oft wieder.");
      $("p-b").appendChild(el("h3", "", "Offene Wetten und Finanzierungsrate"));
      var x = D.fut && D.fut.v;
      if (x) {
        if (x.oi) chart([{ d: x.oi.map(function (e) { return [e[0], e[1] / 1e9 / (cur === "usd" ? 1 : rate() || 1)]; }), c: "#eef0f2" }], function (v) { return num(v, 1) + " Mrd."; });
        table([["Finanzierungsrate, alle " + x.h + " Stunden", pct(x.f, 4)], ["Hochgerechnet auf ein Jahr", pct(x.f * 24 / x.h * 365, 1)]].concat(x.ls ? [["Konten, die auf steigende Kurse setzen", num(x.ls, 0) + " %"]] : []));
      }
      para("Hier wetten Händler mit geliehenem Geld auf den Bitcoin-Kurs. Ist die Finanzierungsrate positiv, zahlen die Wetten auf steigende Kurse an die Gegenseite. Eine hohe Rate zeigt, dass viele auf steigende Kurse setzen.");
      para("Der Chart zeigt den Wert der offenen Wetten in den letzten " + (x && x.oi ? x.oi.length : 30) + " Tagen" + (cur === "eur" ? ", umgerechnet zum heutigen Dollarkurs" : "") + ". Fällt er schnell, wurden viele Wetten aufgelöst.");
      para("Quelle: nur die Börse " + (x ? x.src : "Binance") + ", nicht der gesamte Markt.");
    }],
    fear: ["Angst und Gier", function () {
      if (D.fear) chart([{ d: D.fear.v, c: "#eef0f2" }], function (v) { return num(v, 0); }, { min: 0, max: 100 });
      para("0 bedeutet extreme Angst, 100 extreme Gier. In den Wert fließen unter anderem Schwankungen, Handelsvolumen und Stimmung im Netz ein. Er wird einmal am Tag neu berechnet.");
      para("Er beschreibt die Stimmung und sagt keine Kurse voraus: Extreme Angst kann wochenlang anhalten.");
      para("Quelle: alternative.me");
    }],
    dom: ["Marktanteile", function () {
      if (D.dom) { var m = D.dom.v; table([["Bitcoin", num(m.btc, 1) + " %"], ["Ethereum", num(m.eth, 1) + " %"], ["Stablecoins (USDT und USDC)", num(m.st, 1) + " %"], ["Übrige", num(m.rest, 1) + " %"], ["Gesamter Kryptomarkt", big(m.cap)], ["Veränderung in 24 Stunden", pct(m.chg), m.chg >= 0 ? "pos" : "neg"]]); }
      if (D.eth) { var e = D.eth.v; chart([{ d: e, c: "#eef0f2" }], function (v) { return num(v, 4); }); table([["1 Ethereum in Bitcoin", num(last(e)[1], 5)], ["Veränderung in 30 Tagen", pct((last(e)[1] / e[Math.max(0, e.length - 31)][1] - 1) * 100, 1)]]); para("Der Chart zeigt Ethereum im Verhältnis zu Bitcoin in den letzten 90 Tagen. Steigt die Linie, läuft Ethereum besser."); }
      para("Steigt der Anteil von Bitcoin, fließt das Geld eher dorthin als in kleinere Coins. Fällt er, holen die anderen auf.");
      para("Quelle: CoinGecko");
    }],
    usd: ["Dollar-Index", function () {
      if (D.usd) chart([{ d: D.usd.v.l, c: "#eef0f2" }], function (v) { return num(v, 1); });
      var co = cor(); table([["1 Euro", num(rate(), 4) + " $"]].concat(D.usd ? [["Zum 50-Tage-Schnitt", pct((last(D.usd.v.l)[1] / mean(D.usd.v.l.slice(-50).map(function (e) { return e[1]; })) - 1) * 100, 1)]] : []).concat(co === null ? [] : [["Gleichlauf mit Bitcoin, 30 Handelstage", num(co, 2)]]));
      para("Gleichlauf: −1 heißt, Bitcoin und Dollar bewegen sich genau entgegengesetzt, +1 genau gleich, um 0 gibt es keinen Zusammenhang.");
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
        chart([{ d: f(D.cyc.v.d), c: "#eef0f2" }, { d: f(D.cyc.v.ma), c: "#cf9430" }], function (v) { return num(v, 0) + " " + SIGN[cur]; });
      }
      if (D.cyc && D.cyc.v.pi) table([["Pi Cycle Top", num(D.cyc.v.pi, 0) + " %"], ["RSI, 14 Tage", num(D.cyc.v.rsi, 0)]]);
      para("Hell der Kurs, goldfarben der Durchschnitt der letzten 200 Tage" + (cur === "eur" ? ", umgerechnet zum heutigen Dollarkurs" : "") + ".");
      para("Die große Zahl (Mayer Multiple) ist Kurs geteilt durch diesen Durchschnitt. Unter 1 liegt Bitcoin unter seinem langfristigen Schnitt, Werte ab etwa 2,4 gab es früher nahe an Höchstständen.");
      para("Pi Cycle Top: Bei 100 % kreuzt der 111-Tage-Schnitt das Doppelte des 350-Tage-Schnitts. Das passierte in früheren Zyklen nahe am Höchststand, bei wenigen Fällen ist das aber kein verlässliches Signal.");
      para("RSI: über 70 gilt als überkauft, unter 30 als überverkauft. Beim Halving halbiert sich die Belohnung für neue Bitcoin, der Termin ist aus der Blockzahl geschätzt.");
    }],
    liq: ["Stablecoins im Umlauf", function () {
      if (D.liq) chart([{ d: D.liq.v.map(function (e) { return [e[0], e[1] / 1e9 / (cur === "usd" ? 1 : rate() || 1)]; }), c: "#eef0f2" }], function (v) { return num(v, 0) + " Mrd."; });
      para("Stablecoins sind digitale Dollar, mit denen am Kryptomarkt gekauft wird. Wächst die Menge, kommt eher neues Geld in den Markt. Schrumpft sie, wird Geld abgezogen.");
      para("Quelle: DefiLlama");
    }],
    set: ["Einstellungen", settings],
    news: ["Nachrichten", function () {
      (D.news ? D.news.v.l : []).slice().sort(function (a, b) { return b.t - a.t; }).forEach(function (n) { $("p-b").appendChild(story(n)); });
      if (D.news) $("p-b").insertBefore(newsSwitch(), $("p-b").firstChild);
      if (D.news) para("Zuletzt gesammelt: " + when(D.news.v.stand) + ". Vier von fünf Meldungen sind Krypto, eine ist Börse."); else para("Die Nachrichten sind gerade nicht erreichbar. Neuer Versuch in etwa zwei Minuten.");
    }]
  };
  function show(k) { deep.hide(); $("sheet").className = k === "fut" ? "full" : ""; open = k; rows = []; $("p-b").textContent = ""; text("p-h", INFO[k][0]); $("panel").hidden = false; $("panel").scrollTop = 0; INFO[k][1](); }
  function hide() { deep.hide(); if (open === "kurse") headlines(); open = null; rows = []; $("panel").hidden = true; }
  [].forEach.call(document.querySelectorAll(".tile"), function (t) { t.addEventListener("click", function () { show(t.getAttribute("data-t")); }); });
  $("set").addEventListener("click", function () { show("set"); });
  $("eil-x").addEventListener("click", function () { closeEil(); breaking(); });
  $("news-all").addEventListener("click", function () { show("news"); });
  ["all", "run"].forEach(function (i) { $(i).addEventListener("click", function () { show("kurse"); }); });
  $("p-x").addEventListener("click", hide);
  $("panel").addEventListener("click", function (e) { if (e.target === this) hide(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") hide(); });

  /* ---------- Start ---------- */
  function setCur(c) { cur = c; save("cur", c); [].forEach.call($("cur").children, function (b) { var on = b.getAttribute("data-c") === c; b.className = on ? "on" : ""; b.setAttribute("aria-pressed", on); }); draw(); }
  $("cur").addEventListener("click", function (e) { var v = e.target.getAttribute("data-c"); if (v) setCur(v); });
  window.addEventListener("resize", function () { setTimeout(function () { draw(); belt(); headlines(); if (open) show(open); }, 120); });
  document.addEventListener("visibilitychange", function () { if (!document.hidden) { wait = 2000; connect(); work(); } });
  window.addEventListener("online", function () { wait = 2000; connect(); work(); });
  dusk(); belt(); setCur(cur); headlines(); breaking(); connect(); work(); setTimeout(rest, 6000);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { [].forEach.call(document.querySelectorAll(".tile"), function (t) { t.fitKey = ""; }); draw(); belt(); headlines(); });
  setInterval(work, 15000); setInterval(dusk, 5000); setInterval(rest, 45000); setInterval(function () { draw(); save("prices", P); }, 20000);
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js")["catch"](function () {});
})();
