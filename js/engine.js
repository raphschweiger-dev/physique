// Training logic: exercise choice, progression, sessions, rest, weekly review and training blocks.
// Weekly set targets and the plan itself come from planner.js, recovery estimates from recovery.js.
import {
  MUSCLES, TIERS, SLOTS, MUSCLE_SLOTS, SLOT_FALLBACK, TECHNIQUE_LEVELS, EFFORT, REST, REVIEW, DEFAULT_PICKS,
} from './data.js';
import { EXERCISES, EXERCISE } from './library.js';
import { makePlan, weeklyTargets, RULES, setMinutes, dayMinutes, weekdaysOf } from './planner.js';
import { readiness, READY, phi } from './recovery.js';

export { weeklyTargets } from './planner.js';

const DAY = 864e5;
const MAX_REPS = 30;

export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const roundTo = (x, step) => Math.round(x / step) * step;
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const fmtKg = w => (w === '' || w == null ? '–' : String(Math.round(+w * 100) / 100));
export const fmtSets = v => String(Math.round(v * 2) / 2);

// ---------- training blocks ----------
// A block is: calibration (2 weeks, optional) → build weeks → an easy week when your log calls for one.

export const CALIBRATION_WEEKS = 2;
export const isDeload = meso => meso.phase === 'easy';
export const isCalibrating = meso => meso.phase === 'calibration';
export const daysPerWeek = state => state.settings.daysPerWeek;

// Reps in reserve for this week. The first week after a calibration or easy week starts a notch easier.
export function weekRir(meso, compound) {
  if (isDeload(meso)) return EFFORT.easy;
  if (isCalibrating(meso)) return EFFORT.calibration;
  const base = compound ? EFFORT.compound : EFFORT.isolation;
  return meso.week === 1 ? base + 1 : base;
}

// ---------- exercise choice ----------

export const originOf = ex => ex.origin;

// Can this exercise be done at this location with the kit the user has there?
export function available(state, ex, loc) {
  if (!ex.locs.includes(loc)) return false;
  if (loc === 'gym') return !state.hidden?.includes(ex.id);
  const kit = loc === 'home' ? state.settings.home : state.settings.anywhere;
  if (ex.needs && ex.needs.some(n => !kit[n])) return false;
  if (ex.equip === 'dumbbell') return loc === 'home' && kit.db.length > 0;
  if (ex.equip === 'kettlebell') return loc === 'home' && kit.kb.length > 0;
  if (ex.equip === 'free') return loc === 'home' && kit.db.length + kit.kb.length > 0;
  if (ex.equip === 'band') return !!kit.bands;
  if (ex.equip === 'bag') return loc === 'anywhere' && !!kit.backpack;
  if (ex.equip === 'barbell') return loc === 'home' && !!kit.barbell;
  if (!['bodyweight'].includes(ex.equip)) return false;
  return true;
}

export function slotOptions(state, slot, loc, { all = false } = {}) {
  const pick = slots => EXERCISES.filter(e => slots.includes(e.slot) && (all || !e.lib) && available(state, e, loc));
  let opts = pick([slot]);
  // e.g. no pull-up bar: try the muscle's other movements, then the closest related movement
  if (!opts.length) opts = pick(MUSCLE_SLOTS[SLOTS[slot].muscle].filter(t => t !== slot));
  for (let s = SLOT_FALLBACK[slot], hops = 0; !opts.length && s && hops < 3; s = SLOT_FALLBACK[s], hops++) opts = pick([s]);
  return opts;
}

// When was each exercise last trained? { exId: ms }
function lastUsed(state) {
  const out = {};
  for (const s of state.sessions) for (const e of s.exercises) out[e.exId] = Math.max(out[e.exId] || 0, new Date(s.date).getTime());
  return out;
}

// How good a pick is this exercise here? Suitability for growth first, then what you already know and like.
function pickScore(state, ex, slot, loc, used, usedWeek) {
  const pref = state.exPrefs[`${loc}:${slot}`] || [];
  const curated = DEFAULT_PICKS[slot]?.indexOf(ex.id) ?? -1;
  let s = ex.q + (ex.len === 'long' ? 0.5 : 0);
  if (curated >= 0) s += 2.5 - curated * 0.3;
  if (loc !== 'gym' && ex.origin === loc) s += 1;
  if (pref.includes(ex.id)) s += 4 - pref.indexOf(ex.id) * 0.2;
  if (state.favs?.includes(ex.id)) s += 3;
  if (used[ex.id]) s += Date.now() - used[ex.id] < 60 * DAY ? 2 : 0.5;
  if (usedWeek.has(ex.id)) s -= 3;        // train each muscle with more than one exercise per week
  return s;
}

export function pickExercise(state, slot, loc, usedDay = new Set(), usedWeek = new Set(), used = lastUsed(state)) {
  const opts = slotOptions(state, slot, loc);
  const pool = opts.filter(o => !usedDay.has(o.id));
  const list = pool.length ? pool : opts;
  if (!list.length) return null;
  return list.reduce((a, b) => (pickScore(state, b, slot, loc, used, usedWeek) > pickScore(state, a, slot, loc, used, usedWeek) ? b : a));
}

// Give every movement of the plan a fixed exercise per location, so progress builds on the same lifts.
export function assignExercises(state, plan) {
  const used = lastUsed(state);
  for (const loc of ['gym', 'home', 'anywhere']) {
    const week = new Set();
    for (const d of plan.days) {
      const today = new Set();
      for (const s of d.slots) {
        s.ex ??= {};
        const keep = s.ex[loc] && EXERCISE[s.ex[loc]] && available(state, EXERCISE[s.ex[loc]], loc) && !today.has(s.ex[loc]);
        if (!keep) s.ex[loc] = pickExercise(state, s.slot, loc, today, week, used)?.id || null;
        if (s.ex[loc]) { today.add(s.ex[loc]); week.add(s.ex[loc]); }
      }
    }
  }
  return plan;
}

// The current plan; builds one when there is none or the number of days changed.
export function ensurePlan(state) {
  if (!state.plan || state.plan.daysPerWeek !== state.settings.daysPerWeek || !state.plan.days?.length) rebuildPlan(state);
  return state.plan;
}
export function rebuildPlan(state) {
  const plan = makePlan(state);
  state.plan = assignExercises(state, plan);
  return state.plan;
}

// The day's exercises at a location. Without kit, two movements can land on the same exercise; then
// their sets are merged.
export function dayExercises(state, dayIndex, loc) {
  const out = [];
  const day = state.plan.days[dayIndex];
  if (!day) return out;
  day.slots.forEach((s, index) => {
    let ex = EXERCISE[s.ex?.[loc]];
    if (!ex || !available(state, ex, loc)) ex = pickExercise(state, s.slot, loc, new Set(out.map(o => o.ex.id)));
    if (!ex) return;
    const same = out.find(o => o.ex.id === ex.id);
    if (same) { same.sets = Math.min(same.sets + s.sets, RULES.maxSets + 1); return; }
    out.push({ s, index, ex, sets: s.sets });
  });
  return out;
}

// Credit map of a plan entry at a location, using the exact exercise.
export const planMap = (state, loc) => s => exerciseMap(EXERCISE[s.ex?.[loc]] || { slot: s.slot });
// Does the plan train this muscle with at least one exercise that is hard in the stretched position?
export const hasStretch = (state, loc) => m => state.plan.days.some(d => d.slots.some(s => {
  const ex = EXERCISE[s.ex?.[loc]];
  return ex && ex.len === 'long' && exerciseMap(ex)[m] === 1;
}));

// Remember a pick as your preference for this movement and place.
export function prefer(state, loc, exId) {
  const key = `${loc}:${EXERCISE[exId].slot}`;
  state.exPrefs[key] = [exId, ...(state.exPrefs[key] || []).filter(x => x !== exId)].slice(0, 5);
}
// Swap an exercise in the plan. One that trains another muscle takes over the place completely.
export function setExercise(state, dayIndex, slotIndex, loc, exId) {
  const slots = state.plan.days[dayIndex]?.slots, s = slots?.[slotIndex], ex = EXERCISE[exId];
  prefer(state, loc, exId);
  if (!s) return;
  if (exerciseMap(ex)[s.muscle] === 1) (s.ex ??= {})[loc] = exId;
  else {
    slots[slotIndex] = { slot: ex.slot, muscle: SLOTS[ex.slot].muscle, sets: s.sets, k: 0, ex: { [loc]: exId } };
    state.plan.edited = true;
    assignExercises(state, state.plan);
  }
}
export function addToPlan(state, dayIndex, loc, exId, sets = 3) {
  const ex = EXERCISE[exId], slots = state.plan.days[dayIndex].slots;
  slots.push({ slot: ex.slot, muscle: SLOTS[ex.slot].muscle, sets, k: slots.filter(s => s.slot === ex.slot).length, ex: { [loc]: exId } });
  prefer(state, loc, exId);
  state.plan.edited = true;
  assignExercises(state, state.plan);
}

// ---------- history & progression ----------

export function history(state, exId) {
  const out = [];
  for (const s of state.sessions) for (const e of s.exercises) {
    if (e.exId !== exId) continue;
    const sets = e.sets.filter(x => x.reps > 0);
    if (sets.length) out.push({ date: s.date, deload: s.deload, level: e.level || 0, sets, sessionId: s.id });
  }
  return out;
}

export const exerciseMap = ex => ex.map || SLOTS[ex.slot].map;
export const effLoad = (state, ex, w) => (ex.bw ? (state.profile.bodyweight || 75) * ex.bw : 0) + (+w || 0);
export const e1rm = (load, reps, rir = 0) => load * (1 + (reps + rir) / 30);   // Epley on reps-to-failure

// Best estimated 1RM of a session (reps-to-failure for unloaded moves like hanging leg raises).
export function exposureScore(state, ex, sets) {
  let best = 0;
  for (const s of sets) {
    if (!(s.reps > 0)) continue;
    const load = effLoad(state, ex, s.w);
    best = Math.max(best, load > 0 ? e1rm(load, s.reps, +s.rir || 0) : s.reps + (+s.rir || 0));
  }
  return best;
}

// Loads you can actually use for an exercise at a location: null = anything (gym), else an ascending
// list. Bodyweight moves start at 0 (= no added load). Anywhere, the loaded backpack goes up in 1-kg steps.
export function weightSteps(state, ex, loc) {
  if (loc === 'gym') return ex.noLoad ? [0] : null;
  if (ex.noLoad || ex.equip === 'band') return [0];
  if (ex.equip === 'barbell') return null;
  let steps;
  if (loc === 'anywhere') {
    const a = state.settings.anywhere;
    steps = a.backpack ? Array.from({ length: Math.max(1, Math.floor(a.backpackMax || 10)) }, (_, i) => i + 1) : [];
  } else {
    const h = state.settings.home;
    const list = ex.equip === 'dumbbell' ? h.db : ex.equip === 'kettlebell' ? h.kb : [...h.db, ...h.kb];
    steps = [...new Set(list.map(Number))].filter(x => x > 0).sort((a, b) => a - b);
  }
  return ex.equip === 'bodyweight' ? [0, ...steps] : steps;
}

const gymStep = (state, ex) => state.settings.gymSteps[ex.equip] ?? 2.5;

export function nextWeight(state, ex, w, loc) {
  const steps = weightSteps(state, ex, loc);
  if (!steps) return roundTo(w + gymStep(state, ex), 0.25);
  return steps.find(x => x > w + 1e-9) ?? null;
}

function prevWeight(state, ex, w, loc) {
  const steps = weightSteps(state, ex, loc);
  if (!steps) return Math.max(0, roundTo(w - gymStep(state, ex), 0.25));
  return [...steps].reverse().find(x => x < w - 1e-9) ?? null;
}

const repsStr = sets => sets.map(s => s.reps).join('/');

// Double progression: add reps until every set reaches the top of the range, then add weight.
// With no heavier weight available: harder technique, then a harder variation, then more reps.
// `loc` decides which loads exist (gym: any; home: your dumbbells/kettlebells; anywhere: the backpack).
export function progressionTarget(state, ex, nSets, rir, deload, loc) {
  const [lo, hi] = ex.reps;
  const mid = Math.round((lo + hi) / 2);
  const hist = history(state, ex.id).filter(h => !h.deload);
  const pad = arr => Array.from({ length: nSets }, (_, i) => arr[Math.min(i, arr.length - 1)]);
  if (!hist.length) {
    const note = ex.equip === 'bodyweight' || ex.equip === 'band'
      ? `First time: aim for ${lo}–${hi} reps, stopping ${rir} short of failure.`
      : ex.equip === 'bag'
        ? `First time: load the backpack so you get about ${mid} reps with ${rir} left in the tank. 1 litre of water ≈ 1 kg.`
        : `First time: pick a weight you can lift about ${mid} times with ${rir} left in the tank.`;
    return { first: true, level: 0, weight: ['bodyweight', 'band'].includes(ex.equip) ? 0 : '', reps: pad([mid]), action: 'first', note };
  }
  const last = hist[hist.length - 1];
  const level = last.level || 0;
  const work0 = last.sets.filter(s => (+s.w || 0) === Math.max(...last.sets.map(x => +x.w || 0)));
  const lastLine = `Last: ${fmtKg(+work0[0].w || 0)} kg × ${repsStr(work0)}`;
  const steps = weightSteps(state, ex, loc);
  const heaviestHere = steps && steps.length ? steps[steps.length - 1] : null;
  let topW = +work0[0].w || 0;
  let work = work0;

  // Last time used more load than exists here (e.g. +4 kg at home, no backpack today):
  // estimate the reps that match the same effort with the heaviest load available.
  if (heaviestHere != null && topW > heaviestHere + 1e-9) {
    const best = Math.max(...work.map(s => e1rm(effLoad(state, ex, topW), s.reps, +s.rir || 0)));
    const base = effLoad(state, ex, heaviestHere);
    const r = base > 0 ? clamp(Math.floor(30 * (best / base - 1) - rir), lo, MAX_REPS) : hi;
    topW = heaviestHere;
    work = work.map(s => ({ ...s, w: topW, reps: r }));
    if (deload) {
      return { level, weight: topW, reps: pad([Math.max(1, Math.min(r, hi) - 3)]), action: 'deload', last: lastLine,
        note: 'Easy week: stop about 4 reps short of failure.' };
    }
    return { level, weight: topW, reps: pad([r]), action: 'reps', last: lastLine,
      note: `Only ${fmtKg(topW)} kg available here, so aim for more reps to match the effort.` };
  }

  if (deload) {
    return { level, weight: topW, reps: pad(work.map(s => Math.max(1, Math.min(s.reps, hi) - 3))), action: 'deload', last: lastLine,
      note: 'Easy week: same weight, stop about 4 reps short of failure.' };
  }

  if (work.every(s => s.reps < lo - 1)) {
    const pw = prevWeight(state, ex, topW, loc);
    if (pw != null && pw < topW) {
      return { level, weight: pw, reps: pad([mid]), action: 'down', last: lastLine,
        note: `Below the ${lo}–${hi} range last time, so drop to ${fmtKg(pw)} kg and own the range.` };
    }
  }

  if (work.every(s => s.reps >= hi)) {
    const upgrade = ex.next && EXERCISE[ex.next] && available(state, EXERCISE[ex.next], loc) ? ex.next : null;
    if (upgrade && ex.equip === 'bodyweight') {
      return { level, weight: topW, reps: pad(work.map(s => Math.min(MAX_REPS, s.reps + 1))), action: 'upgrade', upgrade, last: lastLine,
        note: `Top of the range. Move up to ${EXERCISE[upgrade].name} (or keep adding reps here).` };
    }
    const nw = nextWeight(state, ex, topW, loc);
    if (nw != null) {
      const best = Math.max(...work.map(s => e1rm(effLoad(state, ex, topW), s.reps, +s.rir || 0)));
      const pred = Math.floor(30 * (best / effLoad(state, ex, nw) - 1) - rir);
      const r = clamp(pred, lo, hi);
      return { level: 0, weight: nw, reps: pad([r, ...Array(nSets).fill(Math.max(lo, r - 1))]), action: 'weight', last: lastLine,
        note: `Every set hit ${hi}. Go up ${fmtKg(nw - topW)} kg.` };
    }
    if (level < TECHNIQUE_LEVELS.length - 1) {
      const nl = level + 1;
      const why = steps && steps.length <= 1 ? 'No way to add weight here' : 'Heaviest weight maxed out';
      return { level: nl, weight: topW, reps: pad([clamp(hi - 4, lo, hi)]), action: 'technique', last: lastLine,
        note: `${why}. Make it harder: ${TECHNIQUE_LEVELS[nl].name}.` };
    }
    if (upgrade) {
      return { level, weight: topW, reps: pad(work.map(s => Math.min(MAX_REPS, s.reps + 1))), action: 'upgrade', upgrade, last: lastLine,
        note: `This variation is maxed. Move up to ${EXERCISE[upgrade].name}.` };
    }
    return { level, weight: topW, reps: pad(work.map(s => Math.min(MAX_REPS, s.reps + 1))), action: 'reps', last: lastLine,
      note: `Weight and technique maxed. Keep adding reps (up to ${MAX_REPS}).` };
  }

  // Beat last time: +1 rep, adjusted when last session's effort differed from this week's target.
  const reps = work.map(s => Math.max(s.reps, Math.min(hi, s.reps + (s.rir ?? rir) + 1 - rir)));
  return { level, weight: topW, reps: pad(reps), action: 'reps', last: lastLine, note: 'Beat last time: add a rep where you can.' };
}

// ---------- warm-up ----------

// Warm-up sets before the first working set. A muscle's first big lift gets a light and a heavy one, later
// lifts for a muscle that is already warm only the heavy one, small exercises one light set or none.
export function warmups(state, ex, weight, warm, loc) {
  const w = +weight || 0, big = SLOTS[ex.slot].compound, bar = ex.equip === 'barbell' && !/EZ/.test(ex.name) ? BAR : 0;
  if (w <= 0 || ex.bw || ex.noLoad || ex.equip === 'band') return [];
  const plan = big ? [...(warm ? [] : [[0.5, 8], ...(w >= 100 ? [[0.65, 5]] : [])]), [0.8, 3]] : warm ? [] : [[0.6, 8]];
  const steps = weightSteps(state, ex, loc), step = gymStep(state, ex), out = [];
  for (const [share, reps] of plan) {
    const x = steps ? [...steps].reverse().find(k => k <= w * share + 1e-9) : Math.max(bar, roundTo(w * share, step));
    if (x > 0 && x < w * 0.95 && x !== out[out.length - 1]?.w) out.push({ w: x, reps });
  }
  return out;
}
const BAR = 20;
const PLATES = [25, 20, 15, 10, 5, 2.5, 1.25];
// Plates for each side of a 20 kg bar, or null when the weight can't be loaded that way.
export function platesPerSide(ex, weight) {
  let left = ((+weight || 0) - BAR) / 2;
  if (ex.equip !== 'barbell' || /EZ|Trap/i.test(ex.name) || left <= 0) return null;
  const out = [];
  for (const p of PLATES) while (left >= p - 1e-9) { out.push(p); left -= p; }
  return left < 1e-6 ? out : null;
}

// ---------- rest between sets ----------

const lowerBody = new Set(['squat', 'hinge', 'glute']);
const baseRest = ex => (SLOTS[ex.slot].compound ? (lowerBody.has(ex.slot) ? REST.lower : REST.upper) : ['calf', 'abs', 'oblique', 'forearm', 'neck', 'tibialis'].includes(ex.slot) ? REST.small : REST.isolation);

// Seconds to rest for an exercise. Starts from the evidence-based default, then learns from you: when your
// reps fall off faster than normal at the same weight in two of the last three workouts, you get more.
export function restFor(state, ex) {
  const base = baseRest(ex);
  let short = 0, long = 0, seen = 0;
  for (const h of history(state, ex.id).filter(x => !x.deload).slice(-3)) {
    const d = dropOff(h.sets);
    if (d == null) continue;
    seen++;
    const rest = actualRest(h.sets);
    if (d > REST.dropMax && !(rest >= REST.enough)) short++;
    else if (d < REST.dropMin && !(rest > base + 45)) long++;
  }
  const learned = short >= 2 ? REST.step : seen >= 3 && long === 3 ? -REST.step / 2 : 0;
  return { sec: Math.max(REST.floor, base + learned), base, learned };
}
// Average share of reps lost per extra set at the same weight, effort-adjusted. null = can't tell.
export function dropOff(sets) {
  const w = +sets[0]?.w || 0;
  const same = sets.filter(s => (+s.w || 0) === w && s.reps > 0);
  const cap = s => s.reps + (+s.rir || 0);
  if (same.length < 2 || cap(same[0]) > REST.maxReps + 1) return null;
  return (1 - cap(same[same.length - 1]) / cap(same[0])) / (same.length - 1);
}
// Median seconds actually rested between sets, from the times they were ticked off. null when unknown.
export function actualRest(sets) {
  const gaps = sets.slice(1).map((s, i) => (s.t && sets[i].t ? (s.t - sets[i].t) / 1000 - RULES.workSec : null)).filter(x => x > 0 && x < 900).sort((a, b) => a - b);
  return gaps.length ? gaps[gaps.length >> 1] : null;
}

// ---------- sessions ----------

export function sessionExercise(state, ex, s, deload, loc, ease = 0) {
  const rir = Math.min(4, weekRir(state.meso, SLOTS[ex.slot].compound) + ease);
  let t = progressionTarget(state, ex, s.sets, rir, deload, loc);
  // Tired today: same weight as last time, fewer reps, no records.
  const last = ease ? history(state, ex.id).filter(h => !h.deload).pop() : null;
  if (last && t.action !== 'down') {
    const top = Math.max(...last.sets.map(x => +x.w || 0)), work = last.sets.filter(x => (+x.w || 0) === top);
    const reps = t.reps.map((_, i) => { const x = work[Math.min(i, work.length - 1)]; return Math.max(1, x.reps + (+x.rir || 0) - rir); });
    const fits = weightSteps(state, ex, loc)?.every(w => w < top) ? null : top;
    if (fits != null) t = { ...t, level: last.level, weight: top, reps, action: 'ease', upgrade: null, note: 'Same weight, fewer reps today.' };
  }
  return {
    slot: s.slot, muscle: s.muscle, k: s.k, si: s.si ?? null, exId: ex.id, rir, level: t.level, target: t, ...(s.why ? { why: s.why } : {}),
    sets: t.reps.map(r => ({ w: t.weight, reps: r, rir, done: false })),
  };
}

// What a readiness reading changes today. Ratings steer the session, never the weekly target.
export function easeFor(r) {
  if (r >= 0.7) return { cut: 0, ease: 0 };
  if (r >= 0.5) return { cut: 0.25, ease: 1, why: 'Not fully recovered: a set less, a rep further from failure.' };
  return { cut: 0.5, ease: 2, why: 'Still tired: half the sets today, well short of failure.' };
}

// Sets for the current phase. An easy week does about half. The second calibration week changes each
// muscle's sets by one: only different doses show whether a muscle is hit harder per set or takes longer to
// recover. Priority muscles get one more; once the session is full, low-priority muscles get one less.
function phaseSets(state, list) {
  if (isDeload(state.meso)) return list.map(x => ({ ...x, sets: Math.max(1, Math.round(x.sets * EFFORT.easySets)) }));
  if (!isCalibrating(state.meso) || state.meso.week !== 2) return list;
  const out = list.map(x => ({ ...x })), limit = state.profile.sessionMinutes + 2;
  const time = () => dayMinutes({ slots: out.map(x => ({ slot: (x.s || x).slot, sets: x.sets })) });
  const todo = [...new Set(out.map(x => x.muscle))].sort((a, b) => TIERS[state.priorities[a]].rank - TIERS[state.priorities[b]].rank);
  while (todo.length) {
    const x = out.find(o => o.muscle === todo[0]);
    x.sets++;
    if (time() <= limit) { todo.shift(); continue; }
    x.sets--;
    const m = todo.pop(), y = out.filter(o => o.muscle === m).sort((p, q) => q.sets - p.sets)[0];
    if (y.sets > RULES.minSets) y.sets--;
  }
  return out;
}
// A plan day as it would be trained now.
export const dayNow = (state, dayIndex) => ({ ...state.plan.days[dayIndex], slots: phaseSets(state, state.plan.days[dayIndex].slots) });

// ready: { muscle: 0–1 } from the check before the workout. minutes: today's time, if shorter than usual.
export function createSession(state, dayIndex, loc, { ready = {}, minutes = null } = {}) {
  const day = state.plan.days[dayIndex];
  const deload = isDeload(state.meso);
  let list = phaseSets(state, dayExercises(state, dayIndex, loc).map(({ s, ex, sets, index }) => ({ s, ex, sets, index, muscle: s.muscle })));
  const now = readiness(state);
  const start = {};
  for (const m of new Set(list.map(x => x.s.muscle))) start[m] = Math.round((ready[m] ?? now[m]) * 100) / 100;
  if (!deload && !isCalibrating(state.meso)) {
    list = list.map(x => {
      const e = ready[x.s.muscle] == null ? { cut: 0, ease: 0 } : easeFor(ready[x.s.muscle]);
      return { ...x, sets: Math.max(1, Math.round(x.sets * (1 - e.cut) - (e.cut === 0.25 ? 0.01 : 0))), ease: e.ease, why: e.why };
    });
  }
  if (minutes) list = fitMinutes(state, list, minutes);
  const exercises = list.map(({ s, ex, sets, index, ease, why }) => sessionExercise(state, ex, { ...s, sets, si: index, why }, deload, loc, ease));
  return {
    id: uid(), startedAt: Date.now(), dayIndex, dayName: day.name, loc, meso: state.meso.number, week: state.meso.week, phase: state.meso.phase,
    deload, planWeek: state.planWeek.index, ready: start, rated: Object.keys(ready), minutes, exercises,
  };
}

// Short on time: shave sets, then drop exercises, lowest priority first.
function fitMinutes(state, list, minutes) {
  const time = l => RULES.warmup + l.reduce((t, x) => t + RULES.setup + x.sets * setMinutes(x.s), 0);
  const rank = x => TIERS[state.priorities[x.s.muscle]]?.rank ?? 3;
  let out = list.map(x => ({ ...x }));
  while (time(out) > minutes && out.length > 1) {
    const trim = out.filter(x => x.sets > RULES.minSets).sort((a, b) => rank(b) - rank(a) || b.sets - a.sets)[0];
    if (trim) { trim.sets--; continue; }
    const drop = [...out].sort((a, b) => rank(b) - rank(a) || (SLOTS[a.s.slot].compound - SLOTS[b.s.slot].compound))[0];
    out = out.filter(x => x !== drop);
  }
  return out;
}

// ---------- volume ----------

export function volumeOf(entries) {
  const v = {};
  for (const e of entries) {
    const ex = EXERCISE[e.exId];
    if (!ex) continue;
    const n = e.sets.filter(s => s.done !== false && s.reps > 0).length;
    if (!n) continue;
    for (const [m, f] of Object.entries(exerciseMap(ex))) v[m] = (v[m] || 0) + n * f;
  }
  return v;
}

export function weekEntries(state, planWeek) {
  const entries = state.sessions.filter(s => s.planWeek === planWeek).flatMap(s => s.exercises);
  if (state.active && state.active.planWeek === planWeek) entries.push(...state.active.exercises);
  return entries;
}

export const weekVolume = (state, planWeek) => volumeOf(weekEntries(state, planWeek));

// Sessions this week in which a muscle was a prime mover for at least one set.
export function weekFrequency(state, planWeek) {
  const f = {};
  const sessions = state.sessions.filter(s => s.planWeek === planWeek);
  if (state.active && state.active.planWeek === planWeek) sessions.push(state.active);
  for (const s of sessions) {
    const hit = new Set();
    for (const e of s.exercises) {
      const ex = EXERCISE[e.exId];
      if (!ex || !e.sets.some(x => x.done !== false && x.reps > 0)) continue;
      for (const [m, w] of Object.entries(exerciseMap(ex))) if (w >= 1) hit.add(m);
    }
    hit.forEach(m => { f[m] = (f[m] || 0) + 1; });
  }
  return f;
}

export function volumeHistory(state) {
  const byWeek = new Map();
  for (const s of state.sessions) {
    if (!byWeek.has(s.planWeek)) byWeek.set(s.planWeek, { week: s.planWeek, entries: [], targets: s.targets || {}, meso: s.meso, mesoWeek: s.week });
    const w = byWeek.get(s.planWeek);
    w.entries.push(...s.exercises);
    if (s.targets) w.targets = s.targets;
  }
  return [...byWeek.values()].sort((a, b) => a.week - b.week).map(w => ({ ...w, vol: volumeOf(w.entries) }));
}

// ---------- after a session ----------

export function sessionPRs(state, session) {
  const prs = [];
  for (const e of session.exercises) {
    const ex = EXERCISE[e.exId];
    const hist = history(state, e.exId);
    if (!ex || !hist.length) continue;
    const best = Math.max(...hist.map(h => exposureScore(state, ex, h.sets)));
    const now = exposureScore(state, ex, e.sets);
    if (now > best * 1.001) prs.push({ exId: e.exId, name: ex.name, now, best });
  }
  return prs;
}

// A "dip" = at least half of the comparable exercises got clearly worse than last time.
export function sessionTrend(state, session) {
  let compared = 0, dropped = 0;
  for (const e of session.exercises) {
    const ex = EXERCISE[e.exId];
    if (!ex) continue;
    const prev = history(state, e.exId).filter(h => !h.deload).pop();
    if (!prev || prev.level !== (e.level || 0)) continue;
    compared++;
    if (exposureScore(state, ex, e.sets) < exposureScore(state, ex, prev.sets) * 0.97) dropped++;
  }
  return { compared, dropped, dip: compared >= 2 && dropped / compared >= 0.5 };
}

// Exposures since the exercise last improved (same technique level, easy weeks ignored).
export function stallCount(state, exId) {
  const ex = EXERCISE[exId];
  let best = -Infinity, level = -1, since = 0;
  for (const h of history(state, exId).filter(x => !x.deload)) {
    const sc = exposureScore(state, ex, h.sets);
    if (h.level !== level || sc > best * 1.005) { best = h.level !== level ? sc : Math.max(best, sc); level = h.level; since = 0; } else since++;
  }
  return since;
}

// Exercises you flagged for joint pain at least twice in the last 6 weeks.
export function painful(state) {
  const n = {};
  for (const s of state.sessions) {
    if (Date.now() - new Date(s.date) > 42 * DAY) continue;
    for (const id of s.painEx || []) n[id] = (n[id] || 0) + 1;
  }
  return Object.keys(n).filter(id => n[id] >= 2);
}

// ---------- weekly review: strength trend decides the sets ----------

// Strength change per week for a muscle over recent weeks, from its direct exercises (0.01 = +1%/week).
// perWeek is the estimate after weighing the noisy log against normal progress; below(x) = P(true change < x).
export function strengthTrend(state, m, days = REVIEW.window) {
  const from = Date.now() - days * DAY, by = {};
  for (const s of state.sessions) {
    const t = new Date(s.date).getTime();
    if (t < from || s.deload) continue;
    for (const e of s.exercises) {
      const ex = EXERCISE[e.exId];
      if (!ex || exerciseMap(ex)[m] !== 1) continue;
      const sc = exposureScore(state, ex, e.sets);
      if (sc > 0) (by[`${ex.id}:${e.level || 0}`] ??= []).push({ t: t / (7 * DAY), y: Math.log(sc) });
    }
  }
  let num = 0, den = 0, n = 0, span = 0, res = 0, groups = 0;
  const fits = [];
  for (const pts of Object.values(by)) {
    if (pts.length < 2) continue;
    const mt = pts.reduce((a, p) => a + p.t, 0) / pts.length, my = pts.reduce((a, p) => a + p.y, 0) / pts.length;
    for (const p of pts) { num += (p.t - mt) * (p.y - my); den += (p.t - mt) ** 2; fits.push([p.t - mt, p.y - my]); }
    n += pts.length; groups++;
    span = Math.max(span, Math.max(...pts.map(p => p.t)) - Math.min(...pts.map(p => p.t)));
  }
  if (!den) return null;
  const slope = num / den, { prior, noise } = REVIEW;
  for (const [t, y] of fits) res += (y - slope * t) ** 2;
  // Measurement noise: what the points show, mixed with the usual size (worth 6 points).
  const sigma2 = (res + 6 * noise ** 2) / (Math.max(0, n - groups - 1) + 6), se2 = sigma2 / den;
  const w = prior.sd ** 2 / (prior.sd ** 2 + se2), mean = prior.mean + w * (slope - prior.mean), sd = Math.sqrt(prior.sd ** 2 * (1 - w));
  return { perWeek: mean, sd, raw: slope, n, weeks: span, below: x => phi((x - mean) / sd) };
}

// How recovered was the muscle when its recent sessions started? Mean of 0–1 readings.
function startReadiness(state, m, days = 21) {
  const from = Date.now() - days * DAY;
  const v = state.sessions.filter(s => new Date(s.date) > from && s.ready?.[m] != null).map(s => s.ready[m]);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

// Decide each muscle's weekly sets. Returns [{ m, from, to, why }] and applies them to state.offsets.
export function reviewWeek(state, now = Date.now()) {
  if (isDeload(state.meso) || isCalibrating(state.meso)) return [];
  const targets = weeklyTargets(state), found = [];
  for (const { id: m } of MUSCLES) {
    const tier = TIERS[state.priorities[m]];
    if (!tier?.sets) continue;
    const last = [...state.adaptLog].reverse().find(a => a.m === m);
    if (last && now - last.t < REVIEW.wait * DAY) continue;
    const trend = strengthTrend(state, m);
    if (!trend || trend.n < REVIEW.minExposures || trend.weeks < REVIEW.minWeeks) continue;
    const ready = startReadiness(state, m) ?? READY, from = targets[m], falling = trend.below(REVIEW.falling), flat = trend.below(REVIEW.flat);
    const weeks = Math.round(trend.weeks);
    if (falling > REVIEW.sure) {
      // Weaker and tired: too much. Weaker but recovered: something else is going on, so leave the sets alone.
      if (ready < 0.8) found.push({ m, step: -Math.max(1, Math.round(from * 0.2)), p: falling, rank: -1, why: `Strength has fallen for ${weeks} weeks and it wasn’t recovered between sessions.` });
    } else if (flat > REVIEW.sureFlat && falling < 0.35 && ready >= 0.8 && state.priorities[m] !== 'maintain') {
      found.push({ m, step: 2, p: flat, rank: tier.rank, why: `Strength hasn’t grown for ${weeks} weeks although it was recovered.` });
    }
  }
  const out = [];
  for (const { m, step, why } of found.sort((a, b) => a.rank - b.rank || b.p - a.p)) {
    if (step > 0 && out.filter(o => o.to > o.from).length >= REVIEW.maxChanges) continue;
    const before = state.offsets[m] || 0;
    state.offsets[m] = before + step;
    const to = weeklyTargets(state)[m];
    if (to === targets[m]) { state.offsets[m] = before; continue; }
    out.push({ t: now, week: state.planWeek.index, m, from: targets[m], to, why });
  }
  if (out.length) {
    state.adaptLog = [...state.adaptLog, ...out].slice(-120);
    applyChanges(state, out);
  }
  return out;
}
// Put changed targets into the running plan without touching anything else, so your routine stays put.
// When no day has time left, the plan is rebuilt instead, unless you edited it yourself.
export function applyChanges(state, changes) {
  const room = (d, s) => dayMinutes(d) + setMinutes(s) <= state.profile.sessionMinutes + 2;
  let full = false;
  for (const { m, from, to } of [...changes].sort((a, b) => (a.to - a.from) - (b.to - b.from))) {
    for (let left = to - from; left !== 0; left -= Math.sign(left)) {
      const list = state.plan.days.flatMap(d => d.slots.filter(s => s.muscle === m).map(s => ({ d, s })));
      const dayLoad = x => x.d.slots.filter(s => s.muscle === m).reduce((t, s) => t + s.sets, 0);
      const pick = left > 0
        ? list.filter(x => x.s.sets < RULES.maxSets + 1 && room(x.d, x.s)).sort((a, b) => dayLoad(a) - dayLoad(b) || a.s.sets - b.s.sets)[0]
        : list.filter(x => x.s.sets > 1).sort((a, b) => dayLoad(b) - dayLoad(a) || b.s.sets - a.s.sets)[0];
      if (!pick) { full ||= left > 0; break; }
      pick.s.sets += Math.sign(left);
    }
  }
  if (full && !state.plan.edited) rebuildPlan(state);
}

// Should the next week be easy? Reasons from the log, strongest first. Empty = keep going.
export function easyWeekReasons(state) {
  if (isDeload(state.meso) || isCalibrating(state.meso)) return [];
  const out = [];
  if ((state.fatigue || 0) >= 2) out.push('Your performance dropped in two workouts in a row.');
  const since = Date.now() - 8 * DAY;
  const rated = state.recovery.filter(r => r.t > since);
  const low = rated.filter(r => r.v < 0.5);
  if (rated.length >= 6 && low.length / rated.length >= 0.5) out.push('Most muscles have felt tired for a week.');
  const falling = MUSCLES.filter(({ id }) => { const t = strengthTrend(state, id); return t && t.n >= REVIEW.minExposures && t.weeks >= 2.5 && t.below(REVIEW.falling) > 0.6; });
  if (falling.length >= 4) out.push(`Strength is probably falling in ${falling.length} muscles.`);
  if (!out.length && state.meso.week > REVIEW.maxWeeks) out.push(`You’ve trained hard for ${state.meso.week - 1} weeks in a row.`);
  return out;
}

// ---------- moving through the weeks ----------

// The best day to train next: the most recovered of this week's remaining days.
export function nextDay(state, t = Date.now()) {
  const n = daysPerWeek(state);
  const open = Array.from({ length: n }, (_, i) => i).filter(i => !state.planWeek.done.includes(i));
  if (!open.length) return 0;
  const r = readiness(state, t);
  const score = i => dayReadiness(state, i, r);
  // In order unless another remaining day is clearly better recovered.
  return open.reduce((a, b) => (score(b) > score(a) + 0.08 ? b : a));
}

// Readiness of a day: its muscles' readiness, weighted by sets.
export function dayReadiness(state, dayIndex, r = readiness(state)) {
  const slots = state.plan.days[dayIndex]?.slots || [];
  const n = slots.reduce((t, s) => t + s.sets, 0);
  return n ? slots.reduce((t, s) => t + s.sets * r[s.muscle], 0) / n : 1;
}

export function startCalibration(state) {
  // Calibration belongs to the block it leads into.
  state.meso = { number: state.meso.number + (state.sessions.length && !isCalibrating(state.meso) ? 1 : 0), week: 1, phase: 'calibration', startedAt: Date.now() };
  state.fatigue = 0;
  state.planWeek = { index: state.planWeek.index + (state.planWeek.done.length ? 1 : 0), done: [] };
  rebuildPlan(state);
}

export function startMeso(state, calibrated = false) {
  state.meso = { number: state.meso.number + (calibrated ? 0 : 1), week: 1, phase: 'build', startedAt: Date.now() };
  state.fatigue = 0;
  // A plan you edited yourself stays as it is, unless calibration has just produced new numbers.
  if (calibrated || !state.plan?.edited) rebuildPlan(state); else ensurePlan(state);
}

export function startDeload(state) {
  state.meso = { ...state.meso, phase: 'easy' };
  state.fatigue = 0;
}

// Close the week. Returns what changed so the app can explain it.
export function advanceWeek(state) {
  const out = { changes: [], calibrated: false };
  state.planWeek = { index: state.planWeek.index + 1, done: [] };
  if (isDeload(state.meso)) startMeso(state);
  else if (isCalibrating(state.meso)) {
    if (state.meso.week < CALIBRATION_WEEKS) state.meso.week++;
    else { state.calibratedAt = Date.now(); startMeso(state, true); out.calibrated = true; }
  } else {
    out.changes = reviewWeek(state);
    state.meso.week++;
  }
  return out;
}

export function completeDay(state, dayIndex) {
  if (!state.planWeek.done.includes(dayIndex)) state.planWeek.done.push(dayIndex);
  return state.planWeek.done.length >= daysPerWeek(state) ? advanceWeek(state) : null;
}

export const trainingToday = state => weekdaysOf(state).includes((new Date().getDay() + 6) % 7);
