#!/usr/bin/env python3
"""Fetch REMA 1000's product range and prices and store them in Supabase.

REMA 1000 has one national price list. Its app and website read the whole catalogue from a
public, undocumented endpoint (no login): departments -> categories -> products, about 10 MB.
It is unofficial and may change without notice, so the parser is lenient and the job fails
loudly (non-zero exit) when it finds no products.

Usage:
    python3 scripts/rema_priser.py vis                 # fetch and summarise, writes nothing
    python3 scripts/rema_priser.py vis --fil kat.json  # same, from a saved catalogue file
    python3 scripts/rema_priser.py gem                 # fetch and save to Supabase

Saving signs in as a household member: SUPABASE_EMAIL and SUPABASE_PASSWORD. SUPABASE_URL and
SUPABASE_ANON_KEY default to the MyMoney project (Madplanen shares it).

What is saved (tables in supabase/priser.sql):
  vare       one row per product, upserted on (kaede, kaede_vare_id)
  vare_pris  a new row only when the price or the offer changed since the last saved row,
             so the table is the price history
Products no longer in the catalogue are marked aktiv = false.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, asdict
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP

KAEDE = "rema"
CATALOGUE_URL = "https://api.digital.rema1000.dk/api/v1/catalog/store/1/withchildren"
PRODUCT_URL = "https://shop.rema1000.dk/varer/{id}"

SUPABASE_URL = "https://btsvtxlwgrikkoonewcg.supabase.co"
SUPABASE_ANON_KEY = "sb_publishable_KCUX_5nXwEKSxrY3rarS3Q_flWpz9e4"

# REMA department -> indkoebskategori.id (the recipe tables' stable slugs; an id not in the table
# is left empty). Departments not listed (Personlig pleje, Baby, Kiosk, ...) get no aisle.
AFDELING_TIL_KATEGORI = {
    "frugt & grønt": "frugt-groent",
    "brød & bavinchi": "broed",
    "kød, fisk & fjerkræ": "koed-fisk",
    "mejeri": "mejeri",
    "ost m.v.": "mejeri",
    "køl": "koel",
    "frost": "frost",
    "kolonial": "kolonial",
    "drikkevarer": "drikkevarer",
    "slik": "snacks",
    "husholdning": "husholdning",
}

# Package size from the product's "underline", e.g. "500 GR. / KLASSE 1", "1 LTR. / ARLA",
# "2 X 125 GR.", "6 STK.". Normalised to g, ml or stk.
_UNITS = {
    "kg": ("g", 1000), "g": ("g", 1), "gr": ("g", 1), "gram": ("g", 1),
    "l": ("ml", 1000), "ltr": ("ml", 1000), "liter": ("ml", 1000),
    "dl": ("ml", 100), "cl": ("ml", 10), "ml": ("ml", 1),
    "stk": ("stk", 1), "st": ("stk", 1), "bdt": ("stk", 1), "bundt": ("stk", 1),
}
_SIZE = re.compile(
    r"(?:(\d+)\s*[x×]\s*)?(\d+(?:[.,]\d+)?)\s*(kg|gram|gr|g|liter|ltr|l|dl|cl|ml|stk|st|bdt|bundt)\b\.?",
    re.IGNORECASE,
)


_PER_KG = re.compile(r"\b(pr\.?|per)\s*kg\b", re.IGNORECASE)


def parse_size(text: str | None) -> tuple[Decimal | None, str | None]:
    if not text:
        return None, None
    m = _SIZE.search(text)
    if not m:
        # Sold by weight ("PR. KG."): the price is per kilo.
        return (Decimal(1000), "g") if _PER_KG.search(text) else (None, None)
    count, amount, unit = m.groups()
    base, factor = _UNITS[unit.lower()]
    value = Decimal(amount.replace(",", ".")) * factor * (int(count) if count else 1)
    return (value.quantize(Decimal(1)) if value == value.to_integral() else value.normalize()), base


def _kr(value) -> Decimal | None:
    if value is None or value == "":
        return None
    return Decimal(str(value)).quantize(Decimal("0.01"), ROUND_HALF_UP)


def _date(value) -> str | None:
    if not value:
        return None
    return str(value)[:10]


@dataclass
class Vare:
    kaede_vare_id: str
    navn: str
    underline: str | None
    afdeling: str | None
    kategori: str | None
    ean: str | None
    maengde: Decimal | None
    enhed: str | None
    normalpris: Decimal
    tilbudspris: Decimal | None
    tilbud_fra: str | None
    tilbud_til: str | None
    billede_url: str | None


def _first_image(images) -> str | None:
    if isinstance(images, list) and images:
        img = images[0]
        if isinstance(img, dict):
            return img.get("medium") or img.get("large") or img.get("small")
    return None


def parse_product(p: dict, afdeling: str | None, kategori: str | None) -> Vare | None:
    pricing = p.get("pricing") or {}
    price = _kr(pricing.get("price"))
    normal = _kr(pricing.get("normal_price")) or price
    if normal is None or p.get("id") is None:
        return None
    on_offer = bool(pricing.get("is_on_discount")) and price is not None and price < normal
    # REMA gives the day the price changes back ("price_changes_on", type "campaign"), not a start.
    changes_on = pricing.get("price_changes_on") if pricing.get("price_changes_type") == "campaign" else None
    tilbud_til = (date.fromisoformat(str(changes_on)[:10]) - timedelta(days=1)).isoformat() if changes_on else None
    underline = p.get("underline")
    maengde, enhed = parse_size(underline)
    ean = p.get("ean") or p.get("gtin")
    codes = p.get("bar_codes") or p.get("barcodes")
    if not ean and isinstance(codes, list) and codes:
        ean = codes[0]
    return Vare(
        kaede_vare_id=str(p["id"]),
        navn=str(p.get("name") or "").strip(),
        underline=underline,
        afdeling=afdeling,
        kategori=kategori,
        ean=str(ean) if ean else None,
        maengde=maengde,
        enhed=enhed,
        normalpris=normal,
        tilbudspris=price if on_offer else None,
        tilbud_fra=None,
        tilbud_til=tilbud_til if on_offer else None,
        billede_url=_first_image(p.get("images")),
    )


def walk_catalogue(node, names=()):
    """Yield (product dict, department name, category name) from the nested catalogue.

    Lenient on purpose: a product is any object with "pricing" and "id"; the named objects
    above it are its department (outermost) and category (innermost).
    """
    if isinstance(node, list):
        for item in node:
            yield from walk_catalogue(item, names)
        return
    if not isinstance(node, dict):
        return
    if "pricing" in node and "id" in node:
        # The outermost name is the store ("Rema1000 DK"); then department, then category.
        afd = names[-2] if len(names) >= 2 else (names[-1] if names else None)
        kat = names[-1] if len(names) >= 2 else None
        yield node, afd, kat
        return
    name = node.get("name")
    inner = names + (str(name),) if isinstance(name, str) and name else names
    for child in node.values():
        if isinstance(child, (list, dict)):
            yield from walk_catalogue(child, inner)


def parse_catalogue(data) -> list[Vare]:
    seen: dict[str, Vare] = {}
    for p, afdeling, kategori in walk_catalogue(data):
        v = parse_product(p, afdeling, kategori)
        if v and v.navn and v.kaede_vare_id not in seen:
            seen[v.kaede_vare_id] = v
    return list(seen.values())


def fetch_catalogue() -> object:
    req = urllib.request.Request(CATALOGUE_URL, headers={"accept": "application/json", "user-agent": "madplanen/1.0"})
    with urllib.request.urlopen(req, timeout=120) as resp:
        return json.loads(resp.read())


# --- Supabase -------------------------------------------------------------------------------

class DatabaseError(RuntimeError):
    pass


def _request(method, url, headers, body=None):
    data = None if body is None else json.dumps(body, default=str).encode()
    req = urllib.request.Request(url, data=data, method=method, headers={"content-type": "application/json", **headers})
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            text = resp.read().decode()
            return json.loads(text) if text else None
    except urllib.error.HTTPError as err:
        raise DatabaseError(err.read().decode(errors="replace")) from None


class Db:
    def __init__(self, url, anon_key, email, password):
        self.url = url.rstrip("/")
        self.anon_key = anon_key
        session = _request("POST", f"{self.url}/auth/v1/token?grant_type=password", {"apikey": anon_key},
                           {"email": email, "password": password})
        self.token = session["access_token"]

    def call(self, method, path, body=None, prefer=None):
        headers = {"apikey": self.anon_key, "authorization": f"Bearer {self.token}"}
        if prefer:
            headers["prefer"] = prefer
        return _request(method, f"{self.url}/rest/v1/{path}", headers, body)

    def select_all(self, path):
        rows, start = [], 0
        while True:
            sep = "&" if "?" in path else "?"
            page = self.call("GET", f"{path}{sep}limit=1000&offset={start}")
            rows += page
            if len(page) < 1000:
                return rows
            start += 1000


def _price_key(normal, offer, fra, til):
    return (_kr(normal), _kr(offer), _date(fra), _date(til))


def plan_changes(varer: list[Vare], latest: dict[str, tuple]) -> list[Vare]:
    """Products whose price or offer differs from the last saved row (or that have none)."""
    return [v for v in varer
            if latest.get(v.kaede_vare_id) != _price_key(v.normalpris, v.tilbudspris, v.tilbud_fra, v.tilbud_til)]


def save(db: Db, varer: list[Vare]) -> dict:
    now = datetime.now(timezone.utc).isoformat()
    try:
        kategorier = {r["id"] for r in db.select_all("indkoebskategori?select=id")}
    except DatabaseError:  # the recipe tables are not there yet
        kategorier = set()

    rows = []
    for v in varer:
        aisle = AFDELING_TIL_KATEGORI.get((v.afdeling or "").lower())
        rows.append({
            "kaede": KAEDE, "kaede_vare_id": v.kaede_vare_id, "ean": v.ean, "navn": v.navn,
            "maerke": (v.underline.split("/", 1)[1].strip() or None) if v.underline and "/" in v.underline else None,
            "kaede_kategori": " / ".join(x for x in (v.afdeling, v.kategori) if x) or None,
            "kategori_id": aisle if aisle in kategorier else None,
            "maengde": v.maengde, "enhed": v.enhed,
            "url": PRODUCT_URL.format(id=v.kaede_vare_id), "billede_url": v.billede_url,
            "aktiv": True, "sidst_set": now,
        })
    ids = {}
    for i in range(0, len(rows), 500):
        saved = db.call("POST", "vare?on_conflict=kaede,kaede_vare_id&select=id,kaede_vare_id", rows[i:i + 500],
                        prefer="resolution=merge-duplicates,return=representation")
        ids.update({r["kaede_vare_id"]: r["id"] for r in saved})

    # Mark products gone from the catalogue.
    gone = db.call("PATCH", f"vare?kaede=eq.{KAEDE}&aktiv=eq.true&sidst_set=lt.{urllib.parse.quote(now)}&select=id",
                   {"aktiv": False}, prefer="return=representation")

    latest = {}
    for r in db.select_all(f"vare_seneste_pris?kaede=eq.{KAEDE}&select=kaede_vare_id,normalpris,tilbudspris,tilbud_fra,tilbud_til"):
        latest[r["kaede_vare_id"]] = _price_key(r["normalpris"], r["tilbudspris"], r["tilbud_fra"], r["tilbud_til"])
    changed = plan_changes(varer, latest)
    prices = [{"vare_id": ids[v.kaede_vare_id], "hentet": now, "normalpris": v.normalpris,
               "tilbudspris": v.tilbudspris, "tilbud_fra": v.tilbud_fra, "tilbud_til": v.tilbud_til}
              for v in changed if v.kaede_vare_id in ids]
    for i in range(0, len(prices), 500):
        db.call("POST", "vare_pris", prices[i:i + 500], prefer="return=minimal")
    return {"varer": len(rows), "nye_priser": len(prices), "udgaaet": len(gone or [])}


# --- Summary --------------------------------------------------------------------------------

EKSEMPLER = ["agurk", "løg", "gulerødder", "kartofler", "hakket oksekød", "kyllingebryst", "laks",
             "spaghetti", "ris", "letmælk", "smør", "æg", "piskefløde", "hakkede tomater", "citron"]


def summary(varer: list[Vare]) -> str:
    by_dept: dict[str, list[Vare]] = {}
    for v in varer:
        by_dept.setdefault(v.afdeling or "(ingen afdeling)", []).append(v)
    lines = ["| Afdeling | Indkøbskategori | Varer | På tilbud | Med størrelse |", "|---|---|--:|--:|--:|"]
    for dept, vs in sorted(by_dept.items(), key=lambda kv: -len(kv[1])):
        lines.append(f"| {dept} | {AFDELING_TIL_KATEGORI.get(dept.lower(), '–')} | {len(vs)} | "
                     f"{sum(1 for v in vs if v.tilbudspris)} | {sum(1 for v in vs if v.enhed)} |")
    lines.append(f"| **I alt** | | **{len(varer)}** | **{sum(1 for v in varer if v.tilbudspris)}** | "
                 f"**{sum(1 for v in varer if v.enhed)}** |")
    lines += ["", "Eksempler:", "", "| Vare | Størrelse | Normalpris | Tilbud | Tilbud til |", "|---|---|--:|--:|--|"]
    examples = []
    for word in EKSEMPLER:
        hit = next((v for v in varer if v.navn.lower().startswith(word) and v not in examples), None)
        if hit:
            examples.append(hit)
    for v in examples or varer[:15]:
        size = f"{v.maengde} {v.enhed}" if v.enhed else (v.underline or "–")
        lines.append(f"| {v.navn} | {size} | {v.normalpris} | {v.tilbudspris or ''} | {v.tilbud_til or ''} |")
    return "\n".join(lines)


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("kommando", choices=["vis", "gem"])
    ap.add_argument("--fil", help="read the catalogue from this JSON file instead of fetching it")
    args = ap.parse_args(argv)

    if args.fil:
        with open(args.fil, encoding="utf-8") as f:
            data = json.load(f)
    else:
        data = fetch_catalogue()
    varer = parse_catalogue(data)
    if not varer:
        print("Fandt ingen varer i REMA 1000's katalog: formatet har måske ændret sig.", file=sys.stderr)
        return 1

    text = summary(varer)
    print(text)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as f:
            f.write(f"## REMA 1000 ({args.kommando})\n\n{text}\n")

    if args.kommando == "gem":
        db = Db(os.environ.get("SUPABASE_URL", SUPABASE_URL), os.environ.get("SUPABASE_ANON_KEY", SUPABASE_ANON_KEY),
                os.environ["SUPABASE_EMAIL"], os.environ["SUPABASE_PASSWORD"])
        result = save(db, varer)
        print(json.dumps(result))
    return 0


if __name__ == "__main__":
    sys.exit(main())
