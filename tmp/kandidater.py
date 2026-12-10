"""One-off: list REMA products that could be each example ingredient (prints to the log)."""
import json, sys, urllib.request
sys.path.insert(0, "scripts")
import rema_priser as r

TERMS = {
 "agurk": ["AGURK"], "citron": ["CITRON"], "loeg": ["LØG"], "roedloeg": ["RØDLØG", "RØDE LØG"],
 "hvidloeg": ["HVIDLØG"], "gulerod": ["GULERØD"], "kartofler": ["KARTOFLER"], "dild": ["DILD"],
 "persille": ["PERSILLE"], "basilikum": ["BASILIKUM"], "aeble": ["ÆBLE"], "tomat": ["TOMAT", "CHERRYTOMAT"],
 "peberfrugt": ["PEBERFRUGT", "RØD PEBER"], "spidskaal": ["SPIDSKÅL"], "ingefaer": ["INGEFÆR"],
 "pita": ["PITA"], "tortilla": ["TORTILLA", "WRAPS"], "kylling": ["KYLLINGEBRYST", "KYLLINGEFILET"],
 "hakket-svin": ["HAKKET SVIN", "HAKKET GRIS"], "hakket-okse": ["HAKKET OKSE"], "laks": ["LAKS"],
 "torsk": ["TORSK"], "bacon": ["BACON"], "feta": ["FETA"], "yoghurt": ["GRÆSK YOGHURT", "YOGHURT NATUREL", "GRÆSK"],
 "creme-fraiche": ["CREME FRAICHE", "CRÈME FRAÎCHE", "CREME FRAÎCHE"], "mozzarella": ["MOZZARELLA"],
 "parmesan": ["PARMESAN", "GRANA"], "smoer": ["SMØR"], "aeg": ["ÆG", "FRILANDSÆG", "ØKO ÆG"],
 "maelk": ["LETMÆLK", "MINIMÆLK", "SKUMMETMÆLK"], "revet-ost": ["REVET"], "gaer": ["GÆR"],
 "aerter": ["ÆRTER", "GRØNNE ÆRTER"], "bulgur": ["BULGUR"], "linser": ["LINSER", "RØDE LINSER"],
 "kokosmaelk": ["KOKOSMÆLK"], "ris": ["RIS", "JASMINRIS", "BASMATI"], "pasta": ["SPAGHETTI", "PENNE", "PASTA"],
 "hakkede-tomater": ["HAKKEDE TOMATER"], "kikaerter": ["KIKÆRTER"], "bouillon": ["BOUILLON"],
 "hvedemel": ["HVEDEMEL"], "karry": ["KARRY"], "spidskommen": ["SPIDSKOMMEN", "KOMMEN"],
 "salt": ["SALT", "HAVSALT"], "peber": ["PEBER SORT", "SORT PEBER", "PEBER"], "olivenolie": ["OLIVENOLIE"],
 "sojasauce": ["SOJA"],
}
SKIP = {"Personlig pleje", "Husholdning", "Kiosk", "Baby og småbørn", "Slik", "Drikkevarer"}
varer = [v for v in r.parse_catalogue(r.fetch_catalogue()) if v.afdeling not in SKIP]
for ing, terms in TERMS.items():
    hits = []
    for t in terms:
        for v in varer:
            n = v.navn.upper()
            if (n.startswith(t) or f" {t}" in n) and v not in hits:
                hits.append(v)
    print(f"## {ing}")
    for v in hits[:14]:
        print(f"  {v.kaede_vare_id}\t{v.navn}\t{v.underline}\t{v.maengde} {v.enhed}\t{v.normalpris}\t{v.afdeling}/{v.kategori}")
