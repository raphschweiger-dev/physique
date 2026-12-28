// Per-muscle recovery model. Learns how fast YOU recover from two things: how recovered you say a
// muscle feels, and how you perform the next time you train it.
//
// Fatigue of muscle m at time t (0 = fresh, 1 = wrecked), an impulse-response model:
//   F(t) = Σ over past sessions  A·a · (1 − e^(−n/N0)) · e^(−Δt/(τ0·k))
// n is the session's dose for the muscle (hard sets, weighted by effort and helper credit).
// Two personal numbers per muscle: a = how hard a set hits you, k = how slowly it fades.
// Their posterior is computed on a grid. Muscles share a personal average (partial pooling), so data
// on one muscle also informs the ones you haven't rated yet.
//
// The form of the curve and the spreads below are modelling choices, not study results. tests/ checks on
// simulated lifters that the model finds their true numbers and that its ranges are honest.
import { MUSCLES, SLOTS, RECOVERY } from './data.js';
import { EXERCISE } from './library.js';

const HOUR = 36e5, DAY = 24 * HOUR;
export const A = 0.85;          // fatigue ceiling of one very big session
export const N0 = 6;            // sets at which a session reaches 63% of that ceiling
const LOOKBACK = 14 * DAY;      // older sessions no longer matter for today's fatigue
const HALF_LIFE = 56 * DAY;     // older observations count less, so the estimate can move with you
const NOVELTY_GAP = 42 * DAY;   // repeated-bout effect: a new or long-lost exercise hits harder
const NOVELTY = 1.25;
const PERF_LOSS = 0.3;          // strength lost at full fatigue, links performance to readiness
const PERF_SD = 0.05;           // day-to-day noise of estimated strength (log scale)
export const READY = 0.85;      // "recovered enough to train hard"
export const TYPICAL = 6;       // sets used when quoting "hours to recover"

const SD_PERSON = { a: 0.2, k: 0.3 };        // how much people differ overall (log scale)
const SD_MUSCLE = { a: 0.2, k: 0.25 };       // how much one person's muscles differ from each other
const TEMPER = 0.6;                          // ratings on nearby days share your mood and sleep, so each counts less than one
const LAPSE = 0.04;                          // share of ratings that are simply off (wrong tap, bad day)
const SIGMAS = [0.08, 0.12, 0.17, 0.24];     // how noisy your ratings are; learned from the log
const CEILINGS = [0.8, 0.86, 0.92, 0.98];     // where your answers sit when you are fully rested; also learned
const range = (lo, hi, n) => Array.from({ length: n }, (_, i) => lo + (hi - lo) * i / (n - 1));
const GRID_A = range(Math.log(0.45), Math.log(2.2), 13);
const GRID_K = range(Math.log(0.35), Math.log(3), 21);
const NK = GRID_K.length, NG = GRID_A.length * NK;

// The recovery question: five answers, each standing for a band of readiness.
export const RATINGS = [
  { v: 0.1, label: 'Wrecked', hint: 'Sore or weak, training it would be pointless' },
  { v: 0.35, label: 'Tired', hint: 'Clearly not itself yet' },
  { v: 0.6, label: 'Halfway', hint: 'Could train it, but with less' },
  { v: 0.8, label: 'Almost', hint: 'A little left from last time' },
  { v: 1, label: 'Fresh', hint: 'Ready for a hard session' },
];
const EDGES = [-Infinity, 0.225, 0.475, 0.7, 0.9, Infinity];
const binOf = v => { let b = 0; while (v >= EDGES[b + 1]) b++; return b; };

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const effortWeight = rir => (rir <= 0 ? 1.25 : rir <= 1 ? 1.1 : rir <= 2 ? 1 : rir <= 3 ? 0.85 : 0.6);
const hit = n => 1 - Math.exp(-n / N0);
const creditOf = ex => ex.map || SLOTS[ex.slot].map;
const timeOf = s => s.startedAt || new Date(s.date).getTime();
const tau0 = m => RECOVERY[m].hours / Math.log((A * hit(TYPICAL)) / (1 - READY));
export const baseTau = tau0;

// ---------- doses and observations from the log ----------

// { muscle: [{ t, n, novel }] } in time order. Includes the workout in progress. novel = share of new exercises.
export function doses(state) {
  const out = Object.fromEntries(MUSCLES.map(m => [m.id, []]));
  const seen = {};
  const sessions = [...state.sessions].sort((a, b) => timeOf(a) - timeOf(b));
  if (state.active) sessions.push(state.active);
  for (const s of sessions) {
    const t = timeOf(s), per = {}, fresh = {};
    for (const e of s.exercises) {
      const ex = EXERCISE[e.exId];
      if (!ex) continue;
      const sets = e.sets.filter(x => x.done !== false && x.reps > 0);
      if (!sets.length) continue;
      const novel = !(seen[ex.id] && t - seen[ex.id] < NOVELTY_GAP);
      seen[ex.id] = t;
      const work = sets.reduce((sum, x) => sum + effortWeight(+x.rir || 0), 0) * (novel ? NOVELTY : 1);
      for (const [m, w] of Object.entries(creditOf(ex))) {
        per[m] = (per[m] || 0) + work * w;
        if (novel) fresh[m] = (fresh[m] || 0) + work * w;
      }
    }
    for (const [m, n] of Object.entries(per)) out[m]?.push({ t, n, novel: (fresh[m] || 0) / n });
  }
  return out;
}

// Fatigue left from doses before time t for scale a and time constant tau (both plain numbers).
function fatigue(list, t, a, tau) {
  let f = 0;
  for (let i = list.length - 1; i >= 0; i--) {
    const dt = t - list[i].t;
    if (dt <= 0) continue;
    if (dt > LOOKBACK) break;
    f += hit(list[i].n) * Math.exp(-dt / (tau * HOUR));
  }
  return Math.min(1, A * a * f);
}
const lastBefore = (list, t) => { for (let i = list.length - 1; i >= 0; i--) if (list[i].t < t) return list[i]; return null; };

const best = (ex, sets, bw) => Math.max(...sets.map(s => {
  const load = (ex.bw ? bw * ex.bw : 0) + (+s.w || 0);
  const reps = s.reps + (+s.rir || 0);
  return load > 0 ? load * (1 + reps / 30) : reps;
}));

// Performance as a recovery signal: today's estimated strength against your last two exposures. Those may
// have been done tired too, so the fit compares predicted with predicted instead of assuming they were fresh.
function performanceObs(state) {
  const out = {}, past = {};
  const bw = state.profile.bodyweight || 75;
  for (const s of [...state.sessions].sort((a, b) => timeOf(a) - timeOf(b))) {
    if (s.deload) continue;
    const t = timeOf(s);
    for (const e of s.exercises) {
      const ex = EXERCISE[e.exId];
      const sets = ex ? e.sets.filter(x => x.reps > 0) : [];
      if (!sets.length) continue;
      const key = `${ex.id}:${e.level || 0}`;
      const score = best(ex, sets, bw);
      const prev = (past[key] || []).filter(p => t - p.t < NOVELTY_GAP).slice(-2);
      if (prev.length) {
        const y = Math.log(score) - prev.reduce((x, p) => x + Math.log(p.score), 0) / prev.length;
        const m = Object.entries(creditOf(ex)).find(([, w]) => w === 1)?.[0];
        if (m && Number.isFinite(y)) (out[m] ??= []).push({ t, y, prev: prev.map(p => p.t) });
      }
      (past[key] ??= []).push({ t, score });
    }
  }
  return out;
}

// ---------- fitting ----------

// Student-t log-likelihood (ν = 4): one odd day can't drag the estimate far.
const logLik = z => -2.5 * Math.log(1 + (z * z) / 4);
export const phi = z => {                                    // normal CDF (Abramowitz & Stegun 7.1.26)
  if (z === Infinity) return 1;
  if (z === -Infinity) return 0;
  const x = Math.abs(z) / Math.SQRT2, t = 1 / (1 + 0.3275911 * x);
  const e = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return z > 0 ? (1 + e) / 2 : (1 - e) / 2;
};
// log P(answer b | true readiness μ) per noise level, tabulated over μ in steps of 0.005. An answer stands
// for a band, so "fresh" doesn't pretend to be exactly 100%.
const STEPS_MU = 220;
const MODELS = CEILINGS.flatMap(c => SIGMAS.map((sd, g) => ({ c, sd, g, prior: -0.5 * ((c - 0.96) / 0.07) ** 2 - 0.5 * (Math.log(sd / 0.13) / 0.4) ** 2 })));
const TABLE = SIGMAS.map(sd => RATINGS.map((_, b) => Float64Array.from({ length: STEPS_MU + 1 }, (_, i) => {
  const mu = i / 200;
  return Math.log((1 - LAPSE) * (phi((EDGES[b + 1] - mu) / sd) - phi((EDGES[b] - mu) / sd)) + LAPSE / RATINGS.length);
})));
const muIndex = mu => clamp(Math.round(mu * 200), 0, STEPS_MU);

function posterior(ll, mean, sd) {
  let max = -Infinity;
  const w = new Float64Array(NG);
  for (let idx = 0; idx < NG; idx++) {
    const a = GRID_A[(idx / NK) | 0], k = GRID_K[idx % NK];
    w[idx] = (ll ? ll[idx] : 0) - 0.5 * ((a - mean.a) / sd.a) ** 2 - 0.5 * ((k - mean.k) / sd.k) ** 2;
    if (w[idx] > max) max = w[idx];
  }
  let z = 0, ea = 0, ek = 0, va = 0, vk = 0;
  for (let idx = 0; idx < NG; idx++) z += (w[idx] = Math.exp(w[idx] - max));
  for (let idx = 0; idx < NG; idx++) {
    const a = GRID_A[(idx / NK) | 0], k = GRID_K[idx % NK], p = (w[idx] /= z);
    ea += p * a; ek += p * k; va += p * a * a; vk += p * k * k;
  }
  return { w, ea, ek, va: va - ea * ea, vk: vk - ek * ek, logZ: max + Math.log(z) };
}

// Hours until readiness is back to `level` after one session of n sets, for given a and tau.
const hoursFor = (a, tau, n, level = READY) => Math.max(0, tau * Math.log((A * a * hit(n)) / (1 - level)));

function summarise(post, base) {
  const hs = Array.from(post.w, (p, idx) => ({
    p, h: hoursFor(Math.exp(GRID_A[(idx / NK) | 0]), base * Math.exp(GRID_K[idx % NK]), TYPICAL),
  })).sort((x, y) => x.h - y.h);
  let c = 0, lo = hs[0].h, hi = hs[hs.length - 1].h, mean = 0, sq = 0, gotLo = false, gotHi = false;
  for (const { p, h } of hs) {
    c += p; mean += p * h; sq += p * h * h;
    if (!gotLo && c >= 0.1) { lo = h; gotLo = true; }
    if (!gotHi && c >= 0.9) { hi = h; gotHi = true; }
  }
  return { hours: mean, lo, hi, sd: Math.sqrt(Math.max(0, sq - mean * mean)) };
}

const TOTAL = { a: Math.hypot(SD_PERSON.a, SD_MUSCLE.a), k: Math.hypot(SD_PERSON.k, SD_MUSCLE.k) };
const PRIOR = Object.fromEntries(MUSCLES.map(({ id }) => [id, summarise(posterior(null, { a: 0, k: 0 }, TOTAL), tau0(id))]));

let cache = { key: null, fit: null };
const cacheKey = s => [s.sessions.length, s.sessions[s.sessions.length - 1]?.id, s.recovery.length,
  s.recovery[s.recovery.length - 1]?.t, s.recovery[s.recovery.length - 1]?.v, s.profile.bodyweight, Math.floor(Date.now() / DAY)].join('|');

// The personal estimate per muscle: { muscles: { id: { a, tau, hours, lo, hi, n, conf } }, person, ceiling }.
export function fit(state) {
  const key = cacheKey(state);
  if (cache.key === key) return cache.fit;
  const now = Date.now();
  const D = doses({ ...state, active: null });
  const perf = performanceObs(state);
  const ratings = {};
  for (const r of state.recovery) (ratings[r.m] ??= []).push(r);
  const weight = t => 0.5 ** ((now - t) / HALF_LIFE);

  // Log-likelihood grids per muscle, once for each way of answering (ceiling × noise).
  const ll = MODELS.map(() => ({})), count = {};
  for (const { id } of MUSCLES) {
    const recent = t => { const d = lastBefore(D[id], t); return d && t - d.t < LOOKBACK ? d : null; };
    const rs = (ratings[id] || []).filter(r => recent(r.t));
    const ps = (perf[id] || []).filter(o => recent(o.t));
    count[id] = { ratings: (ratings[id] || []).length, used: rs.length + ps.length };
    if (!rs.length && !ps.length) continue;
    const grids = MODELS.map(() => new Float64Array(NG)), shared = new Float64Array(NG);
    const bases = t => GRID_K.map(lk => fatigue(D[id], t, 1 / A, tau0(id) * Math.exp(lk)));
    const left = (la, base) => Math.min(1, A * Math.exp(la) * base);
    for (const r of rs) {
      // Right after mostly new exercises you are sorer than usual, so those ratings say less about your normal.
      const w = weight(r.t) * TEMPER * (recent(r.t).novel > 0.5 ? 0.5 : 1), b = binOf(r.v), base = bases(r.t);
      const rows = TABLE.map(t => t[b]);
      for (let i = 0; i < GRID_A.length; i++) for (let j = 0; j < NK; j++) {
        const ready = 1 - left(GRID_A[i], base[j]), idx = i * NK + j;
        for (let q = 0; q < CEILINGS.length; q++) {
          const mu = muIndex(CEILINGS[q] * ready);
          for (let g = 0; g < SIGMAS.length; g++) grids[q * SIGMAS.length + g][idx] += w * rows[g][mu];
        }
      }
    }
    for (const o of ps) {
      const w = weight(o.t) * TEMPER, base = bases(o.t), before = o.prev.map(bases);
      const str = f => Math.log(1 - PERF_LOSS * f);
      for (let i = 0; i < GRID_A.length; i++) for (let j = 0; j < NK; j++) {
        const pred = str(left(GRID_A[i], base[j])) - before.reduce((t, b) => t + str(left(GRID_A[i], b[j])), 0) / before.length;
        shared[i * NK + j] += w * logLik((o.y - pred) / PERF_SD);
      }
    }
    grids.forEach((x, q) => { for (let i = 0; i < NG; i++) x[i] += shared[i]; ll[q][id] = x; });
  }

  // Your average across muscles (EM), with its own uncertainty. Done per way of answering;
  // the most plausible one is kept.
  const withData = Object.keys(ll[0]);
  const pool = L => {
    const person = { a: 0, k: 0, va: SD_PERSON.a ** 2, vk: SD_PERSON.k ** 2 };
    let logZ = 0;
    for (let it = 0; it < 10 && withData.length; it++) {
      let sa = 0, sk = 0, ia = 1 / SD_PERSON.a ** 2, ik = 1 / SD_PERSON.k ** 2;
      logZ = 0;
      for (const id of withData) {
        const p = posterior(L[id], person, SD_MUSCLE);
        // How much this muscle can tell about the average: little if its own data are thin.
        const ea = SD_MUSCLE.a ** 2 / Math.max(1e-3, 1 - p.va / SD_MUSCLE.a ** 2), ek = SD_MUSCLE.k ** 2 / Math.max(1e-3, 1 - p.vk / SD_MUSCLE.k ** 2);
        ia += 1 / ea; ik += 1 / ek;
        sa += p.ea; sk += p.ek; logZ += p.logZ;
      }
      person.a = (sa / SD_MUSCLE.a ** 2) / (withData.length / SD_MUSCLE.a ** 2 + 1 / SD_PERSON.a ** 2);
      person.k = (sk / SD_MUSCLE.k ** 2) / (withData.length / SD_MUSCLE.k ** 2 + 1 / SD_PERSON.k ** 2);
      person.va = 1 / ia; person.vk = 1 / ik;
    }
    logZ -= 0.5 * (person.a / SD_PERSON.a) ** 2 + 0.5 * (person.k / SD_PERSON.k) ** 2;
    return { person, logZ };
  };
  const { person, q } = MODELS.map((m, i) => { const p = pool(ll[i]); return { ...p, q: i, s: p.logZ + m.prior }; }).reduce((x, y) => (y.s > x.s ? y : x));

  const spread = { a: Math.sqrt(SD_MUSCLE.a ** 2 + person.va), k: Math.sqrt(SD_MUSCLE.k ** 2 + person.vk) };
  const muscles = {};
  for (const { id } of MUSCLES) {
    const base = tau0(id), post = posterior(ll[q][id], person, spread), s = summarise(post, base), before = PRIOR[id];
    muscles[id] = {
      a: Math.exp(post.ea), tau: base * Math.exp(post.ek), hours: s.hours, lo: s.lo, hi: s.hi,
      typical: before.hours, n: count[id].used, ratings: count[id].ratings,
      conf: clamp(1 - (s.sd / s.hours) / (before.sd / before.hours), 0, 1),
      post,
    };
  }
  const out = { muscles, person: { a: Math.exp(person.a), k: Math.exp(person.k) }, ceiling: MODELS[q].c, noise: MODELS[q].sd, muscleCount: withData.length };
  cache = { key, fit: out };
  return out;
}

// ---------- using the estimate ----------

// Readiness 0–1 for every muscle at time t.
export function readiness(state, t = Date.now()) {
  const f = fit(state), D = doses(state);
  return Object.fromEntries(MUSCLES.map(({ id }) => [id, 1 - fatigue(D[id], t, f.muscles[id].a, f.muscles[id].tau)]));
}

// Hours from t until the muscle is ready to train hard again (0 = ready).
export function hoursLeft(state, m, t = Date.now(), level = READY) {
  const f = fit(state).muscles[m], list = doses(state)[m];
  if (1 - fatigue(list, t, f.a, f.tau) >= level) return 0;
  for (let h = 1; h <= 24 * 10; h++) if (1 - fatigue(list, t + h * HOUR, f.a, f.tau) >= level) return h;
  return 240;
}

// Hours to recover from a session of n sets, from the personal estimate.
export const recoveryHours = (est, n, level = READY) => hoursFor(est.a, est.tau, n, level);

// Readiness over time after one session of n sets: the curve shown in the app.
export const curve = (est, n, h) => 1 - Math.min(1, A * est.a * hit(n) * Math.exp(-h / est.tau));

// Predicted readiness when each session starts, for a week that repeats: sessions = [{ h, n }] with h in
// hours from the start of the week. Used by the planner.
export function steadyReadiness(est, sessions) {
  return sessions.map(s => {
    let f = 0;
    for (const o of sessions) for (let w = 0; w <= 2; w++) {
      const dt = s.h - o.h + w * 168;
      if (dt > 0) f += hit(o.n) * Math.exp(-dt / est.tau);
    }
    return 1 - Math.min(1, A * est.a * f);
  });
}

// The same for a fixed set of training days, made to be called many times: x = sets on each day → readiness
// at the start of each day.
export function weekModel(est, hours) {
  const k = hours.map(h => hours.map(o => [0, 1, 2].reduce((t, w) => (h - o + w * 168 > 0 ? t + Math.exp(-(h - o + w * 168) / est.tau) : t), 0) * A * est.a));
  return x => {
    const g = x.map(n => (n > 0 ? hit(n) : 0));
    return k.map(row => { let f = 0; for (let j = 0; j < g.length; j++) f += g[j] * row[j]; return f < 1 ? 1 - f : 0; });
  };
}

// Which muscles are worth asking about now: where plausible versions of you disagree most.
export function askNext(state, { max = 6, t = Date.now() } = {}) {
  const f = fit(state), D = doses(state), out = [];
  for (const { id } of MUSCLES) {
    const last = D[id][D[id].length - 1];
    if (!last || t - last.t < 12 * HOUR || t - last.t > 5 * DAY) continue;
    if (state.recovery.some(r => r.m === id && t - r.t < 14 * HOUR)) continue;
    const { post } = f.muscles[id];
    let e = 0, sq = 0;
    GRID_K.forEach((lk, j) => {
      const base = fatigue(D[id], t, 1 / A, tau0(id) * Math.exp(lk));
      GRID_A.forEach((la, i) => {
        const p = post.w[i * NK + j], r = 1 - Math.min(1, A * Math.exp(la) * base);
        e += p * r; sq += p * r * r;
      });
    });
    const spread = Math.sqrt(Math.max(0, sq - e * e));
    if (spread > 0.025) out.push({ m: id, spread });
  }
  return out.sort((x, y) => y.spread - x.spread).slice(0, max).map(x => x.m);
}

export function rate(state, m, v, t = Date.now()) {
  // A new tap within the hour corrects the last one instead of adding a second observation.
  state.recovery = state.recovery.filter(r => !(r.m === m && Math.abs(t - r.t) < HOUR));
  state.recovery.push({ t, m, v });
  if (state.recovery.length > 4000) state.recovery = state.recovery.filter(r => r.t > t - 270 * DAY).slice(-4000);
}
