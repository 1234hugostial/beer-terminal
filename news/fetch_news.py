"""Récupère les titres d'actualités depuis des flux RSS publics.

On ne garde que le titre, le lien, la date et le nom de la source
(jamais le texte complet des articles), puis on écrit data/news.json.
Aucune clé, aucun service payant : uniquement la bibliothèque standard Python.
"""
import json
import pathlib
import urllib.request
import xml.etree.ElementTree as ET
from email.utils import parsedate_to_datetime
from datetime import datetime, timezone

ROOT = pathlib.Path(__file__).resolve().parent.parent
SOURCES = ROOT / "news" / "sources.json"
OUTPUT = ROOT / "data" / "news.json"
MAX_ITEMS = 300
UA = "beer-terminal-news-bot/1.0 (+https://github.com/1234hugostial/beer-terminal)"
ATOM = "{http://www.w3.org/2005/Atom}"


def to_iso(text):
    if not text:
        return None
    text = text.strip()
    try:
        d = parsedate_to_datetime(text)
    except (TypeError, ValueError):
        try:
            d = datetime.fromisoformat(text.replace("Z", "+00:00"))
        except ValueError:
            return None
    if d.tzinfo is None:
        d = d.replace(tzinfo=timezone.utc)
    return d.astimezone(timezone.utc).isoformat()


def fetch(source):
    req = urllib.request.Request(source["url"], headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=30) as r:
        root = ET.fromstring(r.read())
    items = []
    for it in root.iter("item"):
        items.append({
            "title": (it.findtext("title") or "").strip(),
            "url": (it.findtext("link") or "").strip(),
            "published": to_iso(it.findtext("pubDate")),
        })
    for it in root.iter(ATOM + "entry"):
        link = it.find(ATOM + "link")
        items.append({
            "title": (it.findtext(ATOM + "title") or "").strip(),
            "url": link.get("href", "") if link is not None else "",
            "published": to_iso(it.findtext(ATOM + "updated") or it.findtext(ATOM + "published")),
        })
    for i in items:
        i["source"] = source["name"]
        i["lang"] = source.get("lang", "en")
    return [i for i in items if i["title"] and i["url"].startswith("http")]


def main():
    sources = json.loads(SOURCES.read_text(encoding="utf-8"))
    old = []
    if OUTPUT.exists():
        old = json.loads(OUTPUT.read_text(encoding="utf-8")).get("items", [])
    by_url = {i["url"]: i for i in old}
    status = []
    for s in sources:
        try:
            new = fetch(s)
            for i in new:
                by_url.setdefault(i["url"], i)
            status.append({"source": s["name"], "ok": True, "count": len(new)})
        except Exception as e:  # une source en panne ne bloque pas les autres
            status.append({"source": s["name"], "ok": False, "error": str(e)[:200]})
    items = sorted(by_url.values(), key=lambda i: i.get("published") or "", reverse=True)[:MAX_ITEMS]
    if [i["url"] for i in items] == [i["url"] for i in old]:
        print("Aucune nouvelle actualité.")
        return
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps({
        "updated": datetime.now(timezone.utc).isoformat(),
        "sources": status,
        "items": items,
    }, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{len(items)} actualités enregistrées.")


if __name__ == "__main__":
    main()
