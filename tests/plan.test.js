import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KATEGORIER, ENHEDER, INGREDIENSER, OPSKRIFTER } from '../src/eksempel.js';
import {
  toBase, shoppingList, recipeCost, formatAmount, formatPart, fraction, suggestWeek,
  mondayOf, weekNumber, weekLabel, isOnList, buyable, formatBuy,
} from '../src/plan.js';

const data = { kategorier: KATEGORIER, enheder: ENHEDER, ingredienser: INGREDIENSER, opskrifter: OPSKRIFTER };
const day = (opskrift, personer = 2, extra = {}) => ({ opskrift, personer, indkoeb: true, udeladt: {}, ...extra });
const empty = () => day(null);

test('1,5 and 2,5 cucumbers from two recipes add up to 4 stk', () => {
  // Both recipes are for 4; cooked for 4 they need 1,5 and 2,5 agurk.
  const days = [day('kyllingesalat', 4), empty(), day('frikadeller', 4), empty(), empty(), empty(), empty()];
  const list = shoppingList(days, data);
  const groent = list.groups.find((g) => g.kategori.id === 'frugt-groent');
  const agurk = groent.items.find((it) => it.ing.id === 'agurk');
  assert.equal(agurk.maengde, 4);
  assert.equal(formatAmount(agurk.maengde, agurk.ing), '4 stk');
  assert.deepEqual(agurk.dele.map((p) => [p.dag, formatPart(p.maengde, agurk.ing)]), [[0, '1½'], [2, '2½']]);
});

test('amounts scale with the number of persons', () => {
  const r = OPSKRIFTER.find((o) => o.id === 'kyllingesalat');
  const line = r.ingredienser.find((l) => l.ingrediens_id === 'kylling');
  assert.equal(toBase(line, r, 2, INGREDIENSER.kylling, ENHEDER), 250);
  assert.equal(toBase(line, r, 6, INGREDIENSER.kylling, ENHEDER), 750);
});

test('units convert to the basisenhed: dl to ml, kg to g, stk to g', () => {
  const laks = OPSKRIFTER.find((o) => o.id === 'laks');
  const kart = laks.ingredienser.find((l) => l.ingrediens_id === 'kartofler');
  assert.equal(toBase(kart, laks, 4, INGREDIENSER.kartofler, ENHEDER), 1000);
  const suppe = OPSKRIFTER.find((o) => o.id === 'linsesuppe');
  const kokos = suppe.ingredienser.find((l) => l.ingrediens_id === 'kokosmaelk');
  assert.equal(toBase(kokos, suppe, 4, INGREDIENSER.kokosmaelk, ENHEDER), 400);
  // volume of something without g_pr_ml cannot be converted
  assert.equal(toBase({ ingrediens_id: 'agurk', maengde: 1, enhed: 'dl' }, suppe, 4, INGREDIENSER.agurk, ENHEDER), null);
});

test('a dish off the list adds nothing; basisvarer go under Har hjemme', () => {
  const days = [day('kyllingesalat', 2), day('laks', 2, { indkoeb: false }), empty(), empty(), empty(), empty(), empty()];
  const list = shoppingList(days, data);
  const ids = list.groups.flatMap((g) => g.items.map((it) => it.ing.id));
  assert.ok(!ids.includes('laks'));
  assert.ok(!ids.includes('salt'));
  assert.ok(list.atHome.includes('Salt'));
});

test('an ingredient can be taken off or a basisvare put on for one day', () => {
  const d = day('kyllingesalat', 2, { udeladt: { feta: true, olivenolie: false } });
  assert.equal(isOnList(d, INGREDIENSER.feta), false);
  assert.equal(isOnList(d, INGREDIENSER.olivenolie), true);
  const list = shoppingList([d], data);
  const ids = list.groups.flatMap((g) => g.items.map((it) => it.ing.id));
  assert.ok(!ids.includes('feta'));
  assert.ok(ids.includes('olivenolie'));
});

test('groups follow the aisle order', () => {
  const days = OPSKRIFTER.slice(0, 7).map((r) => day(r.id));
  const order = shoppingList(days, data).groups.map((g) => g.kategori.sortering);
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
});

test('the list total is the cost of the dishes plus what rounding up to whole items adds', () => {
  const days = [day('kyllingesalat'), day('linsesuppe'), empty(), empty(), empty(), empty(), empty()];
  const list = shoppingList(days, data);
  const cost = recipeCost(OPSKRIFTER[0], 2, data) + recipeCost(OPSKRIFTER[1], 2, data);
  const extra = list.groups.flatMap((g) => g.items)
    .filter((it) => it.koeb != null)
    .reduce((s, it) => s + (it.koeb - it.maengde) * it.ing.pris, 0);
  assert.ok(extra > 0);
  assert.ok(Math.abs(list.total - cost - extra) < 1e-9);
});

test('Danish amounts', () => {
  assert.equal(fraction(1.5), '1½');
  assert.equal(fraction(0.25), '¼');
  assert.equal(fraction(3), '3');
  assert.equal(formatAmount(1250, INGREDIENSER.kartofler), '1,3 kg');
  assert.equal(formatAmount(400, INGREDIENSER.kokosmaelk), '4 dl');
  assert.equal(formatAmount(1, INGREDIENSER.dild), '1 bundt');
});

test('suggestWeek fills free days with different dishes within budget, keeping locked ones', () => {
  const days = [day('laks', 2, { laast: true }), ...Array.from({ length: 6 }, () => empty())];
  let seed = 0;
  const random = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const out = suggestWeek(days, data, { budget: 400, random });
  assert.equal(out[0].opskrift, 'laks');
  const ids = out.map((d) => d.opskrift);
  assert.equal(new Set(ids).size, 7);
  const total = out.reduce((s, d) => s + recipeCost(OPSKRIFTER.find((r) => r.id === d.opskrift), d.personer, data), 0);
  assert.ok(total <= 400, `total ${total}`);
});

test('weeks', () => {
  assert.equal(mondayOf(new Date(2026, 11, 10)), '2026-12-07');
  assert.equal(weekNumber('2026-12-14'), 51);
  assert.equal(weekLabel('2026-12-14'), 'Uge 51 · 14.–20. december');
  assert.equal(weekLabel('2026-12-28'), 'Uge 53 · 28. december–3. januar');
});

test('every example ingredient line has an ingredient and a known unit', () => {
  for (const r of OPSKRIFTER) {
    for (const l of r.ingredienser) {
      const ing = INGREDIENSER[l.ingrediens_id];
      assert.ok(ing, `${r.id}: ${l.ingrediens_id}`);
      assert.ok(ENHEDER[l.enhed], `${r.id}: ${l.enhed}`);
      assert.notEqual(toBase(l, r, 2, ing, ENHEDER), null, `${r.id}: ${l.ingrediens_id} ${l.enhed}`);
    }
  }
});

test('REMA prices from Supabase replace example prices; the rest stay ≈', async () => {
  const { pricesById } = await import('../src/cloud.js');
  const priser = pricesById([
    { ingrediens_id: 'agurk', vare_navn: 'Agurk', kaede: 'rema', kr_pr_basis: '6', normal_kr_pr_basis: '10', tilbudspris: '6' },
    { ingrediens_id: 'laks', vare_navn: 'Laks', kaede: 'rema', kr_pr_basis: null },
  ]);
  const withPrices = { ...data, priser };
  const days = [day('kyllingesalat', 4), empty(), day('frikadeller', 4), empty(), empty(), empty(), empty()];
  const list = shoppingList(days, withPrices);
  const agurk = list.groups.flatMap((g) => g.items).find((it) => it.ing.id === 'agurk');
  assert.equal(agurk.kr, 24);
  assert.equal(agurk.kilde, 'rema');
  assert.equal(agurk.tilbud, true);
  assert.ok(list.eksempel > 0);
  assert.equal(priser.laks, undefined);
});

// Packages as loaded from Supabase (cloud.js packagesById).
const pk = (vare, maengde, enhed, basis, kr, extra = {}) => ({ vare, maengde, enhed, basis, kr, tilbud: false, foretrukken: false, ...extra });

test('without packages, counted items are bought whole: ¾ agurk = 1 stk, priced as bought', () => {
  // kyllingesalat for 2 needs ¾ agurk
  const list = shoppingList([day('kyllingesalat', 2)], data);
  const agurk = list.groups.flatMap((g) => g.items).find((it) => it.ing.id === 'agurk');
  assert.equal(agurk.maengde, 0.75);
  assert.equal(agurk.koeb, 1);
  assert.equal(formatBuy(agurk), '1 stk');
  assert.equal(agurk.kr, INGREDIENSER.agurk.pris);
  // g/ml without packages stay as they are
  const kylling = list.groups.flatMap((g) => g.items).find((it) => it.ing.id === 'kylling');
  assert.equal(kylling.koeb, null);
  assert.equal(formatBuy(kylling), '250 g');
});

test('linked items are bought in whole packages, the cheapest mix covering the need', () => {
  const okse = INGREDIENSER['hakket-okse'] ?? { id: 'hakket-okse', basisenhed: 'g' };
  const d = { priser: { [okse.id]: { kr: 0.1, pakker: [pk('HK. OKSEKØD', 800, 'g', 800, 76.95), pk('HK. OKSEKØD', 400, 'g', 400, 39.95)] } } };
  const b = buyable(500, okse, d);
  assert.equal(b.kr, 76.95); // one 800 g beats 2 × 400 g
  assert.equal(b.koebt, 800);
  const c = buyable(350, okse, d);
  assert.equal(c.kr, 39.95);
  const e = buyable(1150, okse, d);
  assert.equal(e.kr, 76.95 + 39.95);
  assert.equal(formatBuy({ ing: okse, pakker: e.pakker }), '1 × 800 g + 1 × 400 g');
});

test('packages in another unit: løg per stk from a 1 kg bag, agurk as 1 stk', () => {
  const loeg = { id: 'loeg', basisenhed: 'stk' };
  const d = { priser: { loeg: { pakker: [pk('LØG', 1000, 'g', 8, 12)] }, agurk: { pakker: [pk('AGURK', 1, 'stk', 1, 10, { tilbud: true })] } } };
  const b = buyable(1.5, loeg, d);
  assert.equal(b.kr, 12);
  assert.equal(formatBuy({ ing: loeg, pakker: b.pakker }), '1 × 1 kg');
  const a = buyable(0.75, { id: 'agurk', basisenhed: 'stk' }, d);
  assert.equal(a.kr, 10);
  assert.equal(a.tilbud, true);
  assert.equal(formatBuy({ ing: { basisenhed: 'stk' }, pakker: a.pakker }), '1 stk');
});

test('the shopping list total uses what is bought', () => {
  const d2 = { ...data, priser: { agurk: { kr: 10, tilbud: false, vare: 'AGURK', pakker: [pk('AGURK', 1, 'stk', 1, 10)] } } };
  const days = [day('kyllingesalat', 4), empty(), day('frikadeller', 2), empty(), empty(), empty(), empty()];
  const list = shoppingList(days, d2);
  const agurk = list.groups.flatMap((g) => g.items).find((it) => it.ing.id === 'agurk');
  assert.equal(agurk.maengde, 1.5 + 1.25);
  assert.equal(agurk.kr, 30); // 3 agurker
  assert.equal(agurk.kilde, 'rema');
  assert.equal(formatBuy(agurk), '3 stk');
});

test('packagesById: basis_pr_pakke, else the package size; inactive or unpriced skipped', async () => {
  const { packagesById } = await import('../src/cloud.js');
  const out = packagesById(
    [{ ingrediens_id: 'loeg', vare_id: 1, basis_pr_pakke: '8' }, { ingrediens_id: 'kylling', vare_id: 2, basis_pr_pakke: null }, { ingrediens_id: 'x', vare_id: 3 }],
    [{ id: 1, navn: 'LØG', maengde: '1000', enhed: 'g', aktiv: true }, { id: 2, navn: 'KYLLING', maengde: '450', enhed: 'g', aktiv: true }, { id: 3, navn: 'X', maengde: '1', enhed: 'stk', aktiv: false }],
    [{ vare_id: 1, normalpris: '12.00', tilbudspris: null }, { vare_id: 2, normalpris: '34.95', tilbudspris: '30.00' }],
  );
  assert.deepEqual(out.loeg[0], { vare: 'LØG', maengde: 1000, enhed: 'g', basis: 8, kr: 12, tilbud: false, foretrukken: false });
  assert.equal(out.kylling[0].basis, 450);
  assert.equal(out.kylling[0].kr, 30);
  assert.equal(out.x, undefined);
});
