// Example data in the shape of supabase/opskrifter.sql, used until the app reads Supabase.
// Recipes are our own everyday dishes (kilde 'egen'); amounts are for `portioner`.
// `pris` is an example price in kr per basisenhed (g, ml or stk), standing in for vare_pris.

export const KATEGORIER = [
  { id: 'frugt-groent', navn: 'Frugt og grønt', sortering: 1 },
  { id: 'broed', navn: 'Brød og bageri', sortering: 2 },
  { id: 'koed-fisk', navn: 'Kød og fisk', sortering: 3 },
  { id: 'paalaeg', navn: 'Pålæg', sortering: 4 },
  { id: 'mejeri', navn: 'Mejeri og æg', sortering: 5 },
  { id: 'koel', navn: 'Køl (øvrigt)', sortering: 6 },
  { id: 'frost', navn: 'Frost', sortering: 7 },
  { id: 'kolonial', navn: 'Kolonial (pasta, ris, dåser)', sortering: 8 },
  { id: 'krydderier', navn: 'Krydderier og bagning', sortering: 9 },
  { id: 'olie-saucer', navn: 'Olie, eddike og saucer', sortering: 10 },
  { id: 'drikkevarer', navn: 'Drikkevarer', sortering: 11 },
  { id: 'snacks', navn: 'Snacks og slik', sortering: 12 },
  { id: 'husholdning', navn: 'Husholdning', sortering: 13 },
  { id: 'ikke-placeret', navn: 'Ikke placeret', sortering: 99 },
];

export const ENHEDER = {
  g: { navn: 'g', type: 'vaegt', faktor: 1 },
  kg: { navn: 'kg', type: 'vaegt', faktor: 1000 },
  ml: { navn: 'ml', type: 'volumen', faktor: 1 },
  cl: { navn: 'cl', type: 'volumen', faktor: 10 },
  dl: { navn: 'dl', type: 'volumen', faktor: 100 },
  l: { navn: 'l', type: 'volumen', faktor: 1000 },
  spsk: { navn: 'spsk', type: 'volumen', faktor: 15 },
  tsk: { navn: 'tsk', type: 'volumen', faktor: 5 },
  knsp: { navn: 'knsp', type: 'volumen', faktor: 0.5 },
  stk: { navn: 'stk', type: 'antal', faktor: 1 },
  fed: { navn: 'fed', type: 'antal', faktor: 1 },
  bundt: { navn: 'bundt', type: 'antal', faktor: 1 },
  daase: { navn: 'dåse', type: 'antal', faktor: 1 },
  pakke: { navn: 'pakke', type: 'antal', faktor: 1 },
  skive: { navn: 'skive', type: 'antal', faktor: 1 },
};

const i = (id, navn, kategori_id, basisenhed, pris, extra = {}) => ({
  id, navn, kategori_id, basisenhed, pris, basisvare: false, g_pr_stk: null, g_pr_ml: null, ...extra,
});

export const INGREDIENSER = Object.fromEntries([
  i('agurk', 'Agurk', 'frugt-groent', 'stk', 10),
  i('citron', 'Citron', 'frugt-groent', 'stk', 4),
  i('loeg', 'Løg', 'frugt-groent', 'stk', 1.5, { g_pr_stk: 125 }),
  i('roedloeg', 'Rødløg', 'frugt-groent', 'stk', 2),
  i('hvidloeg', 'Hvidløg', 'frugt-groent', 'stk', 1, { enhedsnavn: 'fed' }),
  i('gulerod', 'Gulerødder', 'frugt-groent', 'g', 0.012, { g_pr_stk: 100 }),
  i('kartofler', 'Kartofler', 'frugt-groent', 'g', 0.012),
  i('dild', 'Dild', 'frugt-groent', 'stk', 12, { enhedsnavn: 'bundt' }),
  i('persille', 'Persille', 'frugt-groent', 'stk', 12, { enhedsnavn: 'bundt' }),
  i('basilikum', 'Basilikum', 'frugt-groent', 'stk', 15, { enhedsnavn: 'bundt' }),
  i('aeble', 'Æble', 'frugt-groent', 'stk', 3),
  i('tomat', 'Tomater', 'frugt-groent', 'stk', 3),
  i('peberfrugt', 'Peberfrugt', 'frugt-groent', 'stk', 7),
  i('spidskaal', 'Spidskål', 'frugt-groent', 'stk', 15),
  i('ingefaer', 'Ingefær', 'frugt-groent', 'g', 0.06),
  i('pita', 'Pitabrød', 'broed', 'stk', 3),
  i('tortilla', 'Tortillas', 'broed', 'stk', 2.5),
  i('kylling', 'Kyllingebryst', 'koed-fisk', 'g', 0.078),
  i('hakket-svin', 'Hakket svinekød', 'koed-fisk', 'g', 0.06),
  i('hakket-okse', 'Hakket oksekød', 'koed-fisk', 'g', 0.09),
  i('laks', 'Laksefilet', 'koed-fisk', 'g', 0.2),
  i('torsk', 'Torskefilet', 'koed-fisk', 'g', 0.16),
  i('bacon', 'Bacon i tern', 'koed-fisk', 'g', 0.1),
  i('feta', 'Feta', 'mejeri', 'g', 0.06),
  i('yoghurt', 'Græsk yoghurt', 'mejeri', 'g', 0.035, { g_pr_ml: 1 }),
  i('creme-fraiche', 'Creme fraiche 18 %', 'mejeri', 'ml', 0.04, { g_pr_ml: 1 }),
  i('mozzarella', 'Mozzarella', 'mejeri', 'stk', 10),
  i('parmesan', 'Parmesan', 'mejeri', 'g', 0.25),
  i('smoer', 'Smør', 'mejeri', 'g', 0.07, { basisvare: true }),
  i('aeg', 'Æg', 'mejeri', 'stk', 2.5),
  i('maelk', 'Mælk', 'mejeri', 'ml', 0.012),
  i('revet-ost', 'Revet ost', 'mejeri', 'g', 0.08),
  i('gaer', 'Gær', 'koel', 'stk', 2, { enhedsnavn: 'pakke' }),
  i('aerter', 'Ærter', 'frost', 'g', 0.03),
  i('bulgur', 'Bulgur', 'kolonial', 'g', 0.025),
  i('linser', 'Røde linser', 'kolonial', 'g', 0.03),
  i('kokosmaelk', 'Kokosmælk', 'kolonial', 'ml', 0.025),
  i('ris', 'Ris', 'kolonial', 'g', 0.02),
  i('pasta', 'Pasta', 'kolonial', 'g', 0.015),
  i('hakkede-tomater', 'Hakkede tomater', 'kolonial', 'stk', 6.5, { enhedsnavn: 'dåse' }),
  i('kikaerter', 'Kikærter', 'kolonial', 'stk', 8, { enhedsnavn: 'dåse' }),
  i('bouillon', 'Bouillonterning', 'kolonial', 'stk', 1.5, { basisvare: true }),
  i('hvedemel', 'Hvedemel', 'krydderier', 'g', 0.008, { g_pr_ml: 0.6, basisvare: true }),
  i('karry', 'Karry', 'krydderier', 'g', 0.2, { g_pr_ml: 0.5, basisvare: true }),
  i('spidskommen', 'Spidskommen', 'krydderier', 'g', 0.3, { g_pr_ml: 0.5, basisvare: true }),
  i('salt', 'Salt', 'krydderier', 'g', 0.01, { g_pr_ml: 1.2, basisvare: true }),
  i('peber', 'Peber', 'krydderier', 'g', 0.3, { g_pr_ml: 0.5, basisvare: true }),
  i('olivenolie', 'Olivenolie', 'olie-saucer', 'ml', 0.08, { basisvare: true }),
  i('sojasauce', 'Sojasauce', 'olie-saucer', 'ml', 0.05, { basisvare: true }),
].map((x) => [x.id, x]));

// [ingrediens_id, maengde, enhed]
const r = (id, titel, tid_min, tags, linjer, portioner = 4) => ({
  id, titel, tid_min, tags, portioner, kilde: 'egen', kilde_url: null,
  ingredienser: linjer.map(([ingrediens_id, maengde, enhed]) => ({ ingrediens_id, maengde, enhed })),
});

export const OPSKRIFTER = [
  r('kyllingesalat', 'Kyllingesalat med bulgur, agurk og feta', 30, ['Hverdag'], [
    ['kylling', 500, 'g'], ['bulgur', 250, 'g'], ['agurk', 1.5, 'stk'], ['feta', 150, 'g'],
    ['citron', 1, 'stk'], ['olivenolie', 2, 'spsk'], ['salt', 1, 'tsk']]),
  r('linsesuppe', 'Rød linsesuppe med kokos', 35, ['Vegetar'], [
    ['linser', 300, 'g'], ['kokosmaelk', 4, 'dl'], ['loeg', 2, 'stk'], ['gulerod', 400, 'g'],
    ['hvidloeg', 3, 'fed'], ['ingefaer', 20, 'g'], ['karry', 2, 'tsk'], ['bouillon', 1, 'stk']]),
  r('frikadeller', 'Græske frikadeller med tzatziki og pita', 40, ['Hverdag'], [
    ['hakket-svin', 500, 'g'], ['agurk', 2.5, 'stk'], ['yoghurt', 4, 'dl'], ['hvidloeg', 3, 'fed'],
    ['pita', 4, 'stk'], ['loeg', 1, 'stk'], ['aeg', 1, 'stk'], ['salt', 1, 'tsk']]),
  r('laks', 'Ovnbagt laks med kartofler og dild', 35, ['Hverdag', 'Fisk'], [
    ['laks', 500, 'g'], ['kartofler', 1, 'kg'], ['citron', 1, 'stk'], ['dild', 1, 'bundt'],
    ['creme-fraiche', 2, 'dl'], ['olivenolie', 2, 'spsk']]),
  r('pizza', 'Hjemmelavet pizza med mozzarella', 60, ['Weekend'], [
    ['hvedemel', 600, 'g'], ['gaer', 0.5, 'pakke'], ['hakkede-tomater', 1, 'daase'], ['mozzarella', 2, 'stk'],
    ['basilikum', 1, 'bundt'], ['olivenolie', 3, 'spsk'], ['salt', 2, 'tsk']]),
  r('bollerikarry', 'Boller i karry med ris', 50, ['Klassiker'], [
    ['hakket-svin', 500, 'g'], ['loeg', 2, 'stk'], ['aeble', 1, 'stk'], ['karry', 2, 'spsk'],
    ['ris', 300, 'g'], ['hvedemel', 3, 'spsk'], ['smoer', 30, 'g'], ['maelk', 3, 'dl'], ['aeg', 1, 'stk']]),
  r('pastatomat', 'Pasta med tomatsauce og basilikum', 20, ['Vegetar', 'Hurtig'], [
    ['pasta', 500, 'g'], ['hakkede-tomater', 2, 'daase'], ['hvidloeg', 2, 'fed'], ['basilikum', 1, 'bundt'],
    ['parmesan', 50, 'g'], ['olivenolie', 2, 'spsk']]),
  r('kyllingkarry', 'Kylling i karry med ris og ærter', 30, ['Hverdag'], [
    ['kylling', 500, 'g'], ['kokosmaelk', 4, 'dl'], ['ris', 300, 'g'], ['aerter', 300, 'g'],
    ['loeg', 1, 'stk'], ['karry', 1, 'spsk']]),
  r('torsk', 'Stegt torsk med persillesovs og kartofler', 40, ['Fisk', 'Klassiker'], [
    ['torsk', 600, 'g'], ['kartofler', 1, 'kg'], ['persille', 1, 'bundt'], ['maelk', 5, 'dl'],
    ['smoer', 40, 'g'], ['hvedemel', 3, 'spsk']]),
  r('tacos', 'Tacos med oksekød og spidskål', 30, ['Hverdag', 'Hurtig'], [
    ['hakket-okse', 500, 'g'], ['tortilla', 8, 'stk'], ['spidskaal', 0.5, 'stk'], ['tomat', 3, 'stk'],
    ['revet-ost', 150, 'g'], ['creme-fraiche', 2, 'dl'], ['spidskommen', 2, 'tsk'], ['peberfrugt', 1, 'stk']]),
  r('carbonara', 'Pasta carbonara', 25, ['Hurtig'], [
    ['pasta', 500, 'g'], ['bacon', 200, 'g'], ['aeg', 4, 'stk'], ['parmesan', 80, 'g'], ['peber', 1, 'tsk']]),
  r('kikaertegryde', 'Kikærtegryde med kokos og ris', 35, ['Vegetar'], [
    ['kikaerter', 2, 'daase'], ['hakkede-tomater', 1, 'daase'], ['kokosmaelk', 2, 'dl'], ['loeg', 1, 'stk'],
    ['hvidloeg', 2, 'fed'], ['ris', 300, 'g'], ['spidskommen', 2, 'tsk'], ['karry', 1, 'tsk']]),
  r('omelet', 'Omelet med kartofler og bacon', 25, ['Hurtig'], [
    ['aeg', 8, 'stk'], ['kartofler', 500, 'g'], ['bacon', 150, 'g'], ['roedloeg', 1, 'stk'],
    ['maelk', 1, 'dl'], ['persille', 0.5, 'bundt']]),
];
