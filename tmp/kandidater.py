"""One-off: list REMA products that could be each example ingredient (prints to the log)."""
import json, sys, urllib.request
sys.path.insert(0, "scripts")
import rema_priser as r

TERMS = {
 "hakket": ["HAKKET", "OKSEKØD", "SVINEKØD", "GRISEKØD", "KALV OG FLÆSK", "HK."],
 "ris": ["JASMIN", "BASMATI", "LANGKORN", "RIS "],
 "linser": ["RØDE LINSER", "LINSER"],
 "parmesan": ["PARMIGIANO", "PARMESAN", "REGGIANO"],
 "bouillon": ["BOUILLON", "TERNING", "FOND"],
 "tomat": ["TOMATER", "CHERRY", "BUSKTOMAT"],
 "torsk": ["TORSK", "SEJ", "HVID FISK", "FISKEFILET"],
 "feta": ["FETA", "SALATOST", "HVID OST"],
 "hvidloeg": ["HVIDLØG"],
}
SKIP = {"Personlig pleje", "Husholdning", "Kiosk", "Baby og småbørn", "Slik", "Drikkevarer"}
varer = [v for v in r.parse_catalogue(r.fetch_catalogue()) if v.afdeling not in SKIP]
for ing, terms in TERMS.items():
    hits = []
    for t in terms:
        for v in varer:
            n = v.navn.upper()
            if (n.startswith(t) or f" {t}" in n or t in n) and v not in hits:
                hits.append(v)
    print(f"## {ing}")
    for v in hits[:30]:
        print(f"  {v.kaede_vare_id}\t{v.navn}\t{v.underline}\t{v.maengde} {v.enhed}\t{v.normalpris}\t{v.afdeling}/{v.kategori}")
