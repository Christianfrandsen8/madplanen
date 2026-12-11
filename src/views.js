// HTML for each screen. Every tap target carries data-action (and data-* arguments) for main.js.
import {
  DAGE_KORT, dayLabel, weekLabel, recipeOf, recipeCost, shoppingList, formatAmount, formatPart, formatBuy,
  isOnList, toBase, kr, fraction,
} from './plan.js';
import { sourceOf, methodSteps, linesText } from './opskrift.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const ICON = {
  left: '<path d="M15 6l-6 6 6 6"/>',
  right: '<path d="M9 6l6 6-6 6"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  swap: '<path d="M4 8h13l-3-3M20 16H7l3 3"/>',
  out: '<path d="M7 17L17 7M9 7h8v8"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
};
const icon = (name, size = 18) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">${ICON[name]}</svg>`;

function stepper(action, value, label, args = '') {
  return `<div class="stepper">
    <button type="button" data-action="${action}" data-delta="-1" ${args} aria-label="Færre ${label}">−</button>
    <span>${value}</span>
    <button type="button" data-action="${action}" data-delta="1" ${args} aria-label="Flere ${label}">+</button>
  </div>`;
}

function listChip(on, args) {
  return `<button type="button" class="chip-toggle${on ? ' on' : ''}" data-action="toggle-list" ${args} aria-pressed="${on}">
    ${icon(on ? 'check' : 'plus', 16)}Indkøbsliste</button>`;
}

// The recipe's photo: an own one from our bucket, or a link to the site's image with its credit.
// A photo that does not load is hidden (onerror), so a dead link leaves no broken frame.
function recipeHero(r) {
  if (!r.billede_url) return '';
  const src = sourceOf(r);
  const credit = !r.egen && src
    ? `<figcaption><a href="${esc(src.url)}" target="_blank" rel="noopener">Foto: ${esc(src.navn)}</a></figcaption>` : '';
  return `<figure class="hero"><img src="${esc(r.billede_url)}" alt="" decoding="async" referrerpolicy="no-referrer" onerror="this.closest('figure').remove()">${credit}</figure>`;
}

function thumb(r) {
  return r.billede_url
    ? `<img class="thumb" src="${esc(r.billede_url)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.remove()">`
    : '';
}

// Own recipes show their own steps; other sites' recipes link to the page with theirs.
function methodBlock(r) {
  const steps = methodSteps(r.fremgangsmaade);
  const src = sourceOf(r);
  const own = steps.length ? `<section class="card method">
      <div class="card-head"><h2>Fremgangsmåde</h2></div>
      <ol>${steps.map((t) => `<li>${esc(t)}</li>`).join('')}</ol>
    </section>` : '';
  const link = src ? `<a class="link-card${steps.length ? '' : ' strong-link'}" href="${esc(src.url)}" target="_blank" rel="noopener">
      <span>Se fremgangsmåde<small>${esc(src.host)}</small></span>${icon('out')}</a>` : '';
  if (!own && !link && r.egen) {
    return `<button type="button" class="link-card" data-action="edit-recipe" data-recipe="${esc(r.id)}">
      <span>Tilføj fremgangsmåde</span>${icon('edit')}</button>`;
  }
  return own + link;
}

export function budgetSummary(week, state, data) {
  const list = shoppingList(week.dage, data);
  const left = state.budget - list.total;
  return {
    planned: list.total, left, approx: list.eksempel > 0,
    pct: Math.min(100, state.budget ? (list.total / state.budget) * 100 : 0),
  };
}

export function ugeView(ctx) {
  const { state, week, monday, data } = ctx;
  const b = budgetSummary(week, state, data);
  const anyEmpty = week.dage.some((d) => !d.opskrift);
  const days = week.dage.map((day, i) => {
    const r = recipeOf(day, data);
    const a = `data-day="${i}"`;
    if (!r) {
      return `<article class="card day">
        <div class="day-head"><span class="eyebrow">${dayLabel(monday, i)}</span></div>
        <button type="button" class="day-title" data-action="open-day" ${a}>
          <span class="serif">Ingen ret</span><small>Rester eller fri aften · tryk for at vælge</small></button>
      </article>`;
    }
    const cost = recipeCost(r, day.personer, data);
    return `<article class="card day${day.indkoeb ? '' : ' muted'}">
      <div class="day-head"><span class="eyebrow">${dayLabel(monday, i)}</span><span class="num strong">${kr(cost)}</span></div>
      <button type="button" class="day-title" data-action="open-day" ${a}>
        <span class="serif">${esc(r.titel)}</span>
        <small>${r.tid_min ? `${r.tid_min} min · ` : ''}${esc(r.tags.join(', '))} · ${kr(cost / day.personer)}/pers.</small>
      </button>
      <div class="day-tools">
        ${stepper('persons', `${day.personer} pers.`, 'personer', a)}
        ${listChip(day.indkoeb, a)}
        <span class="grow"></span>
        <button type="button" class="round" data-action="open-day" ${a} aria-label="Byt ret">${icon('swap')}</button>
      </div>
    </article>`;
  }).join('');
  return `
    <header class="screen-head">
      <div><h1>Madplan</h1><p class="sub">${weekLabel(monday)}</p></div>
      <div class="row">
        <button type="button" class="round" data-action="week" data-delta="-1" aria-label="Forrige uge">${icon('left')}</button>
        <button type="button" class="round" data-action="week" data-delta="1" aria-label="Næste uge">${icon('right')}</button>
      </div>
    </header>
    <section class="card kpis">
      <div class="kpi-row">
        <div><span class="eyebrow">Budget</span><strong class="num">${kr(state.budget)}</strong></div>
        <div><span class="eyebrow">Indkøb</span><strong class="num">${b.approx ? '≈ ' : ''}${kr(b.planned)}</strong></div>
        <div><span class="eyebrow">Tilbage</span><strong class="num ${b.left < 0 ? 'neg' : 'pos'}">${b.left < 0 ? '−' : ''}${kr(Math.abs(b.left))}</strong></div>
      </div>
      <div class="bar"><span class="${b.left < 0 ? 'over' : ''}" style="width:${b.pct}%"></span></div>
    </section>
    <div class="stack">${days}</div>
    <button type="button" class="btn-primary" data-action="suggest">${anyEmpty ? 'Foreslå retter til de tomme dage' : 'Foreslå en ny uge inden for budget'}</button>`;
}

// The line in the recipe's own unit (2 tsk, ½ dåse); weights and volumes in g, kg, dl or l.
function lineAmount(line, r, personer, ing, q, data) {
  const e = data.enheder[line.enhed];
  const metric = ['g', 'kg', 'ml', 'cl', 'dl', 'l'].includes(line.enhed);
  if (metric && q != null) {
    const base = e.type === 'vaegt' ? { basisenhed: 'g' } : { basisenhed: 'ml' };
    return formatAmount((line.maengde / r.portioner) * personer * e.faktor, base);
  }
  return `${fraction((line.maengde / r.portioner) * personer)} ${esc(e?.navn ?? line.enhed ?? '')}`.trim();
}

export function retView(ctx) {
  const { week, monday, data, sel } = ctx;
  const day = week.dage[sel];
  const r = recipeOf(day, data);
  const a = `data-day="${sel}"`;
  const back = `<button type="button" class="back" data-action="go" data-screen="uge">${icon('left')}Uge</button>`;
  const used = new Set(week.dage.map((d) => d.opskrift));
  const cur = r ? recipeCost(r, day.personer, data) : 0;
  const swaps = data.opskrifter
    .filter((o) => o.id !== day.opskrift && (o.forslag !== false || o.egen))
    .map((o) => ({ o, k: recipeCost(o, day.personer, data) }))
    .sort((x, y) => x.k - y.k)
    .slice(0, 30)
    .map(({ o, k }) => {
      const diff = k - cur;
      return `<button type="button" class="swap" data-action="pick" ${a} data-recipe="${o.id}">
        <span><strong>${esc(o.titel)}</strong><small>${o.tid_min ? `${o.tid_min} min · ` : ''}${esc(o.tags.join(', '))}${used.has(o.id) ? ' · allerede i ugen' : ''}</small></span>
        <span class="num strong">${r ? `${diff >= 0 ? '+' : '−'}${kr(Math.abs(diff))}` : kr(k)}</span>
      </button>`;
    }).join('');
  if (!r) {
    return `${back}<p class="eyebrow">${dayLabel(monday, sel)}</p><h1>Vælg en ret</h1>
      <div class="stack tight">${swaps}</div>`;
  }
  const cost = recipeCost(r, day.personer, data);
  const ings = r.ingredienser.map((line) => {
    const ing = data.ingredienser[line.ingrediens_id];
    if (!ing) return `<div class="ing off"><span class="grow">${esc(line.tekst ?? '')}</span></div>`;
    const q = toBase(line, r, day.personer, ing, data.enheder);
    const on = isOnList(day, ing);
    return `<div class="ing${on ? '' : ' off'}">
      <span class="amt num">${lineAmount(line, r, day.personer, ing, q, data)}</span>
      <span class="grow">${esc(ing.navn)}</span>
      <button type="button" class="tick${on ? ' on' : ''}" data-action="toggle-ing" ${a} data-ing="${ing.id}" aria-pressed="${on}" aria-label="${esc(ing.navn)} på indkøbslisten"><span>${icon('check', 14)}</span></button>
    </div>`;
  }).join('');
  return `${back}
    ${recipeHero(r)}
    <p class="eyebrow">${dayLabel(monday, sel)}</p>
    <h1 class="title">${esc(r.titel)}</h1>
    <div class="tags">
      ${r.tid_min ? `<span>${r.tid_min} min</span>` : ''}${r.tags.map((t) => `<span>${esc(t)}</span>`).join('')}
      <span class="good">${kr(cost / day.personer)} pr. person</span>
    </div>
    <section class="card row-card">
      ${stepper('persons', `${day.personer} pers.`, 'personer', a)}
      ${listChip(day.indkoeb, a)}
      <span class="grow num strong right big">${kr(cost)}</span>
    </section>
    <section class="card list-card">
      <div class="card-head"><h2>Ingredienser</h2><span class="eyebrow">På liste</span></div>
      ${ings}
    </section>
    ${methodBlock(r)}
    ${r.egen ? `<button type="button" class="btn-ghost" data-action="edit-recipe" data-recipe="${esc(r.id)}">Ret opskrift</button>` : ''}
    <button type="button" class="btn-ghost" data-action="clear-day" ${a}>Ingen ret denne dag</button>
    <h2 class="section">Byt med</h2>
    <div class="stack tight">${swaps}</div>`;
}

function priceTag(it) {
  if (it.kilde === 'ingen') return '<small class="num price eks">≈ –</small>';
  if (it.kilde === 'eksempel') return `<small class="num price eks">≈ ${kr(it.kr)}</small>`;
  return `<small class="num price ${it.tilbud ? 'tilbud' : 'rema'}"${it.vare ? ` title="${esc(it.vare)}"` : ''}>${kr(it.kr)}</small>`;
}

export function indkoebView(ctx) {
  const { week, monday, data } = ctx;
  const list = shoppingList(week.dage, data);
  const done = week.afkrydset;
  const nDone = list.groups.reduce((s, g) => s + g.items.filter((it) => done[it.ing.id]).length, 0)
    + week.ekstra.filter((x) => x.afkrydset).length;
  const groups = list.groups.map((g) => `
    <section class="card list-card">
      <div class="card-head"><h2>${esc(g.kategori.navn)}</h2><span class="num small">${g.items.some((it) => it.kilde === 'eksempel') ? '≈ ' : ''}${kr(g.kr)}</span></div>
      ${g.items.map((it) => {
        const isDone = !!done[it.ing.id];
        // Per day what the dishes use, and the sum when it is less than what is bought.
        const used = it.dele.map((p) => `${DAGE_KORT[p.dag]} ${formatPart(p.maengde, it.ing)}`).join(' + ');
        const sum = formatAmount(it.maengde, it.ing);
        const buy = formatBuy(it);
        const parts = it.dele.length > 1 && sum !== buy && (it.pakker || it.koeb != null) ? `${used} = ${sum}` : used;
        return `<button type="button" class="item${isDone ? ' done' : ''}" data-action="tick" data-ing="${it.ing.id}" aria-pressed="${isDone}">
          <span class="ring">${icon('check', 13)}</span>
          <span class="grow"><strong>${esc(it.ing.navn)}</strong><small>${parts}</small></span>
          <span class="right"><strong class="num">${buy}</strong>${priceTag(it)}</span>
        </button>`;
      }).join('')}
    </section>`).join('');
  const extras = week.ekstra.length ? `
    <section class="card list-card">
      <div class="card-head"><h2>Ekstra</h2></div>
      ${week.ekstra.map((x, n) => `<div class="item-row">
        <button type="button" class="item${x.afkrydset ? ' done' : ''}" data-action="tick-extra" data-n="${n}" aria-pressed="${!!x.afkrydset}">
          <span class="ring">${icon('check', 13)}</span><span class="grow"><strong>${esc(x.tekst)}</strong></span></button>
        <button type="button" class="round small" data-action="remove-extra" data-n="${n}" aria-label="Fjern ${esc(x.tekst)}">${icon('x', 14)}</button>
      </div>`).join('')}
    </section>` : '';
  return `
    <header class="screen-head"><div><h1>Indkøbsliste</h1>
      <p class="sub">${weekLabel(monday).split(' · ')[0]} · ${list.count + week.ekstra.length} varer · ${nDone} i kurven</p></div>
      <div class="head-total"><span class="eyebrow">I alt</span><strong class="num">${list.eksempel ? '≈ ' : ''}${kr(list.total)}</strong></div></header>
    <p class="legend"><span><b class="dot rema"></b>REMA 1000</span><span><b class="dot tilbud"></b>Tilbud</span><span><b class="dot eks"></b>≈ Eksempelpris</span></p>
    <form class="field" data-form="extra">
      ${icon('plus', 16)}<label class="sr-only" for="extraInput">Tilføj vare</label>
      <input id="extraInput" name="tekst" placeholder="Tilføj vare, fx toiletpapir" autocomplete="off">
    </form>
    ${list.groups.length || week.ekstra.length ? '' : '<p class="empty">Ingen retter på listen endnu.</p>'}
    ${groups}${extras}
    ${list.atHome.length ? `<section class="soft"><span class="eyebrow">Har hjemme</span><p>${list.atHome.map(esc).join(', ')}</p></section>` : ''}
    ${list.unconverted.length ? `<section class="soft"><span class="eyebrow">Kunne ikke lægges sammen</span><p>${list.unconverted.map((u) => `${esc(u.tekst)} (${DAGE_KORT[u.dag]})`).join(', ')}</p></section>` : ''}`;
}

const SHOWN = 40;

// The day picker under a recipe: every day of the week shown on Uge, its dish named when taken.
function dayPicker(r, week, monday, data) {
  const days = week.dage.map((d, i) => {
    const cur = recipeOf(d, data);
    return `<button type="button" class="daypick${cur ? ' taken' : ''}" data-action="add" data-recipe="${esc(r.id)}" data-day="${i}">
      <strong>${dayLabel(monday, i)}</strong><small>${cur ? esc(cur.titel) : 'Ledig'}</small></button>`;
  }).join('');
  return `<div class="picker">
    <div class="picker-head">
      <button type="button" class="round small" data-action="week" data-delta="-1" aria-label="Forrige uge">${icon('left', 14)}</button>
      <span class="eyebrow">${weekLabel(monday)}</span>
      <button type="button" class="round small" data-action="week" data-delta="1" aria-label="Næste uge">${icon('right', 14)}</button>
    </div>
    <div class="daypicks">${days}</div>
  </div>`;
}

export function opskrifterView(ctx) {
  const { week, monday, data, query, tag, ui } = ctx;
  // The most used tags only: the crawled recipes bring hundreds.
  const count = new Map();
  for (const r of data.opskrifter) for (const t of r.tags) count.set(t, (count.get(t) ?? 0) + 1);
  const top = [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([t]) => t);
  const tags = ['Alle', ...new Set([...(count.has('Egen') ? ['Egen'] : []), ...top, ...(tag !== 'Alle' ? [tag] : [])])];
  const dayOf = new Map(week.dage.map((d, i) => [d.opskrift, i]));
  const q = (query || '').trim().toLowerCase();
  const hits = data.opskrifter
    .filter((r) => (tag === 'Alle' || r.tags.includes(tag)) && (!q || r.titel.toLowerCase().includes(q)))
    .sort((a, b) => (b.egen === true) - (a.egen === true) || a.titel.localeCompare(b.titel, 'da'));
  const rows = hits.slice(0, SHOWN).map((r) => {
    const open = ui?.pickFor === r.id;
    const inWeek = dayOf.has(r.id);
    const btn = `<button type="button" class="pill-btn${open ? ' on' : ''}" data-action="choose-day" data-recipe="${esc(r.id)}" aria-expanded="${open}">${inWeek ? `${icon('check', 14)} ${DAGE_KORT[dayOf.get(r.id)]}` : '+ Dag'}</button>`;
    return `<article class="card recipe${open ? ' open' : ''}">
      <div class="recipe-row"><button type="button" class="recipe-open" data-action="open-recipe" data-recipe="${esc(r.id)}">${thumb(r)}<span class="grow"><span class="serif">${esc(r.titel)}</span>
      <small>${r.tid_min ? `${r.tid_min} min · ` : ''}${esc(r.tags.slice(0, 2).join(', '))} · ${kr(recipeCost(r, 1, data))}/pers.</small></span></button>${btn}</div>
      ${open ? dayPicker(r, week, monday, data) : ''}
    </article>`;
  }).join('');
  return `
    <header class="screen-head"><div><h1>Opskrifter</h1><p class="sub">${data.opskrifter.length} opskrifter</p></div>
      <button type="button" class="pill-btn" data-action="new-recipe">+ Ny opskrift</button></header>
    <label class="field">${icon('search', 16)}<span class="sr-only">Søg</span>
      <input type="search" data-input="query" value="${esc(query)}" placeholder="Søg i opskrifter" autocomplete="off"></label>
    <div class="chips">${tags.map((t) => `<button type="button" class="chip${t === tag ? ' on' : ''}" data-action="tag" data-tag="${esc(t)}" aria-pressed="${t === tag}">${esc(t)}</button>`).join('')}</div>
    <div class="stack">${rows || '<p class="empty">Ingen opskrifter matcher.</p>'}</div>
    ${hits.length > SHOWN ? `<p class="empty">${SHOWN} af ${hits.length} · søg for at finde flere</p>` : ''}`;
}

// One recipe from the Opskrifter tab: photo, ingredients for the standard persons, method, + Dag.
export function opskriftView(ctx) {
  const { state, week, monday, data, ui } = ctx;
  const back = `<button type="button" class="back" data-action="go" data-screen="opskrifter">${icon('left')}Opskrifter</button>`;
  const r = data.opskrifter.find((o) => o.id === ui.recipe);
  if (!r) return `${back}<p class="empty">Opskriften findes ikke længere.</p>`;
  const personer = state.standardPersoner;
  const cost = recipeCost(r, personer, data);
  const dayOf = week.dage.findIndex((d) => d.opskrift === r.id);
  const ings = r.ingredienser.map((line) => {
    const ing = data.ingredienser[line.ingrediens_id];
    if (!ing || line.maengde == null) return `<div class="ing"><span class="amt num"></span><span class="grow">${esc(ing?.navn ?? line.tekst ?? '')}</span></div>`;
    const q = toBase(line, r, personer, ing, data.enheder);
    return `<div class="ing"><span class="amt num">${lineAmount(line, r, personer, ing, q, data)}</span><span class="grow">${esc(ing.navn)}</span></div>`;
  }).join('');
  return `${back}
    ${recipeHero(r)}
    <h1 class="title">${esc(r.titel)}</h1>
    <div class="tags">
      ${r.tid_min ? `<span>${r.tid_min} min</span>` : ''}${r.tags.slice(0, 4).map((t) => `<span>${esc(t)}</span>`).join('')}
      <span class="good">${kr(cost / personer)} pr. person</span>
    </div>
    <section class="card list-card">
      <div class="card-head"><h2>Ingredienser</h2><span class="eyebrow">${personer} pers.</span></div>
      ${ings}
    </section>
    ${methodBlock(r)}
    <section class="card">
      <div class="card-head"><h2>Sæt på en dag</h2>${dayOf >= 0 ? `<span class="pill good">${icon('check', 12)} ${DAGE_KORT[dayOf]}</span>` : ''}</div>
      ${dayPicker(r, week, monday, data)}
    </section>
    ${r.egen ? `<button type="button" class="btn-ghost" data-action="edit-recipe" data-recipe="${esc(r.id)}">Ret opskrift</button>` : ''}`;
}

// Ny opskrift, or Ret opskrift for an own recipe (ui.edit = its id).
export function nyOpskriftView(ctx) {
  const { ui, cloud, data } = ctx;
  const r = ui?.edit ? data.opskrifter.find((o) => o.id === ui.edit && o.egen) : null;
  const back = `<button type="button" class="back" data-action="go" data-screen="${r ? 'opskrift' : 'opskrifter'}">${icon('left')}${r ? 'Opskrift' : 'Opskrifter'}</button>`;
  const foto = ui?.foto === undefined ? r?.billede_url ?? null : ui.foto;
  return `${back}
    <h1>${r ? 'Ret opskrift' : 'Ny opskrift'}</h1>
    <form class="card recipe-form" data-form="recipe">
      <label class="photo-pick${foto ? ' has' : ''}">
        <img id="photoPreview" src="${esc(foto ?? '')}" alt=""${foto ? '' : ' hidden'}>
        <span class="photo-label">${icon('camera')}<span>${foto ? 'Skift foto' : 'Tilføj foto'}</span></span>
        <input type="file" accept="image/*" data-input="photo" class="sr-only">
      </label>
      ${foto ? '<button type="button" class="link-btn" data-action="remove-photo">Fjern foto</button>' : ''}
      <label><span class="eyebrow">Titel</span><input name="titel" required autocomplete="off" placeholder="Professorens grønne grød" value="${esc(r?.titel ?? '')}"></label>
      <div class="form-row">
        <label><span class="eyebrow">Portioner</span><input name="portioner" inputmode="decimal" value="${esc(r?.portioner ?? 4)}"></label>
        <label><span class="eyebrow">Tid (min)</span><input name="tid" inputmode="numeric" placeholder="30" value="${esc(r?.tid_min ?? '')}"></label>
      </div>
      <label><span class="eyebrow">Link (valgfrit)</span><input name="link" type="url" autocomplete="off" placeholder="https://" value="${esc(r?.kilde_url ?? '')}"></label>
      <label><span class="eyebrow">Ingredienser · én pr. linje</span>
        <textarea name="linjer" rows="10" placeholder="200 g broccoli&#10;100 g spinat&#10;1 avocado&#10;2 spsk hørfrø">${esc(linesText(r))}</textarea></label>
      <label><span class="eyebrow">Fremgangsmåde · ét trin pr. linje</span>
        <textarea name="fremgangsmaade" rows="8" placeholder="Skyl spinat og broccoli.&#10;Blend det hele med vand til en jævn grød.">${esc(r?.fremgangsmaade ?? '')}</textarea></label>
      <p class="error" id="formError"${ui?.fejl ? '' : ' hidden'}>${esc(ui?.fejl ?? '')}</p>
      <button type="submit" class="btn-primary">Gem opskrift</button>
      <p class="small">${cloud?.user ? 'Gemmes i Supabase' : 'Gemmes på telefonen · i Supabase efter log ind'}</p>
    </form>`;
}

export function budgetView(ctx) {
  const { state, week, monday, data } = ctx;
  const b = budgetSummary(week, state, data);
  const costs = week.dage.map((d) => {
    const r = recipeOf(d, data);
    return r && d.indkoeb ? recipeCost(r, d.personer, data) : 0;
  });
  const max = Math.max(...costs, 1);
  return `
    <header class="screen-head"><div><h1>Budget</h1><p class="sub">Aftensmad · ${weekLabel(monday).split(' · ')[0]}</p></div></header>
    <section class="card settings">
      <div class="setting"><span>Ugebudget</span>
        <div class="stepper wide">
          <button type="button" data-action="budget" data-delta="-25" aria-label="25 kr mindre">−</button>
          <label class="sr-only" for="budgetInput">Ugebudget i kr</label>
          <input id="budgetInput" class="num" inputmode="numeric" data-input="budget" value="${state.budget}">
          <button type="button" data-action="budget" data-delta="25" aria-label="25 kr mere">+</button>
        </div>
      </div>
    </section>
    <section class="card">
      <h2>Pr. dag</h2>
      ${costs.map((c, i) => `<div class="bar-row"><span class="eyebrow">${DAGE_KORT[i]}</span>
        <span class="bar"><span style="width:${(c / max) * 100}%"></span></span>
        <span class="num strong right">${c ? kr(c) : '–'}</span></div>`).join('')}
      <div class="total-row"><span>Indkøb</span><span class="num">${b.approx ? '≈ ' : ''}${kr(b.planned)}</span></div>
      <div class="total-row light"><span>Tilbage</span><span class="num ${b.left < 0 ? 'neg' : 'pos'}">${b.left < 0 ? '−' : ''}${kr(Math.abs(b.left))}</span></div>
    </section>
    <section class="card settings">
      <div class="setting"><span>Personer som standard</span>${stepper('default-persons', state.standardPersoner, 'personer')}</div>
      <div class="setting"><span>Maks. tid på hverdage</span>${stepper('max-time', `${state.maksTid} min`, 'minutter')}</div>
    </section>
    ${pricesCard(ctx)}`;
}

const PRICE_STATUS = {
  henter: 'Henter …',
  ok: '✓ Forbundet',
  mangler: 'Ingen priser endnu',
  fejl: 'Fejl',
};

function pricesCard(ctx) {
  const { cloud, data } = ctx;
  const n = Object.keys(data.priser ?? {}).filter((id) => data.ingredienser[id]).length;
  const total = Object.values(data.ingredienser).filter((i) => !i.basisvare).length;
  if (!cloud.user) {
    return `<section class="card settings">
      <div class="setting"><span>REMA 1000-priser</span><span class="small">Ikke logget ind</span></div>
      <form class="login" data-form="login">
        <label class="sr-only" for="loginEmail">E-mail</label>
        <input id="loginEmail" name="email" type="email" autocomplete="username" placeholder="E-mail (som i MyMoney)" required>
        <label class="sr-only" for="loginPassword">Adgangskode</label>
        <input id="loginPassword" name="password" type="password" autocomplete="current-password" placeholder="Adgangskode" required>
        ${cloud.fejl ? `<p class="error">${esc(cloud.fejl)}</p>` : ''}
        <button type="submit" class="btn-primary">Log ind</button>
      </form>
    </section>`;
  }
  return `<section class="card settings">
    <div class="setting"><span>REMA 1000-priser</span><span class="small ${cloud.status === 'ok' ? 'pos' : cloud.status === 'fejl' ? 'neg' : ''}">${PRICE_STATUS[cloud.status] ?? ''}</span></div>
    <div class="setting"><span>Varer med pris</span><span class="num">${n} af ${total}</span></div>
    ${cloud.opskrifter != null ? `<div class="setting"><span>Opskrifter fra Supabase</span><span class="num">${cloud.opskrifter}</span></div>` : ''}
    ${cloud.fejl ? `<p class="error">${esc(cloud.fejl)}</p>` : ''}
    <div class="setting"><span class="small">${esc(cloud.user.email)}</span>
      <span class="row"><button type="button" class="pill-btn" data-action="reload-prices">Hent igen</button>
      <button type="button" class="pill-btn" data-action="logout">Log ud</button></span></div>
  </section>`;
}
