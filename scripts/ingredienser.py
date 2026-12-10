"""Turn parsed recipe lines into `ingrediens` rows: one canonical name per item, its aisle
(indkoebskategori) and base unit, and SQL to load recipes into Supabase.

Canonical items come first from SEED (the same ids as src/eksempel.js, which the app and the
prices thread already use); other names get a slug id and an aisle from AISLE_RULES. The rules are
a first guess: an item can be moved in the database, and `on conflict do nothing` keeps that.
"""
from __future__ import annotations

import json
import re

from opskrifter import slug

# id: (navn, kategori_id, basisenhed, g_pr_stk, g_pr_ml, basisvare). Mirrors src/eksempel.js.
SEED = {
    "agurk": ("Agurk", "frugt-groent", "stk", None, None, False),
    "citron": ("Citron", "frugt-groent", "stk", None, None, False),
    "loeg": ("Løg", "frugt-groent", "stk", 125, None, False),
    "roedloeg": ("Rødløg", "frugt-groent", "stk", None, None, False),
    "hvidloeg": ("Hvidløg", "frugt-groent", "stk", None, None, False),
    "gulerod": ("Gulerødder", "frugt-groent", "g", 100, None, False),
    "kartofler": ("Kartofler", "frugt-groent", "g", None, None, False),
    "dild": ("Dild", "frugt-groent", "stk", None, None, False),
    "persille": ("Persille", "frugt-groent", "stk", None, None, False),
    "basilikum": ("Basilikum", "frugt-groent", "stk", None, None, False),
    "aeble": ("Æble", "frugt-groent", "stk", None, None, False),
    "tomat": ("Tomater", "frugt-groent", "stk", None, None, False),
    "peberfrugt": ("Peberfrugt", "frugt-groent", "stk", None, None, False),
    "spidskaal": ("Spidskål", "frugt-groent", "stk", None, None, False),
    "ingefaer": ("Ingefær", "frugt-groent", "g", None, None, False),
    "pita": ("Pitabrød", "broed", "stk", None, None, False),
    "tortilla": ("Tortillas", "broed", "stk", None, None, False),
    "kylling": ("Kyllingebryst", "koed-fisk", "g", None, None, False),
    "hakket-svin": ("Hakket svinekød", "koed-fisk", "g", None, None, False),
    "hakket-okse": ("Hakket oksekød", "koed-fisk", "g", None, None, False),
    "laks": ("Laksefilet", "koed-fisk", "g", None, None, False),
    "torsk": ("Torskefilet", "koed-fisk", "g", None, None, False),
    "bacon": ("Bacon i tern", "koed-fisk", "g", None, None, False),
    "feta": ("Feta", "mejeri", "g", None, None, False),
    "yoghurt": ("Græsk yoghurt", "mejeri", "g", None, 1, False),
    "creme-fraiche": ("Creme fraiche 18 %", "mejeri", "ml", None, 1, False),
    "mozzarella": ("Mozzarella", "mejeri", "stk", None, None, False),
    "parmesan": ("Parmesan", "mejeri", "g", None, None, False),
    "smoer": ("Smør", "mejeri", "g", None, None, True),
    "aeg": ("Æg", "mejeri", "stk", None, None, False),
    "maelk": ("Mælk", "mejeri", "ml", None, None, False),
    "revet-ost": ("Revet ost", "mejeri", "g", None, None, False),
    "gaer": ("Gær", "koel", "stk", None, None, False),
    "aerter": ("Ærter", "frost", "g", None, None, False),
    "bulgur": ("Bulgur", "kolonial", "g", None, None, False),
    "linser": ("Røde linser", "kolonial", "g", None, None, False),
    "kokosmaelk": ("Kokosmælk", "kolonial", "ml", None, None, False),
    "ris": ("Ris", "kolonial", "g", None, None, False),
    "pasta": ("Pasta", "kolonial", "g", None, None, False),
    "hakkede-tomater": ("Hakkede tomater", "kolonial", "stk", None, None, False),
    "kikaerter": ("Kikærter", "kolonial", "stk", None, None, False),
    "bouillon": ("Bouillonterning", "kolonial", "stk", None, None, True),
    "hvedemel": ("Hvedemel", "krydderier", "g", None, 0.6, True),
    "karry": ("Karry", "krydderier", "g", None, 0.5, True),
    "spidskommen": ("Spidskommen", "krydderier", "g", None, 0.5, True),
    "salt": ("Salt", "krydderier", "g", None, 1.2, True),
    "peber": ("Peber", "krydderier", "g", None, 0.5, True),
    "olivenolie": ("Olivenolie", "olie-saucer", "ml", None, None, True),
    "sojasauce": ("Sojasauce", "olie-saucer", "ml", None, None, True),
    # Not in the example data, but common enough to need one id.
    "salt-og-peber": ("Salt og peber", "krydderier", "g", None, None, True),
    "vand": ("Vand", "ikke-placeret", "ml", None, 1, True),
    "sukker": ("Sukker", "krydderier", "g", None, 0.85, True),
    "piskefloede": ("Piskefløde", "mejeri", "ml", None, 1, False),
}

# Normalised name -> SEED id (plural forms, product words the seed name leaves out).
ALIASES = {
    "løg": "loeg", "gule løg": "loeg", "rødløg": "roedloeg", "hvidløg": "hvidloeg", "hvidløgsfed": "hvidloeg",
    "gulerod": "gulerod", "gulerødder": "gulerod", "kartoffel": "kartofler", "kartofler": "kartofler",
    "nye kartofler": "kartofler", "dild": "dild", "persille": "persille", "bredbladet persille": "persille",
    "kruspersille": "persille", "basilikum": "basilikum", "æble": "aeble", "æbler": "aeble",
    "tomat": "tomat", "tomater": "tomat", "peberfrugt": "peberfrugt", "peberfrugter": "peberfrugt",
    "rød peberfrugt": "peberfrugt", "spidskål": "spidskaal", "ingefær": "ingefaer", "agurk": "agurk",
    "agurker": "agurk", "citron": "citron", "citroner": "citron", "pitabrød": "pita", "tortillas": "tortilla",
    "tortilla": "tortilla", "kyllingebryst": "kylling", "kyllingebrystfilet": "kylling",
    "kyllingefilet": "kylling", "kyllingebrystfileter": "kylling", "hakket svinekød": "hakket-svin",
    "hakket oksekød": "hakket-okse", "laksefilet": "laks", "laks": "laks", "torskefilet": "torsk",
    "torsk": "torsk", "bacon": "bacon", "bacon i tern": "bacon", "feta": "feta", "græsk yoghurt": "yoghurt",
    "creme fraiche": "creme-fraiche", "cremefraiche": "creme-fraiche", "mozzarella": "mozzarella",
    "parmesan": "parmesan", "smør": "smoer", "æg": "aeg", "mælk": "maelk", "sødmælk": "maelk",
    "letmælk": "maelk", "revet ost": "revet-ost", "gær": "gaer", "ærter": "aerter", "bulgur": "bulgur",
    "røde linser": "linser", "kokosmælk": "kokosmaelk", "ris": "ris", "pasta": "pasta",
    "hakkede tomater": "hakkede-tomater", "hakkede tomater på dåse": "hakkede-tomater",
    "kikærter": "kikaerter", "bouillonterning": "bouillon", "bouillon": "bouillon", "hvedemel": "hvedemel",
    "karry": "karry", "spidskommen": "spidskommen", "salt": "salt", "flagesalt": "salt", "havsalt": "salt",
    "peber": "peber", "friskkværnet peber": "peber", "sort peber": "peber", "olivenolie": "olivenolie",
    "sojasauce": "sojasauce", "soja": "sojasauce", "salt og peber": "salt-og-peber",
    "salt og friskkværnet peber": "salt-og-peber", "vand": "vand", "kogende vand": "vand",
    "lunkent vand": "vand", "koldt vand": "vand", "stuetempereret vand": "vand", "sukker": "sukker",
    "piskefløde": "piskefloede", "fløde": "piskefloede",
}

# Words that describe the state of an item, not which item to buy.
_DESCRIPTORS = (r"frisk|friske|friskt|øko|økologisk|økologiske|store|stor|stort|små|lille|mellemstore|"
                r"kold|koldt|kolde|lun|lunt|lunken|blødt|blød|bløde|stuetempereret|kogte|kogt|"
                r"finthakket|finthakkede|hakket fin")
_LEAD = re.compile(rf"^(?:(?:{_DESCRIPTORS})\s+)+", re.I)


def normalize(navn: str) -> str:
    """'Frisk timian (ca. 1 bundt)' -> 'timian'. Keeps words that change what you buy (tørret, røget)."""
    n = re.sub(r"\(.*?\)", " ", navn.lower())
    n = re.split(r"[;:]", n)[0]
    n = re.sub(r"\s+(til|efter)\s+.*$", "", n)          # 'vand til det dækker', 'olie til stegning'
    n = re.sub(r"\s+", " ", _LEAD.sub("", n.strip())).strip(" .-")
    return n


# (kategori_id, words). The first rule with a word contained in the name wins, so put the more
# specific ones first ('kokosmælk' before 'mælk', 'tørret' herbs before fresh herbs).
AISLE_RULES = [
    ("frost", ["frosne", "frossen", "frost"]),
    ("kolonial", ["på dåse", "dåse", "kokosmælk", "kokosmel", "tomatpuré", "passata", "bouillon", "fond",
                  "pasta", "spaghetti", "penne", "lasagne", "nudler", "gnocchi", "ris", "bulgur", "couscous",
                  "quinoa", "linser", "kikærter", "bønner", "havregryn", "müsli", "nødder", "mandler",
                  "valnødder", "hasselnødder", "pistacie", "pinjekerner", "cashew", "kerner", "frø",
                  "rosiner", "svesker", "marcipan", "nougat", "tørrede", "abrikoser", "dadler", "honning", "sirup", "marmelade", "syltetøj",
                  "kapers", "oliven", "soltørrede", "tahin", "peanutbutter", "jordnøddesmør", "rasp",
                  "makroner", "kiks", "karamel", "chokolade", "kakao", "kaffe", "espresso", "te ", "tortillachips"]),
    ("krydderier", ["tørret", "tørrede", "stødt", "salt", "peber", "karry", "spidskommen", "paprika",
                    "kanel", "kardemomme", "nellike", "muskat", "chiliflager", "chilipulver", "gurkemeje",
                    "koriander frø", "fennikelfrø", "oregano", "allehånde", "laurbær", "stjerneanis",
                    "vanilje", "sukker", "mel", "hvedemel", "rugmel", "speltmel", "mandelmel", "bagepulver", "natron", "husblas", "gelatine", "kulør",
                    "maizena", "majsstivelse", "krymmel", "glimmer", "guldstøv", "hjortetakssalt"]),
    ("olie-saucer", ["olie", "eddike", "sennep", "ketchup", "mayonnaise", "soja", "fiskesauce",
                     "worcestershire", "tabasco", "sriracha", "chilisauce", "hoisin", "pesto", "dressing",
                     "balsamico", "remoulade", "aioli"]),
    ("koed-fisk", ["kylling", "kalkun", "and ", "andebryst", "andelår", "andeskrog", "and", "gås",
                   "oksekød", "okse", "kalv", "svin", "flæsk", "bacon", "lam", "hakket", "fars", "bøf",
                   "mørbrad", "culotte", "entrecote", "kotelet", "laks", "torsk", "rejer", "fisk",
                   "tun", "sej", "tunfisk", "rødspætte", "muslinger", "krabbe", "hummer", "kammusling", "pølse",
                   "chorizo", "indmad", "kråse", "skrog"]),
    ("paalaeg", ["skinke", "spegepølse", "salami", "pålæg", "serrano", "prosciutto", "leverpostej"]),
    ("mejeri", ["mælk", "fløde", "smør", "ost", "flødeost", "hytteost", "gedeost", "cheddar", "brie",
                "gouda", "danbo", "manchego", "halloumi", "pecorino", "gorgonzola", "parmesan", "mozzarella", "feta", "burrata", "ricotta",
                "mascarpone", "yoghurt", "skyr", "creme fraiche", "cremefraiche", "kærnemælk", "æg",
                "æggeblomme", "æggehvide", "hytteost", "philadelphia"]),
    ("koel", ["gær", "pesto", "hummus", "tzatziki", "tofu", "butterdej", "tærtedej", "pizzadej"]),
    ("broed", ["brød", "bolle", "boller", "baguette", "pita", "tortilla", "wraps", "naan", "focaccia",
               "ciabatta", "toast", "blinis", "birkes", "surdej"]),
    ("drikkevarer", ["vin", "portvin", "mørk rom", "lys rom", "hvid rom", "gin", "vodka", "whisk", "øl", "cider", "juice", "saft",
                     "danskvand", "sodavand", "tonic", "likør", "kahlua", "baileys", "cognac", "brandy",
                     "champagne", "cava", "prosecco", "snaps", "isterninger"]),
    ("snacks", ["chips", "slik", "vingummi", "lakrids", "popcorn"]),
    ("frugt-groent", ["salat", "rucola", "spinat", "kål", "løg", "porre", "hvidløg", "gulerod", "gulerødder",
                      "kartoffel", "kartofler", "tomat", "agurk", "squash", "aubergine", "peberfrugt", "chili",
                      "broccoli", "blomkål", "selleri", "fennikel", "rødbede", "pastinak", "persillerod",
                      "græskar", "majs", "ærter", "bønner", "asparges", "champignon", "svampe", "avocado",
                      "citron", "lime", "appelsin", "grapefrugt", "æble", "pære", "banan", "ananas", "mango",
                      "bær", "jordbær", "hindbær", "blåbær", "kirsebær", "druer", "melon", "granatæble",
                      "rabarber", "blomme", "fersken", "nektarin", "kiwi", "ingefær", "peberrod",
                      "persille", "dild", "basilikum", "timian", "rosmarin", "salvie", "mynte", "estragon",
                      "koriander", "purløg", "citronmelisse", "krydderurter", "skalotteløg", "radiser",
                      "haricots verts", "sukkerærter", "edamame", "cornichoner", "spirer", "karse"]),
]

_BASISVARE = re.compile(r"^(salt|peber|vand|olie|olivenolie|rapsolie|neutral olie|sukker|smør|"
                        r"hvedemel|flagesalt)\b|tørret|stødt|bagepulver|natron", re.I)


def _hit(word: str, name: str) -> bool:
    """Words of 4+ letters match anywhere (Danish compounds: 'hakket svinekød', 'flødeost').
    Shorter ones only at the start of a word, so 'and' is not found in 'vand' or 'ost' in 'rosmarin'."""
    word = word.strip()
    if len(word) >= 4:
        return word in name
    return re.search(rf"(?:^|[\s-]){re.escape(word)}", name) is not None


def aisle(name: str) -> str:
    for kategori, words in AISLE_RULES:
        if any(_hit(w, name) for w in words):
            return kategori
    return "ikke-placeret"


UNIT_TYPE = {"g": "g", "kg": "g", "ml": "ml", "cl": "ml", "dl": "ml", "l": "ml", "spsk": "ml", "tsk": "ml",
             "knsp": "ml", "draabe": "ml"}


def resolve(navn: str) -> str | None:
    """The ingrediens id for a parsed line's name."""
    n = normalize(navn)
    if not n:
        return None
    if n in ALIASES:
        return ALIASES[n]
    if re.fullmatch(r"(salt )?og (friskkværnet |sort )?peber|salt og peber.*", n):
        return "salt-og-peber"
    return slug(n) or None


def build(recipes: list[dict]) -> tuple[dict, list[dict]]:
    """Ingrediens rows by id (SEED first, then new ones) and the recipes with ingrediens_id set.
    A new item's basisenhed is the unit type it is most often given in (stk when counted)."""
    items = {k: dict(zip(("navn", "kategori_id", "basisenhed", "g_pr_stk", "g_pr_ml", "basisvare"), v))
             for k, v in SEED.items()}
    seen: dict[str, dict] = {}
    for r in recipes:
        for line in r["ingredienser"]:
            iid = resolve(line["navn"])
            line["ingrediens_id"] = iid
            if not iid or iid in items:
                continue
            s = seen.setdefault(iid, {"navn": normalize(line["navn"]), "units": {}})
            u = UNIT_TYPE.get(line["enhed"], "stk") if line["enhed"] else None
            if u:
                s["units"][u] = s["units"].get(u, 0) + 1
    for iid, s in seen.items():
        navn = s["navn"]
        items[iid] = {
            "navn": navn[:1].upper() + navn[1:],
            "kategori_id": aisle(navn),
            "basisenhed": max(s["units"], key=s["units"].get) if s["units"] else "g",
            "g_pr_stk": None, "g_pr_ml": None,
            "basisvare": bool(_BASISVARE.search(navn)),
        }
    return items, recipes


def _lit(v) -> str:
    if v is None:
        return "null"
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, (int, float)):
        return repr(round(v, 4))
    if isinstance(v, list):
        return "array[" + ",".join(_lit(x) for x in v) + "]::text[]" if v else "'{}'::text[]"
    return "'" + str(v).replace("'", "''") + "'"


def ingrediens_sql(items: dict) -> str:
    rows = ",\n".join(
        f"({_lit(k)},{_lit(v['navn'])},{_lit(v['kategori_id'])},{_lit(v['basisenhed'])},"
        f"{_lit(v['g_pr_stk'])},{_lit(v['g_pr_ml'])},{_lit(v['basisvare'])})"
        for k, v in sorted(items.items()))
    return ("insert into public.ingrediens (id, navn, kategori_id, basisenhed, g_pr_stk, g_pr_ml, basisvare) values\n"
            f"{rows}\non conflict (id) do nothing;\n")


def recipe_sql(r: dict) -> str:
    """One statement: upsert the recipe on kilde_url and replace its ingredient lines."""
    lines = ",\n    ".join(
        f"({_lit(i['ingrediens_id'])},{_lit(i['maengde'])},{_lit(i['enhed'])},{_lit(i['tekst'])},"
        f"{_lit(i.get('note'))},{_lit(i.get('gruppe'))},{_lit(bool(i.get('valgfri')))},{_lit(i['sortering'])})"
        for i in r["ingredienser"])
    return (
        "with o as (\n  insert into public.opskrift (titel, kilde, kilde_url, portioner, tid_min, kategorier, tags, "
        "billede_url, hentet)\n"
        f"  values ({_lit(r['titel'])},{_lit(r['kilde'])},{_lit(r['kilde_url'])},{_lit(r.get('portioner') or 4)},"
        f"{_lit(r.get('tid_min'))},{_lit(r.get('kategorier') or [])},{_lit(r.get('tags') or [])},"
        f"{_lit(r.get('billede_url'))},{_lit(r.get('hentet'))})\n"
        "  on conflict (kilde_url) do update set titel = excluded.titel, portioner = excluded.portioner,\n"
        "    tid_min = excluded.tid_min, kategorier = excluded.kategorier, tags = excluded.tags,\n"
        "    billede_url = excluded.billede_url, hentet = excluded.hentet\n  returning id),\n"
        "d as (delete from public.opskrift_ingrediens where opskrift_id in (select id from o))\n"
        "insert into public.opskrift_ingrediens (opskrift_id, ingrediens_id, maengde, enhed, tekst, note, gruppe, "
        "valgfri, sortering)\n"
        f"select o.id, v.* from o, (values\n    {lines}\n  ) as v(ingrediens_id, maengde, enhed, tekst, note, gruppe, "
        "valgfri, sortering);\n")


def load_jsonl(path) -> list[dict]:
    with open(path, encoding="utf-8") as f:
        return [json.loads(l) for l in f if l.strip()]


def save_rest(db, recipes: list[dict], items: dict, batch: int = 100, log=print) -> dict:
    """Save through the REST API as a household member (db = rema_priser.Db).
    Ingredients: new ids only (fixes made in the database stay). Recipes: upserted on kilde_url,
    their lines replaced."""
    rows = [{"id": k, **v} for k, v in items.items()]
    for i in range(0, len(rows), 500):
        db.call("POST", "ingrediens?on_conflict=id", rows[i:i + 500], prefer="resolution=ignore-duplicates")
    saved = 0
    cols = ("titel", "kilde", "kilde_url", "portioner", "tid_min", "kategorier", "tags", "billede_url", "hentet")
    for i in range(0, len(recipes), batch):
        part = recipes[i:i + batch]
        heads = [{c: (r.get(c) if c != "portioner" else r.get("portioner") or 4) for c in cols} for r in part]
        for h in heads:
            h["kategorier"] = h["kategorier"] or []
            h["tags"] = h["tags"] or []
        back = db.call("POST", "opskrift?on_conflict=kilde_url&select=id,kilde_url", heads,
                       prefer="resolution=merge-duplicates,return=representation")
        ids = {b["kilde_url"]: b["id"] for b in back}
        db.call("DELETE", "opskrift_ingrediens?opskrift_id=in.(" + ",".join(ids.values()) + ")")
        lines = [{"opskrift_id": ids[r["kilde_url"]], "ingrediens_id": l["ingrediens_id"], "maengde": l["maengde"],
                  "enhed": l["enhed"], "tekst": l["tekst"], "note": l.get("note"), "gruppe": l.get("gruppe"),
                  "valgfri": bool(l.get("valgfri")), "sortering": l["sortering"]}
                 for r in part for l in r["ingredienser"]]
        db.call("POST", "opskrift_ingrediens", lines)
        saved += len(part)
        log(f"gemt {saved} af {len(recipes)}")
    return {"opskrifter": saved, "ingredienser": len(rows)}
