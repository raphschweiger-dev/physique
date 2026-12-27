// Simulated lifters with known recovery parameters, used to check that the app can find them.
import { MUSCLES, PRESETS } from '../js/data.js';
import { EXERCISE } from '../js/library.js';
import { migrate, defaultState } from '../js/store.js';
import * as E from '../js/engine.js';
import * as R from '../js/recovery.js';
import { weekdaysOf } from '../js/planner.js';

export function rng(seed) {
  let s = seed >>> 0;
  const u = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { u, n: () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u()) };
}
const HOUR = 36e5, DAY = 24 * HOUR;
const STEPS = [0.1, 0.35, 0.6, 0.8, 1];
const snap = v => STEPS.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));

export function person(r, { spread = 0.25 } = {}) {
  const ga = r.n() * 0.2, gk = r.n() * 0.25;
  return Object.fromEntries(MUSCLES.map(({ id }) => [id, { a: Math.exp(ga + r.n() * 0.2), tau: R.baseTau(id) * Math.exp(gk + r.n() * spread) }]));
}

export function freshState({ days = 4, preset = 'upper', minutes = 90 } = {}) {
  const s = migrate(defaultState());
  s.onboarded = true;
  s.settings.daysPerWeek = days;
  s.profile.sessionMinutes = minutes;
  s.profile.bodyweight = 78;
  s.priorities = { ...PRESETS[preset].priorities };
  return s;
}

const realNow = Date.now;
export function at(t, fn) { Date.now = () => t; try { return fn(); } finally { Date.now = realNow; } }

// True readiness of the simulated lifter, from the sets actually logged. wobble: some sessions take more out
// of you than the same sets did last time, which the app's model doesn't know about.
export function truth(state, who, t, wobble = 0) {
  const D = R.doses({ ...state, active: null });
  return Object.fromEntries(MUSCLES.map(({ id }, i) => {
    let f = 0;
    for (const d of D[id]) if (d.t < t) {
      const w = wobble ? Math.exp(wobble * rng(Math.floor(d.t / 1e5) * 31 + i).n()) : 1;
      f += w * (1 - Math.exp(-d.n / 6)) * Math.exp(-(t - d.t) / (who[id].tau * HOUR));
    }
    return [id, 1 - Math.min(1, 0.85 * who[id].a * f)];
  }));
}
export const trueHours = p => Math.max(0, p.tau * Math.log((0.85 * p.a * (1 - Math.exp(-1))) / 0.15));

// Live through `weeks` weeks: answer the daily question, rate before workouts, log every set.
export function live(state, who, r, { weeks = 2, noise = 0.12, ceiling = 1, daily = true, start = realNow() - weeks * 7 * DAY, gain = 0.004, compliance = 0.85, strength = {}, wobble = 0.15, mood = 0.05 } = {}) {
  let feel = 0;   // today's mood and sleep shift every rating of the day
  const rate = (m, v, t) => R.rate(state, m, snap(Math.min(1, Math.max(0, ceiling * v + feel + noise * r.n()))), t);
  const monday = start;
  for (let w = 0; w < weeks; w++) {
    const days = weekdaysOf(state);
    for (let d = 0; d < 7; d++) {
      const morning = monday + (w * 7 + d) * DAY + 8 * HOUR, gym = morning + 10 * HOUR;
      feel = mood * r.n();
      if (daily && r.u() < compliance) at(morning, () => { const tr = truth(state, who, morning, wobble); for (const m of R.askNext(state, { t: morning })) rate(m, tr[m], morning); });
      const di = days.indexOf(d);
      if (di < 0) continue;
      at(gym, () => {
        E.ensurePlan(state);
        const day = E.nextDay(state), tr = truth(state, who, gym, wobble);
        const ms = [...new Set(state.plan.days[day].slots.map(s => s.muscle))];
        for (const m of ms) rate(m, tr[m], gym);
        const ready = Object.fromEntries(ms.map(m => [m, state.recovery.filter(x => x.m === m).pop().v]));
        const a = E.createSession(state, day, 'gym', { ready });
        const session = { id: a.id, date: new Date(gym).toISOString(), startedAt: gym, dayIndex: day, loc: 'gym', planWeek: a.planWeek, week: a.week, meso: a.meso, deload: a.deload, ready: a.ready, feedback: {}, pain: [],
          exercises: a.exercises.map(e => {
            const ex = EXERCISE[e.exId], m = e.muscle;
            const cap = (strength[ex.id] ??= 60 + 40 * r.u()) * Math.exp(gain * (gym - start) / (7 * DAY)) * (1 - 0.3 * (1 - tr[m])) * Math.exp(0.025 * r.n());
            const top = ex.bw ? 78 * ex.bw : 0;
            let w = +e.sets[0].w || 0;
            if (!w && !ex.bw) w = Math.round(cap / (1 + (ex.reps[0] + ex.reps[1]) / 60) / 2.5) * 2.5;
            const load = top + w, max = ex.bw ? 12 * cap / 80 : 30 * (cap / load - 1);
            return { exId: ex.id, slot: e.slot, muscle: m, level: 0, rir: e.rir, sets: e.sets.map((_, j) => ({ w, reps: Math.max(1, Math.round(max - e.rir - j * 0.8)), rir: e.rir })) };
          }) };
        const trend = E.sessionTrend(state, session);
        state.sessions.push(session);
        state.fatigue = !session.deload && trend.dip ? state.fatigue + 1 : 0;
        E.completeDay(state, day);
      });
    }
  }
  return state;
}
