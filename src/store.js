// App state in localStorage: settings and one plan per week (keyed by its Monday).
// Moves to the Supabase tables madplan, madplan_udeladt and indkoebsliste_ekstra later.

const KEY = 'madplanen-v1';

export const DEFAULTS = { budget: 400, standardPersoner: 2, maksTid: 45, uger: {} };

export function load(storage = globalThis.localStorage) {
  try {
    return { ...DEFAULTS, ...JSON.parse(storage.getItem(KEY) || '{}') };
  } catch {
    return { ...DEFAULTS };
  }
}

export function save(state, storage = globalThis.localStorage) {
  storage.setItem(KEY, JSON.stringify(state));
}

export function emptyDay(personer) {
  return { opskrift: null, personer, indkoeb: true, udeladt: {} };
}

/** The week's plan, created empty the first time. */
export function weekOf(state, monday) {
  if (!state.uger[monday]) {
    state.uger[monday] = {
      dage: Array.from({ length: 7 }, () => emptyDay(state.standardPersoner)),
      afkrydset: {},
      ekstra: [],
    };
  }
  return state.uger[monday];
}
