// Wiring: screens, taps, inputs and saving.
import { KATEGORIER, ENHEDER, INGREDIENSER, OPSKRIFTER } from './eksempel.js';
import { mondayOf, addDays, suggestWeek } from './plan.js';
import { load, save, weekOf, emptyDay } from './store.js';
import { mergeData, ownRecipe } from './opskrift.js';
import { ugeView, retView, indkoebView, opskrifterView, opskriftView, nyOpskriftView, budgetView } from './views.js';

const PRICES_KEY = 'madplanen-priser';
const RECIPES_KEY = 'madplanen-opskrifter';
const BASE = { kategorier: KATEGORIER, enheder: ENHEDER, ingredienser: INGREDIENSER, opskrifter: OPSKRIFTER };
const readJson = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
// Last recipes read from Supabase, so they are there offline and before sign-in.
let db = readJson(RECIPES_KEY, null);
const data = {
  ...BASE,
  // Last prices fetched, so the list is priced offline too.
  priser: readJson(PRICES_KEY, {}),
};
// Sign-in, price and recipe status, shown on the Budget tab.
const cloud = { user: null, status: null, fejl: '', opskrifter: null };
const state = load();
state.egne ??= { opskrifter: [], ingredienser: {} };
// recipe: the one open on the Opskrift screen; edit: the own recipe in the form (null = new);
// foto: the photo picked in the form (a data URL, null = removed, undefined = unchanged).
const ui = { screen: 'uge', monday: mondayOf(new Date()), sel: 0, query: '', tag: 'Alle', pickFor: null, fejl: '', recipe: null, edit: null, foto: undefined };

function rebuild() {
  Object.assign(data, mergeData(BASE, db, state.egne));
}
rebuild();

const VIEWS = { uge: ugeView, ret: retView, indkoeb: indkoebView, opskrifter: opskrifterView, opskrift: opskriftView, ny: nyOpskriftView, budget: budgetView };
const TAB_OF = { ret: 'uge', ny: 'opskrifter', opskrift: 'opskrifter' };
const main = document.getElementById('main');

function week() {
  const w = weekOf(state, ui.monday);
  // The first time the app opens, fill this week so there is something to see.
  if (!state.startet) {
    state.startet = true;
    w.dage = suggestWeek(w.dage, data, { budget: state.budget, maksTid: state.maksTid });
    save(state);
  }
  return w;
}

function render({ keepScroll = false } = {}) {
  const top = main.scrollTop;
  const ctx = { state, week: week(), monday: ui.monday, data, sel: ui.sel, query: ui.query, tag: ui.tag, cloud, ui };
  main.innerHTML = VIEWS[ui.screen](ctx);
  main.scrollTop = keepScroll ? top : 0;
  const tab = TAB_OF[ui.screen] ?? ui.screen;
  document.querySelectorAll('.tabbar [data-screen]').forEach((b) => {
    if (b.dataset.screen === tab) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
}

function commit(opts = { keepScroll: true }) {
  save(state);
  render(opts);
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

const ACTIONS = {
  go: (el) => { ui.screen = el.dataset.screen; render(); },
  week: (el) => { ui.monday = addDays(ui.monday, 7 * Number(el.dataset.delta)); render({ keepScroll: true }); },
  'open-day': (el) => { ui.sel = Number(el.dataset.day); ui.screen = 'ret'; render(); },
  persons: (el) => {
    const d = week().dage[el.dataset.day];
    d.personer = clamp(d.personer + Number(el.dataset.delta), 1, 20);
    commit();
  },
  'toggle-list': (el) => { const d = week().dage[el.dataset.day]; d.indkoeb = !d.indkoeb; commit(); },
  'toggle-ing': (el) => {
    const d = week().dage[el.dataset.day];
    const ing = data.ingredienser[el.dataset.ing];
    const onNow = el.getAttribute('aria-pressed') === 'true';
    d.udeladt = { ...d.udeladt, [ing.id]: onNow };
    // Back to the default: drop the override.
    if (d.udeladt[ing.id] === !!ing.basisvare) delete d.udeladt[ing.id];
    commit();
  },
  pick: (el) => {
    const d = week().dage[el.dataset.day];
    Object.assign(d, { opskrift: el.dataset.recipe, indkoeb: true, udeladt: {} });
    ui.screen = 'uge';
    commit({ keepScroll: false });
  },
  'clear-day': (el) => {
    const w = week();
    w.dage[el.dataset.day] = emptyDay(w.dage[el.dataset.day].personer);
    ui.screen = 'uge';
    commit({ keepScroll: false });
  },
  add: (el) => {
    const d = week().dage[el.dataset.day];
    Object.assign(d, { opskrift: el.dataset.recipe, indkoeb: true, udeladt: {} });
    ui.pickFor = null;
    commit();
  },
  // Opens the day picker under a recipe on the Opskrifter tab (any day of the week shown).
  'choose-day': (el) => { ui.pickFor = ui.pickFor === el.dataset.recipe ? null : el.dataset.recipe; render({ keepScroll: true }); },
  'new-recipe': () => { Object.assign(ui, { fejl: '', edit: null, foto: undefined, screen: 'ny' }); render(); },
  'open-recipe': (el) => { Object.assign(ui, { recipe: el.dataset.recipe, pickFor: null, screen: 'opskrift' }); render(); },
  'edit-recipe': (el) => {
    Object.assign(ui, { fejl: '', edit: el.dataset.recipe, recipe: el.dataset.recipe, foto: undefined, screen: 'ny' });
    render();
  },
  // In place, so what is typed in the form stays.
  'remove-photo': (el) => { ui.foto = null; showPhoto(null); el.remove(); },
  suggest: () => {
    const w = week();
    const anyEmpty = w.dage.some((d) => !d.opskrift);
    const days = w.dage.map((d) => ({ ...d, laast: anyEmpty && !!d.opskrift }));
    w.dage = suggestWeek(days, data, { budget: state.budget, maksTid: state.maksTid }).map(({ laast, ...d }) => d);
    commit();
  },
  tick: (el) => { const w = week(); w.afkrydset[el.dataset.ing] = !w.afkrydset[el.dataset.ing]; commit(); },
  'tick-extra': (el) => { const x = week().ekstra[el.dataset.n]; x.afkrydset = !x.afkrydset; commit(); },
  'remove-extra': (el) => { week().ekstra.splice(Number(el.dataset.n), 1); commit(); },
  tag: (el) => { ui.tag = el.dataset.tag; render({ keepScroll: true }); },
  budget: (el) => { state.budget = Math.max(0, state.budget + Number(el.dataset.delta)); commit(); },
  'default-persons': (el) => { state.standardPersoner = clamp(state.standardPersoner + Number(el.dataset.delta), 1, 20); commit(); },
  'reload-prices': async () => { await refreshPrices(); await refreshRecipes(); },
  logout: async () => {
    const c = await import('./cloud.js');
    await c.signOut().catch(() => {});
    Object.assign(cloud, { user: null, status: null, fejl: '' });
    render({ keepScroll: true });
  },
  'max-time': (el) => { state.maksTid = clamp(state.maksTid + 15 * Number(el.dataset.delta), 15, 120); commit(); },
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el || !ACTIONS[el.dataset.action]) return;
  ACTIONS[el.dataset.action](el);
});

async function refreshPrices() {
  if (!cloud.user) return;
  Object.assign(cloud, { status: 'henter', fejl: '' });
  render({ keepScroll: true });
  try {
    const c = await import('./cloud.js');
    data.priser = await c.loadPrices();
    localStorage.setItem(PRICES_KEY, JSON.stringify(data.priser));
    cloud.status = Object.keys(data.priser).length ? 'ok' : 'mangler';
  } catch (err) {
    // The view ingrediens_pris exists only once the recipe and price tables are both in.
    cloud.status = /ingrediens_pris|schema cache|does not exist/i.test(err.message) ? 'mangler' : 'fejl';
    cloud.fejl = cloud.status === 'fejl' ? err.message : '';
  }
  render({ keepScroll: true });
}

async function refreshRecipes() {
  if (!cloud.user) return;
  try {
    const c = await import('./cloud.js');
    // Own recipes typed on this phone go to Supabase first (again, if an earlier save failed).
    const saved = new Set();
    for (const r of state.egne.opskrifter) {
      const nye = Object.fromEntries(r.ingredienser
        .filter((l) => state.egne.ingredienser[l.ingrediens_id])
        .map((l) => [l.ingrediens_id, state.egne.ingredienser[l.ingrediens_id]]));
      try {
        // A photo picked offline is still a data URL on the phone: upload it first.
        if (r.billede_url?.startsWith('data:')) r.billede_url = await c.uploadPhoto(r.id, r.billede_url);
        await c.saveOwnRecipe(r, nye);
        saved.add(r.id);
      } catch { /* kept on the phone, tried again next time */ }
    }
    db = await c.loadRecipes();
    cloud.opskrifter = db.opskrifter.length;
    // Own recipes now in Supabase need no local copy.
    state.egne.opskrifter = state.egne.opskrifter.filter((r) => !saved.has(r.id));
    save(state);
    try { localStorage.setItem(RECIPES_KEY, JSON.stringify(db)); } catch { /* too big to keep offline */ }
    rebuild();
  } catch (err) {
    // The tables come with supabase/opskrifter.sql; until then the example recipes are used.
    cloud.opskrifter = null;
  }
  render({ keepScroll: true });
}

async function saveRecipe(form) {
  const f = form.elements;
  const before = ui.edit ? data.opskrifter.find((o) => o.id === ui.edit && o.egen) : null;
  const id = before?.id ?? crypto.randomUUID();
  const { recipe, nye } = ownRecipe({
    id, titel: f.titel.value, portioner: f.portioner.value, tid_min: f.tid.value, kilde_url: f.link.value.trim(), linjer: f.linjer.value,
    fremgangsmaade: f.fremgangsmaade.value, billede_url: ui.foto === undefined ? before?.billede_url : ui.foto,
  }, data);
  if (!recipe.titel || !recipe.ingredienser.length) {
    formError('Skriv en titel og mindst én ingrediens.');
    return;
  }
  // Kept on the phone first, so nothing is lost offline; Supabase too when signed in
  // (refreshRecipes uploads the photo and saves the recipe).
  state.egne.opskrifter = state.egne.opskrifter.filter((r) => r.id !== id);
  state.egne.opskrifter.push(recipe);
  Object.assign(state.egne.ingredienser, nye);
  try { save(state); } catch {
    state.egne.opskrifter = state.egne.opskrifter.filter((r) => r.id !== id);
    formError('Der er ikke plads til fotoet på telefonen. Log ind, så gemmes det i Supabase.');
    return;
  }
  rebuild();
  Object.assign(ui, { screen: 'opskrift', recipe: id, edit: null, foto: undefined, query: '', tag: 'Alle', pickFor: null, fejl: '' });
  render();
  refreshRecipes();
}

// A picked photo made small on the phone: at most 1200 px on the long side, JPEG.
const PHOTO_MAX = 1200;

async function shrinkPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, PHOTO_MAX / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.8);
  } finally {
    URL.revokeObjectURL(url);
  }
}

// In place, so what is typed in the form stays.
function formError(msg) {
  const p = main.querySelector('#formError');
  if (!p) return;
  p.textContent = msg;
  p.hidden = false;
  p.scrollIntoView({ block: 'center', behavior: 'smooth' });
}

function showPhoto(src) {
  const img = main.querySelector('#photoPreview');
  if (!img) return;
  img.hidden = !src;
  img.src = src ?? '';
  img.closest('.photo-pick').classList.toggle('has', !!src);
  img.closest('.photo-pick').querySelector('.photo-label span').textContent = src ? 'Skift foto' : 'Tilføj foto';
}

async function startCloud() {
  try {
    const c = await import('./cloud.js');
    cloud.user = await c.getSessionUser();
    if (cloud.user) { await refreshPrices(); await refreshRecipes(); }
  } catch {
    // Offline or the library could not load: keep the last prices.
  }
}

document.addEventListener('submit', async (e) => {
  if (e.target.dataset.form === 'login') {
    e.preventDefault();
    const f = e.target.elements;
    const button = e.target.querySelector('button');
    button.disabled = true;
    try {
      const c = await import('./cloud.js');
      cloud.user = await c.signIn(f.email.value, f.password.value);
      cloud.fejl = '';
      await refreshPrices();
      await refreshRecipes();
    } catch (err) {
      cloud.fejl = err.message || 'Kunne ikke logge ind.';
      render({ keepScroll: true });
    }
    return;
  }
  if (e.target.dataset.form === 'recipe') {
    e.preventDefault();
    saveRecipe(e.target);
    return;
  }
  if (e.target.dataset.form !== 'extra') return;
  e.preventDefault();
  const tekst = e.target.elements.tekst.value.trim();
  if (!tekst) return;
  week().ekstra.push({ tekst, afkrydset: false });
  commit();
  main.querySelector('#extraInput')?.focus();
});

document.addEventListener('input', (e) => {
  const key = e.target.dataset?.input;
  if (key === 'query') {
    ui.query = e.target.value;
    const pos = e.target.selectionStart;
    render({ keepScroll: true });
    const input = main.querySelector('[data-input="query"]');
    input.focus();
    input.setSelectionRange(pos, pos);
  }
});

document.addEventListener('change', async (e) => {
  if (e.target.dataset?.input === 'photo') {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      ui.foto = await shrinkPhoto(file);
      showPhoto(ui.foto);
    } catch {
      formError('Fotoet kunne ikke læses.');
    }
    return;
  }
  if (e.target.dataset?.input !== 'budget') return;
  const v = Number(String(e.target.value).replace(/\D/g, ''));
  if (Number.isFinite(v)) state.budget = v;
  commit();
});

render();
startCloud();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
