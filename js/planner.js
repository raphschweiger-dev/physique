// Plan builder. Fills each candidate split set by set, always adding the set that buys the most growth
// per minute, and keeps the split that scores best for your recovery, time and priorities.
//
// Value of a week for one muscle:  priority weight · target · h(effective sets / target)
//   effective sets = Σ over sessions of  yield(sets in that session) · quality(readiness that day)
//   yield()   : sets count fully up to SOFT per session, then less and less, and nothing past HARD.
//               Muscles that each set hits harder than usual (yours, not the average) reach both sooner,
//               so they get smaller sessions on more days
//   quality() : sets done on a muscle that hasn't recovered are worth less
//   h()       : diminishing returns, reaching the target is worth the most, extra adds nothing
import {
  MUSCLES, MUSCLE, TIERS, SLOTS, MUSCLE_SLOTS, SPLITS, EXPERIENCE, WEEKDAYS,
} from './data.js';
import { fit, steadyReadiness, recoveryHours, READY } from './recovery.js';

export const RULES = {
  soft: 6,            // sets per muscle and session that count fully (helper sets as ½)
  hard: 11,           // from here, extra sets in one session show no detectable benefit (Remmert 2026)
  cap: 10,            // so the builder stops here and uses another day
  minSets: 2,         // per exercise
  maxSets: 4,
  floor: 3,           // weekly sets every muscle you train gets before anything else grows
  maxExercises: 9,    // per session
  warmup: 6,          // minutes
  setup: 1.5,         // minutes to change exercise and do feeder sets
  workSec: 40,        // one working set
};
const TIRED = 0.75;       // expected readiness below this is flagged
const SHORT = 0.85;       // below this share of its weekly target a muscle is flagged
const WEIGHT = { priority: 3, grow: 1.8, maintain: 1, indirect: 0 };
const FLOOR_WEIGHT = 5;   // the first few sets of any muscle beat extra sets for a priority muscle

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
// Personal session dose: 1 = typical, below 1 when a set leaves this muscle more tired than usual.
// Only ever lowers the evidence-based limits, and only as far as the app is sure. Our own rule.
export const doseScale = est => clamp(1 / (est?.a || 1), 0.65, 1);
export const sessionYield = (x, scale = 1) => {
  const soft = RULES.soft * scale, hard = RULES.hard * scale;
  if (x <= soft) return x;
  const over = Math.min(x, hard) - soft, span = hard - soft;
  return soft + over - (over * over) / (2 * span);
};
const quality = r => clamp((r - 0.4) / (READY - 0.4), 0.15, 1);
const h = r => (r >= 1 ? 1 : r * (2 - r));

// ---------- targets ----------

// Weekly sets per muscle (helper sets count ½): the tier's base, scaled by experience, plus what your
// own log has changed since (offsets). Calibration weeks use a standard, moderate dose.
export function weeklyTargets(state) {
  const mult = EXPERIENCE[state.profile.experience]?.mult ?? 1;
  const out = {};
  for (const { id } of MUSCLES) {
    const tier = TIERS[state.priorities[id]] || TIERS.maintain;
    if (!tier.sets) { out[id] = 0; continue; }
    const base = tier.sets * mult + (state.offsets?.[id] || 0);
    out[id] = Math.round(clamp(base, tier.min * mult, tier.max * mult));
    if (state.meso?.phase === 'calibration') out[id] = Math.min(out[id], TIERS[state.priorities[id]].calib);
  }
  return out;
}

// ---------- time ----------

export const setMinutes = s => (SLOTS[s.slot].rest + RULES.workSec) / 60;
export const dayMinutes = d => RULES.warmup + d.slots.reduce((t, s) => t + RULES.setup + s.sets * setMinutes(s), 0);

// Hours from the start of the week to each training day, from the chosen weekdays.
export const dayHours = state => weekdaysOf(state).map(d => d * 24);
export function weekdaysOf(state) {
  const n = state.settings.daysPerWeek, w = state.settings.weekdays;
  return Array.isArray(w) && w.length === n ? w : WEEKDAYS[n];
}

// ---------- scoring ----------

function makeScorer(targets, priorities, est, hours) {
  // x[m][d] = credited sets, direct[m][d] = sets where m is the main muscle
  const value = (m, x, direct) => {
    const T = targets[m];
    if (!T) return 0;
    const sessions = [];
    x.forEach((n, d) => { if (n > 0) sessions.push({ h: hours[d], n, d }); });
    if (!sessions.length) return 0;
    const ready = steadyReadiness(est[m], sessions), scale = doseScale(est[m]);
    let v = 0, dir = 0;
    sessions.forEach((s, i) => {
      const q = quality(ready[i]);
      v += sessionYield(s.n, scale) * q;
      dir += direct[s.d] * q;
    });
    const tier = TIERS[priorities[m]], w = WEIGHT[priorities[m]];
    const need = tier.minDirect * T;
    const extra = Math.max(0, x.reduce((a, b) => a + b, 0) - 1.3 * T);   // far past the target only costs recovery
    return w * T * (0.75 * h(v / T) + 0.25 * h(dir / need)) + FLOOR_WEIGHT * Math.min(v, RULES.floor) - 0.4 * w * extra;
  };
  const max = MUSCLES.reduce((t, { id }) => t + (targets[id] ? WEIGHT[priorities[id]] * targets[id] + FLOOR_WEIGHT * RULES.floor : 0), 0);
  return { value, max };
}

function fill(split, state, targets, est, cap) {
  const hours = dayHours(state), pr = state.priorities;
  const days = split.days.map((d, index) => ({ index, name: d.name, muscles: d.muscles, slots: [] }));
  const { value, max } = makeScorer(targets, pr, est, hours);
  const zero = () => days.map(() => 0);
  const X = Object.fromEntries(MUSCLES.map(m => [m.id, zero()])), D = Object.fromEntries(MUSCLES.map(m => [m.id, zero()]));
  const val = Object.fromEntries(MUSCLES.map(m => [m.id, 0]));
  const minutes = days.map(dayMinutes);

  // Change in total value when `n` sets of `slot` are added to day d (n may be negative).
  const delta = (slot, d, n) => {
    let sum = 0;
    if (n > 0 && X[SLOTS[slot].muscle][d] + n > RULES.cap) return -1;
    for (const [m, f] of Object.entries(SLOTS[slot].map)) {
      if (!targets[m]) continue;
      X[m][d] += n * f; if (f === 1) D[m][d] += n;
      sum += value(m, X[m], D[m]) - val[m];
      X[m][d] -= n * f; if (f === 1) D[m][d] -= n;
    }
    return sum;
  };
  const apply = (slot, d, n) => {
    for (const [m, f] of Object.entries(SLOTS[slot].map)) {
      X[m][d] += n * f; if (f === 1) D[m][d] += n;
      val[m] = value(m, X[m], D[m]);
    }
  };
  // Slight preference for the emptier day, so the last day of the week isn't a leftover.
  const room = d => 1 - 0.2 * (minutes[d] / cap);
  const weekHas = slot => days.some(d => d.slots.some(s => s.slot === slot));

  const grow = () => {
    let best = null;
    for (const day of days) {
      const d = day.index;
      for (const s of day.slots) {
        if (s.sets >= RULES.maxSets) continue;
        const t = setMinutes(s);
        if (minutes[d] + t > cap) continue;
        const gain = (delta(s.slot, d, 1) * room(d)) / t;
        if (gain > 0.012 && (!best || gain > best.gain)) best = { gain, s, d, n: 1, t };
      }
      if (day.slots.length >= RULES.maxExercises) continue;
      for (const m of day.muscles) {
        if (!targets[m]) continue;
        for (const slot of MUSCLE_SLOTS[m]) {
          const here = day.slots.filter(s => s.slot === slot);
          if (here.length && here.some(s => s.sets < RULES.maxSets - 1)) continue;
          if (here.length >= 2) continue;
          const t = RULES.setup + RULES.minSets * setMinutes({ slot });
          if (minutes[d] + t > cap) continue;
          // Prefer a muscle's main movement first, then movements not used yet this week.
          const main = MUSCLE_SLOTS[m][0] === slot;
          const variety = (main ? 1.15 : weekHas(MUSCLE_SLOTS[m][0]) && !weekHas(slot) ? 1.25 : 1) * (here.length ? 0.9 : 1);
          const gain = (delta(slot, d, RULES.minSets) * variety * room(d)) / t;
          if (gain > 0.012 && (!best || gain > best.gain)) best = { gain, slot, m, d, n: RULES.minSets, t };
        }
      }
    }
    if (!best) return false;
    if (best.s) best.s.sets++;
    else days[best.d].slots.push({ slot: best.slot, muscle: best.m, sets: RULES.minSets });
    apply(best.s?.slot || best.slot, best.d, best.n);
    minutes[best.d] += best.t;
    return true;
  };
  // Drop exercises that later choices made redundant, e.g. an isolation move whose muscle the compounds
  // ended up covering anyway.
  const prune = () => {
    let dropped = false;
    for (const day of days) {
      for (const s of [...day.slots]) {
        const loss = -delta(s.slot, day.index, -s.sets), t = RULES.setup + s.sets * setMinutes(s);
        if (loss / t >= 0.012) continue;
        apply(s.slot, day.index, -s.sets);
        day.slots.splice(day.slots.indexOf(s), 1);
        minutes[day.index] -= t;
        dropped = true;
      }
    }
    return dropped;
  };
  for (let round = 0; round < 4; round++) {
    for (let guard = 0; guard < 400 && grow(); guard++);
    if (!prune()) break;                      // time freed by pruning gets filled again
  }
  const total = Object.values(val).reduce((a, b) => a + b, 0);
  // Muscles whose next session comes too early cost a point each, which decides between close splits.
  const early = MUSCLES.filter(({ id }) => {
    if (!targets[id]) return false;
    const sessions = X[id].map((n, d) => ({ n, d, h: hours[d] })).filter(x => x.n > 0);
    return steadyReadiness(est[id], sessions).some((r, i) => D[id][sessions[i].d] > 0 && r < TIRED);
  }).length;
  // Muscles short of their weekly sets cost half a point, so the choice of split agrees with the plan check.
  const short = MUSCLES.filter(({ id }) => targets[id] && X[id].reduce((a, b) => a + b, 0) < targets[id] * SHORT).length;
  return { days, score: max ? Math.max(0, (100 * total) / max - early - short / 2) : 0, X, D };
}

// Order within a session: priority muscles first, big lifts before single-muscle work.
function finish(days, priorities) {
  const order = s => (SLOTS[s.slot].compound ? 0 : 10) + TIERS[priorities[s.muscle]].rank * 4
    + (MUSCLE_SLOTS[s.muscle].indexOf(s.slot)) + MUSCLES.findIndex(m => m.id === s.muscle) / 100;
  for (const d of days) {
    d.slots.sort((a, b) => order(a) - order(b));
    const seen = {};
    for (const s of d.slots) s.k = seen[s.slot] = (seen[s.slot] ?? -1) + 1;
    delete d.muscles;
  }
  return days;
}

// Every candidate split for the chosen number of days, best first.
export function rankSplits(state) {
  const targets = weeklyTargets(state), est = fit(state).muscles;
  return SPLITS[state.settings.daysPerWeek]
    .map(split => ({ split, ...fill(split, state, targets, est, state.profile.sessionMinutes) }))
    .sort((a, b) => b.score - a.score);
}

// Build a fresh plan. A split you pinned is used as is; otherwise the best one wins, but the current
// split stays unless another is clearly better, so you don't change routine for a rounding error.
export function makePlan(state) {
  const ranked = rankSplits(state);
  const pinned = ranked.find(r => r.split.id === state.settings.split);
  const current = ranked.find(r => r.split.id === state.plan?.split);
  const pick = pinned || (current && ranked[0].score - current.score < 1.5 ? current : ranked[0]);
  return {
    split: pick.split.id, daysPerWeek: state.settings.daysPerWeek, builtAt: Date.now(), score: Math.round(pick.score),
    options: ranked.map(r => ({ id: r.split.id, score: Math.round(r.score) })),
    days: finish(pick.days, state.priorities),
  };
}

export const splitName = plan => SPLITS[plan.daysPerWeek]?.find(s => s.id === plan.split)?.name || 'Custom';

// ---------- reading a plan ----------

// Credited sets per muscle and day: { muscle: [n per day] }. mapOf lets the caller use the credit of the
// exact exercise instead of the movement's default.
export function planLoad(plan, mapOf = s => SLOTS[s.slot].map) {
  const x = Object.fromEntries(MUSCLES.map(m => [m.id, plan.days.map(() => 0)]));
  plan.days.forEach((d, i) => { for (const s of d.slots) for (const [m, f] of Object.entries(mapOf(s, i))) x[m][i] += s.sets * f; });
  return x;
}

// One line per muscle: planned sets, sessions, biggest session, readiness at its hardest session.
export function planByMuscle(state, plan, mapOf) {
  const x = planLoad(plan, mapOf), est = fit(state).muscles, hours = dayHours(state), targets = weeklyTargets(state);
  return MUSCLES.map(({ id }) => {
    const sessions = x[id].map((n, d) => ({ n, d, h: hours[d] })).filter(s => s.n > 0);
    const direct = plan.days.map(d => d.slots.filter(s => (mapOf ? mapOf(s, plan.days.indexOf(d)) : SLOTS[s.slot].map)[id] === 1).reduce((t, s) => t + s.sets, 0));
    const main = sessions.filter(s => direct[s.d] > 0);
    const solid = sessions.filter(s => direct[s.d] > 0 || s.n >= 2);
    const ready = steadyReadiness(est[id], sessions);
    const lowest = main.length ? Math.min(...main.map(s => ready[sessions.indexOf(s)])) : 1;
    return {
      m: id, target: targets[id], sets: sessions.reduce((t, s) => t + s.n, 0), direct: direct.reduce((a, b) => a + b, 0),
      sessions: main.length, touched: solid.length, biggest: Math.max(0, ...sessions.map(s => s.n)), lowest,
      lowDay: main.length ? main.reduce((a, b) => (ready[sessions.indexOf(b)] < ready[sessions.indexOf(a)] ? b : a)).d : null,
      hours: recoveryHours(est[id], main.length ? Math.max(...main.map(s => s.n)) : 6),
    };
  });
}

const list = (ms, max = 4) => {
  const names = ms.map(m => MUSCLE[m].name.toLowerCase());
  return names.length > max ? `${names.slice(0, max).join(', ')} and ${names.length - max} more` : names.join(', ');
};

// The plan check: every rule the plan should satisfy, with the muscles that break it.
export function auditPlan(state, plan, { mapOf, stretch } = {}) {
  const rows = planByMuscle(state, plan, mapOf);
  const wanted = rows.filter(r => r.target > 0);
  const out = [];
  const add = (id, ok, title, detail, muscles = []) => out.push({ id, level: ok === true ? 'ok' : ok === null ? 'info' : 'warn', title, detail, muscles });

  const direct = rows.filter(r => r.direct > 0).length;
  const helped = rows.filter(r => !r.direct && r.sets > 0).length;
  const none = rows.filter(r => !r.sets);
  add('muscles', none.length ? null : true, `${direct} of ${rows.length} muscles trained directly`,
    `${helped} more get work from compound lifts.${none.length ? ` Nothing trains your ${list(none.map(r => r.m))}. Fine if you don’t care about growing ${none.length === 1 ? 'it' : 'them'}.` : ''}`, none.map(r => r.m));

  const low = wanted.filter(r => r.sets < r.target * SHORT);
  add('volume', !low.length, low.length ? `${low.length} below their weekly target` : 'Every muscle reaches its weekly sets',
    low.length ? `Short on sets: ${low.map(r => `${MUSCLE[r.m].name.toLowerCase()} ${fmt(r.sets)} of ${r.target}`).join(', ')}. More time or another day would fix it.` : `${wanted.length} muscles at 85% of target or more.`, low.map(r => r.m));

  const once = wanted.filter(r => r.touched < 2 && r.sets >= 6 && ['priority', 'grow'].includes(state.priorities[r.m]));
  add('frequency', !once.length, once.length ? `${once.length} trained only once a week` : 'Growing muscles are trained at least twice',
    once.length ? `Only one session with real work: ${list(once.map(r => r.m))}.` : 'Spreading sets over the week keeps each session productive.', once.map(r => r.m));

  const big = rows.filter(r => r.biggest > RULES.hard);
  add('session', !big.length, big.length ? 'Too many sets for one session' : `No muscle gets more than ${RULES.hard} sets in a session`,
    big.length ? `Over the useful limit: ${big.map(r => `${MUSCLE[r.m].name.toLowerCase()} ${fmt(r.biggest)}`).join(', ')}.` : `Biggest single dose: ${fmt(Math.max(...rows.map(r => r.biggest)))} sets.`, big.map(r => r.m));

  const tired = wanted.filter(r => r.sessions && r.lowest < TIRED);
  add('recovery', !tired.length, tired.length ? `${tired.length} may not be recovered in time` : 'Every muscle has time to recover',
    tired.length ? tired.map(r => `${MUSCLE[r.m].name} about ${Math.round(r.lowest * 100)}% ready on ${plan.days[r.lowDay].name}`).join(', ') + '.' : 'Based on what the app knows about your recovery so far.', tired.map(r => r.m));

  const cap = state.profile.sessionMinutes;
  const over = plan.days.filter(d => dayMinutes(d) > cap + 3);
  add('time', !over.length, over.length ? 'Some days run long' : `Every day fits in ${cap} minutes`,
    over.length ? over.map(d => `${d.name} ~${Math.round(dayMinutes(d))} min`).join(', ') : `Longest day: about ${Math.round(Math.max(...plan.days.map(dayMinutes)))} minutes including warm-up and rest.`);

  if (stretch) {
    const missing = wanted.filter(r => r.direct > 0 && state.priorities[r.m] !== 'maintain' && !stretch(r.m));
    add('stretch', !missing.length ? true : null, missing.length ? `${missing.length} without a stretch-loaded exercise` : 'Stretch-loaded work for every growing muscle',
      missing.length ? `Consider swapping one exercise for: ${list(missing.map(r => r.m))}.` : 'Each has at least one exercise that is hard in the stretched position.', missing.map(r => r.m));
  }
  return out;
}
const fmt = v => String(Math.round(v * 2) / 2);
