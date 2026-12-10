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
  return pricesById(data);
}

export function pricesById(rows) {
  const out = {};
  for (const r of rows ?? []) {
    if (r.kr_pr_basis == null) continue;
    out[r.ingrediens_id] = {
      kr: Number(r.kr_pr_basis),
      normalKr: r.normal_kr_pr_basis == null ? null : Number(r.normal_kr_pr_basis),
      tilbud: r.tilbudspris != null,
      vare: r.vare_navn,
      kaede: r.kaede,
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
      .select('id, titel, kilde, kilde_url, portioner, tid_min, kategorier, tags, opskrift_ingrediens(ingrediens_id, maengde, enhed, tekst, note, valgfri, sortering)')
      .order('titel'), 500),
  ]);
  return { kategorier, enheder, ingredienser, opskrifter: opskrifter.map(recipeFromRow) };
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
    tid_min: recipe.tid_min, tags: [],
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
