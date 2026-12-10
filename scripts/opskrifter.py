#!/usr/bin/env python3
"""Fetch recipes from valdemarsro.dk into Madplanen (standard library only).

    python3 scripts/opskrifter.py hent [--max N] [--ud opskrifter.jsonl]
        Reads robots.txt and obeys it (Disallow, Crawl-delay, at least DELAY_MIN seconds between
        pages), finds the recipe pages in the sitemaps and writes one JSON line per recipe.
        Already fetched URLs in the output file are skipped, so a stopped run can resume.
    python3 scripts/opskrifter.py vis opskrifter.jsonl
        Summary of what would be saved (count, ingredient lines without amount or unit).

Only facts are kept: title, portions, time, category, tags, ingredient lines and links to the page
and its image. The method text and the photos stay on the site.
    python3 scripts/opskrifter.py gem opskrifter.jsonl
        Saves the file through the REST API, signed in with SUPABASE_EMAIL / SUPABASE_PASSWORD.
    python3 scripts/opskrifter.py sql opskrifter.jsonl --ud sql
        The same as SQL files, for running by hand.
Writing to Supabase is a separate step, run only after Christian's go.
"""
from __future__ import annotations

import argparse
import html
import json
import re
import sys
import time
import unicodedata
import urllib.request
import urllib.robotparser
from fractions import Fraction
from html.parser import HTMLParser
from pathlib import Path

SITE = "https://www.valdemarsro.dk"
USER_AGENT = "Madplanen/0.1 (privat madplan for en husstand)"
DELAY_MIN = 3.0

# Unit words as written in Danish recipes -> enhed.kode in supabase/opskrifter.sql.
UNITS = {
    "g": "g", "gr": "g", "gram": "g", "kg": "kg", "kilo": "kg",
    "ml": "ml", "cl": "cl", "dl": "dl", "l": "l", "liter": "l",
    "spsk": "spsk", "spiseske": "spsk", "spiseskefuld": "spsk",
    "tsk": "tsk", "teske": "tsk", "teskefuld": "tsk",
    "knsp": "knsp", "knivspids": "knsp",
    "stk": "stk", "styk": "stk",
    "fed": "fed", "bundt": "bundt", "bdt": "bundt",
    "dåse": "daase", "dåser": "daase", "ds": "daase",
    "pakke": "pakke", "pakker": "pakke", "pk": "pakke",
    "skive": "skive", "skiver": "skive",
    "stængel": "staengel", "stængler": "staengel", "håndfuld": "haandfuld", "håndfulde": "haandfuld",
    "ark": "ark", "nip": "knsp", "drys": "knsp", "dråbe": "draabe", "dråber": "draabe",
}
FRACTIONS = {"½": Fraction(1, 2), "¼": Fraction(1, 4), "¾": Fraction(3, 4),
             "⅓": Fraction(1, 3), "⅔": Fraction(2, 3), "⅛": Fraction(1, 8)}
_NUM = r"(?:\d+(?:[.,]\d+)?)?\s*[½¼¾⅓⅔⅛]|\d+\s*/\s*\d+|\d+(?:[.,]\d+)?"
_AMOUNT = re.compile(rf"^\s*(?P<a>{_NUM})(?:\s*[-–]\s*(?P<b>{_NUM}))?\s*")


def number(raw: str) -> float:
    raw = raw.replace(" ", "")
    total = Fraction(0)
    if raw and raw[-1] in FRACTIONS:
        total += FRACTIONS[raw[-1]]
        raw = raw[:-1]
    if "/" in raw:
        a, b = raw.split("/")
        total += Fraction(int(a), int(b))
    elif raw:
        total += Fraction(raw.replace(",", "."))
    return float(total)


def slug(text: str) -> str:
    """'Hakket oksekød' -> 'hakket-oksekoed': the ingrediens.id style."""
    text = text.lower().replace("æ", "ae").replace("ø", "oe").replace("å", "aa")
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", text).strip("-")


def parse_ingredient(line: str) -> dict:
    """'1½ dl piskefløde, kold' -> maengde 1.5, enhed 'dl', navn 'piskefløde', note 'kold'.
    A range ('2-3 fed hvidløg') takes the larger amount, so the list never runs short."""
    text = html.unescape(re.sub(r"\s+", " ", line)).strip()
    maengde = enhed = None
    valgfri = bool(re.search(r"\b(evt|eventuelt)\b\.?", text, re.I))
    rest = re.sub(r"^\s*(evt|eventuelt)\.?\s+", "", text, flags=re.I)
    m = _AMOUNT.match(rest)
    if m:
        maengde = number(m.group("b") or m.group("a"))
        rest = rest[m.end():]
        word = re.match(r"([a-zæøå]+)\.?\s+", rest, re.I)
        if word and word.group(1).lower() in UNITS:
            enhed = UNITS[word.group(1).lower()]
            rest = rest[word.end():]
        else:
            enhed = "stk"
    navn, _, note = rest.partition(",")
    return {"tekst": text, "maengde": maengde, "enhed": enhed, "navn": navn.strip(),
            "note": note.strip() or None, "valgfri": valgfri, "ingrediens_slug": slug(navn) or None}


def iso_minutes(value) -> int | None:
    """'PT1H15M' -> 75."""
    if not isinstance(value, str):
        return None
    m = re.fullmatch(r"P(?:\d+D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:\d+S)?", value.strip())
    if not m or not (m.group(1) or m.group(2)):
        return None
    return int(m.group(1) or 0) * 60 + int(m.group(2) or 0)


def portions(value) -> float | None:
    for v in value if isinstance(value, list) else [value]:
        m = re.search(r"\d+(?:[.,]\d+)?", str(v or ""))
        if m:
            return float(m.group().replace(",", "."))
    return None


class _JsonLd(HTMLParser):
    def __init__(self):
        super().__init__()
        self.blocks, self._in = [], False

    def handle_starttag(self, tag, attrs):
        self._in = tag == "script" and dict(attrs).get("type", "").lower() == "application/ld+json"
        if self._in:
            self.blocks.append("")

    def handle_endtag(self, tag):
        if tag == "script":
            self._in = False

    def handle_data(self, data):
        if self._in:
            self.blocks[-1] += data


def _walk(node):
    if isinstance(node, list):
        for n in node:
            yield from _walk(n)
    elif isinstance(node, dict):
        yield node
        for key in ("@graph", "mainEntity"):
            if key in node:
                yield from _walk(node[key])


def _is_recipe(node) -> bool:
    t = node.get("@type")
    return t == "Recipe" or (isinstance(t, list) and "Recipe" in t)


def _texts(value) -> list[str]:
    if value is None:
        return []
    if isinstance(value, str):
        return [v.strip() for v in value.split(",") if v.strip()]
    return [str(v).strip() for v in value if str(v).strip()]


def parse_recipe(page: str, url: str) -> dict | None:
    """The page's schema.org Recipe as an opskrift row with its ingredient lines, or None."""
    p = _JsonLd()
    p.feed(page)
    for block in p.blocks:
        try:
            data = json.loads(block)
        except json.JSONDecodeError:
            continue
        for node in _walk(data):
            if not _is_recipe(node):
                continue
            image = node.get("image")
            if isinstance(image, list):
                image = image[0] if image else None
            if isinstance(image, dict):
                image = image.get("url")
            lines = [parse_ingredient(l) for l in node.get("recipeIngredient") or [] if str(l).strip()]
            return {
                "titel": html.unescape(str(node.get("name", "")).strip()),
                "kilde": "valdemarsro",
                "kilde_url": url,
                "portioner": portions(node.get("recipeYield")),
                "tid_min": iso_minutes(node.get("totalTime")) or iso_minutes(node.get("cookTime")),
                "kategorier": _texts(node.get("recipeCategory")),
                "tags": _texts(node.get("keywords")),
                "billede_url": image,
                "ingredienser": [dict(l, gruppe=None, sortering=i) for i, l in enumerate(lines)],
            }
    return parse_microdata(page, url)


def _strip(fragment: str) -> str:
    return html.unescape(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", fragment))).strip()


def _prop(page: str, name: str) -> str | None:
    m = re.search(rf'<(\w+)[^>]*itemprop="{name}"[^>]*>(.*?)</\1>', page, re.S)
    return _strip(m.group(2)) if m else None


def parse_microdata(page: str, url: str) -> dict | None:
    """Valdemarsro marks recipes up with schema.org microdata (itemprop), not JSON-LD.
    Ingredient headers (li.ingredient-header) become each line's gruppe. The site's cookTime and
    totalTime are swapped (cookTime is "Tid i alt"), so the larger of the two is the total."""
    if "schema.org/Recipe" not in page:
        return None
    lst = re.search(r'<ul class="ingredientlist[^"]*">(.*?)</ul>', page, re.S)
    if not lst:
        return None
    lines, gruppe = [], None
    for cls, body in re.findall(r'<li([^>]*)>(.*?)</li>', lst.group(1), re.S):
        text = _strip(body)
        if not text:
            continue
        if "ingredient-header" in cls:
            gruppe = text
        elif "recipeIngredient" in cls:
            lines.append(dict(parse_ingredient(text), gruppe=gruppe))
    title = re.search(r'<h\d[^>]*itemprop="name"[^>]*>(.*?)</h\d>', page, re.S)
    image = re.search(r'<img[^>]*src="([^"]+)"[^>]*itemprop="image"', page) or \
        re.search(r'<meta property="og:image" content="([^"]+)"', page)
    times = [t for t in (iso_minutes(_prop(page, "cookTime")), iso_minutes(_prop(page, "totalTime"))) if t]
    return {
        "titel": _strip(title.group(1)) if title else "",
        "kilde": "valdemarsro",
        "kilde_url": url,
        "portioner": portions(_prop(page, "recipeYield")),
        "tid_min": max(times) if times else None,
        "kategorier": _texts(_prop(page, "recipeCategory")),
        "tags": _texts(_prop(page, "keywords")),
        "billede_url": image.group(1) if image else None,
        "ingredienser": [dict(l, sortering=i) for i, l in enumerate(lines)],
    }


def sitemap_urls(xml: str) -> list[str]:
    return [html.unescape(u) for u in re.findall(r"<loc>\s*([^<\s]+)\s*</loc>", xml)]


class Fetcher:
    def __init__(self, site=SITE, opener=None, sleep=time.sleep, clock=time.monotonic):
        self.site, self.sleep, self.clock = site, sleep, clock
        self.open = opener or self._open
        self.robots = urllib.robotparser.RobotFileParser()
        self.robots.parse(self.open(f"{site}/robots.txt").splitlines())
        delay = self.robots.crawl_delay(USER_AGENT)
        self.delay = max(DELAY_MIN, float(delay or 0))
        self._last = None

    @staticmethod
    def _open(url):
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.read().decode("utf-8", "replace")

    def get(self, url) -> str | None:
        if not self.robots.can_fetch(USER_AGENT, url):
            return None
        if self._last is not None:
            wait = self.delay - (self.clock() - self._last)
            if wait > 0:
                self.sleep(wait)
        try:
            return self.open(url)
        finally:
            self._last = self.clock()

    def sitemaps(self) -> list[str]:
        return self.robots.site_maps() or [f"{self.site}/sitemap_index.xml"]

    def recipe_urls(self) -> list[str]:
        """Page URLs from the sitemaps; a sitemap index is followed into the sitemaps whose
        name looks like recipes (or all of them when none does)."""
        pages, queue, seen = [], list(self.sitemaps()), set()
        while queue:
            sm = queue.pop(0)
            if sm in seen:
                continue
            seen.add(sm)
            xml = self.get(sm)
            if not xml:
                continue
            locs = sitemap_urls(xml)
            if "<sitemapindex" in xml:
                wanted = [u for u in locs if re.search(r"/(opskrift|recipe|post)-sitemap\d*\.xml", u, re.I)]
                queue.extend(wanted or locs)
            else:
                pages.extend(u for u in locs if u.startswith(self.site)
                             and not re.search(r"/(tag|category|kategori)/", u))
        # Newest first: the sitemaps list the oldest posts (book tips, not recipes) first.
        return list(dict.fromkeys(reversed(pages)))


def fetch_all(fetcher: Fetcher, out: Path, limit: int | None = None, log=print, skip=()) -> int:
    done = set(skip)
    if out.exists():
        for line in out.read_text(encoding="utf-8").splitlines():
            if line.strip():
                done.add(json.loads(line)["kilde_url"])
    urls = [u for u in fetcher.recipe_urls() if u not in done]
    log(f"{len(urls)} sider at hente ({len(done)} hentet før), {fetcher.delay:g} s mellem hver")
    saved = 0
    with out.open("a", encoding="utf-8") as f:
        for url in urls:
            if limit is not None and saved >= limit:
                break
            try:
                page = fetcher.get(url)
            except Exception as e:  # one bad page must not stop the run
                log(f"fejl {url}: {e}")
                continue
            recipe = parse_recipe(page, url) if page else None
            if recipe and recipe["ingredienser"]:
                recipe["hentet"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
                f.write(json.dumps(recipe, ensure_ascii=False) + "\n")
                f.flush()
                saved += 1
                log(f"{saved}: {recipe['titel']}")
    return saved


def summary(path: Path) -> dict:
    rows = [json.loads(l) for l in path.read_text(encoding="utf-8").splitlines() if l.strip()]
    lines = [i for r in rows for i in r["ingredienser"]]
    return {
        "opskrifter": len(rows),
        "uden_portioner": sum(1 for r in rows if not r["portioner"]),
        "ingredienslinjer": len(lines),
        "uden_maengde": sum(1 for i in lines if i["maengde"] is None),
        "forskellige_ingredienser": len({i["ingrediens_slug"] for i in lines if i["ingrediens_slug"]}),
    }


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    h = sub.add_parser("hent")
    h.add_argument("--max", type=int)
    h.add_argument("--ud", type=Path, default=Path("opskrifter.jsonl"))
    h.add_argument("--kun-nye", action="store_true",
                   help="skip recipes already in Supabase (SUPABASE_EMAIL, SUPABASE_PASSWORD)")
    v = sub.add_parser("vis")
    v.add_argument("fil", type=Path)
    q = sub.add_parser("sql", help="write the SQL that loads the file into Supabase")
    q.add_argument("fil", type=Path)
    q.add_argument("--ud", type=Path, default=Path("sql"))
    q.add_argument("--pr-fil", type=int, default=200, help="recipes per SQL file")
    g = sub.add_parser("gem", help="save the file in Supabase as a household member "
                                   "(SUPABASE_EMAIL, SUPABASE_PASSWORD)")
    g.add_argument("fil", type=Path)
    a = ap.parse_args(argv)
    if a.cmd == "hent":
        skip = saved_urls() if a.kun_nye else ()
        fetch_all(Fetcher(), a.ud, a.max, skip=skip)
    elif a.cmd == "vis":
        print(json.dumps(summary(a.fil), ensure_ascii=False, indent=2))
    elif a.cmd == "sql":
        for f in write_sql(a.fil, a.ud, a.pr_fil):
            print(f)
    else:
        import ingredienser as ing
        items, recipes = ing.build(ing.load_jsonl(a.fil))
        print(json.dumps(ing.save_rest(database(), recipes, items)))


def database():
    """Signed in as a household member, like scripts/rema_priser.py."""
    import os
    import rema_priser as rp
    return rp.Db(os.environ.get("SUPABASE_URL", rp.SUPABASE_URL),
                 os.environ.get("SUPABASE_ANON_KEY", rp.SUPABASE_ANON_KEY),
                 os.environ["SUPABASE_EMAIL"], os.environ["SUPABASE_PASSWORD"])


def saved_urls() -> set[str]:
    return {r["kilde_url"] for r in database().select_all("opskrift?select=kilde_url&kilde_url=not.is.null")}


def write_sql(src: Path, out: Path, per_file: int = 200) -> list[Path]:
    """00_ingrediens.sql, then the recipes in files of per_file statements, each in a transaction."""
    import ingredienser as ing
    items, recipes = ing.build(ing.load_jsonl(src))
    out.mkdir(parents=True, exist_ok=True)
    files = [out / "00_ingrediens.sql"]
    files[0].write_text(ing.ingrediens_sql(items), encoding="utf-8")
    for n, start in enumerate(range(0, len(recipes), per_file), 1):
        f = out / f"{n:02d}_opskrifter.sql"
        body = "".join(ing.recipe_sql(r) for r in recipes[start:start + per_file])
        f.write_text("begin;\n" + body + "commit;\n", encoding="utf-8")
        files.append(f)
    return files


if __name__ == "__main__":
    sys.exit(main())
