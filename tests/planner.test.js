import test from 'node:test';
import assert from 'node:assert/strict';
import { freshState } from './sim.js';
import * as E from '../js/engine.js';
import * as P from '../js/planner.js';
import * as R from '../js/recovery.js';
import { MUSCLES, PRESETS } from '../js/data.js';
import { EXERCISE } from '../js/library.js';

for (const days of [2, 3, 4, 5, 6]) for (const preset of Object.keys(PRESETS)) {
  test(`${days} days, ${preset}: the plan keeps every rule`, () => {
    for (const minutes of [45, 90]) {
      const s = freshState({ days, preset, minutes }), plan = E.ensurePlan(s), rows = P.planByMuscle(s, plan);
      assert.equal(plan.days.length, days);
      for (const d of plan.days) {
        assert.ok(P.dayMinutes(d) <= minutes + 0.01, `${d.name} takes ${P.dayMinutes(d)}`);
        assert.ok(d.slots.length > 0 && d.slots.length <= P.RULES.maxExercises);
        const ids = E.dayExercises(s, d.index, 'gym').map(x => x.ex.id);
        assert.equal(new Set(ids).size, ids.length, 'the same exercise twice in a day');
      }
      for (const r of rows) {
        assert.ok(r.biggest <= P.RULES.hard, `${r.m}: ${r.biggest} sets in one session`);
        // With too little time something has to give, but then the check has to say so.
        if (r.target && r.sets < 2) assert.ok(minutes < 90 && P.auditPlan(s, plan).some(a => a.level !== 'ok'), `${r.m} gets nothing`);
      }
      if (days >= 4 && minutes === 90) for (const r of rows) if (r.target) assert.ok(r.sets >= r.target * 0.75, `${r.m}: ${r.sets} of ${r.target}`);
      for (const loc of ['home', 'anywhere']) for (const d of plan.days) {
        for (const x of E.dayExercises(s, d.index, loc)) assert.ok(E.available(s, x.ex, loc), `${x.ex.id} can't be done ${loc}`);
      }
    }
  });
}

test('priority muscles get more sets than maintained ones', () => {
  const s = freshState({ preset: 'chest' }), rows = Object.fromEntries(P.planByMuscle(s, E.ensurePlan(s)).map(r => [r.m, r.sets]));
  assert.ok(rows.chest > rows.lats * 1.8 && rows.chest_upper > rows.lats * 1.8);
});

test('a muscle that recovers slowly gets more time between sessions or smaller ones', () => {
  const est = (a, k) => Object.fromEntries(MUSCLES.map(({ id }) => [id, { a: id === 'chest' ? a : 1, tau: R.baseTau(id) * (id === 'chest' ? k : 1) }]));
  const chestDose = e => P.sessionYield(9, P.doseScale(e.chest));
  assert.ok(chestDose(est(1.4, 1)) < chestDose(est(1, 1)), 'big sessions are worth less');
  const typical = R.steadyReadiness(est(1, 1).chest, [{ h: 0, n: 6 }, { h: 48, n: 6 }]);
  const slow = R.steadyReadiness(est(1, 1.6).chest, [{ h: 0, n: 6 }, { h: 48, n: 6 }]);
  assert.ok(Math.min(...slow) < Math.min(...typical) - 0.05);
});

test('the check names what is wrong with a bad plan', () => {
  const s = freshState();
  E.ensurePlan(s);
  s.plan.days[0].slots.forEach(x => { x.sets = 9; });
  const warn = P.auditPlan(s, s.plan).filter(a => a.level === 'warn').map(a => a.id);
  assert.ok(warn.includes('time') && warn.includes('session'));
});

test('swaps and additions change the plan and are remembered', () => {
  const s = freshState();
  E.ensurePlan(s);
  const i = s.plan.days[0].slots.findIndex(x => EXERCISE[x.ex.gym].slot === 'incline_press'), d = i < 0 ? 1 : 0;
  const k = s.plan.days[d].slots.findIndex(x => x.slot === 'incline_press');
  E.setExercise(s, d, k, 'gym', 'incline_bench_press_paused');
  assert.equal(s.plan.days[d].slots[k].ex.gym, 'incline_bench_press_paused');
  assert.equal(s.exPrefs['gym:incline_press'][0], 'incline_bench_press_paused');
  E.setExercise(s, d, k, 'gym', 'rdl');
  assert.equal(s.plan.days[d].slots[k].muscle, 'hamstrings');
  const n = s.plan.days[d].slots.length;
  E.addToPlan(s, d, 'gym', 'pec_deck');
  assert.equal(s.plan.days[d].slots.length, n + 1);
  assert.ok(s.plan.edited);
});
