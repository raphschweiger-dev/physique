// Progress: totals, body measurements, exercise trends, records and past workouts.
import { MUSCLES, MUSCLE } from '../data.js';
import { EXERCISE } from '../library.js';
import * as E from '../engine.js';
import { lineChart } from '../charts.js';
import { S, ui, esc, icon, locLabel, contentWidth, sheetHead, shortDate, plural } from '../ctx.js';

function prFeed() {
  const best = {}, feed = [];
  for (const s of S.sessions) for (const e of s.exercises) {
    const ex = EXERCISE[e.exId];
    if (!ex || s.deload) continue;
    const sc = E.exposureScore(S, ex, e.sets);
    if (best[e.exId] != null && sc > best[e.exId] * 1.001) feed.push({ date: s.date, ex, sets: e.sets });
    best[e.exId] = Math.max(best[e.exId] ?? 0, sc);
  }
  return feed.reverse();
}

const MEASURES = [['bodyweight', 'Bodyweight', 'kg'], ['shoulders', 'Shoulders', 'cm'], ['chest', 'Chest', 'cm'], ['arm', 'Arm (flexed)', 'cm'], ['waist', 'Waist', 'cm']];

function strengthCard() {
  const rows = MUSCLES.map(m => ({ m: m.id, t: E.strengthTrend(S, m.id) })).filter(x => x.t && x.t.n >= 5 && x.t.weeks >= 1.5).sort((a, b) => b.t.perWeek - a.t.perWeek);
  if (!rows.length) return '';
  const max = Math.max(0.01, ...rows.map(r => Math.abs(r.t.perWeek)));
  return `<section class="card flush"><div class="card-head pad"><h3>Strength by muscle</h3><span class="muted">change per week</span></div>
    ${rows.map(({ m, t }) => { const w = (Math.abs(t.perWeek) / max) * 50, up = t.perWeek >= 0; return `<button class="vrow" data-act="muscle" data-m="${m}">
      <span class="vrow-top"><span class="vname">${esc(MUSCLE[m].name)}</span><span class="num-label"><b>${up ? '+' : '−'}${Math.abs(t.perWeek * 100).toFixed(1)}%</b></span></span>
      <span class="div-bar" aria-hidden="true"><span class="${up ? 'up' : 'down'}" style="${up ? 'left:50%' : `right:50%`};width:${w.toFixed(1)}%"></span></span></button>`; }).join('')}
    <p class="hint pad-x">From your direct exercises over the last 8 weeks, weighed against normal progress because single workouts vary a lot. This trend decides whether a muscle’s sets change.</p></section>`;
}

export function viewProgress() {
  const totalSets = S.sessions.reduce((t, s) => t + s.exercises.reduce((u, e) => u + e.sets.length, 0), 0);
  const prs = prFeed(), prs30 = prs.filter(p => Date.now() - new Date(p.date) < 30 * 864e5).length;
  const exIds = [];
  for (let k = S.sessions.length - 1; k >= 0; k--) for (const e of S.sessions[k].exercises) if (!exIds.includes(e.exId)) exIds.push(e.exId);
  const ms = S.measurements, lastOf = k => [...ms].reverse().find(x => x[k])?.[k];
  const sh = lastOf('shoulders'), wa = lastOf('waist'), ratio = sh && wa ? sh / wa : null, bw = S.profile.bodyweight;
  const ratioPts = ms.filter(x => x.shoulders && x.waist).map(x => ({ t: new Date(x.date).getTime(), v: x.shoulders / x.waist }));
  const show = ui.moreEx ? exIds : exIds.slice(0, 10);
  return `<header class="top"><div><p class="eyebrow">Since you started</p><h1>Progress</h1></div></header>
    <div class="stat-row cards">
      <div class="stat card"><span class="stat-v">${S.sessions.length}</span><span class="stat-l">workouts</span></div>
      <div class="stat card"><span class="stat-v">${totalSets}</span><span class="stat-l">hard sets</span></div>
      <div class="stat card"><span class="stat-v">${prs30}</span><span class="stat-l">PRs, 30 days</span></div>
    </div>
    ${strengthCard()}
    <section class="card">
      <div class="card-head"><h3>Body</h3><button class="btn small ghost" data-act="measure">${icon('plus', 16)} Log</button></div>
      ${ratio ? `<div class="hero-num"><span class="hn-v">${ratio.toFixed(2)}</span><span class="hn-l">shoulder-to-waist ratio<br><span class="muted">${E.fmtKg(sh)} cm shoulders ÷ ${E.fmtKg(wa)} cm waist</span></span></div>
        ${ratioPts.length > 1 ? lineChart(ratioPts, { width: contentWidth(), fmt: v => v.toFixed(2), label: 'Shoulder-to-waist ratio over time' }) : ''}`
        : '<p class="muted">Log your bodyweight and a few tape measurements every few weeks. Shoulders and waist together give you the shoulder-to-waist ratio.</p>'}
      ${ms.length ? `<ul class="kv">${MEASURES.filter(([k]) => lastOf(k)).map(([k, l, u]) => `<li><span>${l}</span><span>${E.fmtKg(lastOf(k))} ${u}</span></li>`).join('')}</ul>` : ''}
      ${bw ? `<p class="hint">Protein: about <b>${Math.round((bw * 1.6) / 5) * 5} g a day</b> covers muscle growth for most people at ${E.fmtKg(bw)} kg.</p>` : ''}
    </section>
    <section class="card flush">
      <div class="card-head pad"><h3>Exercises</h3><span class="muted">tap for history</span></div>
      ${show.length ? show.map(id => {
        const ex = EXERCISE[id], h = E.history(S, id);
        if (!ex || !h.length) return '';
        const last = h[h.length - 1], topW = Math.max(...last.sets.map(s => +s.w || 0));
        const first = E.exposureScore(S, ex, h[0].sets), now = E.exposureScore(S, ex, last.sets);
        const delta = h.length > 1 && first ? Math.round((now / first - 1) * 100) : null;
        return `<button class="list-row" data-act="exercise" data-ex="${id}">
          <span class="lr-main"><b>${esc(ex.name)}</b><span class="muted">${ex.locs.includes('gym') ? '' : `${locLabel(ex)} · `}${E.fmtKg(topW)} kg × ${last.sets.map(s => s.reps).join('/')}</span></span>
          ${delta != null ? `<span class="delta${delta > 0 ? ' up' : delta < 0 ? ' down' : ''}">${delta > 0 ? '+' : ''}${delta}%</span>` : ''}${icon('chevron', 16)}</button>`;
      }).join('') : '<p class="muted pad">Finish a workout and your exercises show up here.</p>'}
      ${exIds.length > show.length ? `<button class="btn text small add" data-act="more-ex">Show all ${exIds.length}</button>` : ''}
    </section>
    ${prs.length ? `<section class="card flush"><div class="card-head pad"><h3>Recent PRs</h3></div>
      ${prs.slice(0, 6).map(p => `<div class="list-row static"><span class="lr-main"><b>${esc(p.ex.name)}</b><span class="muted">${shortDate(p.date)} · ${p.sets.map(s => `${E.fmtKg(s.w)}×${s.reps}`).join(', ')}</span></span></div>`).join('')}</section>` : ''}
    ${S.sessions.length ? `<section class="card flush"><div class="card-head pad"><h3>Past workouts</h3></div>
      ${[...S.sessions].reverse().slice(0, ui.moreSessions ? 200 : 5).map(s => `<button class="list-row" data-act="session" data-id="${s.id}"><span class="lr-main"><b>${esc(s.dayName)}</b><span class="muted">${new Date(s.date).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })} · ${s.durationMin ? `${s.durationMin} min · ` : ''}${plural(s.exercises.reduce((t, e) => t + e.sets.length, 0), 'set')}</span></span>${icon('chevron', 16)}</button>`).join('')}
      ${S.sessions.length > 5 && !ui.moreSessions ? `<button class="btn text small add" data-act="more-sessions">Show all ${S.sessions.length}</button>` : ''}</section>` : ''}`;
}

export function sessionSheet() {
  const s = S.sessions.find(x => x.id === ui.sheet.id);
  if (!s) return sheetHead('Workout deleted');
  return `${sheetHead(esc(s.dayName), new Date(s.date).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }))}
    <ul class="kv hist">${s.exercises.map(e => `<li><span>${esc(EXERCISE[e.exId]?.name || e.exId)}</span><span>${e.sets.map(x => `${E.fmtKg(x.w)}×${x.reps}`).join('  ')}</span></li>`).join('')}</ul>
    <button class="btn text danger" data-act="del-session" data-id="${s.id}">Delete this workout</button>`;
}

export function measureSheet() {
  const last = S.measurements[S.measurements.length - 1] || {};
  const f = (k, l, u) => `<label class="field"><span>${l} (${u})</span><input class="input" inputmode="decimal" data-measure="${k}" value="${esc(k === 'bodyweight' ? (last[k] ?? S.profile.bodyweight ?? '') : last[k] ?? '')}"></label>`;
  return `${sheetHead('Log measurements')}
    <p class="hint">Same time of day, relaxed, tape level. Shoulders: around the widest point of the delts. Waist: at the navel.</p>
    ${MEASURES.map(([k, l, u]) => f(k, l, u)).join('')}
    <button class="btn primary big" data-act="save-measure">Save</button>`;
}
