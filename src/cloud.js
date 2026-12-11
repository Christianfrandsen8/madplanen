// Supabase: sign-in, the REMA 1000 prices (view ingrediens_pris) and the recipes.
import { SUPABASE_ANON_KEY, SUPABASE_URL } from './config.js';

let client = null;

export async function getClient() {
  if (!client) {
    const { createClient } = await import('../lib/supabase-js.mjs');
    client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      // MyMoney's key: on the same site (github.io) a MyMoney login also signs in here.
      auth: { persistSession: true, autoRefreshToken: true, storageKey: 'mymoney_supabase_auth' },
    });
  }
  return client;
}

export async function getSessionUser() {
  const sb = await getClient();
  const { data } = await sb.auth.getSession();
  return data.session ? data.session.user : null;
}

export async function signIn(email, password) {
  const sb = await getClient();
  const { data, error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw new Error(error.message === 'Invalid login credentials' ? 'Forkert e-mail eller adgangskode.' : error.message);
  return data.user;
}

export async function signOut() {
  const sb = await getClient();
  await sb.auth.signOut();
}

/**
 * Current kr per basisenhed per ingredient from ingrediens_pris (REMA 1000 for now).
 * Returns { [ingrediens_id]: { kr, normalKr, tilbud, vare } }. Throws when the view is missing.
 */
export async function loadPrices() {
  const sb = await getClient();
  const { data, error } = await sb
    .from('ingrediens_pris')
    .select('ingrediens_id, vare_navn, kaede, kr_pr_basis, normal_kr_pr_basis, tilbudspris');
  if (error) throw new Error(error.message);
  // The packages are a bonus: without them the list is priced per g/ml/stk as before.
  const pakker = await loadPackages(sb).catch(() => null);
  return pricesById(data, pakker);
}

/**
 * Every linked product per ingredient, with what one package holds and costs today:
 * { [ingrediens_id]: [{ vare, maengde, enhed, basis, kr, tilbud, foretrukken }] }.
 */
async function loadPackages(sb) {
  const { data: links, error } = await sb.from('ingrediens_vare').select('ingrediens_id, vare_id, basis_pr_pakke, foretrukken');
  if (error) throw new Error(error.message);
  const ids = [...new Set(links.map((l) => l.vare_id))];
  if (!ids.length) return {};
  const [v, a] = await Promise.all([
    sb.from('vare').select('id, navn, maengde, enhed, aktiv').in('id', ids),
    sb.from('vare_aktuel_pris').select('vare_id, normalpris, tilbudspris').in('vare_id', ids),
  ]);
  if (v.error || a.error) throw new Error((v.error ?? a.error).message);
  return packagesById(links, v.data, a.data);
}

export function packagesById(links, varer, priser) {
  const vare = new Map(varer.map((x) => [x.id, x]));
  const pris = new Map(priser.map((x) => [x.vare_id, x]));
  const out = {};
  for (const l of links) {
    const v = vare.get(l.vare_id);
    const p = pris.get(l.vare_id);
    if (!v || !v.aktiv || !p) continue;
    // Same rule as the view ingrediens_pris: basis_pr_pakke, else the package size itself.
    const basis = Number(l.basis_pr_pakke ?? v.maengde);
    if (!(basis > 0)) continue;
    const tilbud = p.tilbudspris != null;
    (out[l.ingrediens_id] ??= []).push({
      vare: v.navn, maengde: v.maengde == null ? null : Number(v.maengde), enhed: v.enhed, basis,
      kr: Number(tilbud ? p.tilbudspris : p.normalpris), tilbud, foretrukken: !!l.foretrukken,
    });
  }
  return out;
}

export function pricesById(rows, pakker = null) {
  const out = {};
  for (const r of rows ?? []) {
    if (r.kr_pr_basis == null) continue;
    out[r.ingrediens_id] = {
      kr: Number(r.kr_pr_basis),
      normalKr: r.normal_kr_pr_basis == null ? null : Number(r.normal_kr_pr_basis),
      tilbud: r.tilbudspris != null,
      vare: r.vare_navn,
      kaede: r.kaede,
      ...(pakker?.[r.ingrediens_id] ? { pakker: pakker[r.ingrediens_id] } : {}),
    };
  }
  return out;
}

// PostgREST returns at most 1,000 rows a call, so tables are read page by page.
async function all(query, size = 1000) {
  const out = [];
  for (let from = 0; ; from += size) {
    const { data, error } = await query().range(from, from + size - 1);
    if (error) throw new Error(error.message);
    out.push(...data);
    if (data.length < size) return out;
  }
}

/**
 * Aisles, units, ingredients and every recipe with its lines (tables in supabase/opskrifter.sql).
 * Returns { kategorier, enheder, ingredienser, opskrifter } with recipes in the app's shape.
 */
export async function loadRecipes() {
  const sb = await getClient();
  const { recipeFromRow } = await import('./opskrift.js');
  const [kategorier, enheder, ingredienser, opskrifter] = await Promise.all([
    all(() => sb.from('indkoebskategori').select('id, navn, sortering').order('sortering')),
    all(() => sb.from('enhed').select('kode, navn, type, faktor')),
    all(() => sb.from('ingrediens').select('id, navn, flertal, kategori_id, basisenhed, g_pr_stk, g_pr_ml, synonymer, basisvare').order('id')),
    all(() => sb.from('opskrift')
      .select('id, titel, kilde, kilde_url, portioner, tid_min, kategorier, tags, billede_url, fremgangsmaade, opskrift_ingrediens(ingrediens_id, maengde, enhed, tekst, note, valgfri, sortering)')
      .order('titel'), 500),
  ]);
  return { kategorier, enheder, ingredienser, opskrifter: opskrifter.map(recipeFromRow) };
}

const PHOTOS = 'opskrift-billeder';

/**
 * Uploads an own recipe's photo (a JPEG data URL, already made small on the phone) to the public
 * bucket opskrift-billeder (supabase/opskrift_billeder.sql) as <recipe id>.jpg and returns its URL.
 */
export async function uploadPhoto(id, dataUrl) {
  const sb = await getClient();
  const blob = await (await fetch(dataUrl)).blob();
  const path = `${id}.jpg`;
  const { error } = await sb.storage.from(PHOTOS).upload(path, blob, { upsert: true, contentType: 'image/jpeg', cacheControl: '31536000' });
  if (error) throw new Error(error.message);
  // A new photo for the same recipe gets a new URL, so phones do not show the cached old one.
  return `${sb.storage.from(PHOTOS).getPublicUrl(path).data.publicUrl}?v=${Date.now()}`;
}

/** Saves an own recipe (kilde 'egen') with its lines; new ingredients are added, known ones kept. */
export async function saveOwnRecipe(recipe, nye) {
  const sb = await getClient();
  const rows = Object.values(nye).map((i) => ({
    id: i.id, navn: i.navn, kategori_id: i.kategori_id, basisenhed: i.basisenhed, basisvare: !!i.basisvare,
  }));
  if (rows.length) {
    const { error } = await sb.from('ingrediens').upsert(rows, { onConflict: 'id', ignoreDuplicates: true });
    if (error) throw new Error(error.message);
  }
  const { error: e1 } = await sb.from('opskrift').upsert({
    id: recipe.id, titel: recipe.titel, kilde: 'egen', kilde_url: recipe.kilde_url, portioner: recipe.portioner,
    tid_min: recipe.tid_min, tags: [], billede_url: recipe.billede_url ?? null, fremgangsmaade: recipe.fremgangsmaade ?? null,
  });
  if (e1) throw new Error(e1.message);
  const { error: e2 } = await sb.from('opskrift_ingrediens').delete().eq('opskrift_id', recipe.id);
  if (e2) throw new Error(e2.message);
  const { error: e3 } = await sb.from('opskrift_ingrediens').insert(recipe.ingredienser.map((l, n) => ({
    opskrift_id: recipe.id, ingrediens_id: l.ingrediens_id, maengde: l.maengde, enhed: l.enhed,
    tekst: l.tekst, note: l.note, valgfri: l.valgfri, sortering: n,
  })));
  if (e3) throw new Error(e3.message);
}
