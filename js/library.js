// The exercise library: every built-in exercise plus the ones you add yourself.
import chest from './exercises/chest.js';
import back from './exercises/back.js';
import shoulders from './exercises/shoulders.js';
import arms from './exercises/arms.js';
import legsFront from './exercises/legs_front.js';
import legsBack from './exercises/legs_back.js';
import core from './exercises/core.js';

export const BUILT_IN = [...chest, ...back, ...shoulders, ...arms, ...legsFront, ...legsBack, ...core];
// Where an exercise was written for: home and no-equipment versions carry an h_ or a_ prefix.
for (const e of BUILT_IN) e.origin = e.id.startsWith('h_') ? 'home' : e.id.startsWith('a_') ? 'anywhere' : 'gym';

export const EXERCISES = [...BUILT_IN];
export const EXERCISE = Object.fromEntries(EXERCISES.map(e => [e.id, e]));

// Register the exercises you created. Old ones stay resolvable so logged history keeps its names.
export function setCustom(list = []) {
  EXERCISES.length = BUILT_IN.length;
  for (const e of list) {
    const ex = { q: 3, len: 'mid', cue: '', ...e, origin: 'custom', custom: true };
    EXERCISE[ex.id] = ex;
    if (!ex.deleted) EXERCISES.push(ex);
  }
}

const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const haystack = new Map();
const text = e => {
  if (!haystack.has(e)) {
    const t = norm([e.name, ...(e.aka || []), e.equip].join(' '));
    haystack.set(e, `${t} ${t.replaceAll(' ', '')}`);   // so "skullcrusher" finds "skull crusher"
  }
  return haystack.get(e);
};
// Every word of the query must appear. Best match first: the exact name, names starting with the query, names
// containing it as typed, every word in the name, then matches through other names; shorter names first.
export function search(query, list = EXERCISES) {
  const q = norm(query), words = q.split(' ').filter(Boolean);
  if (!words.length) return list;
  const score = e => {
    const n = norm(e.name), aka = (e.aka || []).map(norm);
    const s = n === q ? 6 : aka.includes(q) ? 5 : `${n} `.startsWith(`${q} `) ? 4 : ` ${n}`.includes(` ${q}`) ? 3 : words.every(w => n.includes(w)) ? 2 : 1;
    return s * 100 - n.split(' ').length * 4 + e.q * 6 - (e.lib ? 90 : 0);   // lib = rare variants
  };
  return list.filter(e => words.every(w => text(e).includes(w))).map(e => [score(e), e]).sort((a, b) => b[0] - a[0]).map(x => x[1]);
}
