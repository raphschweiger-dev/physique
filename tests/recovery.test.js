import test from 'node:test';
import assert from 'node:assert/strict';
import { rng, person, freshState, at, live, trueHours } from './sim.js';
import * as E from '../js/engine.js';
import * as R from '../js/recovery.js';
import { MUSCLES } from '../js/data.js';

const DAY = 864e5;
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;

// Two calibration weeks for a group of simulated lifters whose true recovery is known.
function trial(n, opt = {}) {
  const err = [], prior = [], cover = [];
  for (let i = 0; i < n; i++) {
    const r = rng(i + 1), who = person(r), s = freshState(), start = Date.now() - 14 * DAY;
    at(start, () => E.startCalibration(s));
    live(s, who, r, { weeks: 2, start, ...opt });
    const f = R.fit(s);
    for (const { id } of MUSCLES) {
      const m = f.muscles[id], t = trueHours(who[id]);
      if (m.ratings < 3) continue;
      err.push(Math.abs(m.hours - t)); prior.push(Math.abs(m.typical - t)); cover.push(t >= m.lo && t <= m.hi ? 1 : 0);
    }
  }
  return { cut: 1 - mean(err) / mean(prior), cover: mean(cover) };
}

test('two weeks of calibration find the true recovery speed much better than the starting values', () => {
  const t = trial(16);
  assert.ok(t.cut > 0.3, `error cut ${t.cut.toFixed(2)}`);
  assert.ok(t.cover > 0.72 && t.cover < 0.95, `80% ranges cover ${t.cover.toFixed(2)}`);
});

test('someone who never answers "fresh" is not mistaken for a slow recoverer', () => {
  const t = trial(12, { ceiling: 0.85 });
  assert.ok(t.cut > 0.2, `error cut ${t.cut.toFixed(2)}`);
  assert.ok(t.cover > 0.7, `ranges cover ${t.cover.toFixed(2)}`);
});

test('without data every muscle has its typical value and is ready', () => {
  const s = freshState(), f = R.fit(s), r = R.readiness(s);
  for (const { id } of MUSCLES) {
    assert.ok(Math.abs(f.muscles[id].hours - f.muscles[id].typical) < 0.5);
    assert.equal(r[id], 1);
  }
});

test('ratings move the estimate in the right direction', () => {
  const now = Date.now();
  const make = v => {
    const s = freshState();
    s.sessions = [0, 1, 2, 3].map(i => ({ id: `s${v}${i}`, date: new Date(now - (12 - i * 3) * DAY).toISOString(), startedAt: now - (12 - i * 3) * DAY, exercises: [{ exId: 'bench_press', sets: Array.from({ length: 6 }, () => ({ w: 80, reps: 8, rir: 1 })) }] }));
    s.sessions.forEach(x => R.rate(s, 'chest', v, x.startedAt + 1.7 * DAY));
    return R.fit(s).muscles.chest.hours;
  };
  assert.ok(make(0.35) > make(0.8) + 8 && make(0.8) >= make(1));
});

test('a second tap within the hour replaces the first', () => {
  const s = freshState();
  R.rate(s, 'chest', 0.35);
  R.rate(s, 'chest', 0.8);
  assert.deepEqual(s.recovery.map(r => r.v), [0.8]);
});

test('hours left counts down to ready', () => {
  const s = freshState(), now = Date.now();
  s.sessions = [{ id: 'a', date: new Date(now - DAY / 4).toISOString(), startedAt: now - DAY / 4, exercises: [{ exId: 'bench_press', sets: Array.from({ length: 6 }, () => ({ w: 80, reps: 8, rir: 1 })) }] }];
  const h = R.hoursLeft(s, 'chest');
  assert.ok(h > 10 && h < 90);
  assert.ok(R.readiness(s, now + h * 36e5).chest >= R.READY && R.readiness(s, now + (h - 2) * 36e5).chest < R.READY);
});
