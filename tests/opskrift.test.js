import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KATEGORIER, ENHEDER, INGREDIENSER, OPSKRIFTER } from '../src/eksempel.js';
import { parseLine, normalize, matchIngredient, ownRecipe, recipeFromRow, mergeData, slug } from '../src/opskrift.js';
import { shoppingList, recipeCost, suggestWeek } from '../src/plan.js';

const base = { kategorier: KATEGORIER, enheder: ENHEDER, ingredienser: INGREDIENSER, opskrifter: OPSKRIFTER };

test('ingredient lines are read like the crawler reads them', () => {
  assert.deepEqual(parseLine('1½ dl piskefløde, kold'),
    { tekst: '1½ dl piskefløde, kold', maengde: 1.5, enhed: 'dl', navn: 'piskefløde', note: 'kold', valgfri: false });
  assert.equal(parseLine('2-3 fed hvidløg').maengde, 3);
  assert.equal(parseLine('1 avocado').enhed, 'stk');
  assert.equal(parseLine('evt. 1 tsk chili').valgfri, true);
  assert.equal(parseLine('salt').maengde, null);
  assert.equal(normalize('Frisk timian (ca. 1 bundt)'), 'timian');
  assert.equal(slug('Grønkål'), 'groenkaal');
});

test('names find the known ingredient by alias, id, plural or name', () => {
  assert.equal(matchIngredient('gulerødder', INGREDIENSER), 'gulerod');
  assert.equal(matchIngredient('æbler', INGREDIENSER), 'aeble');
  assert.equal(matchIngredient('Frisk persille', INGREDIENSER), 'persille');
  assert.equal(matchIngredient('Kyllingebryst', INGREDIENSER), 'kylling');
  assert.equal(matchIngredient('spinat', INGREDIENSER), null);
});

test('an own recipe goes on a day and onto the summed list; new names become ingredients', () => {
  const { recipe, nye } = ownRecipe({
    id: 'groed', titel: 'Professorens grønne grød', portioner: 2, tid_min: 15,
    linjer: '200 g spinat\n2 æbler\n1 agurk\n2 spsk hørfrø\nevt. 1 tsk honning',
  }, base);
  assert.deepEqual(Object.keys(nye), ['spinat', 'hoerfroe', 'honning']);
  assert.equal(nye.spinat.basisenhed, 'g');
  assert.equal(nye.spinat.kategori_id, 'frugt-groent');
  assert.equal(nye.hoerfroe.basisenhed, 'ml');
  assert.equal(recipe.forslag, false);
  const data = mergeData(base, null, { opskrifter: [recipe], ingredienser: nye });
  const days = [{ opskrift: 'groed', personer: 4, indkoeb: true, udeladt: {} },
    { opskrift: 'kyllingesalat', personer: 4, indkoeb: true, udeladt: {} }];
  const list = shoppingList(days, data);
  const items = Object.fromEntries(list.groups.flatMap((g) => g.items).map((it) => [it.ing.id, it]));
  assert.equal(items.spinat.maengde, 400);
  assert.equal(items.aeble.maengde, 4);
  assert.equal(items.agurk.maengde, 2 + 1.5);  // 1 per 2 persons doubled, plus the salad's 1½
  assert.equal(items.honning, undefined);       // evt. = optional, not on the list
  assert.equal(items.spinat.kilde, 'ingen');
  assert.ok(list.eksempel > 0);
  assert.ok(recipeCost(recipe, 2, data) > 0);   // æbler and agurk have example prices
  // Never suggested for the week.
  const week = suggestWeek(Array.from({ length: 7 }, () => ({ opskrift: null, personer: 2 })), data, { budget: 10000 });
  assert.ok(week.every((d) => d.opskrift !== 'groed'));
});

test('Supabase rows merge with the example data; example prices stay', () => {
  const row = {
    id: 'u1', titel: 'Rørt tatar', kilde: 'valdemarsro', kilde_url: 'https://www.valdemarsro.dk/tatar/', portioner: '4.0',
    tid_min: 45, kategorier: ['Aftensmad'], tags: ['Festmad'],
    opskrift_ingrediens: [
      { ingrediens_id: 'aeggeblommer', maengde: '2.0', enhed: 'stk', tekst: '2 æggeblommer', sortering: 1 },
      { ingrediens_id: 'agurk', maengde: '1.0', enhed: 'stk', tekst: '1 agurk', sortering: 0 },
    ],
  };
  const r = recipeFromRow(row);
  assert.equal(r.portioner, 4);
  assert.equal(r.forslag, true);
  assert.deepEqual(r.ingredienser.map((l) => [l.ingrediens_id, l.maengde]), [['agurk', 1], ['aeggeblommer', 2]]);
  const db = {
    kategorier: KATEGORIER, enheder: [{ kode: 'draabe', navn: 'dråbe', type: 'volumen', faktor: '0.05' }],
    ingredienser: [
      { id: 'agurk', navn: 'Agurk', kategori_id: 'frugt-groent', basisenhed: 'stk', synonymer: [] },
      { id: 'aeggeblommer', navn: 'Æggeblommer', kategori_id: 'mejeri', basisenhed: 'stk', synonymer: [] },
    ],
    opskrifter: [r, recipeFromRow({ ...row, id: 'u2', kategorier: ['Dessert'] })],
  };
  const data = mergeData(base, db, {});
  assert.equal(data.ingredienser.agurk.pris, INGREDIENSER.agurk.pris);
  assert.equal(data.ingredienser.aeggeblommer.pris, undefined);
  assert.equal(data.enheder.draabe.faktor, 0.05);
  assert.equal(data.enheder.g.navn, 'g');
  assert.equal(data.opskrifter.length, OPSKRIFTER.length + 2);
  assert.equal(data.opskrifter.find((o) => o.id === 'u2').forslag, false);
});
