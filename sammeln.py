"""Sammelt die Nachrichten aus quellen.json und schreibt sie in eine Datei.
Läuft auf GitHub (siehe .github/workflows/news.yml), nicht auf dem iPad.
Aufruf: python3 sammeln.py ziel.json [adresse-der-letzten-ausgabe]"""
import html, json, re, sys, time, urllib.parse, urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime

KENNUNG = "Marktblick-News/1.0 (private Kurstafel)"
PRO_QUELLE, TAGE = 20, 7


def laden(url):
    r = urllib.request.Request(url, headers={"User-Agent": KENNUNG, "Accept": "application/rss+xml, application/xml, application/json, */*"})
    with urllib.request.urlopen(r, timeout=20) as a:
        d = a.read(5_000_001)
    if len(d) > 5_000_000:
        raise ValueError("Antwort zu groß")
    return d


def zeit(s):
    s = (s or "").strip()
    try:
        d = datetime.fromisoformat(s.replace("Z", "+00:00"))
    except ValueError:
        d = parsedate_to_datetime(s)
    if d.tzinfo is None:
        d = d.replace(tzinfo=timezone.utc)
    return int(d.timestamp() * 1000)


def text(s):
    s = html.unescape(re.sub(r"<[^>]+>", "", html.unescape(s or "")))
    return re.sub(r"\s+", " ", s).strip()


def aus_xml(d):
    if b"<!ENTITY" in d:
        raise ValueError("XML mit Entitäten wird nicht gelesen")
    out = []
    for e in ET.fromstring(d.lstrip()).iter():
        if e.tag.split("}")[-1] not in ("item", "entry"):
            continue
        f = {}
        for k in e:
            n = k.tag.split("}")[-1]
            v = k.get("href") if n == "link" and k.get("href") else k.text
            if n == "link" and k.get("rel", "alternate") != "alternate":
                continue
            f.setdefault(n, v)
        out.append((f.get("title"), f.get("link"), f.get("pubDate") or f.get("published") or f.get("date") or f.get("updated")))
    return out


def lesen(q):
    """Erst der Feed selbst, sonst rss2json (dort nur etwa einmal am Tag frisch)."""
    try:
        l, weg = aus_xml(laden(q["rss"])), "direkt"
        if not l:
            raise ValueError("keine Meldungen")
    except Exception as e:
        grund = f"{type(e).__name__}: {e}"[:120]
        j = json.loads(laden("https://api.rss2json.com/v1/api.json?rss_url=" + urllib.parse.quote(q["rss"], safe="")))
        l, weg = [(i["title"], i["link"], i["pubDate"]) for i in j["items"]], "rss2json, weil " + grund
    return l, weg


def worte(s):
    return set(re.findall(r"\w+", s.lower()))


def muster(l):
    return re.compile(r"(?<!\w)(?:" + "|".join(l) + r")(?!\w)" if l else r"(?!)", re.I)


def sammeln(cfg, alt):
    jetzt, news, status = int(time.time() * 1000), [], []
    sperre = [w.lower() for w in cfg.get("ohne", [])]
    politik, boerse = muster(cfg.get("politik")), muster(cfg.get("boerse"))   # nur für Aktienquellen
    for q in cfg["quellen"]:
        eigene = []
        try:
            roh, weg = lesen(q)
            for titel, link, wann in roh:
                try:
                    h, u, t = text(titel), (link or "").strip(), min(zeit(wann), jetzt)
                except (ValueError, TypeError):
                    continue
                if q["art"] == "aktien" and politik.search(h) and not boerse.search(h):
                    continue
                if h and re.match(r"https?://", u) and not any(w in h.lower() for w in sperre):
                    eigene.append({"s": q["name"], "a": q["art"], "h": h[:220], "u": u, "t": t})
            if not eigene:
                raise ValueError("keine brauchbaren Meldungen")
        except Exception as e:                       # Quelle gestört: letzte Meldungen behalten
            weg = "gestört: " + f"{type(e).__name__}: {e}"[:160]
            eigene = [n for n in alt.get("news", []) if n["s"] == q["name"]]
        eigene = sorted((n for n in eigene if n["t"] > jetzt - TAGE * 864e5), key=lambda n: -n["t"])[:PRO_QUELLE]
        for n in eigene:                             # dieselbe Geschichte nur einmal
            w = worte(n["h"])
            if not any(n["u"] == m["u"] or len(w & worte(m["h"])) >= 0.55 * len(w | worte(m["h"])) for m in news):
                news.append(n)
        status.append({"name": q["name"], "weg": weg, "neueste": eigene[0]["t"] if eigene else None})
        print(q["name"], "|", len(eigene), "|", weg)
    news.sort(key=lambda n: -n["t"])
    return {"stand": jetzt, "quellen": status, "news": news}


if __name__ == "__main__":
    ziel, alt = sys.argv[1], {}
    if len(sys.argv) > 2:
        try:
            alt = json.loads(laden(sys.argv[2]))
        except Exception as e:
            print("Noch keine alte Ausgabe:", e)
    neu = sammeln(json.load(open("quellen.json", encoding="utf-8")), alt)
    if not neu["news"]:
        sys.exit("Keine einzige Quelle erreichbar")
    json.dump(neu, open(ziel, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print(len(neu["news"]), "Meldungen gespeichert")
