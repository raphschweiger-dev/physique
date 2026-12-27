import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILT_IN, EXERCISE, EXERCISES, search, setCustom } from '../js/library.js';
import { SLOTS, MUSCLES, MUSCLE_SLOTS, DEFAULT_PICKS, SLOT_FALLBACK, PRESETS, TIERS, RECOVERY, SPLITS, LOCATIONS, WEEKDAYS } from '../js/data.js';
import { TOPICS, REFS, GRADES } from '../js/science.js';

const ids = new Set(MUSCLES.map(m => m.id));

test('every exercise is complete and valid', () => {
  assert.ok(BUILT_IN.length > 900);
  const seen = new Set();
  for (const e of BUILT_IN) {
    assert.ok(!seen.has(e.id), `duplicate id ${e.id}`);
    seen.add(e.id);
    assert.ok(SLOTS[e.slot], `${e.id}: unknown movement ${e.slot}`);
    assert.ok(e.name && e.cue, `${e.id}: name and cue`);
    assert.ok(e.reps[0] > 0 && e.reps[0] < e.reps[1], `${e.id}: reps`);
    assert.ok(e.q >= 1 && e.q <= 5, `${e.id}: q`);
    assert.ok(['long', 'mid', 'short'].includes(e.len), `${e.id}: len`);
    assert.ok(e.locs.length && e.locs.every(l => LOCATIONS[l]), `${e.id}: locs`);
    const map = e.map || SLOTS[e.slot].map;
    assert.ok(Object.keys(map).every(m => ids.has(m)), `${e.id}: unknown muscle`);
    assert.ok(Object.values(map).every(w => [1, 0.5, 0.25].includes(w)) && Object.values(map).includes(1), `${e.id}: credit`);
    if (e.next) assert.ok(EXERCISE[e.next], `${e.id}: next ${e.next}`);
  }
});

test('every movement and every default pick can be done in a gym', () => {
  for (const [slot, picks] of Object.entries(DEFAULT_PICKS)) {
    for (const id of picks) assert.ok(EXERCISE[id]?.slot === slot && EXERCISE[id].locs.includes('gym'), `${slot}: ${id}`);
  }
  for (const m of MUSCLES) for (const s of MUSCLE_SLOTS[m.id]) assert.equal(SLOTS[s].map[m.id], 1, `${s} trains ${m.id}`);
  for (const [a, b] of Object.entries(SLOT_FALLBACK)) assert.ok(SLOTS[a] && SLOTS[b]);
});

test('presets, recovery values and splits cover every muscle', () => {
  for (const p of Object.values(PRESETS)) assert.deepEqual(new Set(Object.keys(p.priorities)), ids);
  for (const p of Object.values(PRESETS)) for (const t of Object.values(p.priorities)) assert.ok(TIERS[t]);
  for (const id of ids) assert.ok(RECOVERY[id].hours >= 24 && RECOVERY[id].hours <= 72 && RECOVERY[id].basis);
  for (const [n, list] of Object.entries(SPLITS)) for (const s of list) {
    assert.equal(s.days.length, +n);
    assert.deepEqual(new Set(s.days.flatMap(d => d.muscles)), ids, `${s.id} leaves a muscle out`);
    assert.equal(WEEKDAYS[n].length, +n);
  }
});

test('search finds exercises by name, other names and joined words', () => {
  assert.equal(search('pec deck')[0].id, 'pec_deck');
  assert.equal(search('cable fly')[0].name, 'Cable fly');
  assert.ok(search('skullcrusher').length > 0);
  assert.ok(search('romanian deadlift').some(e => e.id === 'rdl'));
  assert.equal(search('zzzz').length, 0);
});

test('own exercises join the library and stay resolvable after deletion', () => {
  setCustom([{ id: 'c_1', name: 'My press', slot: 'chest_press', equip: 'machine', reps: [8, 12], locs: ['gym'] }]);
  assert.ok(EXERCISES.some(e => e.id === 'c_1'));
  setCustom([{ id: 'c_1', name: 'My press', slot: 'chest_press', equip: 'machine', reps: [8, 12], locs: ['gym'], deleted: true }]);
  assert.ok(!EXERCISES.some(e => e.id === 'c_1') && EXERCISE.c_1.name === 'My press');
  setCustom([]);
});

test('every science topic is graded and its studies exist', () => {
  for (const t of TOPICS) {
    assert.ok(GRADES[t.grade] && t.q && t.a && t.app, t.id);
    for (const r of t.refs) assert.ok(REFS[r], `${t.id}: ${r}`);
  }
  for (const [k, r] of Object.entries(REFS)) assert.match(r[2], /^10\.\d{4,}\//, k);
  assert.ok(!JSON.stringify(REFS).includes('Barbalho'), 'retracted');
});
