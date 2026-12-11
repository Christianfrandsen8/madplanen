# Madplanen

Weekly dinner plan from a budget, with a shopping list summed per ingredient and grouped by the
supermarket's aisles. A PWA with no build step: plain ES modules in `src/`, static files, the same
family as MyMoney (`christianfrandsen8/create-a-repository-on-github-mymoney`).

## Working with the owner

- Christian mostly works from an **iPhone**: steps that work in Safari or on GitHub's web pages.
- **Everything the user sees is in Danish.** Code, comments and docs are English.
- **The budget is typed in the app** (Budget tab). It is not linked to MyMoney or any bank account
  (Christian, 2026-12-10).
- Real data is only written after an explicit "go". Work on a branch; merge to `main` only when asked.
- No explanatory prose in cards: tables, short labels, markers.

## Layout

| Path | What |
|---|---|
| `index.html`, `styles.css`, `sw.js`, `manifest.webmanifest`, `icons/` | The PWA shell. **Bump `CACHE_NAME` in `sw.js` on every change to app files**, and list new files in its `ASSETS`. |
| `src/main.js` | Wiring: four tabs (Uge, Indkøb, Opskrifter, Budget) plus the Ret, Opskrift (one recipe from the Opskrifter tab) and Ny/Ret opskrift screens (own recipes can be edited; a picked photo is made small on the phone, `shrinkPhoto`, ≤ 1200 px JPEG, kept as a data URL until uploaded), one click handler on `data-action`, saving; after sign-in reads the recipes (`refreshRecipes`, cached in localStorage `madplanen-opskrifter`) and first uploads own recipes typed on the phone |
| `src/views.js` | HTML for each screen (`ugeView`, `retView`, `indkoebView`, `opskrifterView`, `opskriftView`, `nyOpskriftView`, `budgetView`). Photos (`recipeHero`, `thumb`): own ones from the bucket; other sites' only as a link to their image (`billede_url`) with "Foto: Valdemarsro" linking to the page; method (`methodBlock`): own recipes their own steps, others a "Se fremgangsmåde" link to the page (their text is never copied). Opskrifter: search, the 10 most used tags (+ Egen), 40 rows at a time, "+ Dag" opens a picker of the 7 days of the week shown (‹ › for other weeks), taken days named |
| `src/opskrift.js` | Pure, tested: `parseLine` and `normalize`/`matchIngredient`/`aisle` (JS ports of `scripts/opskrifter.py` and `scripts/ingredienser.py`; keep them in step), `ownRecipe` (Ny opskrift: one line per ingredient; unknown names become new ingredients; photo and method), `sourceOf`, `methodSteps`, `recipeFromRow`, `mergeData` (example data + Supabase + own, a local own recipe wins until saved; example prices kept). Only dinners (`forslag`: categories Aftensmad, Nem Hverdagsmad, …) are suggested; own recipes never |
| `src/plan.js` | Pure logic, tested: `toBase` (a recipe line for N persons in the ingredient's basisenhed, same rules as the view `indkoebsliste`), `shoppingList` (summed per ingredient with its parts per day, grouped by aisle), `recipeCost`, `suggestWeek` (free days get different dishes within the budget; weekdays within `maksTid`), Danish formatting (`1½ stk`, `1,3 kg`, `4 dl`), weeks |
| `src/cloud.js`, `src/config.js`, `lib/supabase-js.mjs` | Supabase (the MyMoney project, same publishable key and the same auth storage key, so a MyMoney login on github.io signs in here too): sign-in from the Budget tab, `loadPrices` from the view `ingrediens_pris` (kr per basisenhed, REMA 1000), kept in localStorage `madplanen-priser` for offline; `loadRecipes` (aisles, units, ingredients, every recipe with its lines, paged) `saveOwnRecipe` (kilde 'egen') and `uploadPhoto` (bucket `opskrift-billeder`). `lib/supabase-js.mjs` is copied from MyMoney |
| `src/store.js` | State in localStorage (`madplanen-v1`): `budget`, `standardPersoner`, `maksTid`, `egne` (own recipes and new ingredients not yet in Supabase), and per week (its Monday) seven days `{ opskrift, personer, indkoeb, udeladt }`, ticked items and extra items |
| `src/eksempel.js` | Example aisles, units, ingredients with example prices (kr per basisenhed) and 13 own recipes, in the shape of the Supabase tables. Replaced by Supabase reads once the tables exist |
| `supabase/opskrifter.sql` | Tables `indkoebskategori` (aisles, shared with the prices), `enhed`, `ingrediens`, `opskrift`, `opskrift_ingrediens` (maengde for the recipe's own `portioner`), `madplan`, `madplan_udeladt`, `indkoebsliste_ekstra`; view `indkoebsliste`. Run before or after `priser.sql` (re-run `priser.sql` after it) |
| `supabase/opskrift_billeder.sql` | Public storage bucket `opskrift-billeder` for own recipes' photos (`<opskrift.id>.jpg`); household members upload, replace, delete |
| `scripts/opskrifter.py`, `scripts/ingredienser.py` | Recipe crawler for valdemarsro.dk (Christian chose a full crawl, 2026-12-10): obeys robots.txt, ≥ 3 s between pages, reads the page's schema.org microdata (JSON-LD as fallback), keeps facts only: no method text, no photos (links only). `hent` → JSON lines, `vis` summary, `sql` → SQL files, `gem` runs them via the Management API. `ingredienser.py`: names → `ingrediens` ids (`SEED` mirrors `src/eksempel.js`, `ALIASES`, `normalize`) and aisles (`AISLE_RULES`, a first guess; rows are inserted with `on conflict do nothing`, so fixes in the database stay) |
| `.github/workflows/opskrifter.yml` | "Hent opskrifter": run by hand (that is the go), crawls and saves; "Kun nye" skips saved recipes |
| `tests/` | `node --test`; `python3 -m unittest discover -s tests -p "test_*.py"` |

## Rules

- A day's dish is on the list when its Indkøbsliste button is on. Per dish, each ingredient can be
  ticked off (already at home); basisvarer (salt, olie, krydderier) are off unless ticked on.
  These are `madplan.til_indkoebsliste` and `madplan_udeladt` in Supabase.
- The list adds amounts in the ingredient's basisenhed (g, ml, stk), so 1½ + 2½ agurk = 4 stk,
  shown with its parts ("Man 1½ + Ons 2½"). Lines that cannot be converted are listed apart.
- The list buys what can be bought (`buyable`, `formatBuy` in plan.js): a linked ingredient in whole
  REMA packages, the cheapest mix of its linked products that covers the need (`pakker` from
  `ingrediens_vare` + `vare` + `vare_aktuel_pris`, `packagesById` in cloud.js), e.g. 1 × 1 kg løg,
  1 × 800 g instead of 2 × 400 g; an unlinked counted item rounded up to whole stk (¾ agurk = 1 stk);
  unlinked g/ml as needed. Priced as bought. The per-day parts show what the dishes use.
- Indkøb (top of Uge, Budget) = the shopping list's cost as bought: dishes on the list, without basisvarer.
  The day costs (Uge, Ret, suggestions) stay what the dish uses.
- Prices (`priceOf`): the REMA 1000 price when the ingredient is linked to a product
  (`ingrediens_vare`), shown plain (orange while on offer); else the example price, shown "≈ kr".
  Any ≈ line makes the totals ≈; an ingredient with neither is 0 kr, shown "≈ –". Lines marked evt. are
  left off the list and the cost. Budget tab: sign-in, "Varer med pris n af N", Hent igen.
