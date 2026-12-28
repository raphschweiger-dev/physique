// Two devices syncing through a small in-memory stand-in for Firestore's REST API.
import test from 'node:test';
import assert from 'node:assert/strict';

const store = new Map(), docs = new Map();
globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
let clock = 0;
const stamp = () => new Date(Date.UTC(2027, 0, 1) + ++clock * 1000).toISOString();
const reply = body => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) });
globalThis.fetch = async (url, opt = {}) => {
  const path = decodeURIComponent(String(url).replace(/^.*?\/v1\//, '').replace(/\?.*$/, ''));
  if (path.endsWith(':commit')) {
    const { writes } = JSON.parse(opt.body), t = stamp();
    for (const w of writes) {
      if (w.delete) docs.delete(w.delete);
      else docs.set(w.update.name, { ...w.update, fields: { ...w.update.fields, syncedAt: { timestampValue: t } }, updateTime: t });
    }
    return reply({ writeResults: writes.map(() => ({ updateTime: t, transformResults: [{ timestampValue: t }] })), commitTime: t });
  }
  if (path.endsWith(':runQuery')) {
    const parent = path.replace(':runQuery', ''), since = JSON.parse(opt.body).structuredQuery.where.fieldFilter.value.timestampValue, t = stamp();
    const rows = [...docs.values()].filter(d => d.name.startsWith(`${parent}/sessions/`) && d.fields.syncedAt.timestampValue > since);
    return reply(rows.length ? rows.map(document => ({ document, readTime: t })) : [{ readTime: t }]);
  }
  const doc = docs.get(path);
  return doc ? reply(doc) : { ok: false, status: 404, json: async () => ({ error: { status: 'NOT_FOUND' } }), text: async () => '{}' };
};

const device = async name => {
  const raw = store.get(`meta:${name}`);
  if (raw) store.set('physique.sync', raw); else store.delete('physique.sync');
  return import(`../js/sync.js?${name}${Math.random()}`);
};
const leave = name => store.set(`meta:${name}`, store.get('physique.sync'));

test('ratings, workouts and deletions from both devices end up on both', async () => {
  const { migrate, defaultState } = await import('../js/store.js');
  const fresh = () => ({ ...migrate(defaultState()), onboarded: true });
  const workout = id => ({ id, date: new Date().toISOString(), dayIndex: 0, planWeek: 0, exercises: [] });
  const a = fresh(), b = fresh();

  a.sessions.push(workout('a1'), workout('a2'));
  a.recovery.push({ t: 1000, m: 'chest', v: 0.6 });
  let A = await device('A');
  if (!A.configured()) return;                    // sync is switched off in this copy
  await A.enable(a, 'TESTKEY');
  const code = A.code();
  leave('A');

  let B = await device('B');
  b.recovery.push({ t: 2000, m: 'lats', v: 0.8 });
  await B.join(code, b);
  assert.deepEqual(b.sessions.map(x => x.id).sort(), ['a1', 'a2']);
  assert.deepEqual(b.recovery.map(r => r.m), ['chest', 'lats']);
  b.sessions = b.sessions.filter(x => x.id !== 'a1');
  b.deleted.push('a1');
  b.recovery.push({ t: 3000, m: 'quads', v: 1 });
  await B.syncNow(b);
  leave('B');

  A = await device('A');
  a.recovery.push({ t: 4000, m: 'abs', v: 0.35 });
  await A.syncNow(a);
  assert.deepEqual(a.recovery.map(r => r.m), ['chest', 'lats', 'quads', 'abs'], 'nothing is lost on A');
  assert.deepEqual(a.sessions.map(x => x.id), ['a2'], 'deleted on B, gone on A');
  leave('A');

  B = await device('B');
  await B.syncNow(b);
  assert.deepEqual(b.recovery.map(r => r.m), ['chest', 'lats', 'quads', 'abs']);
  assert.deepEqual(b.sessions.map(x => x.id), ['a2'], 'the deleted workout does not come back');
});

test('everything you save is synced, except what belongs to one device', async () => {
  const fs = await import('node:fs'), { defaultState } = await import('../js/store.js');
  const keys = fs.readFileSync(new URL('../js/sync.js', import.meta.url), 'utf8').match(/const SYNCED_KEYS = \[([\s\S]*?)\];/)[1].match(/'(\w+)'/g).map(x => x.slice(1, -1));
  const local = ['sessions', 'active', 'lastBackup', 'createdAt'];   // workouts sync one by one
  assert.deepEqual(Object.keys(defaultState()).filter(k => !keys.includes(k)).sort(), local.sort());
});
