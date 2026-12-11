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
 * The dishes of a day: the dinner, then the extra dishes put on the day (day.ekstra, e.g. a grød),
 * each with its own persons. Extras are always on the list.
 */
export function dishesOf(day) {
  const extras = (day?.ekstra ?? []).map((e) => ({ opskrift: e.opskrift, personer: e.personer, indkoeb: true, udeladt: e.udeladt ?? {} }));
  return [day, ...extras];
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
  days.forEach((whole, d) => dishesOf(whole).forEach((day) => {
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
      // A day's dinner and its extras make one part ("Man 2½").
      const last = item.dele.at(-1);
      if (last?.dag === d) last.maengde += q;
      else item.dele.push({ dag: d, maengde: q });
      items.set(ing.id, item);
    }
  }));
  const groups = [...data.kategorier]
    .sort((a, b) => a.sortering - b.sortering)
    .map((k) => {
      const list = [...items.values()]
        .filter((it) => (it.ing.kategori_id ?? 'ikke-placeret') === k.id)
        .map((it) => {
          const p = priceOf(it.ing, data);
          const buy = buyable(it.maengde, it.ing, data);
          if (buy) return { ...it, ...buy, kilde: 'rema', vare: buy.pakker.map((x) => x.vare).join(' + ') };
          const koeb = wholeUnits(it.maengde, it.ing);
          return { ...it, kr: (koeb ?? it.maengde) * p.kr, kilde: p.kilde, tilbud: p.tilbud, vare: p.vare, koeb };
        })
        .sort((a, b) => a.ing.navn.localeCompare(b.ing.navn, 'da'));
      return { kategori: k, items: list, kr: list.reduce((s, it) => s + it.kr, 0) };
    })
    .filter((g) => g.items.length);
  const total = groups.reduce((s, g) => s + g.kr, 0);
  const eksempel = groups.reduce((n, g) => n + g.items.filter((it) => it.kilde !== 'rema').length, 0);
  return { groups, total, count: items.size, eksempel, atHome: [...atHome.values()], unconverted, extras };
}

/**
 * What to buy for `need` (in the ingredient's basisenhed): whole REMA packages when the ingredient
 * is linked to products (data.priser[id].pakker), the cheapest combination that covers the need,
 * priced as bought. Null when no package is known (then the list rounds counted items up itself).
 */
export function buyable(need, ing, data) {
  const all = (data.priser?.[ing.id]?.pakker ?? []).filter((p) => p.basis > 0 && p.kr >= 0);
  if (!all.length || !(need > 0)) return null;
  const preferred = all.filter((p) => p.foretrukken);
  // At most 4 products, the cheapest per unit, so the search below stays small.
  const opts = (preferred.length ? preferred : all)
    .slice().sort((a, b) => a.kr / a.basis - b.kr / b.basis).slice(0, 4);
  const eps = 1e-9;
  let best = null;
  const counts = opts.map(() => 0);
  const walk = (i, have, kr) => {
    if (have >= need - eps) {
      const n = counts.reduce((s, c) => s + c, 0);
      // Cheapest; then least left over; then fewest packages.
      if (!best || kr < best.kr - eps || (Math.abs(kr - best.kr) <= eps
        && (have < best.have - eps || (Math.abs(have - best.have) <= eps && n < best.n)))) {
        best = { kr, have, n, counts: counts.slice() };
      }
      return;
    }
    if (i === opts.length) return;
    const max = Math.ceil((need - have) / opts[i].basis - eps);
    for (let c = 0; c <= max; c += 1) {
      counts[i] = c;
      walk(i + 1, have + c * opts[i].basis, kr + c * opts[i].kr);
    }
    counts[i] = 0;
  };
  walk(0, 0, 0);
  if (!best) return null;
  const pakker = opts
    .map((p, i) => ({ ...p, antal: best.counts[i] }))
    .filter((p) => p.antal)
    .sort((a, b) => b.basis - a.basis);
  return { kr: best.kr, koebt: best.have, tilbud: pakker.some((p) => p.tilbud), pakker };
}

/** Counted items without a known package are bought whole: ¾ agurk = 1 stk. */
export function wholeUnits(need, ing) {
  return ing.basisenhed === 'stk' ? Math.max(1, Math.ceil(need - 1e-9)) : null;
}

/** What to buy as text: 2 stk, 1 × 1 kg, 1 × 650 g + 1 × 450 g. */
export function formatBuy(it) {
  if (it.pakker) {
    return it.pakker.map((p) => {
      // One package = one of the ingredient's own unit (agurk, a dåse, a bundt) reads as a count;
      // so does a product sold as 1 stk (a head of garlic for its fed).
      if (p.basis === 1 && it.ing.basisenhed === 'stk') return `${p.antal} ${it.ing.enhedsnavn ?? 'stk'}`;
      if (p.enhed === 'stk' && Number(p.maengde) === 1) return `${p.antal} stk`;
      return `${p.antal} × ${p.maengde ? formatSize(Number(p.maengde), p.enhed) : formatAmount(p.basis, it.ing)}`;
    }).join(' + ');
  }
  if (it.koeb != null) return `${it.koeb} ${it.ing.enhedsnavn ?? 'stk'}`;
  return formatAmount(it.maengde, it.ing);
}

function formatSize(q, enhed) {
  if (enhed === 'stk') return `${q} stk`;
  if (q >= 1000) return `${decimal(q / 1000, 2)} ${enhed === 'g' ? 'kg' : 'l'}`;
  if (enhed === 'ml' && q >= 100) return `${decimal(q / 100, 1)} dl`;
  return `${q} ${enhed}`;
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

/** The day's cost on the list: the dinner when its Indkøbsliste is on, plus every extra dish. */
export function dayListCost(day, data) {
  return dishesOf(day).reduce((s, d) => {
    const r = recipeOf(d, data);
    return r && d.indkoeb ? s + recipeCost(r, d.personer, data) : s;
  }, 0);
}
