// Recipes beyond the example data: own recipes typed in the app (ingredient lines parsed like
// scripts/opskrifter.py, names matched like scripts/ingredienser.py) and the recipes read from
// Supabase, merged into one data object for plan.js. No DOM here, so it is tested with node --test.

// Unit words as written in Danish recipes -> enhed.kode (UNITS in scripts/opskrifter.py).
const UNITS = {
  g: 'g', gr: 'g', gram: 'g', kg: 'kg', kilo: 'kg', ml: 'ml', cl: 'cl', dl: 'dl', l: 'l', liter: 'l',
  spsk: 'spsk', spiseske: 'spsk', spiseskefuld: 'spsk', tsk: 'tsk', teske: 'tsk', teskefuld: 'tsk',
  knsp: 'knsp', knivspids: 'knsp', stk: 'stk', styk: 'stk', fed: 'fed', bundt: 'bundt', bdt: 'bundt',
  'dåse': 'daase', 'dåser': 'daase', ds: 'daase', pakke: 'pakke', pakker: 'pakke', pk: 'pakke',
  skive: 'skive', skiver: 'skive', 'stængel': 'staengel', 'stængler': 'staengel',
  'håndfuld': 'haandfuld', 'håndfulde': 'haandfuld', ark: 'ark', nip: 'knsp', drys: 'knsp',
  'dråbe': 'draabe', 'dråber': 'draabe',
};
const FRACTIONS = { '½': 1 / 2, '¼': 1 / 4, '¾': 3 / 4, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 1 / 8 };
const NUM = '(?:\\d+(?:[.,]\\d+)?)?\\s*[½¼¾⅓⅔⅛]|\\d+\\s*/\\s*\\d+|\\d+(?:[.,]\\d+)?';
const AMOUNT = new RegExp(`^\\s*(${NUM})(?:\\s*[-–]\\s*(${NUM}))?\\s*`);

function number(raw) {
  let s = raw.replace(/\s/g, '');
  let total = 0;
  if (s && FRACTIONS[s.at(-1)]) { total += FRACTIONS[s.at(-1)]; s = s.slice(0, -1); }
  if (s.includes('/')) { const [a, b] = s.split('/'); total += Number(a) / Number(b); }
  else if (s) total += Number(s.replace(',', '.'));
  return total;
}

/** 'Hakket oksekød' -> 'hakket-oksekoed': the ingrediens.id style. */
export function slug(text) {
  return String(text).toLowerCase().replace(/æ/g, 'ae').replace(/ø/g, 'oe').replace(/å/g, 'aa')
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

/**
 * '1½ dl piskefløde, kold' -> maengde 1.5, enhed 'dl', navn 'piskefløde', note 'kold'.
 * A range ('2-3 fed hvidløg') takes the larger amount, so the list never runs short.
 */
export function parseLine(line) {
  const tekst = String(line).replace(/\s+/g, ' ').trim();
  let maengde = null;
  let enhed = null;
  const valgfri = /(^|\s)(evt|eventuelt)\b/i.test(tekst);
  let rest = tekst.replace(/^\s*(evt|eventuelt)\.?\s+/i, '');
  const m = rest.match(AMOUNT);
  if (m) {
    maengde = number(m[2] ?? m[1]);
    rest = rest.slice(m[0].length);
    const word = rest.match(/^([a-zæøå]+)\.?\s+/i);
    if (word && UNITS[word[1].toLowerCase()]) {
      enhed = UNITS[word[1].toLowerCase()];
      rest = rest.slice(word[0].length);
    } else {
      enhed = 'stk';
    }
  }
  const [navn, ...note] = rest.split(',');
  return { tekst, maengde, enhed, navn: navn.trim(), note: note.join(',').trim() || null, valgfri };
}

// Normalised name -> ingrediens id (ALIASES in scripts/ingredienser.py).
const ALIASES = {
  "løg": "loeg", "gule løg": "loeg", "rødløg": "roedloeg", "hvidløg": "hvidloeg",
  "hvidløgsfed": "hvidloeg", "gulerod": "gulerod", "gulerødder": "gulerod", "kartoffel": "kartofler",
  "kartofler": "kartofler", "nye kartofler": "kartofler", "dild": "dild", "persille": "persille",
  "bredbladet persille": "persille", "kruspersille": "persille", "basilikum": "basilikum", "æble": "aeble",
  "æbler": "aeble", "tomat": "tomat", "tomater": "tomat", "peberfrugt": "peberfrugt",
  "peberfrugter": "peberfrugt", "rød peberfrugt": "peberfrugt", "spidskål": "spidskaal", "ingefær": "ingefaer",
  "agurk": "agurk", "agurker": "agurk", "citron": "citron", "citroner": "citron",
  "pitabrød": "pita", "tortillas": "tortilla", "tortilla": "tortilla", "kyllingebryst": "kylling",
  "kyllingebrystfilet": "kylling", "kyllingefilet": "kylling", "kyllingebrystfileter": "kylling", "hakket svinekød": "hakket-svin",
  "hakket oksekød": "hakket-okse", "laksefilet": "laks", "laks": "laks", "torskefilet": "torsk",
  "torsk": "torsk", "bacon": "bacon", "bacon i tern": "bacon", "feta": "feta",
  "græsk yoghurt": "yoghurt", "creme fraiche": "creme-fraiche", "cremefraiche": "creme-fraiche", "mozzarella": "mozzarella",
  "parmesan": "parmesan", "smør": "smoer", "æg": "aeg", "mælk": "maelk",
  "sødmælk": "maelk", "letmælk": "maelk", "revet ost": "revet-ost", "gær": "gaer",
  "ærter": "aerter", "bulgur": "bulgur", "røde linser": "linser", "kokosmælk": "kokosmaelk",
  "ris": "ris", "pasta": "pasta", "hakkede tomater": "hakkede-tomater", "hakkede tomater på dåse": "hakkede-tomater",
  "kikærter": "kikaerter", "bouillonterning": "bouillon", "bouillon": "bouillon", "hvedemel": "hvedemel",
  "karry": "karry", "spidskommen": "spidskommen", "salt": "salt", "flagesalt": "salt",
  "havsalt": "salt", "peber": "peber", "friskkværnet peber": "peber", "sort peber": "peber",
  "olivenolie": "olivenolie", "sojasauce": "sojasauce", "soja": "sojasauce", "salt og peber": "salt-og-peber",
  "salt og friskkværnet peber": "salt-og-peber", "vand": "vand", "kogende vand": "vand", "lunkent vand": "vand",
  "koldt vand": "vand", "stuetempereret vand": "vand", "sukker": "sukker", "piskefløde": "piskefloede",
  "fløde": "piskefloede",
};
const LEAD = /^(?:(?:frisk|friske|friskt|øko|økologisk|økologiske|store|stor|stort|små|lille|mellemstore|kold|koldt|kolde|lun|lunt|lunken|blødt|blød|bløde|stuetempereret|kogte|kogt|finthakket|finthakkede|hakket fin)\s+)+/i;

/** 'Frisk timian (ca. 1 bundt)' -> 'timian' (normalize in scripts/ingredienser.py). */
export function normalize(navn) {
  let n = String(navn).toLowerCase().replace(/\(.*?\)/g, ' ');
  n = n.split(/[;:]/)[0];
  n = n.replace(/\s+(til|efter)\s+.*$/, '');
  return n.trim().replace(LEAD, '').replace(/\s+/g, ' ').replace(/^[ .-]+|[ .-]+$/g, '');
}

/** The ingrediens id for a name, among `ingredienser`, or null. */
export function matchIngredient(navn, ingredienser) {
  const n = normalize(navn);
  if (!n) return null;
  if (ALIASES[n] && ingredienser[ALIASES[n]]) return ALIASES[n];
  if (/^(salt )?og (friskkværnet |sort )?peber|^salt og peber/.test(n) && ingredienser['salt-og-peber']) return 'salt-og-peber';
  for (const v of [n, n.replace(/(er|r|e)$/, '')]) {
    const id = slug(v);
    if (id && ingredienser[id]) return id;
  }
  const hit = Object.values(ingredienser).find((i) => i.navn?.toLowerCase() === n
    || i.flertal?.toLowerCase() === n || (i.synonymer ?? []).some((s) => s.toLowerCase() === n));
  return hit ? hit.id : null;
}

// (kategori_id, words): a first guess at the aisle of a new ingredient (AISLE_RULES in
// scripts/ingredienser.py). The first rule with a word in the name wins.
const AISLE_RULES = [
  ["frost", ["frosne", "frossen", "frost"]],
  ["kolonial", ["på dåse", "dåse", "kokosmælk", "kokosmel", "tomatpuré", "passata", "bouillon", "fond", "pasta", "spaghetti", "penne", "lasagne", "nudler", "gnocchi", "ris", "bulgur", "couscous", "quinoa", "linser", "kikærter", "bønner", "havregryn", "müsli", "nødder", "mandler", "valnødder", "hasselnødder", "pistacie", "pinjekerner", "cashew", "kerner", "frø", "rosiner", "svesker", "marcipan", "nougat", "tørrede", "abrikoser", "dadler", "honning", "sirup", "marmelade", "syltetøj", "kapers", "oliven", "soltørrede", "tahin", "peanutbutter", "jordnøddesmør", "rasp", "makroner", "kiks", "karamel", "chokolade", "kakao", "kaffe", "espresso", "te ", "tortillachips"]],
  ["krydderier", ["tørret", "tørrede", "stødt", "salt", "peber", "karry", "spidskommen", "paprika", "kanel", "kardemomme", "nellike", "muskat", "chiliflager", "chilipulver", "gurkemeje", "koriander frø", "fennikelfrø", "oregano", "allehånde", "laurbær", "stjerneanis", "vanilje", "sukker", "mel", "hvedemel", "rugmel", "speltmel", "mandelmel", "bagepulver", "natron", "husblas", "gelatine", "kulør", "maizena", "majsstivelse", "krymmel", "glimmer", "guldstøv", "hjortetakssalt"]],
  ["olie-saucer", ["olie", "eddike", "sennep", "ketchup", "mayonnaise", "soja", "fiskesauce", "worcestershire", "tabasco", "sriracha", "chilisauce", "hoisin", "pesto", "dressing", "balsamico", "remoulade", "aioli"]],
  ["koed-fisk", ["kylling", "kalkun", "and ", "andebryst", "andelår", "andeskrog", "and", "gås", "oksekød", "okse", "kalv", "svin", "flæsk", "bacon", "lam", "hakket", "fars", "bøf", "mørbrad", "culotte", "entrecote", "kotelet", "laks", "torsk", "rejer", "fisk", "tun", "sej", "tunfisk", "rødspætte", "muslinger", "krabbe", "hummer", "kammusling", "pølse", "chorizo", "indmad", "kråse", "skrog"]],
  ["paalaeg", ["skinke", "spegepølse", "salami", "pålæg", "serrano", "prosciutto", "leverpostej"]],
  ["mejeri", ["mælk", "fløde", "smør", "ost", "flødeost", "hytteost", "gedeost", "cheddar", "brie", "gouda", "danbo", "manchego", "halloumi", "pecorino", "gorgonzola", "parmesan", "mozzarella", "feta", "burrata", "ricotta", "mascarpone", "yoghurt", "skyr", "creme fraiche", "cremefraiche", "kærnemælk", "æg", "æggeblomme", "æggehvide", "hytteost", "philadelphia"]],
  ["koel", ["gær", "pesto", "hummus", "tzatziki", "tofu", "butterdej", "tærtedej", "pizzadej"]],
  ["broed", ["brød", "bolle", "boller", "baguette", "pita", "tortilla", "wraps", "naan", "focaccia", "ciabatta", "toast", "blinis", "birkes", "surdej"]],
  ["drikkevarer", ["vin", "portvin", "mørk rom", "lys rom", "hvid rom", "gin", "vodka", "whisk", "øl", "cider", "juice", "saft", "danskvand", "sodavand", "tonic", "likør", "kahlua", "baileys", "cognac", "brandy", "champagne", "cava", "prosecco", "snaps", "isterninger"]],
  ["snacks", ["chips", "slik", "vingummi", "lakrids", "popcorn"]],
  ["frugt-groent", ["salat", "rucola", "spinat", "kål", "løg", "porre", "hvidløg", "gulerod", "gulerødder", "kartoffel", "kartofler", "tomat", "agurk", "squash", "aubergine", "peberfrugt", "chili", "broccoli", "blomkål", "selleri", "fennikel", "rødbede", "pastinak", "persillerod", "græskar", "majs", "ærter", "bønner", "asparges", "champignon", "svampe", "avocado", "citron", "lime", "appelsin", "grapefrugt", "æble", "pære", "banan", "ananas", "mango", "bær", "jordbær", "hindbær", "blåbær", "kirsebær", "druer", "melon", "granatæble", "rabarber", "blomme", "fersken", "nektarin", "kiwi", "ingefær", "peberrod", "persille", "dild", "basilikum", "timian", "rosmarin", "salvie", "mynte", "estragon", "koriander", "purløg", "citronmelisse", "krydderurter", "skalotteløg", "radiser", "haricots verts", "sukkerærter", "edamame", "cornichoner", "spirer", "karse"]]
,
];

/** Words of 4+ letters match anywhere (Danish compounds); shorter ones only at a word's start. */
function hit(word, name) {
  const w = word.trim();
  if (w.length >= 4) return name.includes(w);
  return new RegExp(`(?:^|[\\s-])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(name);
}

export function aisle(name) {
  const n = String(name).toLowerCase();
  return AISLE_RULES.find(([, words]) => words.some((w) => hit(w, n)))?.[0] ?? 'ikke-placeret';
}

const BASE_OF_TYPE = { vaegt: 'g', volumen: 'ml', antal: 'stk' };

/**
 * An own recipe from the form: title, portions, minutes and one ingredient per line.
 * Names not found among `data.ingredienser` become new ingredients ('Ikke placeret', counted in
 * the unit they are written in). Returns { recipe, nye }.
 */
export function ownRecipe({ id, titel, portioner, tid_min, kilde_url, linjer, fremgangsmaade, billede_url }, data) {
  const nye = {};
  const known = () => ({ ...data.ingredienser, ...nye });
  const ingredienser = String(linjer).split(/\n/).map((l) => l.trim()).filter(Boolean).map((l, n) => {
    const p = parseLine(l.replace(/^[-•*]\s*/, ''));
    const navn = normalize(p.navn);
    let ingId = matchIngredient(p.navn, known());
    if (!ingId && navn) {
      ingId = slug(navn);
      const type = data.enheder[p.enhed]?.type;
      nye[ingId] = {
        id: ingId, navn: navn[0].toUpperCase() + navn.slice(1), kategori_id: aisle(navn),
        basisenhed: BASE_OF_TYPE[type] ?? 'stk', basisvare: false, g_pr_stk: null, g_pr_ml: null,
        synonymer: [], ...(type === 'antal' && p.enhed !== 'stk' ? { enhedsnavn: data.enheder[p.enhed]?.navn } : {}),
      };
    }
    return { ingrediens_id: ingId, maengde: p.maengde, enhed: p.enhed, tekst: p.tekst, note: p.note, valgfri: p.valgfri, sortering: n };
  });
  const recipe = {
    id, titel: String(titel).trim(), portioner: Number(portioner) || 4, tid_min: Number(tid_min) || null,
    tags: ['Egen'], kilde: 'egen', kilde_url: kilde_url || null, egen: true, forslag: false, ingredienser,
    billede_url: billede_url || null, fremgangsmaade: String(fremgangsmaade ?? '').trim() || null,
  };
  return { recipe, nye };
}

const num = (v) => (v == null ? null : Number(v));

/** Supabase rows (opskrift with opskrift_ingrediens) -> the app's recipe shape. */
export function recipeFromRow(row) {
  const kategorier = row.kategorier ?? [];
  const tags = [...new Set([...kategorier, ...(row.tags ?? [])])];
  const egen = row.kilde === 'egen';
  return {
    id: row.id, titel: row.titel, portioner: Number(row.portioner) || 4, tid_min: row.tid_min ?? null,
    tags: egen && !tags.length ? ['Egen'] : tags, kilde: row.kilde, kilde_url: row.kilde_url ?? null, egen,
    // Other sites' photos are a link to their file, never a copy; the method stays on their page.
    billede_url: row.billede_url ?? null, fremgangsmaade: egen ? row.fremgangsmaade ?? null : null,
    // Only dinners are suggested for the week; any recipe can still be put on a day by hand.
    forslag: !egen && kategorier.some((k) => /^(aftensmad|nem hverdagsmad|familiefavoritter|vegetar aftensmad)$/i.test(k)),
    ingredienser: (row.opskrift_ingrediens ?? [])
      .sort((a, b) => (a.sortering ?? 0) - (b.sortering ?? 0))
      .map((l) => ({
        ingrediens_id: l.ingrediens_id, maengde: num(l.maengde), enhed: l.enhed, tekst: l.tekst,
        note: l.note ?? null, valgfri: !!l.valgfri,
      })),
  };
}

/**
 * One data object: the example data, then what Supabase holds (db, may be null) and the recipes
 * typed on this phone (own, may be empty). An example ingredient keeps its example price; a
 * local own recipe (only kept until Supabase has it) replaces the Supabase copy with the same id.
 */
export function mergeData(base, db, own = {}) {
  const ingredienser = { ...base.ingredienser };
  for (const [id, ing] of Object.entries(own.ingredienser ?? {})) ingredienser[id] ??= ing;
  for (const row of db?.ingredienser ?? []) {
    const ex = base.ingredienser[row.id];
    ingredienser[row.id] = {
      id: row.id, navn: row.navn, flertal: row.flertal ?? null, kategori_id: row.kategori_id,
      basisenhed: row.basisenhed, g_pr_stk: num(row.g_pr_stk), g_pr_ml: num(row.g_pr_ml),
      synonymer: row.synonymer ?? [], basisvare: !!row.basisvare,
      ...(ex ? { pris: ex.pris, enhedsnavn: ex.enhedsnavn } : {}),
    };
  }
  const enheder = { ...base.enheder };
  for (const e of db?.enheder ?? []) enheder[e.kode] ??= { navn: e.navn, type: e.type, faktor: Number(e.faktor) };
  const kategorier = db?.kategorier?.length ? db.kategorier : base.kategorier;
  const byId = new Map(base.opskrifter.map((r) => [r.id, { ...r, forslag: true }]));
  for (const r of db?.opskrifter ?? []) byId.set(r.id, r);
  // A recipe typed or changed on this phone and not yet saved in Supabase wins over the old copy.
  for (const r of own.opskrifter ?? []) byId.set(r.id, r);
  return { ...base, kategorier, enheder, ingredienser, opskrifter: [...byId.values()] };
}

const SITE_NAMES = { 'valdemarsro.dk': 'Valdemarsro' };

/** Where a recipe comes from, for the photo credit and the method link: { navn, url } or null. */
export function sourceOf(r) {
  if (!r?.kilde_url) return null;
  try {
    const host = new URL(r.kilde_url).hostname.replace(/^www\./, '');
    return { navn: SITE_NAMES[host] ?? host, host, url: r.kilde_url };
  } catch {
    return null;
  }
}

/** The method as steps: one per line (or paragraph), leading "1." / "-" dropped. */
export function methodSteps(text) {
  return String(text ?? '').split(/\n+/).map((l) => l.trim().replace(/^(\d+[.)]|[-•*])\s*/, '')).filter(Boolean);
}

/** The lines of a recipe as typed in the form (for Ret opskrift). */
export function linesText(r) {
  return (r?.ingredienser ?? []).map((l) => l.tekst ?? '').filter(Boolean).join('\n');
}
