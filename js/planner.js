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
import { fit, steadyReadiness, weekModel, recoveryHours, READY, A, N0 } from './recovery.js';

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
export const TIRED = 0.75;       // expected readiness below this is flagged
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
  const model = Object.fromEntries(MUSCLES.filter(m => targets[m.id]).map(({ id }) => [id, weekModel(est[id], hours)]));
  // x[m][d] = credited sets, direct[m][d] = sets where m is the main muscle
  const value = (m, x, direct) => {
    const T = targets[m];
    if (!T) return 0;
    const ready = model[m](x), scale = doseScale(est[m]);
    let v = 0, dir = 0, sum = 0;
    for (let d = 0; d < x.length; d++) {
      if (!(x[d] > 0)) continue;
      const q = quality(ready[d]);
      v += sessionYield(x[d], scale) * q;
      dir += direct[d] * q;
      sum += x[d];
    }
    if (!sum) return 0;
    const tier = TIERS[priorities[m]], w = WEIGHT[priorities[m]];
    const need = tier.minDirect * T;
    const extra = Math.max(0, sum - 1.3 * T);   // far past the target only costs recovery
    return w * T * (0.75 * h(v / T) + 0.25 * h(dir / need)) + FLOOR_WEIGHT * Math.min(v, RULES.floor) - 0.4 * w * extra;
  };
  const max = MUSCLES.reduce((t, { id }) => t + (targets[id] ? WEIGHT[priorities[id]] * targets[id] + FLOOR_WEIGHT * RULES.floor : 0), 0);
  // What one muscle adds to the score of a week, 100 for a perfect week. Being trained again too early
  // costs a point and missing its weekly sets half a point, so the score agrees with the plan check.
  const points = (m, x, direct) => {
    if (!targets[m]) return 0;
    const early = model[m](x).some((r, d) => direct[d] > 0 && r < TIRED);
    const short = x.reduce((a, b) => a + b, 0) < targets[m] * SHORT;
    return (100 * value(m, x, direct)) / max - (early ? 1 : 0) - (short ? 0.5 : 0);
  };
  return { value, points };
}

// Fill a split with exercises and sets.
//   split.free : no fixed template. Every muscle may go on any day, and a search moves work between days.
//   split.must : your own split. Every muscle you ticked on a day gets work there, as far as time allows.
//   wish       : { muscle: [days] } picked for muscles you want to train a set number of times. They get work on
//                each of these days and on no other. Only a free split can follow it.
//   start      : days with exercises to begin the search from, instead of an empty week.
function fill(split, state, targets, est, cap, { wish = {}, start = null } = {}) {
  const hours = dayHours(state), pr = state.priorities;
  // Would this movement train a wished muscle directly on a day you didn't pick?
  const fits = (x, d) => Object.entries(SLOTS[x.slot].map).every(([m, f]) => f !== 1 || !wish[m] || wish[m].includes(d));
  const days = split.days.map((d, index) => ({ index, name: d.name, muscles: d.muscles, slots: (start?.[index] || []).filter(x => fits(x, index)).map(x => ({ slot: x.slot, muscle: x.muscle, sets: x.sets })) }));
  const scorer = makeScorer(targets, pr, est, hours), { value } = scorer;
  const zero = () => days.map(() => 0);
  const X = Object.fromEntries(MUSCLES.map(m => [m.id, zero()])), D = Object.fromEntries(MUSCLES.map(m => [m.id, zero()]));
  const val = Object.fromEntries(MUSCLES.map(m => [m.id, 0]));
  const add = (slot, d, n) => { for (const [m, f] of Object.entries(SLOTS[slot].map)) { X[m][d] += n * f; if (f === 1) D[m][d] += n; } };
  const apply = (slot, d, n) => { add(slot, d, n); for (const m of Object.keys(SLOTS[slot].map)) val[m] = value(m, X[m], D[m]); };
  for (const d of days) for (const x of d.slots) apply(x.slot, d.index, x.sets);
  const minutes = days.map(dayMinutes);
  const slotTime = (slot, sets) => RULES.setup + sets * setMinutes({ slot });

  // Change in total value when `n` sets of `slot` are added to day d (n may be negative).
  const delta = (slot, d, n) => {
    if (n > 0 && X[SLOTS[slot].muscle][d] + n > RULES.cap) return -1;
    let sum = 0;
    add(slot, d, n);
    for (const m of Object.keys(SLOTS[slot].map)) if (targets[m]) sum += value(m, X[m], D[m]) - val[m];
    add(slot, d, -n);
    return sum;
  };
  // Slight preference for the emptier day, so the last day of the week isn't a leftover.
  const room = d => 1 - 0.2 * (minutes[d] / cap);
  const weekHas = slot => days.some(d => d.slots.some(s => s.slot === slot));

  // A first exercise for everything you ticked in your own split, and for the days you picked for a muscle.
  const order = MUSCLES.map(m => m.id).filter(m => targets[m]).sort((a, b) => TIERS[pr[a]].rank - TIERS[pr[b]].rank);
  for (const m of order) for (const day of days) {
    const d = day.index;
    if (!(split.must ? day.muscles.includes(m) : wish[m]?.includes(d)) || D[m][d] > 0) continue;
    const options = MUSCLE_SLOTS[m].filter(slot => fits({ slot }, d));
    const slot = options.find(x => !weekHas(x)) || options[d % options.length];
    if (!slot) continue;
    const t = slotTime(slot, RULES.minSets);
    // Make room by dropping the least important exercise of the day.
    while (!split.must && day.slots.length && (minutes[d] + t > cap || day.slots.length >= RULES.maxExercises)) {
      const out = day.slots.filter(x => !x.keep).sort((p, q) => TIERS[pr[q.muscle]].rank - TIERS[pr[p.muscle]].rank || D[q.muscle][d] - D[p.muscle][d])[0];
      if (!out) break;
      apply(out.slot, d, -out.sets);
      minutes[d] -= slotTime(out.slot, out.sets);
      day.slots.splice(day.slots.indexOf(out), 1);
    }
    if (minutes[d] + t > cap || day.slots.length >= RULES.maxExercises) continue;
    day.slots.push({ slot, muscle: m, sets: RULES.minSets, keep: true });
    apply(slot, d, RULES.minSets);
    minutes[d] += t;
  }

  // Add the set that buys the most growth per minute.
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
          if (!fits({ slot }, d)) continue;
          const here = day.slots.filter(s => s.slot === slot);
          if (here.length && here.some(s => s.sets < RULES.maxSets - 1)) continue;
          if (here.length >= 2) continue;
          const t = slotTime(slot, RULES.minSets);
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
        const loss = -delta(s.slot, day.index, -s.sets), t = slotTime(s.slot, s.sets);
        if (s.keep || loss / t >= 0.012) continue;
        apply(s.slot, day.index, -s.sets);
        day.slots.splice(day.slots.indexOf(s), 1);
        minutes[day.index] -= t;
        dropped = true;
      }
    }
    return dropped;
  };
  const settle = () => {
    for (let round = 0; round < 4; round++) {
      for (let guard = 0; guard < 400 && grow(); guard++);
      if (!prune()) break;                      // time freed by pruning gets filled again
    }
  };

  // Missing a day you asked for costs so much that it only happens when there is no time.
  const points = m => scorer.points(m, X[m], D[m]) - (wish[m] ? 5 * wish[m].filter(d => !D[m][d]).length : 0);

  // Move exercises, or half their sets, to other days and swap them between days while that helps.
  const improve = () => {
    let pts = Object.fromEntries(MUSCLES.map(({ id }) => [id, points(id)])), moved = false;
    const attempt = (list, time) => {
      for (const [d, t] of time) if (minutes[d] + t > cap) return false;
      for (const [slot, d, n] of list) add(slot, d, n);
      const hit = new Set(list.flatMap(([slot]) => Object.keys(SLOTS[slot].map)));
      let gain = 0;
      const next = {};
      for (const m of hit) { next[m] = points(m); gain += next[m] - pts[m]; }
      const over = list.some(([slot, d, n]) => n > 0 && X[SLOTS[slot].muscle][d] > RULES.cap);
      if (gain < 0.15 || over) { for (const [slot, d, n] of list) add(slot, d, -n); return false; }
      Object.assign(pts, next);
      for (const [d, t] of time) minutes[d] += t;
      moved = true;
      return true;
    };
    for (let round = 0, again = true; again && round < 5; round++) {
      again = false;
      for (const from of days) for (const s of [...from.slots]) {
        const d = from.index;
        let gone = false;
        for (const to of days) {
          const e = to.index;
          if (e === d || gone || !to.muscles.includes(s.muscle) || !fits(s, e)) continue;
          const twin = to.slots.find(x => x.slot === s.slot);
          for (const n of s.sets >= 2 * RULES.minSets ? [s.sets, s.sets >> 1] : [s.sets]) {
            if (twin ? twin.sets + n > RULES.maxSets : to.slots.length >= RULES.maxExercises) continue;
            const all = n === s.sets, t = n * setMinutes(s);
            if (!attempt([[s.slot, d, -n], [s.slot, e, n]], [[d, -t - (all ? RULES.setup : 0)], [e, t + (twin ? 0 : RULES.setup)]])) continue;
            if (twin) twin.sets += n; else to.slots.push({ slot: s.slot, muscle: s.muscle, sets: n });
            if (all) { from.slots.splice(from.slots.indexOf(s), 1); gone = true; } else s.sets -= n;
            again = true;
            break;
          }
          if (gone) break;
          for (const r of to.slots) {
            if (e < d || r.slot === s.slot || !from.muscles.includes(r.muscle) || !fits(r, d)) continue;
            if (from.slots.some(x => x.slot === r.slot) || to.slots.some(x => x.slot === s.slot)) continue;
            const diff = slotTime(s.slot, s.sets) - slotTime(r.slot, r.sets);
            if (!attempt([[s.slot, d, -s.sets], [s.slot, e, s.sets], [r.slot, e, -r.sets], [r.slot, d, r.sets]], [[d, -diff], [e, diff]])) continue;
            from.slots[from.slots.indexOf(s)] = r;
            to.slots[to.slots.indexOf(r)] = s;
            gone = again = true;
            break;
          }
          if (gone) break;
        }
      }
    }
    for (const { id } of MUSCLES) val[id] = value(id, X[id], D[id]);
    return moved;
  };

  const result = () => ({
    days: days.map(d => ({ ...d, slots: d.slots.map(({ slot, muscle, sets }) => ({ slot, muscle, sets })) })),
    score: Math.max(0, MUSCLES.reduce((t, { id }) => t + points(id), 0)),
    X: structuredClone(X), D: structuredClone(D),
  });
  // The week it started from counts too, so refilling can never make it worse.
  let best = start ? result() : null;
  settle();
  const filled = result();
  if (!best || filled.score > best.score) best = filled;
  for (let round = 0; split.free && round < 3 && improve(); round++) {
    for (const last of [null, settle]) { last?.(); const r = result(); if (r.score > best.score) best = r; }
  }
  return best;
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

// Every ready-made split for the chosen number of days, best first.
export function rankSplits(state) {
  const targets = weeklyTargets(state), est = fit(state).muscles;
  return SPLITS[state.settings.daysPerWeek]
    .map(split => ({ split, ...fill(split, state, targets, est, state.profile.sessionMinutes) }))
    .sort((a, b) => b.score - a.score);
}

// A split made for one person: no template, only their recovery, priorities, time and wishes. The search
// starts from the best ready-made splits (and from the current plan, if that is already tailored), so it
// can only end up as good or better.
export const MINE = 'mine';
export function tailorSplit(state, ranked = rankSplits(state)) {
  const n = state.settings.daysPerWeek, targets = weeklyTargets(state), est = fit(state).muscles, wishes = pickDays(state, targets, est);
  const split = { id: MINE, name: 'Made for you', free: true, days: Array.from({ length: n }, (_, i) => ({ name: `Day ${i + 1}`, muscles: MUSCLES.map(m => m.id) })) };
  const run = (start, wish) => fill(split, state, targets, est, state.profile.sessionMinutes, { wish, start });
  const better = (a, b) => (b.score > a.score ? b : a);
  const starts = [null, ...ranked.slice(0, 3).map(r => r.days.map(d => d.slots))];
  const now = state.plan?.split === MINE && state.plan.daysPerWeek === n ? wishes.map(w => run(state.plan.days.map(d => d.slots), w)).reduce(better) : null;
  const best = wishes.flatMap(w => starts.map(x => run(x, w))).reduce(better);
  const pick = now && best.score - now.score < 1.5 ? now : best;
  nameDays(pick.days);
  return { split, ...pick };
}

// k of the week's n training days, as lists of day numbers.
const choose = (n, k, from = 0) => (k === 0 ? [[]] : Array.from({ length: Math.max(0, n - from) }, (_, i) => from + i).flatMap(i => choose(n, k - 1, i + 1).map(r => [i, ...r])));

// The best days for f sessions a week of one muscle: the ones that leave it most recovered.
export function bestDays(est, hours, f, weekly) {
  return choose(hours.length, f).map(days => {
    const ready = steadyReadiness(est, days.map(d => ({ h: hours[d], n: weekly / f })));
    return { days, lowest: Math.min(...ready), mean: ready.reduce((a, b) => a + b, 0) / f };
  }).sort((a, b) => b.lowest - a.lowest || b.mean - a.mean);
}

// How a muscle would cope with 1, 2, 3 … sessions a week, spreading its weekly sets over the best days.
export function frequencyTable(state, m) {
  const est = fit(state).muscles[m], hours = dayHours(state), weekly = weeklyTargets(state)[m];
  if (!weekly) return [];
  return hours.map((_, i) => ({ f: i + 1, sets: weekly / (i + 1), ...bestDays(est, hours, i + 1, weekly)[0] }));
}

// Weekdays on which a muscle could be trained f times a week and be recovered each time, changing as few of
// your training days as possible. Null when the current days are about as good.
export function weekdaysFor(state, m, f) {
  const est = fit(state).muscles[m], weekly = weeklyTargets(state)[m], now = weekdaysOf(state);
  const lowest = days => bestDays(est, days.map(d => d * 24), f, weekly)[0].lowest;
  const all = choose(7, now.length).map(days => ({ days, lowest: lowest(days), kept: days.filter(d => now.includes(d)).length }));
  const goal = Math.min(READY, Math.max(...all.map(x => x.lowest)) - 0.02);
  const best = all.filter(x => x.lowest >= goal).sort((a, b) => b.kept - a.kept || b.lowest - a.lowest)[0];
  return best.lowest - lowest(now) >= 0.05 ? best : null;
}

// Most sets per session that still leave the muscle at `goal` readiness when it is trained every `gap` hours,
// week after week.
export function maxDose(est, gap, goal = READY) {
  const left = Math.exp(-gap / est.tau), room = (1 - goal) * (1 - left) / (A * est.a * left);
  return room >= 1 ? RULES.cap : Math.min(RULES.cap, -N0 * Math.log(1 - room));
}

// Score of an existing plan on given weekdays.
export function scorePlan(state, plan, weekdays = weekdaysOf(state), base = null) {
  const est = fit(state).muscles, { x, direct } = base || planSets(plan);
  const { points } = makeScorer(weeklyTargets(state), state.priorities, est, weekdays.map(d => d * 24));
  return Math.max(0, MUSCLES.reduce((t, { id }) => t + points(id, x[id], direct[id]), 0));
}
const planSets = plan => {
  const x = planLoad(plan), direct = Object.fromEntries(MUSCLES.map(m => [m.id, plan.days.map(() => 0)]));
  plan.days.forEach((d, i) => { for (const s of d.slots) for (const [m, f] of Object.entries(SLOTS[s.slot].map)) if (f === 1) direct[m][i] += s.sets; });
  return { x, direct };
};

// Weekdays that would suit this plan better than the current ones, or null. Close calls go to the days
// that change least.
export function betterWeekdays(state, plan) {
  const now = weekdaysOf(state), base = planSets(plan), before = scorePlan(state, plan, now, base);
  const best = choose(7, now.length).map(days => ({ days, score: scorePlan(state, plan, days, base), kept: days.filter(d => now.includes(d)).length }))
    .reduce((a, b) => (b.score > a.score + 0.05 || (Math.abs(b.score - a.score) <= 0.05 && b.kept > a.kept) ? b : a));
  return best.score - before >= 1 ? { days: best.days, gain: best.score - before } : null;
}

// Muscles you want to train a set number of times (settings.freq): the two best choices of days for them.
function pickDays(state, targets, est) {
  const hours = dayHours(state), n = hours.length;
  const asked = Object.entries(state.settings.freq || {}).filter(([m, f]) => targets[m] && f > 0).map(([m, f]) => [m, Math.min(f, n)]);
  if (!asked.length) return [{}];
  return [0, 1].map(k => {
    const out = Object.fromEntries(asked.map(([m, f]) => { const c = bestDays(est[m], hours, f, targets[m]); return [m, (c[k] || c[0]).days]; }));
    // Both parts of the chest go on the same days, because every press trains both.
    if (out.chest && out.chest_upper && out.chest.length === out.chest_upper.length) out.chest_upper = out.chest;
    return out;
  });
}

// Name days after what they train most: "Push", "Legs", "Chest + Arms", with A, B when two are alike.
const KIND = {
  Push: ['chest_upper', 'chest', 'delts_front', 'delts_side', 'triceps'], Pull: ['lats', 'upper_back', 'traps', 'delts_rear', 'biceps', 'forearms', 'neck'],
  Upper: ['Chest', 'Back', 'Shoulders', 'Arms'], Lower: ['Legs', 'Core'],
};
export function nameDays(days) {
  for (const d of days) {
    const by = {}, side = { Push: 0, Pull: 0 };
    let all = 0;
    for (const x of d.slots) {
      const g = MUSCLE[x.muscle].group;
      by[g] = (by[g] || 0) + x.sets;
      all += x.sets;
      for (const k of ['Push', 'Pull']) if (KIND[k].includes(x.muscle)) side[k] += x.sets;
    }
    const share = gs => gs.reduce((t, g) => t + (by[g] || 0), 0) / (all || 1);
    const top = Object.entries(by).sort((p, q) => q[1] - p[1]).map(([g]) => (g === 'Shoulders' ? 'Delts' : g));
    d.name = !all ? 'Free day' : share(KIND.Lower) > 0.8 ? 'Lower' : side.Push / all > 0.8 ? 'Push' : side.Pull / all > 0.8 ? 'Pull'
      : share(KIND.Upper) > 0.85 && top.length > 2 && share([top[0], top[1]].map(g => (g === 'Delts' ? 'Shoulders' : g))) < 0.75 ? 'Upper' : `${top[0]}${top[1] ? ` + ${top[1]}` : ''}`;
  }
  const count = {};
  for (const d of days) count[d.name] = (count[d.name] || 0) + 1;
  const seen = {};
  for (const d of days) if (count[d.name] > 1) { const base = d.name; seen[base] = (seen[base] || 0) + 1; d.name = `${base} ${'ABCDEFG'[seen[base] - 1]}`; }
  return days;
}

// Your own splits, in the same shape as the ready-made ones.
export const ownSplits = state => (state.splits || []).map(s => ({ ...s, must: true }));
export const isOwn = state => (state.splits || []).some(s => s.id === state.settings.split && s.days.length === state.settings.daysPerWeek);
const readySplit = id => Object.values(SPLITS).flat().find(s => s.id === id);

// The state as it would be with a split you are still drawing: its number of days, and at least Maintain for
// every muscle you ticked.
export function withSplit(state, split) {
  const n = split.days.length, priorities = { ...state.priorities };
  for (const m of split.days.flatMap(d => d.muscles)) if (priorities[m] === 'indirect') priorities[m] = 'maintain';
  return { ...state, priorities, settings: { ...state.settings, daysPerWeek: n, weekdays: n === state.settings.daysPerWeek ? state.settings.weekdays : null } };
}
// Which muscles a week trains directly, as the starting point for your own split. Muscles you leave to
// compound lifts are not ticked.
export function ticksOf(state, days) {
  const wanted = m => state.priorities[m] !== 'indirect';
  return days.map(d => ({
    name: d.name,
    muscles: MUSCLES.map(m => m.id).filter(m => wanted(m) && (d.slots ? d.slots.some(s => SLOTS[s.slot].map[m] === 1) : d.muscles.includes(m))),
  }));
}
export const fillSplit = (state, split) => fill(split, state, weeklyTargets(state), fit(state).muscles, state.profile.sessionMinutes);

// Build a fresh plan. "auto" is the split made for you; a ready-made one or your own is used as is.
export function makePlan(state) {
  const n = state.settings.daysPerWeek, id = state.settings.split;
  const own = ownSplits(state).find(s => s.id === id && s.days.length === n), ready = SPLITS[n].find(s => s.id === id);
  const pick = own || ready ? { split: own || ready, ...fillSplit(state, own || ready) } : tailorSplit(state);
  return {
    split: pick.split.id, daysPerWeek: n, builtAt: Date.now(), score: Math.round(pick.score),
    days: finish(pick.days, state.priorities),
  };
}

export const splitName = (plan, state) => (plan.split === MINE ? 'Made for you' : (readySplit(plan.split) || state.splits.find(s => s.id === plan.split))?.name || 'Your own split');

// ---------- reading a plan ----------

// Credited sets per muscle and day: { muscle: [n per day] }. mapOf lets the caller use the credit of the
// exact exercise instead of the movement's default.
export function planLoad(plan, mapOf = s => SLOTS[s.slot].map) {
  const x = Object.fromEntries(MUSCLES.map(m => [m.id, plan.days.map(() => 0)]));
  plan.days.forEach((d, i) => { for (const s of d.slots) for (const [m, f] of Object.entries(mapOf(s, i))) x[m][i] += s.sets * f; });
  return x;
}

// Muscles by days: credited sets, whether the muscle is trained directly, and how ready it should be.
export function weekMatrix(state, plan, mapOf = s => SLOTS[s.slot].map) {
  const x = planLoad(plan, mapOf), est = fit(state).muscles, hours = dayHours(state), targets = weeklyTargets(state);
  return MUSCLES.map(({ id }) => {
    const ready = weekModel(est[id], hours)(x[id]);
    const cells = plan.days.map((d, i) => ({ n: x[id][i], direct: d.slots.some(s => mapOf(s, i)[id] === 1), ready: ready[i] }));
    return { m: id, target: targets[id], sets: x[id].reduce((a, b) => a + b, 0), cells };
  });
}
export const readyLevel = r => (r >= READY ? 'ok' : r >= TIRED ? 'mid' : 'low');

// What each number of training days could give you, using the best ready-made split for it.
export function compareDays(state) {
  return Object.keys(SPLITS).map(Number).map(n => {
    const s = { ...state, plan: null, settings: { ...state.settings, daysPerWeek: n, weekdays: n === state.settings.daysPerWeek ? state.settings.weekdays : null } };
    const best = rankSplits(s)[0], minutes = best.days.map(dayMinutes);
    return { n, score: best.score, longest: Math.max(...minutes), total: minutes.reduce((a, b) => a + b, 0) };
  });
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
