// Pure logic: scaling, unit conversion, the summed shopping list, prices and week suggestions.
// No DOM here, so it can be tested with node --test.

export const DAGE = ['Mandag', 'Tirsdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lørdag', 'Søndag'];
export const DAGE_KORT = ['Man', 'Tir', 'Ons', 'Tor', 'Fre', 'Lør', 'Søn'];

/** Amount of one recipe line for `personer`, in the ingrediens' basisenhed, or null. */
export function toBase(line, recipe, personer, ing, enheder) {
  if (!ing || line.maengde == null) return null;
  const e = enheder[line.enhed];
  if (!e) return null;
  const q = (line.maengde / recipe.portioner) * personer;
  const b = ing.basisenhed;
  // Same rules as the view indkoebsliste in supabase/opskrifter.sql.
  if (b === 'g' && e.type === 'vaegt') return q * e.faktor;
  if (b === 'g' && e.type === 'volumen') return ing.g_pr_ml ? q * e.faktor * ing.g_pr_ml : null;
  if (b === 'g' && e.type === 'antal') return ing.g_pr_stk ? q * ing.g_pr_stk : null;
  if (b === 'ml' && e.type === 'volumen') return q * e.faktor;
  if (b === 'ml' && e.type === 'vaegt') return ing.g_pr_ml ? (q * e.faktor) / ing.g_pr_ml : null;
  if (b === 'stk' && e.type === 'antal') return q;
  if (b === 'stk' && e.type === 'vaegt') return ing.g_pr_stk ? (q * e.faktor) / ing.g_pr_stk : null;
  return null;
}

/** Is this ingredient of this day on the list? Basisvarer are off unless ticked on. */
export function isOnList(day, ing) {
  const o = day.udeladt?.[ing.id];
  return o === undefined ? !ing.basisvare : !o;
}

/**
 * kr per basisenhed: the REMA 1000 price from Supabase (data.priser, view ingrediens_pris) when the
 * ingredient is linked to a product, else the example price.
 */
export function priceOf(ing, data) {
  const p = data.priser?.[ing.id];
  if (p) return { kr: p.kr, kilde: 'rema', tilbud: p.tilbud, vare: p.vare };
  // An ingredient from Supabase with neither a REMA link nor an example price counts as 0 kr, ≈.
  if (ing.pris == null) return { kr: 0, kilde: 'ingen', tilbud: false, vare: null };
  return { kr: ing.pris, kilde: 'eksempel', tilbud: false, vare: null };
}

/** Cost of a recipe for `personer` (basisvarer not counted). */
export function recipeCost(recipe, personer, data) {
  let kr = 0;
  for (const line of recipe.ingredienser) {
    const ing = data.ingredienser[line.ingrediens_id];
    if (!ing || ing.basisvare || line.valgfri) continue;
    const q = toBase(line, recipe, personer, ing, data.enheder);
    if (q != null) kr += q * priceOf(ing, data).kr;
  }
  return kr;
}

/** The recipe of a day, or null. */
export function recipeOf(day, data) {
  return day?.opskrift ? data.opskrifter.find((r) => r.id === day.opskrift) ?? null : null;
}

/**
 * The week's shopping list: each ingredient's amount summed over the days whose dish is on the
 * list, grouped by aisle in walking order. Each item keeps its parts per day, so
 * 1,5 + 2,5 agurk shows as 4 stk (Man 1½ + Ons 2½).
 */
export function shoppingList(days, data, extras = []) {
  const items = new Map();
  const atHome = new Map();
  const unconverted = [];
  days.forEach((day, d) => {
    const recipe = recipeOf(day, data);
    if (!recipe || !day.indkoeb) return;
    for (const line of recipe.ingredienser) {
      if (line.valgfri) continue;
      const ing = data.ingredienser[line.ingrediens_id];
      if (!ing) { unconverted.push({ tekst: line.tekst ?? line.ingrediens_id, dag: d }); continue; }
      if (!isOnList(day, ing)) { atHome.set(ing.id, ing.navn); continue; }
      const q = toBase(line, recipe, day.personer, ing, data.enheder);
      if (q == null) { unconverted.push({ tekst: `${line.maengde ?? ''} ${line.enhed ?? ''} ${ing.navn}`.trim(), dag: d }); continue; }
      const item = items.get(ing.id) ?? { ing, maengde: 0, dele: [] };
      item.maengde += q;
      item.dele.push({ dag: d, maengde: q });
      items.set(ing.id, item);
    }
  });
  const groups = [...data.kategorier]
    .sort((a, b) => a.sortering - b.sortering)
    .map((k) => {
      const list = [...items.values()]
        .filter((it) => (it.ing.kategori_id ?? 'ikke-placeret') === k.id)
        .map((it) => {
          const p = priceOf(it.ing, data);
          return { ...it, kr: it.maengde * p.kr, kilde: p.kilde, tilbud: p.tilbud, vare: p.vare };
        })
        .sort((a, b) => a.ing.navn.localeCompare(b.ing.navn, 'da'));
      return { kategori: k, items: list, kr: list.reduce((s, it) => s + it.kr, 0) };
    })
    .filter((g) => g.items.length);
  const total = groups.reduce((s, g) => s + g.kr, 0);
  const eksempel = groups.reduce((n, g) => n + g.items.filter((it) => it.kilde !== 'rema').length, 0);
  return { groups, total, count: items.size, eksempel, atHome: [...atHome.values()], unconverted, extras };
}

/** Danish amount text in the ingredient's own unit: 4 stk, 1½ bundt, 650 g, 1,2 kg, 4 dl. */
export function formatAmount(q, ing) {
  if (ing.basisenhed === 'g') {
    if (q >= 1000) return `${decimal(q / 1000, 1)} kg`;
    return `${roundTo(q, q < 20 ? 1 : 10)} g`;
  }
  if (ing.basisenhed === 'ml') {
    if (q >= 1000) return `${decimal(q / 1000, 1)} l`;
    if (q >= 100) return `${decimal(q / 100, 1)} dl`;
    return `${roundTo(q, 5)} ml`;
  }
  return `${fraction(q)} ${ing.enhedsnavn ?? 'stk'}`;
}

/** Amount alone (no unit) when the unit is counted, for the "Man 1½ + Ons 2½" parts. */
export function formatPart(q, ing) {
  return ing.basisenhed === 'stk' ? fraction(q) : formatAmount(q, ing);
}

const FR = { 0.25: '¼', 0.5: '½', 0.75: '¾' };
export function fraction(v) {
  const q = Math.round(v * 4) / 4;
  if (q === 0 && v > 0) return '¼';
  const whole = Math.floor(q);
  const rest = +(q - whole).toFixed(2);
  if (!rest) return String(whole);
  return (whole || '') + FR[rest];
}
function roundTo(v, step) { return Math.max(step, Math.round(v / step) * step).toLocaleString('da-DK'); }
function decimal(v, d) { return (Math.round(v * 10 ** d) / 10 ** d).toLocaleString('da-DK'); }

export function kr(n) { return `${Math.round(n).toLocaleString('da-DK')} kr`; }

/** Monday (local date, ISO yyyy-mm-dd) of the week holding `date`. */
export function mondayOf(date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return iso(d);
}
export function iso(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function addDays(isoDate, n) {
  const [y, m, d] = isoDate.split('-').map(Number);
  return iso(new Date(y, m - 1, d + n));
}
export function weekNumber(isoDate) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  const jan1 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((t - jan1) / 86400000 + 1) / 7);
}
const MDR = ['januar', 'februar', 'marts', 'april', 'maj', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'december'];
export function weekLabel(monday) {
  const sun = addDays(monday, 6);
  const [, m1, d1] = monday.split('-').map(Number);
  const [, m2, d2] = sun.split('-').map(Number);
  const span = m1 === m2 ? `${d1}.–${d2}. ${MDR[m2 - 1]}` : `${d1}. ${MDR[m1 - 1]}–${d2}. ${MDR[m2 - 1]}`;
  return `Uge ${weekNumber(monday)} · ${span}`;
}
export function dayLabel(monday, d) {
  const [, , day] = addDays(monday, d).split('-').map(Number);
  return `${DAGE[d]} ${day}.`;
}

/**
 * Suggest dishes for the days that are not locked, within the budget.
 * Each free day gets a dish no other day has, chosen at random among those that keep the
 * week within budget (the cheapest when none do). Weekdays keep to `maksTid` minutes.
 */
export function suggestWeek(days, data, { budget, maksTid = 45, random = Math.random } = {}) {
  const out = days.map((d) => ({ ...d }));
  const used = new Set(out.filter((d) => d.laast && d.opskrift).map((d) => d.opskrift));
  const free = out.map((d, i) => i).filter((i) => !out[i].laast);
  let spent = out.reduce((s, d) => (d.laast ? s + dayCost(d, data) : s), 0);
  // Only dinners are suggested (see recipeFromRow); any recipe can be put on a day by hand.
  const dinners = data.opskrifter.filter((r) => r.forslag !== false);
  free.forEach((i, n) => {
    const day = out[i];
    const left = free.length - n;
    const room = (budget - spent) / left;
    const pool = dinners.filter((r) => !used.has(r.id) && (i >= 5 || (r.tid_min ?? 0) <= maksTid));
    const cands = pool.length ? pool : dinners.filter((r) => !used.has(r.id));
    if (!cands.length) return;
    const priced = cands.map((r) => ({ r, kr: recipeCost(r, day.personer, data) }));
    const fit = priced.filter((p) => p.kr <= room);
    const pick = fit.length ? fit[Math.floor(random() * fit.length)] : priced.sort((a, b) => a.kr - b.kr)[0];
    day.opskrift = pick.r.id;
    day.indkoeb = true;
    day.udeladt = {};
    used.add(pick.r.id);
    spent += pick.kr;
  });
  return out;
}

export function dayCost(day, data) {
  const r = recipeOf(day, data);
  return r ? recipeCost(r, day.personer, data) : 0;
}
