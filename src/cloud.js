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
