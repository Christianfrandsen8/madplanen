# Madplanen

Madplan for en uge ud fra et budget: forslag til aftensmad hver dag og en indkøbsliste pr. uge,
sorteret efter butikkens afdelinger. Alt i appen er på dansk.

| Path | What |
|---|---|
| `supabase/opskrifter.sql` | Tables: `indkoebskategori`, `enhed`, `ingrediens`, `opskrift`, `opskrift_ingrediens`, `madplan`, `madplan_udeladt`, `indkoebsliste_ekstra`; view `indkoebsliste`. Run in the MyMoney Supabase project after its `schema.sql`. Safe to re-run. |
| `scripts/opskrifter.py` | Recipe crawler for valdemarsro.dk: obeys robots.txt, ≥ 3 s between pages, keeps facts only (no method text, no photos), writes JSON lines for review before anything is saved. |

Amounts in `opskrift_ingrediens` are for the recipe's own `portioner`; the shopping list scales by
`personer` and adds up in each ingrediens' `basisenhed` (g, ml or stk).

```sh
python3 -m unittest discover -s tests -p "test_*.py"
python3 scripts/opskrifter.py hent --max 20      # fetch a sample
python3 scripts/opskrifter.py vis opskrifter.jsonl
```
