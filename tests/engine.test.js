import test from 'node:test';
import assert from 'node:assert/strict';
import { rng, person, freshState, at, live } from './sim.js';
import * as E from '../js/engine.js';
import * as P from '../js/planner.js';
import { migrate, importJSON, exportJSON } from '../js/store.js';
import { EXERCISE } from '../js/library.js';
import { REST } from '../js/data.js';

const DAY = 864e5;
const session = (id, daysAgo, sets, exId = 'bench_press', extra = {}) => ({ id, date: new Date(Date.now() - daysAgo * DAY).toISOString(), startedAt: Date.now() - daysAgo * DAY, exercises: [{ exId, slot: EXERCISE[exId].slot, muscle: 'chest', level: 0, sets }], ...extra });

test('calibration lasts two weeks, then a block starts with a new plan', () => {
  const s = freshState(), start = Date.now() - 14 * DAY;
  at(start, () => E.startCalibration(s));
  assert.ok(E.isCalibrating(s.meso));
  live(s, person(rng(7)), rng(7), { weeks: 2, start });
  assert.equal(s.meso.phase, 'build');
  assert.equal(s.meso.week, 1);
  assert.ok(s.calibratedAt && s.sessions.length === 8 && s.recovery.length > 40);
});

test('sets rarely change for lifters who keep progressing, and never by more than the rules allow', () => {
  for (const seed of [1, 2, 3]) {
    const s = freshState(), start = Date.now() - 56 * DAY;
    at(start, () => E.startCalibration(s));
    live(s, person(rng(seed)), rng(seed), { weeks: 8, start, gain: 0.008 });
    assert.ok(s.adaptLog.length <= 3, `${s.adaptLog.length} changes`);
    for (const c of s.adaptLog) assert.ok(Math.abs(c.to - c.from) <= Math.max(2, Math.round(c.from * 0.2)));
    for (const d of s.plan.days) assert.ok(P.dayMinutes(d) <= 92.5);
  }
});

test('a muscle that is recovered but flat gets two more sets, one that is progressing does not', () => {
  const run = gain => {
    const s = freshState();
    E.ensurePlan(s);
    s.meso.week = 6;
    s.sessions = Array.from({ length: 32 }, (_, i) => session(`x${i}`, 55 - i * 1.75, [{ w: 80 * (1 + gain * i * 0.25), reps: 8, rir: 1 }], i % 2 ? 'bench_press' : 'pec_deck', { ready: { chest: 0.95 } }));
    return E.reviewWeek(s).find(c => c.m === 'chest');
  };
  const flat = run(0);
  assert.equal(flat.to - flat.from, 2);
  assert.equal(run(0.012), undefined);
});

test('rest grows only after two workouts with a steep drop, and not when you already rested long', () => {
  const ex = EXERCISE.bench_press, steep = [{ w: 80, reps: 10, rir: 0 }, { w: 80, reps: 6, rir: 0 }, { w: 80, reps: 4, rir: 0 }];
  const s = freshState(), base = E.restFor(s, ex).sec;
  assert.equal(base, REST.upper);
  s.sessions = [session('a', 7, steep)];
  assert.equal(E.restFor(s, ex).sec, base);
  s.sessions.push(session('b', 4, steep));
  assert.equal(E.restFor(s, ex).sec, base + REST.step);
  const slow = steep.map((x, i) => ({ ...x, t: 1e12 + i * 300e3 }));
  s.sessions = [session('a', 7, slow), session('b', 4, slow)];
  assert.equal(E.restFor(s, ex).sec, base);
});

test('a tired muscle gets fewer sets and easier targets, others are untouched', () => {
  const s = freshState();
  E.ensurePlan(s);
  const muscle = s.plan.days[0].slots[0].muscle, normal = E.createSession(s, 0, 'gym');
  const eased = E.createSession(s, 0, 'gym', { ready: { [muscle]: 0.35 } });
  const sets = (a, f) => a.exercises.filter(f).reduce((t, e) => t + e.sets.length, 0);
  assert.ok(sets(eased, e => e.muscle === muscle) < sets(normal, e => e.muscle === muscle));
  assert.equal(sets(eased, e => e.muscle !== muscle), sets(normal, e => e.muscle !== muscle));
  assert.ok(eased.exercises.find(e => e.muscle === muscle).rir > normal.exercises.find(e => e.muscle === muscle).rir);
});

test('a shorter workout fits the time and keeps the priorities', () => {
  const s = freshState();
  E.ensurePlan(s);
  const a = E.createSession(s, 0, 'gym', { minutes: 45 });
  assert.ok(a.exercises.length >= 2 && a.exercises.length < s.plan.days[0].slots.length + 1);
  assert.ok(P.dayMinutes({ slots: a.exercises.map(e => ({ slot: e.slot, sets: e.sets.length })) }) <= 45.01);
});

test('double progression adds weight at the top of the range', () => {
  const s = freshState(), ex = EXERCISE.bench_press, hi = ex.reps[1];
  s.sessions = [session('a', 3, [{ w: 80, reps: hi, rir: 2 }, { w: 80, reps: hi, rir: 2 }])];
  const t = E.progressionTarget(s, ex, 2, 2, false, 'gym');
  assert.equal(t.action, 'weight');
  assert.ok(t.weight > 80 && t.reps[0] >= ex.reps[0]);
});

test('a version 1 save upgrades without losing anything', () => {
  const v1 = {
    onboarded: true, profile: { experience: 'advanced', sessionMinutes: 75, bodyweight: 80 }, settings: { daysPerWeek: 4, home: { bar: true, db: [10], kb: [16] } },
    priorities: { chest: 'priority', lats: 'maintain' }, meso: { number: 3, week: 4, offsets: { chest: 2 }, startedAt: 1 }, planWeek: { index: 11, done: [0, 1] },
    exPrefs: { 'gym:4:0:chest_press:0': 'bench_press', 'gym:4:1:squat:0': 'nonsense' }, sessions: [session('a', 3, [{ w: 80, reps: 8, rir: 1 }])], active: null, measurements: [{ date: 'x', waist: 80 }],
  };
  const s = migrate(JSON.parse(JSON.stringify(v1)));
  assert.equal(s.version, 2);
  assert.deepEqual(s.offsets, { chest: 2 });
  assert.equal(s.meso.phase, 'build');
  assert.deepEqual(s.exPrefs, { 'gym:chest_press': ['bench_press'] });
  assert.equal(s.sessions.length, 1);
  assert.equal(s.priorities.chest, 'priority');
  assert.equal(s.priorities.neck, 'indirect');
  assert.deepEqual(s.settings.home.db, [10]);
  assert.equal(s.settings.home.bands, false);
  assert.ok(E.ensurePlan(s).days.length === 4);
  assert.deepEqual(migrate(s), s, 'upgrading twice changes nothing');
  assert.equal(importJSON(exportJSON(s)).sessions.length, 1);
});
