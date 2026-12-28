// Persistence: everything lives in localStorage on the device, with JSON export/import as backup.
import { BASELINE_PRIORITIES, SPLITS, MUSCLE } from './data.js';
import { EXERCISE, setCustom } from './library.js';

const KEY = 'physique.v1';
const VERSION = 2;

export function defaultState() {
  return {
    version: VERSION,
    onboarded: false,
    profile: { experience: 'intermediate', sessionMinutes: 90, bodyweight: null },
    settings: {
      daysPerWeek: 4,
      weekdays: null,                        // training weekdays, 0 = Monday; null = evenly spaced default
      split: 'auto',                         // auto = made for you, or the id of a ready-made split or your own
      freq: {},                              // muscle → sessions a week you asked for; the rest is up to the planner
      location: 'ask',                       // ask | gym | home | anywhere
      home: { bar: true, chair: true, bench: false, bands: false, rings: false, wheel: false, dipbars: false, barbell: false, db: [], kb: [] },
      anywhere: { chair: true, bands: false, backpack: false, backpackMax: 10 },   // a door and a towel are assumed
      gymSteps: { barbell: 2.5, dumbbell: 2, cable: 2.5, machine: 2.5, smith: 2.5, bodyweight: 2.5 },
      sound: true,
      askReady: true,                        // ask how recovered you feel before a workout
    },
    priorities: { ...BASELINE_PRIORITIES },
    meso: { number: 1, week: 1, phase: 'build', startedAt: Date.now() },
    planWeek: { index: 0, done: [] },
    plan: null,                              // the current week: days with movements, sets and exercises
    offsets: {},                             // weekly sets your log has added or removed per muscle
    adaptLog: [],                            // what the weekly review changed, and why
    recovery: [],                            // { t, m, v }: how recovered a muscle felt, 0–1
    calibratedAt: null,
    splits: [],                              // your own splits: { id, name, days: [{ name, muscles }] }
    notes: {},                               // exercise id → your note, e.g. the seat height
    exPrefs: {},                             // `${location}:${movement}` → exercises you picked, latest first
    favs: [], hidden: [], custom: [],
    sessions: [],
    deleted: [],                             // ids of workouts you deleted, so sync doesn't bring them back
    active: null,
    measurements: [],
    fatigue: 0,
    seen: {},                                // one-time notices already shown
    lastBackup: null,
    createdAt: Date.now(),
  };
}

// Version 1 kept volume changes on the mesocycle, ran a fixed 5+1 week cycle and stored exercise choices
// per plan position. Carry all of it over.
function upgrade(s) {
  if ((s.version || 1) >= 2) return s;
  const out = { ...s, version: 2 };
  if (s.meso) {
    const { offsets, ...meso } = s.meso;
    out.offsets = { ...offsets };
    out.meso = { ...meso, phase: meso.week > 5 ? 'easy' : 'build' };
  }
  const prefs = {};
  for (const [key, id] of Object.entries(s.exPrefs || {})) {
    const p = key.split(':');
    if (p.length !== 5 || typeof id !== 'string' || !EXERCISE[id]) continue;
    const k = `${p[0]}:${EXERCISE[id].slot}`;
    if (!(prefs[k] ??= []).includes(id)) prefs[k].push(id);
  }
  out.exPrefs = prefs;
  if (s.active) out.active = { ...s.active, phase: s.active.deload ? 'easy' : 'build', ready: {} };
  return out;
}

// Fill in keys added in newer versions so older saves and backups keep working.
export function migrate(input) {
  const d = defaultState(), s = upgrade(input || {});
  const out = {
    ...d, ...s,
    profile: { ...d.profile, ...s.profile },
    settings: {
      ...d.settings, ...s.settings,
      home: { ...d.settings.home, ...s.settings?.home },
      anywhere: { ...d.settings.anywhere, ...s.settings?.anywhere },
      gymSteps: { ...d.settings.gymSteps, ...s.settings?.gymSteps },
      freq: { ...s.settings?.freq },
    },
    priorities: { ...d.priorities, ...s.priorities },
    meso: { ...d.meso, ...s.meso },
    planWeek: { ...d.planWeek, ...s.planWeek },
    offsets: { ...s.offsets },
    exPrefs: { ...s.exPrefs },
    notes: { ...s.notes },
    seen: { ...s.seen },
  };
  for (const k of ['recovery', 'adaptLog', 'favs', 'hidden', 'custom', 'sessions', 'measurements', 'deleted', 'splits']) if (!Array.isArray(out[k])) out[k] = [];
  out.recovery = out.recovery.filter(r => r && r.t > 0 && r.m && r.v >= 0 && r.v <= 1);
  out.splits = out.splits.filter(x => x?.id && Array.isArray(x.days) && SPLITS[x.days.length])
    .map(x => ({ id: x.id, name: String(x.name || 'My split'), days: x.days.map((d, i) => ({ name: String(d?.name || `Day ${i + 1}`), muscles: (d?.muscles || []).filter(m => MUSCLE[m]) })) }));
  if (!SPLITS[out.settings.daysPerWeek]) out.settings.daysPerWeek = d.settings.daysPerWeek;
  return out;
}

export function load() {
  let state = null;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      // Keep one untouched copy of the old save before the first upgrade.
      if ((parsed.version || 1) < VERSION && !localStorage.getItem(`${KEY}.before-v2`)) {
        try { localStorage.setItem(`${KEY}.before-v2`, raw); } catch { /* no room for a safety copy */ }
      }
      setCustom(parsed.custom || []);
      state = migrate(parsed);
    }
  } catch (e) {
    console.warn('Could not read saved data', e);
  }
  state ??= defaultState();
  setCustom(state.custom);
  return state;
}

export function save(state) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    return true;
  } catch (e) {
    console.error('Could not save', e);
    return false;
  }
}

export const exportJSON = state => JSON.stringify({ app: 'physique', exportedAt: new Date().toISOString(), state });

export function importJSON(text) {
  const data = JSON.parse(text);
  const s = data.state || data;
  if (!s || !Array.isArray(s.sessions) || !s.priorities) throw new Error('This file is not a Physique backup.');
  setCustom(s.custom || []);
  return migrate(s);
}

// Ask the browser not to evict our storage (no-op where unsupported).
export function requestPersistence() {
  try { navigator.storage?.persist?.(); } catch { /* unsupported */ }
}
