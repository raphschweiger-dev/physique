// Physique: renders the current view from state and handles every tap through data-act.
import { PRESETS, SLOTS, LOCATIONS, MUSCLE_SLOTS, REST } from './data.js';
import { EXERCISE, setCustom } from './library.js';
import * as E from './engine.js';
import * as R from './recovery.js';
import { weekdaysOf } from './planner.js';
import * as store from './store.js';
import * as sync from './sync.js';
import { bindLineCharts } from './charts.js';
import { S, setState, ui, esc, num, icon, plural, setPath, getPath, rootFor, sheetHead } from './ctx.js';
import { viewToday, startSheet, switchLocSheet, pickDaySheet, finishSheet, summarySheet, rateAllSheet, ratedSince, setExName } from './views/today.js';
import { viewWorkout, swapSheet, elapsed } from './views/workout.js';
import { viewMuscles, muscleSheet, calibrationSheet } from './views/muscles.js';
import { viewPlan, planSlotSheet, splitSheet, prioritiesSheet, NEXT_TIER } from './views/plan.js';
import { viewLibrary, libraryList, exerciseSheet, customSheet } from './views/library.js';
import { viewProgress, measureSheet, sessionSheet } from './views/progress.js';
import { viewSettings, updateSyncStatus, syncOnSheet, syncManageSheet, syncRotateSheet, syncJoinSheet, syncCodeSheet, eraseSheet } from './views/settings.js';
import { viewScience } from './views/science.js';
import { viewOnboarding, OB_STEPS } from './views/onboarding.js';

let timer = null;
let toastTimer = null;
const $app = document.getElementById('app');
const $tabs = document.getElementById('tabbar');
const $sheet = document.getElementById('sheet-root');
const $timer = document.getElementById('timer');
const $toast = document.getElementById('toast');
setExName(id => EXERCISE[id]?.name || id);

// ---------- state helpers ----------

const save = () => {
  if (!store.save(S)) toast('Storage full or blocked. Export a backup in Settings.');
  sync.schedule(() => S, updateSyncStatus);
};
const commit = () => { save(); render(); };

function toast(msg) {
  $toast.textContent = msg;
  $toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $toast.classList.remove('show'), 2600);
}

const open = (type, data = {}) => { ui.sheet = { type, ...data }; renderSheet(); renderTimer(); };
// Opens on top of the current sheet; closing it goes back.
const openOver = (type, data = {}) => open(type, { ...data, prev: ui.sheet });
const confirmThen = (title, text, yes, fn, danger = false) => open('confirm', { title, text, yes, fn, danger });

// A new plan from the current priorities, time and recovery. fresh = also reconsider the split.
function rebuild(fresh = false) {
  if (fresh) S.plan = null;
  E.rebuildPlan(S);
  // The running workout keeps its exercises, but its places in the old plan no longer exist.
  if (S.active) for (const e of S.active.exercises) e.si = null;
  ui.pickDay = null;
  ui.dirty = false;
}
const settle = () => { if (ui.dirty) { rebuild(); save(); toast('Plan updated'); } };
// Kit changed: choose the exercises away from the gym again. Your own picks still win.
function repick() {
  if (!S.plan) return;
  for (const d of S.plan.days) for (const s of d.slots) if (s.ex) { delete s.ex.home; delete s.ex.anywhere; }
  E.assignExercises(S, S.plan);
}
// Follow-up work after a setting changed.
function changed(path) {
  if (path.startsWith('ob.')) return;
  if (path.startsWith('priorities')) ui.dirty = true;
  else if (['profile.sessionMinutes', 'profile.experience'].includes(path)) rebuild();
  else if (/^settings\.(home|anywhere)/.test(path)) repick();
  save();
}

let lastSyncPull = 0;
// Pull other devices' changes and push ours; re-render only if something arrived.
async function runSync() {
  if (!sync.isOn()) return;
  lastSyncPull = Date.now();
  if (await sync.syncNow(S)) { store.save(S); render(); } else updateSyncStatus();
}

// ---------- rendering ----------

const TABS = [['today', 'Today'], ['muscles', 'Muscles'], ['plan', 'Plan'], ['progress', 'Progress'], ['settings', 'Settings']];
const VIEWS = { today: () => (S.active ? viewWorkout() : viewToday()), muscles: viewMuscles, plan: viewPlan, progress: viewProgress, settings: viewSettings, library: viewLibrary, science: viewScience };

function whatsNewSheet() {
  return `${sheetHead('Physique learned a lot', 'New version')}
    <ul class="points big">
      <li><b>Recovery.</b> Tap how recovered a muscle feels. The app learns how fast each one recovers and plans around it.</li>
      <li><b>A new planner.</b> It spreads sets so muscles are ready again, and shows a check of the whole plan.</li>
      <li><b>Every exercise.</b> Almost 1,000 to search, swap in or mark as not at your gym.</li>
      <li><b>Smarter rest.</b> The timer adapts when your reps drop too fast.</li>
    </ul>
    <p class="hint">Your workouts, exercises and priorities are all still here. Your next step: two weeks of calibration, with a one-minute check-in every day.</p>
    <button class="btn primary big" data-act="calibrate-go">Start calibration</button>
    <button class="btn text" data-act="close-sheet">Not now</button>`;
}

function confirmSheet() {
  const c = ui.sheet;
  return `<div class="sheet-head"><h2>${esc(c.title)}</h2></div><p class="lead">${esc(c.text)}</p>
    <button class="btn ${c.danger ? 'danger-fill' : 'primary'} big" data-act="confirm-yes">${esc(c.yes)}</button>
    <button class="btn text" data-act="close-sheet">Cancel</button>`;
}

const SHEETS = {
  start: startSheet, switchLoc: switchLocSheet, pickDay: pickDaySheet, swap: swapSheet, finish: finishSheet, summary: summarySheet, rateAll: rateAllSheet,
  confirm: confirmSheet, muscle: muscleSheet, exercise: exerciseSheet, measure: measureSheet, session: sessionSheet, priorities: prioritiesSheet,
  planSlot: planSlotSheet, splits: splitSheet, calibration: calibrationSheet, custom: customSheet, whatsNew: whatsNewSheet,
  syncJoin: syncJoinSheet, syncCode: syncCodeSheet, syncOn: syncOnSheet, syncManage: syncManageSheet, syncRotate: syncRotateSheet, erase: eraseSheet,
};

function renderSheet() {
  if (!ui.sheet) { $sheet.innerHTML = ''; document.body.classList.remove('sheet-open'); return; }
  const cur = $sheet.querySelector('.sheet'), key = `${ui.sheet.type}:${ui.sheet.ex || ui.sheet.m || ''}`;
  const same = cur?.dataset.key === key, keep = same ? cur.scrollTop : 0;
  $sheet.innerHTML = `<div class="sheet-backdrop" data-act="${['finish', 'start'].includes(ui.sheet.type) ? '' : 'close-all'}"></div>
    <div class="sheet${cur ? ' still' : ''}" role="dialog" aria-modal="true" data-key="${key}"><div class="grabber"></div>${SHEETS[ui.sheet.type]()}</div>`;
  document.body.classList.add('sheet-open');
  $sheet.querySelector('.sheet').scrollTop = keep;
  bindLineCharts($sheet);
}

function render() {
  if (!S.onboarded) {
    $app.innerHTML = viewOnboarding();
    $tabs.hidden = true;
    renderSheet();
    return;
  }
  E.ensurePlan(S);
  ui.syncOn = sync.isOn();
  $tabs.hidden = false;
  const tab = ui.tab in VIEWS ? ui.tab : 'today', lit = TABS.some(([k]) => k === tab) ? tab : ui.back;
  $tabs.innerHTML = TABS.map(([k, l]) => `<button class="${lit === k ? 'on' : ''}" data-act="go" data-tab="${k}" aria-current="${lit === k ? 'page' : 'false'}">${icon(k, 24)}<span>${l}</span></button>`).join('');
  $app.innerHTML = VIEWS[tab]();
  bindLineCharts($app);
  renderSheet();
  renderTimer();
}

function openPage(tab) {
  ui.back = ui.tab in VIEWS && !['library', 'science'].includes(ui.tab) ? ui.tab : ui.back;
  ui.tab = tab;
  ui.sheet = null;
  render();
  scrollTo(0, 0);
}
function backPage() {
  ui.tab = ui.back || 'today';
  ui.lib.pick = null;
  render();
}

// ---------- rest timer ----------

let audioCtx = null;
function unlockAudio() {
  if (audioCtx) { if (audioCtx.state === 'suspended') audioCtx.resume(); return; }
  try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch { audioCtx = null; }
}
function beep() {
  if (!S.settings.sound || !audioCtx) return;
  const t = audioCtx.currentTime;
  [0, 0.22].forEach(d => {
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.0001, t + d);
    g.gain.exponentialRampToValueAtTime(0.3, t + d + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.18);
    o.connect(g).connect(audioCtx.destination);
    o.start(t + d); o.stop(t + d + 0.2);
  });
  navigator.vibrate?.([120, 80, 120]);
}

function startTimer(sec) { timer = { end: Date.now() + sec * 1000, total: sec, beeped: false }; renderTimer(); }

// Built once and then only updated, so the buttons stay tappable while the clock ticks.
function renderTimer() {
  const show = timer && S.active && ui.tab === 'today' && !ui.sheet;
  $timer.hidden = !show;
  if (!show) return;
  if (!$timer.firstElementChild) {
    $timer.innerHTML = `<div class="tm-bar"></div><span class="tm-label"></span><span class="tm-time"></span>
      <button data-act="timer-add" data-v="-15" aria-label="15 seconds less">−15</button><button data-act="timer-add" data-v="15" aria-label="15 seconds more">+15</button>
      <button data-act="timer-stop" aria-label="Stop timer">${icon('close', 18)}</button>`;
  }
  const left = Math.ceil((timer.end - Date.now()) / 1000), over = left <= 0, t = Math.abs(left);
  $timer.classList.toggle('over', over);
  $timer.querySelector('.tm-bar').style.width = `${over ? 100 : Math.max(0, (1 - left / timer.total) * 100)}%`;
  $timer.querySelector('.tm-label').textContent = over ? 'Rest done' : 'Rest';
  $timer.querySelector('.tm-time').textContent = `${over ? '+' : ''}${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}

setInterval(() => {
  if (S.active) { const el = document.getElementById('elapsed'); if (el) el.textContent = elapsed(S.active); }
  if (!timer) return;
  if (Date.now() >= timer.end && !timer.beeped) { timer.beeped = true; beep(); }
  if (Date.now() - timer.end > 120000) timer = null;
  renderTimer();
}, 500);

// Keep the screen awake during a workout where supported.
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && !wakeLock && 'wakeLock' in navigator) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch { wakeLock = null; }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (S.active) keepAwake(true);
  else if (S.onboarded && !ui.sheet && ['today', 'muscles'].includes(ui.tab)) render();   // hours have passed: readiness changed
  if (Date.now() - lastSyncPull > 15000) runSync();
});
window.addEventListener('online', () => runSync());
// Another window of the app erased the data: reload so this one can't write it back.
window.addEventListener('storage', e => {
  if ((e.key === 'physique.v1' || e.key === null) && e.newValue === null) location.reload();
});

// ---------- workout ----------

function openStart(day) {
  const last = S.sessions[S.sessions.length - 1]?.loc;
  const loc = S.settings.location === 'ask' ? last || 'gym' : S.settings.location;
  const ready = {};
  for (const m of new Set(S.plan.days[day].slots.map(s => s.muscle))) { const v = ratedSince(m, 10); if (v != null) ready[m] = v; }
  open('start', { day, loc, minutes: null, ready });
}

function startWorkout() {
  const { day, loc, minutes, ready } = ui.sheet;
  S.active = E.createSession(S, day, loc, { ready, minutes });
  Object.assign(ui, { pickDay: null, openCue: new Set(), sheet: null, tab: 'today' });
  timer = null;
  keepAwake(true);
  commit();
  scrollTo(0, 0);
}

function finishWorkout() {
  const a = S.active;
  const session = {
    id: a.id, date: new Date().toISOString(), startedAt: a.startedAt, durationMin: Math.max(1, Math.round((Date.now() - a.startedAt) / 60000)),
    dayIndex: a.dayIndex, dayName: a.dayName, loc: a.loc, meso: a.meso, week: a.week, phase: a.phase, deload: a.deload, planWeek: a.planWeek,
    targets: E.weeklyTargets(S), ready: a.ready, painEx: [...ui.sheet.pain],
    exercises: a.exercises.map(e => ({
      exId: e.exId, slot: e.slot, muscle: e.muscle, level: e.level || 0, rir: e.rir,
      sets: e.sets.filter(s => s.done && num(s.reps) > 0).map(s => ({ w: num(s.w) || 0, reps: num(s.reps), rir: +s.rir, ...(s.t ? { t: s.t } : {}) })),
    })).filter(e => e.sets.length),
  };
  const prs = E.sessionPRs(S, session), trend = E.sessionTrend(S, session);
  S.sessions.push(session);
  S.fatigue = !session.deload && trend.dip ? (S.fatigue || 0) + 1 : 0;
  const week = a.dayIndex < E.daysPerWeek(S) ? E.completeDay(S, a.dayIndex) : null;
  S.active = null;
  timer = null;
  keepAwake(false);
  ui.tab = 'today';
  ui.sheet = { type: 'summary', session, prs, week };
  commit();
  scrollTo(0, 0);
}

// Rebuild the exercises you haven't started for the new location; started and added ones stay.
function switchLocation(loc) {
  const a = S.active, started = a.exercises.filter(e => e.sets.some(s => s.done) || e.added);
  const ready = Object.fromEntries((a.rated || []).map(m => [m, a.ready[m]]));
  const fresh = E.createSession(S, a.dayIndex, loc, { ready, minutes: a.minutes }).exercises;
  const taken = new Set(started.map(e => e.si).filter(x => x != null));
  a.exercises = [...started, ...fresh.filter(f => !taken.has(f.si))];
  ui.openCue = new Set();
  a.loc = loc;
  ui.sheet = null;
  commit();
  toast(`Switched to ${LOCATIONS[loc]} exercises`);
}

// Put another exercise in the place of card i, now and in the plan.
function replaceExercise(i, id) {
  const a = S.active, e = a.exercises[i], ex = EXERCISE[id];
  const muscle = E.exerciseMap(ex)[e.muscle] === 1 ? e.muscle : SLOTS[ex.slot].muscle;
  if (e.si != null) E.setExercise(S, a.dayIndex, e.si, a.loc, id); else E.prefer(S, a.loc, id);
  a.exercises[i] = { ...E.sessionExercise(S, ex, { slot: ex.slot, muscle, k: e.k, si: e.si, sets: e.sets.length }, a.deload, a.loc), ...(e.added ? { added: true } : {}) };
}

// Apply a pick from the library to whatever asked for it.
function usePick(id) {
  const p = ui.lib.pick, ex = EXERCISE[id];
  if (p.mode === 'swap') replaceExercise(p.i, id);
  else if (p.mode === 'add') {
    const a = S.active;
    a.exercises.push({ ...E.sessionExercise(S, ex, { slot: ex.slot, muscle: SLOTS[ex.slot].muscle, k: 0, si: null, sets: a.deload ? 2 : 3 }, a.deload, a.loc), added: true });
  } else if (p.mode === 'plan') E.addToPlan(S, p.d, ui.planLoc, id);
  else E.setExercise(S, p.d, p.s, ui.planLoc, id);
  save();
  backPage();
  toast(`${ex.name} ${p.mode === 'add' || p.mode === 'plan' ? 'added' : 'is in'}`);
}

// Wipe this device and start fresh. Reloading resets every in-memory module state.
function eraseLocal() {
  sync.disable();
  localStorage.removeItem('physique.v1');
  localStorage.removeItem('physique.v1.before-v2');
  location.reload();
}

const slotOf = () => S.plan.days[ui.sheet.d].slots[ui.sheet.s];
const edited = () => { S.plan.edited = true; commit(); };
const toggleIn = (list, x) => (list.includes(x) ? list.filter(y => y !== x) : [...list, x]);

// ---------- actions ----------

const A = {
  go(el) { settle(); Object.assign(ui, { tab: el.dataset.tab, sheet: null, wd: null }); ui.lib.pick = null; render(); scrollTo(0, 0); },
  'page-back'() { backPage(); },
  set(el) {
    const path = el.dataset.path, v = el.dataset.num ? +el.dataset.v : el.dataset.v;
    const [root, p] = rootFor(path);
    setPath(root, p, v);
    if (!path.startsWith('ui.')) changed(path);
    render();
  },
  flip(el) {
    const [root, p] = rootFor(el.dataset.path);
    setPath(root, p, !getPath(root, p));
    changed(el.dataset.path);
    render();
  },
  'toggle-weight'(el) {
    const [root, p] = rootFor(el.dataset.path);
    setPath(root, p, toggleIn(getPath(root, p), +el.dataset.v).sort((a, b) => a - b));
    changed(el.dataset.path);
    render();
  },
  'add-weight'(el) {
    const w = num(document.querySelector(`[data-add-for="${el.dataset.path}"]`)?.value);
    if (!(w > 0 && w < 500)) { toast('Enter a weight in kg'); return; }
    const [root, p] = rootFor(el.dataset.path), list = getPath(root, p);
    if (!list.includes(w)) setPath(root, p, [...list, w].sort((a, b) => a - b));
    changed(el.dataset.path);
    render();
  },

  // onboarding
  'ob-next'() { ui.obStep = Math.min(OB_STEPS - 1, ui.obStep + 1); render(); scrollTo(0, 0); },
  'ob-back'() { ui.obStep = Math.max(0, ui.obStep - 1); render(); scrollTo(0, 0); },
  'ob-finish'() {
    const o = ui.ob;
    S.settings.daysPerWeek = o.daysPerWeek;
    S.profile.experience = o.experience;
    S.profile.sessionMinutes = o.sessionMinutes;
    S.profile.bodyweight = num(o.bodyweight) > 0 ? num(o.bodyweight) : null;
    S.settings.home = { ...o.home };
    S.settings.anywhere = { ...o.anywhere };
    S.priorities = { ...o.priorities };
    S.onboarded = true;
    S.seen.v2 = true;
    S.meso = { number: 1, week: 1, phase: 'build', startedAt: Date.now() };
    S.planWeek = { index: 0, done: [] };
    if (o.calibrate) E.startCalibration(S); else rebuild(true);
    store.requestPersistence();
    ui.tab = 'today';
    commit();
    scrollTo(0, 0);
  },

  // recovery
  rate(el) { R.rate(S, el.dataset.m, +el.dataset.v); commit(); },
  'rate-all'() { open('rateAll'); },
  'dismiss-adapt'() { S.seen.adapt = Date.now(); commit(); },
  'dismiss-easy'() { S.seen.easy = `${S.meso.number}:${S.meso.week}`; S.fatigue = 0; commit(); },
  calibrate() {
    if (S.active) { toast('Finish or discard the current workout first'); return; }
    confirmThen('Start two calibration weeks?', 'Moderate, steady sets and a one-minute recovery check-in every day, also on rest days. After two weeks the plan is rebuilt around your recovery. Your log stays.', 'Start calibration', () => A['calibrate-go']());
  },
  'calibrate-go'() {
    if (S.active) { toast('Finish or discard the current workout first'); return; }
    S.seen.v2 = true;
    S.plan = null;
    E.startCalibration(S);
    Object.assign(ui, { sheet: null, tab: 'today', pickDay: null, asked: null });
    commit();
    scrollTo(0, 0);
    toast('Calibration started');
  },
  'show-calibration'() { open('calibration'); },
  'see-plan'() { A.go({ dataset: { tab: 'plan' } }); },

  // starting and running a workout
  start(el) { unlockAudio(); openStart(+el.dataset.day); },
  'start-set'(el) { const { k, v } = el.dataset; ui.sheet[k] = k === 'minutes' ? +v || null : v; renderSheet(); },
  'start-rate'(el) { const { m, v } = el.dataset; ui.sheet.ready[m] = +v; R.rate(S, m, +v); save(); renderSheet(); },
  'start-go'() { unlockAudio(); startWorkout(); },
  'pick-day'() { open('pickDay'); },
  'choose-day'(el) { ui.pickDay = +el.dataset.day; ui.sheet = null; render(); },
  tick(el) {
    unlockAudio();
    const e = S.active.exercises[+el.dataset.i], s = e.sets[+el.dataset.j], ex = EXERCISE[e.exId];
    if (!s.done) {
      const free = ['bodyweight', 'band'].includes(ex.equip) || ex.noLoad;
      if (!(num(s.reps) > 0)) { toast('Enter your reps first'); return; }
      if (!free && !(num(s.w) >= 0 && String(s.w).trim() !== '')) { toast('Enter the weight first'); return; }
      Object.assign(s, { w: free && String(s.w).trim() === '' ? 0 : num(s.w), reps: num(s.reps), done: true, t: Date.now() });
      const more = S.active.exercises.some(x => x.sets.some(y => !y.done));
      if (more) startTimer(E.restFor(S, ex).sec + (+s.rir === 0 ? REST.afterFailure : 0)); else timer = null;
    } else { s.done = false; delete s.t; }
    commit();
  },
  rir(el) {
    const s = S.active.exercises[+el.dataset.i].sets[+el.dataset.j];
    s.rir = +el.dataset.v;
    save();
    el.parentElement.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === el));
  },
  'add-set'(el) {
    const e = S.active.exercises[+el.dataset.i], last = e.sets[e.sets.length - 1] || { w: '', reps: '' };
    e.sets.push({ w: last.w, reps: last.reps, rir: e.rir, done: false });
    commit();
  },
  'del-set'(el) {
    const e = S.active.exercises[+el.dataset.i];
    if (e.sets.length <= 1) return;
    const k = e.sets.map(s => s.done).lastIndexOf(false);
    e.sets.splice(k >= 0 ? k : e.sets.length - 1, 1);
    commit();
  },
  cue(el) { const i = +el.dataset.i; ui.openCue.has(i) ? ui.openCue.delete(i) : ui.openCue.add(i); render(); },
  swap(el) {
    if (S.active.exercises[+el.dataset.i].sets.some(s => s.done)) { toast('Sets already logged. Add another exercise below instead.'); return; }
    open('swap', { i: +el.dataset.i });
  },
  'swap-to'(el) { replaceExercise(+el.dataset.i, el.dataset.ex); ui.sheet = null; commit(); },
  upgrade(el) {
    const i = +el.dataset.i, id = S.active.exercises[i].target.upgrade;
    replaceExercise(i, id);
    commit();
    toast(`Switched to ${EXERCISE[id].name}`);
  },
  'remove-ex'(el) { S.active.exercises.splice(+el.dataset.i, 1); ui.openCue = new Set(); ui.sheet = null; commit(); },
  'add-exercise'() { Object.assign(ui.lib, { q: '', muscle: '', equip: '', fav: false, loc: S.active.loc, limit: 40, pick: { mode: 'add' } }); openPage('library'); },
  'switch-loc'() { open('switchLoc'); },
  'switch-to'(el) { switchLocation(el.dataset.loc); },
  finish() {
    if (!S.active.exercises.some(e => e.sets.some(s => s.done))) { toast('Log at least one set first'); return; }
    timer = null;
    open('finish', { pain: new Set() });
  },
  pain(el) { const p = ui.sheet.pain, id = el.dataset.ex; p.has(id) ? p.delete(id) : p.add(id); renderSheet(); },
  'finish-save'() { finishWorkout(); },
  discard() {
    confirmThen('Discard this workout?', 'Logged sets from this session will be deleted.', 'Discard', () => { S.active = null; timer = null; keepAwake(false); commit(); }, true);
  },
  'timer-add'(el) {
    if (!timer) return;
    timer.end += +el.dataset.v * 1000;
    timer.total = Math.max(timer.total, Math.ceil((timer.end - Date.now()) / 1000));
    timer.beeped = Date.now() >= timer.end;
    renderTimer();
  },
  'timer-stop'() { timer = null; renderTimer(); },

  // muscles
  muscle(el) { ui.sel = el.dataset.m; openOver('muscle', { m: el.dataset.m }); },
  target(el) {
    const m = el.dataset.m, from = E.weeklyTargets(S)[m];
    S.offsets[m] = (S.offsets[m] || 0) + +el.dataset.v;
    const to = E.weeklyTargets(S)[m];
    if (to === from) {
      S.offsets[m] -= +el.dataset.v;
      toast(E.isCalibrating(S.meso) ? 'Sets stay moderate during calibration' : `That’s the limit here. Change the priority to go ${+el.dataset.v > 0 ? 'higher' : 'lower'}.`);
      return;
    }
    const last = S.adaptLog[S.adaptLog.length - 1];
    if (last?.manual && last.m === m && Date.now() - last.t < 6e5) Object.assign(last, { to, t: Date.now() });
    else S.adaptLog.push({ t: Date.now(), week: S.planWeek.index, m, from, to, why: 'You changed it.', manual: true });
    E.applyChanges(S, [{ m, from, to }]);
    commit();
  },
  'library-for'(el) { Object.assign(ui.lib, { q: '', muscle: el.dataset.m, equip: '', fav: false, loc: 'all', limit: 40, pick: null }); openPage('library'); },

  // plan
  days(el) {
    const n = +el.dataset.v;
    if (n === S.settings.daysPerWeek) return;
    if (S.active) { toast('Finish or discard the current workout first'); return; }
    confirmThen(`Switch to ${n} days a week?`, 'You get a new plan and the week restarts. Your history, progress and exercise picks stay.', 'Switch', () => {
      Object.assign(S.settings, { daysPerWeek: n, weekdays: null, split: 'auto' });
      S.planWeek.done = [];
      ui.wd = null;
      rebuild(true);
      commit();
    });
  },
  weekday(el) {
    const n = S.settings.daysPerWeek, wd = toggleIn(ui.wd || weekdaysOf(S), +el.dataset.v).sort((a, b) => a - b);
    if (wd.length > n) { toast(`You train ${n} days a week. Take one off first.`); return; }
    ui.wd = wd;
    if (wd.length === n) {
      S.settings.weekdays = wd;
      ui.wd = null;
      rebuild();
      save();
      toast('Plan updated for these days');
    }
    render();
  },
  splits() { open('splits'); },
  split(el) { S.settings.split = el.dataset.v; rebuild(true); ui.sheet = null; commit(); toast('New split is in'); },
  rebuild() {
    const go = () => { rebuild(true); commit(); toast('Plan rebuilt'); };
    if (S.plan.edited) confirmThen('Rebuild the plan?', 'Your changes to sets and exercises in this plan are replaced. Your exercise picks are kept as favourites for the new plan.', 'Rebuild', go); else go();
  },
  'plan-slot'(el) { open('planSlot', { d: +el.dataset.d, s: +el.dataset.s }); },
  'slot-sets'(el) { slotOf().sets += +el.dataset.v; edited(); },
  'slot-move'(el) {
    const { d, s } = ui.sheet, list = S.plan.days[d].slots, to = s + +el.dataset.v;
    [list[s], list[to]] = [list[to], list[s]];
    ui.sheet.s = to;
    edited();
  },
  'slot-remove'() { S.plan.days[ui.sheet.d].slots.splice(ui.sheet.s, 1); ui.sheet = null; edited(); },
  'plan-pick'(el) { E.setExercise(S, ui.sheet.d, ui.sheet.s, ui.planLoc, el.dataset.ex); ui.sheet = null; commit(); },
  priorities() { open('priorities'); },
  preset(el) {
    const [root, p] = rootFor(el.dataset.path);
    setPath(root, p, { ...PRESETS[el.dataset.v].priorities });
    changed(el.dataset.path);
    render();
  },
  'deload-now'() {
    confirmThen('Start an easy week?', 'Half the sets at the same weights, stopping about 4 reps short. A new block starts after it.', 'Start easy week', () => { E.startDeload(S); commit(); });
  },
  'skip-week'() {
    if (S.active) { toast('Finish or discard the current workout first'); return; }
    confirmThen('Skip to next week?', 'Days you haven’t done this week are skipped.', 'Skip', () => {
      const w = E.advanceWeek(S);
      ui.pickDay = null;
      if (w.calibrated) ui.sheet = { type: 'calibration' };
      commit();
    });
  },

  // library
  library() { Object.assign(ui.lib, { pick: null, limit: 40 }); openPage('library'); },
  science() { openPage('science'); },
  browse(el) {
    const { mode, i, d, s } = el.dataset;
    const slot = mode === 'swap' ? S.active.exercises[+i].slot : mode === 'plan-swap' ? S.plan.days[+d].slots[+s].slot : null;
    const muscle = mode === 'swap' ? S.active.exercises[+i].muscle : mode === 'plan-swap' ? S.plan.days[+d].slots[+s].muscle : slot ? SLOTS[slot].muscle : '';
    Object.assign(ui.lib, { q: '', muscle, equip: '', fav: false, loc: mode === 'swap' ? S.active.loc : ui.planLoc, limit: 40, pick: { mode, i: +i, d: +d, s: +s } });
    openPage('library');
  },
  'pick-ex'(el) { usePick(el.dataset.ex); },
  'lib-more'() { ui.lib.limit += 60; render(); },
  'lib-fav'() { ui.lib.fav = !ui.lib.fav; render(); },
  exercise(el) { openOver('exercise', { ex: el.dataset.ex }); },
  fav(el) { S.favs = toggleIn(S.favs, el.dataset.ex); commit(); },
  hide(el) {
    S.hidden = toggleIn(S.hidden, el.dataset.ex);
    E.assignExercises(S, S.plan);
    commit();
    toast(S.hidden.includes(el.dataset.ex) ? 'The plan won’t use it anymore' : 'Back in the library');
  },
  'new-exercise'() { open('custom', { draft: { name: ui.lib.q, muscle: ui.lib.muscle || 'chest', slot: MUSCLE_SLOTS[ui.lib.muscle || 'chest'][0], equip: 'machine', reps: [8, 12], locs: ['gym'] } }); },
  'draft-reps'(el) { ui.sheet.draft.reps = el.dataset.v.split('-').map(Number); renderSheet(); },
  'draft-loc'(el) { ui.sheet.draft.locs = toggleIn(ui.sheet.draft.locs, el.dataset.v); renderSheet(); },
  'save-custom'() {
    const c = ui.sheet.draft;
    c.name = c.name.trim();
    if (c.name.length < 2) { ui.sheet.error = 'Give it a name.'; renderSheet(); return; }
    if (!c.locs.length) { ui.sheet.error = 'Choose where you can do it.'; renderSheet(); return; }
    const id = `c_${E.uid()}`;
    S.custom.push({ id, name: c.name.slice(0, 60), slot: c.slot, equip: c.equip, reps: c.reps, locs: c.locs });
    setCustom(S.custom);
    ui.sheet = null;
    if (ui.lib.pick) usePick(id); else { ui.lib.q = c.name; commit(); toast('Exercise added'); }
  },
  'del-custom'(el) {
    const id = el.dataset.ex;
    confirmThen('Delete your exercise?', 'It disappears from the library and the plan. Sets you logged with it stay in your history.', 'Delete', () => {
      S.custom = S.custom.map(c => (c.id === id ? { ...c, deleted: true } : c));
      setCustom(S.custom);
      for (const d of S.plan.days) for (const s of d.slots) for (const l of Object.keys(s.ex || {})) if (s.ex[l] === id) delete s.ex[l];
      E.assignExercises(S, S.plan);
      commit();
    }, true);
  },

  // progress
  measure() { open('measure'); },
  'save-measure'() {
    const entry = { date: new Date().toISOString() };
    document.querySelectorAll('[data-measure]').forEach(inp => { const v = num(inp.value); if (v > 0) entry[inp.dataset.measure] = v; });
    if (Object.keys(entry).length < 2) { toast('Enter at least one measurement'); return; }
    S.measurements.push(entry);
    if (entry.bodyweight) S.profile.bodyweight = entry.bodyweight;
    ui.sheet = null;
    commit();
    toast('Measurements saved');
  },
  'more-ex'() { ui.moreEx = true; render(); },
  'more-sessions'() { ui.moreSessions = true; render(); },
  session(el) { open('session', { id: el.dataset.id }); },
  'del-session'(el) {
    const id = el.dataset.id;
    confirmThen('Delete this workout?', 'Its sets no longer count for your history, volume or recovery. This can’t be undone.', 'Delete workout', () => {
      S.sessions = S.sessions.filter(s => s.id !== id);
      S.deleted.push(id);
      commit();
    }, true);
  },

  // sync and data
  'sync-on'() {
    ui.sheet = { type: 'syncOn' };
    renderSheet();
    setTimeout(() => document.getElementById('sync-invite-input')?.focus(), 60);
  },
  async 'sync-on-go'() {
    ui.sheet = { ...ui.sheet, invite: document.getElementById('sync-invite-input')?.value || '', busy: true, error: null };
    renderSheet();
    try {
      await sync.enable(S, ui.sheet.invite);
      ui.sheet = { type: 'syncCode' };
    } catch (e) {
      if (e.kind === 'offline') { ui.sheet = { type: 'syncCode' }; toast('Sync is on. It uploads when you’re online.'); } else ui.sheet = { ...ui.sheet, busy: false, error: e.message };
    }
    render();
  },
  'sync-manage'() { ui.sheet = { type: 'syncManage' }; renderSheet(); },
  'sync-rotate'() { ui.sheet = { type: 'syncRotate' }; renderSheet(); },
  async 'sync-rotate-go'() {
    ui.sheet = { ...ui.sheet, invite: document.getElementById('sync-invite-input')?.value || '', busy: true, error: null };
    renderSheet();
    try {
      await sync.rotate(S, ui.sheet.invite);
      ui.sheet = { type: 'syncCode' };
      toast('New code ready. Enter it on your other devices.');
    } catch (e) {
      ui.sheet = { ...ui.sheet, busy: false, error: e.message };
    }
    render();
  },
  async 'erase-all'() {
    ui.sheet = { ...ui.sheet, busy: true, error: null };
    renderSheet();
    try {
      await sync.deleteRemote();
      eraseLocal();
    } catch (e) {
      ui.sheet = { ...ui.sheet, busy: false, error: `Couldn’t delete the online copy: ${e.message}` };
      renderSheet();
    }
  },
  'erase-local'() { eraseLocal(); },
  'sync-join'() {
    ui.sheet = { type: 'syncJoin' };
    renderSheet();
    setTimeout(() => document.getElementById('sync-code-input')?.focus(), 60);
  },
  async 'sync-join-go'() {
    ui.sheet = { ...ui.sheet, value: document.getElementById('sync-code-input')?.value || '', busy: true, error: null };
    renderSheet();
    try {
      await sync.join(ui.sheet.value, S);
      store.save(S);
      ui.sheet = null;
      ui.tab = 'today';
      render();
      toast('Connected. Your log is synced.');
    } catch (e) {
      ui.sheet = { ...ui.sheet, busy: false, error: e.message };
      renderSheet();
    }
  },
  async 'sync-copy'() {
    try { await navigator.clipboard.writeText(sync.code()); toast('Code copied'); } catch { toast(sync.code()); }
  },
  async 'sync-now'() { await runSync(); toast(sync.status().error || 'Synced'); },
  'sync-off'() {
    confirmThen('Turn off sync on this device?', 'This device keeps its data but stops syncing. The online copy stays, so you can reconnect with the code anytime.', 'Turn off', () => { sync.disable(); });
  },
  'sync-delete'() {
    confirmThen('Delete the online copy?', 'All synced workouts and settings are deleted from the cloud and sync stops. Every device keeps the data it already has.', 'Delete online copy', async () => {
      try { await sync.deleteRemote(); toast('Online copy deleted'); } catch (e) { toast(e.message); }
      render();
    }, true);
  },
  'confirm-yes'() { const fn = ui.sheet.fn; ui.sheet = null; fn(); render(); },
  'close-sheet'() {
    if (!ui.sheet) return;
    if (ui.sheet.type === 'whatsNew') { S.seen.v2 = true; save(); }
    ui.sheet = ui.sheet.prev || null;
    if (!ui.sheet) { ui.sel = null; settle(); }
    render();
  },
  'close-all'() { if (ui.sheet) ui.sheet.prev = null; A['close-sheet'](); },
  async export() {
    const text = store.exportJSON(S);
    const name = `physique-backup-${new Date().toISOString().slice(0, 10)}.json`;
    const file = new File([text], name, { type: 'application/json' });
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Physique backup' });
      } else {
        const url = URL.createObjectURL(file);
        const link = Object.assign(document.createElement('a'), { href: url, download: name });
        document.body.append(link); link.click(); link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
      }
      S.lastBackup = Date.now();
      commit();
      toast('Backup exported');
    } catch (e) {
      if (e.name !== 'AbortError') toast('Export failed: ' + e.message);
    }
  },
  import() { document.getElementById('import-file')?.click(); },
  reset() {
    if (sync.isOn()) { open('erase'); return; }
    confirmThen('Erase all data?', 'Every workout, measurement and setting on this device will be deleted. Export a backup first if you might want it back.', 'Erase everything', eraseLocal, true);
  },
};

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (el) {
    const fn = !el.disabled && A[el.dataset.act];
    if (fn) { e.preventDefault(); fn(el, e); }
    return;
  }
  // Muscle map: a tap opens the muscle, or changes its priority in the priority editor.
  const p = e.target.closest('.bodymap [data-m]');
  if (!p || p.closest('.map-small')) return;
  const pick = p.closest('.map-pick');
  if (pick) {
    const [root, path] = rootFor(pick.dataset.pick), pr = getPath(root, path);
    pr[p.dataset.m] = NEXT_TIER[pr[p.dataset.m]];
    changed(pick.dataset.pick);
    render();
  } else A.muscle(p);
});

// Typing: update state without re-rendering so the keyboard stays open.
document.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.in && S.active) {
    S.active.exercises[+t.dataset.i].sets[+t.dataset.j][t.dataset.in] = t.value.replace(',', '.');
    save();
  } else if (t.id === 'lib-q') {
    ui.lib.q = t.value;
    ui.lib.limit = 40;
    document.getElementById('lib-list').innerHTML = libraryList();
  } else if (t.id === 'cx-name') ui.sheet.draft.name = t.value;
  else if (t.dataset.bind) {
    const [root, p] = rootFor(t.dataset.bind), raw = t.value.replace(',', '.');
    setPath(root, p, t.dataset.numeric ? (num(raw) > 0 ? num(raw) : getPath(root, p)) : (p === 'profile.bodyweight' ? (num(raw) > 0 ? num(raw) : null) : raw));
    if (!t.dataset.bind.startsWith('ob.')) save();
  }
});

document.addEventListener('change', async e => {
  const t = e.target;
  // A changed weight carries over to the following sets that haven't been logged yet.
  if (t.dataset.in === 'w' && S.active) {
    const ex = S.active.exercises[+t.dataset.i];
    for (let k = +t.dataset.j + 1; k < ex.sets.length; k++) {
      if (ex.sets[k].done) continue;
      ex.sets[k].w = t.value.replace(',', '.');
      const inp = document.querySelector(`[data-in="w"][data-i="${t.dataset.i}"][data-j="${k}"]`);
      if (inp) inp.value = ex.sets[k].w;
    }
    save();
  }
  if (t.dataset.lib) { ui.lib[t.dataset.lib] = t.value; ui.lib.limit = 40; render(); }
  if (t.dataset.draft) {
    ui.sheet.draft[t.dataset.draft] = t.value;
    if (t.dataset.draft === 'muscle') ui.sheet.draft.slot = MUSCLE_SLOTS[t.value][0];
    renderSheet();
  }
  if (t.id === 'import-file' && t.files?.[0]) {
    try {
      const imported = store.importJSON(await t.files[0].text());
      confirmThen('Replace all data with this backup?', `The backup has ${plural(imported.sessions.length, 'workout')}. Everything currently on this device will be replaced.`, 'Replace', () => {
        setState(imported); setCustom(S.custom); S.lastBackup = Date.now(); commit(); toast('Backup restored');
      }, true);
    } catch (err) { setCustom(S.custom); toast(err.message || 'Could not read that file'); }
    t.value = '';
  }
});

// Select the whole number when tapping into a set field, so typing replaces it.
document.addEventListener('focusin', e => { if (e.target.matches?.('.set-row .input')) setTimeout(() => e.target.select(), 0); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && ui.sheet) A['close-sheet'](); });

// ---------- service worker (offline + updates) ----------

if ('serviceWorker' in navigator && (location.protocol === 'https:' || new URLSearchParams(location.search).has('sw'))) {
  navigator.serviceWorker.register('sw.js').then(reg => {
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => {
        if (w.state === 'installed' && navigator.serviceWorker.controller) toast('Update installed. It loads next time you open the app.');
      });
    });
  }).catch(() => { /* offline support unavailable */ });
}

if (S.active) keepAwake(true);
if (S.onboarded && S.seen.v2 !== true && !S.active) ui.sheet = { type: 'whatsNew' };
render();
if (S.onboarded) store.save(S);
runSync();
