// The workout in progress: exercise cards, sets, swaps.
import { MUSCLE, LOCATIONS, SLOTS, REST, TECHNIQUE_LEVELS } from '../data.js';
import { EXERCISE } from '../library.js';
import * as E from '../engine.js';
import { S, ui, esc, icon, fmtRest, sheetHead, exLine, mainMuscles } from '../ctx.js';

export const elapsed = a => {
  const s = Math.floor((Date.now() - a.startedAt) / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export function viewWorkout() {
  const a = S.active;
  let done = 0, total = 0;
  for (const e of a.exercises) for (const s of e.sets) { total++; if (s.done) done++; }
  const phase = a.deload ? 'Easy week' : a.phase === 'calibration' ? `Calibration week ${a.week}` : `Block ${a.meso} · Week ${a.week}`;
  return `<header class="top wk"><div><p class="eyebrow">${phase}</p><h1>${esc(a.dayName)}</h1></div>
      <button class="loc-pill" data-act="switch-loc" aria-label="Training at ${LOCATIONS[a.loc]}. Change location">${icon(a.loc, 18)}${LOCATIONS[a.loc]}</button></header>
    <div class="wk-meta"><span>${icon('timer', 16)} <span id="elapsed">${elapsed(a)}</span></span><span>${done}/${total} sets</span></div>
    <div class="wk-progress"><div style="width:${total ? (done / total) * 100 : 0}%"></div></div>
    ${a.exercises.map((e, i) => exerciseCard(a, e, i)).join('') || '<p class="muted pad">No exercises available. Check your equipment in Settings.</p>'}
    <button class="btn ghost big" data-act="add-exercise">${icon('plus', 18)} Add exercise</button>
    <button class="btn primary big" data-act="finish">Finish workout</button>
    <button class="btn text danger" data-act="discard">Discard workout</button>`;
}

function exerciseCard(a, e, i) {
  const ex = EXERCISE[e.exId];
  if (!ex) return '';
  const map = E.exerciseMap(ex), t = e.target || {}, level = e.level || 0;
  const helpers = Object.entries(map).filter(([m, w]) => w >= 0.5 && w < 1 && m !== e.muscle).map(([m]) => MUSCLE[m].name.toLowerCase());
  const primary = mainMuscles(ex).map(m => MUSCLE[m].name);
  const optional = ['bodyweight', 'band'].includes(ex.equip);
  const stall = !a.deload && !e.why && a.phase !== 'calibration' && E.stallCount(S, ex.id) >= 6;
  const hurts = E.painful(S).includes(ex.id);
  const rest = E.restFor(S, ex);
  const allDone = e.sets.length && e.sets.every(s => s.done);
  const showCue = ui.openCue.has(i);
  const up = t.action === 'weight' || t.action === 'technique';
  return `<article class="card ex${allDone ? ' complete' : ''}">
    <div class="ex-head">
      <button class="ex-title" data-act="exercise" data-ex="${ex.id}"><h3>${esc(ex.name)}</h3>
        <p class="ex-muscles">${esc(primary.join(' + '))}${helpers.length ? `<span class="muted"> · ½ ${esc(helpers.join(', '))}</span>` : ''}</p></button>
      <button class="icon-btn" data-act="swap" data-i="${i}" aria-label="Swap ${esc(ex.name)}">${icon('swap', 20)}</button>
    </div>
    <div class="tags"><span class="tag">${ex.reps[0]}–${ex.reps[1]} reps${ex.uni ? ' per side' : ''}</span><span class="tag">${e.rir === 0 ? 'To failure' : `Stop ${e.rir} short`}</span><span class="tag${rest.learned ? ' accent' : ''}">Rest ${fmtRest(rest.sec)}</span>${level ? `<span class="tag accent">${esc(TECHNIQUE_LEVELS[level].name)}</span>` : ''}</div>
    ${e.why ? `<div class="stall info">${icon('info', 16)} ${esc(e.why)}</div>` : ''}
    ${t.last || t.note ? `<div class="target">${t.last ? `<span class="muted">${esc(t.last)}</span>` : ''}<span class="target-note${up ? ' up' : ''}">${up ? icon('up', 14) : ''}${esc(t.note || '')}</span></div>` : ''}
    ${t.upgrade ? `<button class="btn small ghost upgrade" data-act="upgrade" data-i="${i}">${icon('up', 16)} Switch to ${esc(EXERCISE[t.upgrade].name)}</button>` : ''}
    ${hurts ? `<div class="stall">${icon('warn', 16)} You marked joint pain here twice. Try another exercise with the swap button.</div>`
      : stall ? `<div class="stall">${icon('warn', 16)} No new best in ${E.stallCount(S, ex.id)} workouts. Check sleep and food first, then try another exercise.</div>` : ''}
    ${S.notes[ex.id] ? `<p class="my-note">${esc(S.notes[ex.id])}</p>` : ''}
    <div class="prep" id="prep-${i}">${prepLine(a, i)}</div>
    <div class="sets" role="table" aria-label="Sets">
      <div class="set-row head" role="row"><span>Set</span><span>${optional ? '+kg' : 'kg'}</span><span>Reps</span><span title="Reps left in reserve">Left</span><span></span></div>
      ${e.sets.map((s, j) => setRow(i, j, s, optional)).join('')}
    </div>
    <div class="ex-foot">
      <button class="btn small ghost" data-act="add-set" data-i="${i}">${icon('plus', 16)} Set</button>
      <button class="btn small ghost" data-act="del-set" data-i="${i}"${e.sets.length <= 1 ? ' disabled' : ''}>${icon('minus', 16)} Set</button>
      <button class="btn small ghost" data-act="cue" data-i="${i}" aria-expanded="${showCue}">How to</button>
    </div>
    ${showCue ? `<p class="cue">${esc(ex.cue)}${level ? ` <b>${esc(TECHNIQUE_LEVELS[level].cue)}</b>` : ''}${ex.slot === 'calf' ? ' <b>Optional: when you can’t finish a full rep, keep going in the bottom half.</b>' : ''}
      ${rest.learned > 0 ? `<br>Rest is ${REST.step} s longer than usual, because your reps dropped fast here in two of the last three workouts.` : rest.learned < 0 ? '<br>Rest is a bit shorter than usual, because your reps hardly dropped here lately.' : ''}</p>` : ''}
  </article>`;
}

// Warm-up sets and the plates to load, from the weight of the next set. Gone once you've started.
export function prepLine(a, i) {
  const e = a.exercises[i], ex = EXERCISE[e.exId], next = e.sets.find(s => !s.done);
  if (!next) return '';
  const warm = a.exercises.slice(0, i).some(x => EXERCISE[x.exId] && E.exerciseMap(EXERCISE[x.exId])[e.muscle] >= 0.5);
  const sets = e.sets.some(s => s.done) ? [] : E.warmups(S, ex, next.w, warm, a.loc), plates = E.platesPerSide(ex, next.w);
  return `${sets.length ? `<span><b>Warm-up</b> ${sets.map(s => `${E.fmtKg(s.w)} kg × ${s.reps}`).join(', ')}</span>` : ''}${plates ? `<span><b>Per side</b> ${plates.map(p => E.fmtKg(p)).join(' + ')} (20 kg bar)</span>` : ''}`;
}

function setRow(i, j, s, optional) {
  const rirBtn = v => `<button class="${(v === 3 ? s.rir >= 3 : s.rir === v) ? 'on' : ''}" data-act="rir" data-i="${i}" data-j="${j}" data-v="${v}" aria-label="${v} reps left in reserve">${v === 3 ? '3+' : v}</button>`;
  return `<div class="set-row${s.done ? ' done' : ''}" role="row">
    <span class="set-n">${j + 1}</span>
    <input class="input num" inputmode="decimal" data-in="w" data-i="${i}" data-j="${j}" value="${esc(s.w)}" placeholder="${optional ? '0' : 'kg'}" aria-label="Set ${j + 1} weight">
    <input class="input num" inputmode="numeric" data-in="reps" data-i="${i}" data-j="${j}" value="${esc(s.reps)}" placeholder="reps" aria-label="Set ${j + 1} reps">
    <div class="rir">${[0, 1, 2, 3].map(rirBtn).join('')}</div>
    <button class="check${s.done ? ' on' : ''}" data-act="tick" data-i="${i}" data-j="${j}" aria-label="${s.done ? 'Undo set' : 'Log set'} ${j + 1}" aria-pressed="${s.done}">${icon('check', 20)}</button>
  </div>`;
}

// Alternatives for a movement, best first. where: how a pick is applied (workout card or plan row).
export function swapOptions(slot, loc, current) {
  const favs = new Set(S.favs), pref = S.exPrefs[`${loc}:${slot}`] || [];
  const score = x => (x.id === current ? 100 : 0) + (pref.includes(x.id) ? 10 : 0) + (favs.has(x.id) ? 8 : 0) + x.q + (x.len === 'long' ? 0.5 : 0) + (x.origin === loc ? 0.5 : 0);
  return E.slotOptions(S, slot, loc).sort((a, b) => score(b) - score(a)).slice(0, 12);
}
export function swapRows(opts, current, attrs) {
  return opts.map(o => `<button class="list-row${o.id === current ? ' sel' : ''}" ${attrs(o)}>
      <span class="lr-main"><b>${esc(o.name)}</b><span class="muted">${esc(exLine(o))}${S.favs.includes(o.id) ? ' · favourite' : ''}</span></span>${quality(o)}${o.id === current ? icon('check', 18) : ''}</button>`).join('');
}
// Five small bars: how well this exercise suits muscle growth.
export const quality = ex => `<span class="q" role="img" aria-label="Rated ${ex.q} of 5 for muscle growth">${[1, 2, 3, 4, 5].map(i => `<i class="${i <= ex.q ? 'on' : ''}"></i>`).join('')}</span>`;

export function swapSheet() {
  const { i } = ui.sheet, e = S.active.exercises[i];
  return `${sheetHead('Swap exercise', esc(SLOTS[e.slot].name))}
    ${swapRows(swapOptions(e.slot, S.active.loc, e.exId), e.exId, o => `data-act="swap-to" data-i="${i}" data-ex="${o.id}"`)}
    <button class="btn ghost big" data-act="browse" data-mode="swap" data-i="${i}">${icon('search', 18)} Browse all exercises</button>
    <p class="hint">The bars rate how well an exercise suits muscle growth. Your pick stays in the plan, so progress builds on it.</p>
    <button class="btn text danger" data-act="remove-ex" data-i="${i}">Skip this exercise today</button>`;
}
