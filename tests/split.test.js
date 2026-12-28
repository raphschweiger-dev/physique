import test from 'node:test';
import assert from 'node:assert/strict';
import { freshState, person, live, rng, at } from './sim.js';
import * as E from '../js/engine.js';
import * as P from '../js/planner.js';
import * as R from '../js/recovery.js';
import { MUSCLES, SPLITS } from '../js/data.js';
import { EXERCISE } from '../js/library.js';
import { migrate } from '../js/store.js';

const sessions = (days, m) => days.filter(d => d.slots.some(s => E.exerciseMap({ slot: s.slot })[m] === 1)).length;

test('every ready-made split covers every muscle and has a note', () => {
  const ids = Object.values(SPLITS).flat().map(s => s.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const [n, list] of Object.entries(SPLITS)) for (const s of list) {
    assert.equal(s.days.length, +n, s.id);
    assert.ok(s.note, s.id);
    const all = new Set(s.days.flatMap(d => d.muscles));
    assert.deepEqual(MUSCLES.map(m => m.id).filter(m => !all.has(m)), [], s.id);
  }
});

test('the split made for you is never worse than the best ready-made one and respects the time limit', () => {
  for (const days of [2, 3, 4, 5, 6]) for (const preset of ['upper', 'chest', 'balanced']) for (const minutes of [60, 90]) {
    const s = freshState({ days, preset, minutes }), ranked = P.rankSplits(s), mine = P.tailorSplit(s, ranked);
    assert.ok(mine.score >= ranked[0].score - 1e-9, `${days} ${preset} ${minutes}: ${mine.score} < ${ranked[0].score}`);
    for (const d of mine.days) {
      assert.ok(P.dayMinutes(d) <= minutes + 0.01);
      assert.ok(d.slots.length <= P.RULES.maxExercises && d.name);
    }
    assert.equal(new Set(mine.days.map(d => d.name)).size, days, 'day names are unique');
  }
});

test('a muscle is trained as often as you ask', () => {
  for (const days of [3, 4, 5, 6]) for (const f of [1, 2, 3]) {
    const s = freshState({ days, preset: 'chest' });
    s.settings.freq = { chest: f, chest_upper: f };
    const plan = E.ensurePlan(s);
    assert.equal(sessions(plan.days, 'chest'), f, `${days} days, ${f}×`);
    assert.equal(sessions(plan.days, 'chest_upper'), f, `${days} days, ${f}× upper chest`);
  }
});

test('asking for more sessions than training days gives one on every day', () => {
  const s = freshState({ days: 3, preset: 'chest' });
  s.settings.freq = { chest: 6 };
  assert.equal(sessions(E.ensurePlan(s).days, 'chest'), 3);
});

test('your own split trains what you ticked on the days you ticked', () => {
  const s = freshState({ days: 3, preset: 'balanced' });
  const days = [['chest', 'chest_upper', 'triceps', 'delts_side'], ['lats', 'upper_back', 'biceps', 'chest'], ['quads', 'hamstrings', 'glutes', 'calves', 'chest']];
  s.splits = [{ id: 'c_1', name: 'Mine', days: days.map((muscles, i) => ({ name: `D${i}`, muscles })) }];
  s.settings.split = 'c_1';
  const plan = E.ensurePlan(s);
  assert.equal(plan.split, 'c_1');
  assert.equal(P.splitName(plan, s), 'Mine');
  days.forEach((ms, i) => {
    for (const m of ms) assert.ok(plan.days[i].slots.some(x => E.exerciseMap({ slot: x.slot })[m] === 1), `${m} missing on day ${i}`);
    for (const x of plan.days[i].slots) assert.ok(ms.includes(x.muscle), `${x.muscle} was not ticked on day ${i}`);
    assert.ok(P.dayMinutes(plan.days[i]) <= 90.01);
  });
  // With another number of days the plan falls back to the split made for you.
  s.settings.daysPerWeek = 5;
  assert.equal(E.ensurePlan(s).split, P.MINE);
});

test('a split you are drawing lifts ticked muscles to maintain without touching your settings', () => {
  const s = freshState({ preset: 'chest' });
  s.priorities.neck = 'indirect';
  const st = P.withSplit(s, { days: [{ name: 'a', muscles: ['neck'] }, { name: 'b', muscles: [] }] });
  assert.equal(st.priorities.neck, 'maintain');
  assert.equal(st.settings.daysPerWeek, 2);
  assert.equal(s.priorities.neck, 'indirect');
  assert.equal(s.settings.daysPerWeek, 4);
});

test('a slow muscle can be trained less often than a fast one', () => {
  const est = k => ({ a: 1, tau: R.baseTau('chest') * k });
  assert.ok(P.maxDose(est(0.7), 48) > P.maxDose(est(1), 48) && P.maxDose(est(1), 48) > P.maxDose(est(1.5), 48));
  // What maxDose promises holds when you repeat it week after week.
  for (const k of [0.7, 1, 1.5]) {
    const n = P.maxDose(est(k), 56), ready = R.steadyReadiness(est(k), [0, 1, 2].map(i => ({ h: i * 56, n })));
    assert.ok(n >= P.RULES.cap || Math.abs(Math.min(...ready) - R.READY) < 0.01, `${k}: ${ready}`);
  }
});

test('the fast week model agrees with the steady state', () => {
  const est = { a: 1.2, tau: 30 }, hours = [0, 24, 72, 120], x = [6, 0, 4, 8];
  const fast = R.weekModel(est, hours)(x), slow = R.steadyReadiness(est, [{ h: 0, n: 6 }, { h: 72, n: 4 }, { h: 120, n: 8 }]);
  [0, 2, 3].forEach((d, i) => assert.ok(Math.abs(fast[d] - slow[i]) < 0.005, `${d}: ${fast[d]} ${slow[i]}`));
});

test('better training days are only suggested when they help', () => {
  const s = freshState({ days: 4, preset: 'chest' });
  s.settings.freq = { chest: 3, chest_upper: 3 };
  s.settings.weekdays = [0, 1, 2, 3];
  E.ensurePlan(s);
  const better = P.betterWeekdays(s, s.plan);
  assert.ok(better && better.days.length === 4 && better.gain >= 1);
  assert.ok(P.scorePlan(s, s.plan, better.days) > P.scorePlan(s, s.plan));
  s.settings.weekdays = better.days;
  assert.equal(P.betterWeekdays(s, s.plan), null);
});

test('after calibration the made-for-you split still keeps every rule', () => {
  const r = rng(11), who = person(r, { spread: 0.4 }), s = freshState({ days: 5, preset: 'chest' }), start = Date.now() - 14 * 864e5;
  at(start, () => E.startCalibration(s));
  live(s, who, r, { weeks: 2, start });
  const free = { ...s, plan: null }, ranked = P.rankSplits(free), mine = P.tailorSplit(free, ranked);
  assert.ok(mine.score >= ranked[0].score - 1e-9);
  for (const d of mine.days) assert.ok(P.dayMinutes(d) <= 90.01);
  for (const m of MUSCLES) assert.ok(Math.max(...mine.X[m.id]) <= P.RULES.hard, m.id);
});

test('old saves get the new fields, and broken splits are dropped', () => {
  const s = migrate({ version: 2, sessions: [], settings: { daysPerWeek: 4 }, splits: [{ id: 'c_1', days: [{ muscles: ['chest', 'nope'] }, {}] }, { id: 'c_2', days: [{}] }, null] });
  assert.deepEqual(s.settings.freq, {});
  assert.deepEqual(s.notes, {});
  assert.deepEqual(s.splits, [{ id: 'c_1', name: 'My split', days: [{ name: 'Day 1', muscles: ['chest'] }, { name: 'Day 2', muscles: [] }] }]);
});

test('warm-up sets stay below the working weight and plates add up', () => {
  const s = freshState();
  for (const id of ['bench_press', 'pec_deck', 'rdl', 'ez_curl']) for (const w of [20, 25, 60, 82.5, 140]) for (const warm of [true, false]) {
    const list = E.warmups(s, EXERCISE[id], w, warm, 'gym');
    assert.ok(list.length <= 3);
    list.forEach((x, i) => assert.ok(x.w > 0 && x.w < w && (!i || x.w > list[i - 1].w), `${id} ${w}: ${JSON.stringify(list)}`));
  }
  assert.deepEqual(E.platesPerSide(EXERCISE.bench_press, 82.5), [25, 5, 1.25]);
  assert.equal(E.platesPerSide(EXERCISE.bench_press, 81), null);
  assert.equal(E.platesPerSide(EXERCISE.pec_deck, 80), null);
  assert.deepEqual(E.warmups(s, EXERCISE.bench_press, '', false, 'gym'), []);
});
