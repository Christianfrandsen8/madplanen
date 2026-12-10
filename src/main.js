// Wiring: screens, taps, inputs and saving.
import { KATEGORIER, ENHEDER, INGREDIENSER, OPSKRIFTER } from './eksempel.js';
import { mondayOf, addDays, suggestWeek } from './plan.js';
import { load, save, weekOf, emptyDay } from './store.js';
import { ugeView, retView, indkoebView, opskrifterView, budgetView } from './views.js';

const data = { kategorier: KATEGORIER, enheder: ENHEDER, ingredienser: INGREDIENSER, opskrifter: OPSKRIFTER };
const state = load();
const ui = { screen: 'uge', monday: mondayOf(new Date()), sel: 0, query: '', tag: 'Alle' };

const VIEWS = { uge: ugeView, ret: retView, indkoeb: indkoebView, opskrifter: opskrifterView, budget: budgetView };
const TAB_OF = { ret: 'uge' };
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
  const ctx = { state, week: week(), monday: ui.monday, data, sel: ui.sel, query: ui.query, tag: ui.tag };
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
    commit();
  },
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
  'max-time': (el) => { state.maksTid = clamp(state.maksTid + 15 * Number(el.dataset.delta), 15, 120); commit(); },
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el || !ACTIONS[el.dataset.action]) return;
  ACTIONS[el.dataset.action](el);
});

document.addEventListener('submit', (e) => {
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

document.addEventListener('change', (e) => {
  if (e.target.dataset?.input !== 'budget') return;
  const v = Number(String(e.target.value).replace(/\D/g, ''));
  if (Number.isFinite(v)) state.budget = v;
  commit();
});

render();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
