// What every view shares: the state, the interface state and small HTML helpers.
import { MUSCLES, MUSCLE, TIERS, LOCATIONS, SLOTS } from './data.js';
import * as E from './engine.js';
import * as store from './store.js';

export let S = store.load();
export const setState = s => { S = s; };

export const ui = {
  tab: 'today', back: null, sheet: null, sel: null, pickDay: null, openCue: new Set(),
  mv: 'recovery', ahead: 0, planLoc: 'gym', obStep: 0, ob: null, asked: null,
  lib: { q: '', muscle: '', loc: 'all', fav: false, limit: 40, pick: null },
};

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const num = v => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : NaN; };
export const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
export const cap = s => s[0].toUpperCase() + s.slice(1);
export const pct = v => `${Math.round(v * 100)}%`;
export const tierOf = m => S.priorities[m];
export const muscleOrder = (a, b) => TIERS[tierOf(a)].rank - TIERS[tierOf(b)].rank || MUSCLES.findIndex(x => x.id === a) - MUSCLES.findIndex(x => x.id === b);
export const names = (ms, max = 3) => {
  const n = ms.map(m => MUSCLE[m].name.toLowerCase());
  return n.length > max ? `${n.slice(0, max).join(', ')} and ${n.length - max} more` : n.length > 1 ? `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}` : n[0] || '';
};
export const fmtRest = s => (s < 60 ? `${s} s` : s % 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} min` : `${s / 60} min`);
export const fmtHours = h => (h < 1 ? 'now' : h < 48 ? `${Math.round(h)} h` : `${Math.round(h / 12) / 2} days`.replace('.5', '½'));
export const locLabel = ex => ex.locs.map(l => LOCATIONS[l]).join(' / ');
export const shortDate = d => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
// "today 18:00", "tomorrow morning", "Thursday evening"
export function when(t) {
  const d = new Date(t), now = new Date();
  const days = Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 864e5);
  const h = d.getHours(), part = h < 5 ? 'night' : h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening';
  return days <= 0 ? (part === 'night' ? 'tonight' : `this ${part}`) : days === 1 ? `tomorrow ${part}` : `${d.toLocaleDateString('en-GB', { weekday: 'long' })} ${part}`;
}
export const isStandalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
export const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const contentWidth = (inset = 64) => Math.min(innerWidth, 560) - inset;

const ICONS = {
  today: '<path d="M6 7v10M18 7v10M3 9.5v5M21 9.5v5M6 12h12"/>',
  muscles: '<circle cx="12" cy="4.6" r="2.1"/><path d="M4.5 8.6c2.5 1 5 1.4 7.5 1.4s5-.4 7.5-1.4M12 10v5.2M8.8 21l3.2-5.8 3.2 5.8"/>',
  progress: '<path d="M4 4.5V19.5H20"/><path d="M7.5 15l3.5-4.5 3 2.5 5-6.5"/>',
  plan: '<rect x="4" y="5.5" width="16" height="14.5" rx="2.5"/><path d="M4 10h16M9 3.5v4M15 3.5v4"/>',
  settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  swap: '<path d="M7 4L4 7l3 3M4 7h12M17 20l3-3-3-3M20 17H8"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  chevron: '<path d="M9 5l7 7-7 7"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  gym: '<path d="M3 21h18M5 21V10l7-5 7 5v11M9 21v-6h6v6"/>',
  home: '<path d="M3.5 11L12 4l8.5 7M6 9.5V20h12V9.5"/>',
  anywhere: '<path d="M12 21s-6.5-5.7-6.5-11.2a6.5 6.5 0 0 1 13 0C18.5 15.3 12 21 12 21z"/><circle cx="12" cy="9.8" r="2.3"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  share: '<path d="M12 15V3.5M7.5 8L12 3.5 16.5 8M5 12v8h14v-8"/>',
  warn: '<path d="M12 3.5L21.5 20h-19z"/><path d="M12 10v4.5M12 17.2v.3"/>',
  timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4.5l3 2M9.5 2.5h5"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.2 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  book: '<path d="M5 4.5h10.5A2.5 2.5 0 0 1 18 7v13H7.5A2.5 2.5 0 0 1 5 17.5z"/><path d="M5 17.5A2.5 2.5 0 0 1 7.5 15H18"/>',
  target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3.5"/>',
  trash: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"/>',
};
export const icon = (name, size = 22) => `<svg class="ic ic-${name}" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;

// ---------- form pieces ----------

export const getPath = (root, path) => path.split('.').reduce((o, k) => o?.[k], root);
export function setPath(root, path, value) {
  const keys = path.split('.');
  const last = keys.pop();
  keys.reduce((o, k) => o[k], root)[last] = value;
}
export const rootFor = path => (path.startsWith('ob.') ? [ui.ob, path.slice(3)] : path.startsWith('ui.') ? [ui, path.slice(3)] : [S, path]);

export function seg(path, options, { numeric = false, small = false, label = '' } = {}) {
  const [root, p] = rootFor(path);
  const cur = getPath(root, p);
  return `<div class="seg${small ? ' small' : ''}" role="radiogroup"${label ? ` aria-label="${esc(label)}"` : ''}>${options.map(([v, l]) =>
    `<button role="radio" aria-checked="${String(cur) === String(v)}" class="${String(cur) === String(v) ? 'on' : ''}" data-act="set" data-path="${path}" data-v="${v}"${numeric ? ' data-num="1"' : ''}>${l}</button>`).join('')}</div>`;
}

export function toggle(path, label, sub = '') {
  const [root, p] = rootFor(path);
  const on = !!getPath(root, p);
  return `<button class="toggle-row" data-act="flip" data-path="${path}" role="switch" aria-checked="${on}">
    <span><span class="tr-label">${label}</span>${sub ? `<span class="tr-sub">${sub}</span>` : ''}</span>
    <span class="switch${on ? ' on' : ''}"><span></span></span></button>`;
}

export const KB_WEIGHTS = [4, 6, 8, 10, 12, 14, 16, 18, 20, 24, 28, 32];
export const DB_WEIGHTS = [1, 2, 2.5, 3, 4, 5, 6, 7.5, 8, 10, 12, 12.5, 15, 17.5, 20, 22.5, 25];
export function weightPicker(path, defaults) {
  const [root, p] = rootFor(path);
  const list = getPath(root, p);
  const all = [...new Set([...defaults, ...list])].sort((a, b) => a - b);
  return `<div class="wchips">${all.map(w => `<button class="wchip${list.includes(w) ? ' on' : ''}" data-act="toggle-weight" data-path="${path}" data-v="${w}" aria-pressed="${list.includes(w)}">${E.fmtKg(w)}</button>`).join('')}
    <span class="wadd"><input class="input tiny" inputmode="decimal" placeholder="Other" aria-label="Add another weight in kg" data-add-for="${path}"><button class="btn small ghost" data-act="add-weight" data-path="${path}">Add</button></span></div>`;
}

// ---------- shared bits ----------

export const closeBtn = `<button class="icon-btn" data-act="close-sheet" aria-label="Close">${icon('close')}</button>`;
export const sheetHead = (title, eyebrow = '') => `<div class="sheet-head"><div>${eyebrow ? `<p class="eyebrow">${eyebrow}</p>` : ''}<h2>${title}</h2></div>${closeBtn}</div>`;

export const muscleChips = entries => `<div class="chips">${entries.map(([m, n]) =>
  `<span class="chip${tierOf(m) === 'priority' ? ' pri' : ''}">${esc(MUSCLE[m].name)} <b>${E.fmtSets(n)}</b></span>`).join('')}</div>`;

export function meter(done, target, planned) {
  const max = Math.max(target, done, planned || 0, 1) * 1.08;
  const w = v => `${Math.min(100, (v / max) * 100).toFixed(1)}%`;
  return `<div class="meter" aria-hidden="true">
    ${planned ? `<div class="meter-plan" style="width:${w(planned)}"></div>` : ''}
    <div class="meter-fill" style="width:${w(done)}"></div>
    ${target ? `<div class="meter-target" style="left:${w(target)}"></div>` : ''}
  </div>`;
}

export function phasePill() {
  const m = S.meso;
  return `<span class="pill">${E.isDeload(m) ? 'Easy week' : E.isCalibrating(m) ? `Calibration · ${m.week} of ${E.CALIBRATION_WEEKS}` : `Block ${m.number} · Week ${m.week}`}</span>`;
}

export function effortLine() {
  if (E.isDeload(S.meso)) return 'Easy week: half the sets, stop about 4 reps short.';
  if (E.isCalibrating(S.meso)) return S.meso.week === 2 ? 'Calibration: sets differ a little from last week, so the app sees how you handle more and less. Stop every set 2 reps short.' : 'Calibration: moderate sets, stop every set 2 reps short.';
  return `Stop big lifts ${plural(E.weekRir(S.meso, true), 'rep')} short of failure, single-muscle exercises ${plural(E.weekRir(S.meso, false), 'rep')} short.`;
}

export const mainMuscles = ex => Object.entries(E.exerciseMap(ex)).filter(([, w]) => w >= 1).map(([m]) => m);
export const exLine = ex => `${mainMuscles(ex).map(m => MUSCLE[m].name).join(' + ') || SLOTS[ex.slot].name} · ${EQUIP[ex.equip] || ex.equip}${ex.locs.includes('gym') ? '' : ` · ${LOCATIONS[ex.origin] || LOCATIONS[ex.locs[0]]}`}`;
export const EQUIP = {
  barbell: 'Barbell', dumbbell: 'Dumbbell', cable: 'Cable', machine: 'Machine', smith: 'Smith machine', bodyweight: 'Bodyweight',
  kettlebell: 'Kettlebell', band: 'Band', bag: 'Backpack', free: 'Dumbbell or kettlebell', landmine: 'Landmine', plate: 'Weight plate', trapbar: 'Trap bar',
};
export function logoSVG() {
  return `<svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true"><defs><linearGradient id="lg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5598e7"/><stop offset="1" stop-color="#1c5cab"/></linearGradient></defs>
    <rect width="64" height="64" rx="16" fill="#1a1a19"/><circle cx="32" cy="15.5" r="5" fill="url(#lg)"/>
    <path d="M12 24.5C19 22.8 25.5 22 32 22s13 .8 20 2.5L42 50a3 3 0 0 1-2.8 2H24.8a3 3 0 0 1-2.8-2Z" fill="url(#lg)"/></svg>`;
}
