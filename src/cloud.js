// Supabase: sign-in and the REMA 1000 prices (view ingrediens_pris).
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
