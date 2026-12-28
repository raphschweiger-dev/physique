// The exercise library: search and filter everything, open an exercise, add your own.
import { MUSCLES, MUSCLE, SLOTS, MUSCLE_SLOTS, LOCATIONS, TECHNIQUE_LEVELS } from '../data.js';
import { EXERCISE, EXERCISES, search } from '../library.js';
import * as E from '../engine.js';
import { bodyMap } from '../body.js';
import { lineChart } from '../charts.js';
import { S, ui, esc, icon, sheetHead, exLine, EQUIP, locLabel, contentWidth, fmtRest } from '../ctx.js';
import { quality } from './workout.js';

const Q_TEXT = { 5: 'Excellent for growth', 4: 'Very good for growth', 3: 'Good for growth', 2: 'Works, but there are better options', 1: 'Mostly for variety or no equipment' };
const LEN_TEXT = { long: 'Hard in the stretched position', mid: 'Hardest in the middle of the movement', short: 'Hardest in the squeezed position' };

// Without a search, the list runs muscle by muscle from the chest down, best exercises first.
const order = e => MUSCLES.findIndex(m => m.id === SLOTS[e.slot].muscle);

function results() {
  const f = ui.lib;
  let list = EXERCISES.filter(e => !S.hidden.includes(e.id) || f.hidden);
  if (f.muscle) list = list.filter(e => E.exerciseMap(e)[f.muscle] === 1);
  if (f.loc === 'mine') list = list.filter(e => ['gym', 'home', 'anywhere'].some(l => E.available(S, e, l)));
  else if (f.loc !== 'all') list = list.filter(e => (f.loc === 'gym' ? e.locs.includes('gym') : E.available(S, e, f.loc)));
  if (f.equip) list = list.filter(e => e.equip === f.equip);
  if (f.fav) list = list.filter(e => S.favs.includes(e.id));
  return f.q.trim() ? search(f.q, list) : [...list].sort((a, b) => order(a) - order(b) || b.q - a.q || (a.lib ? 1 : 0) - (b.lib ? 1 : 0) || a.name.localeCompare(b.name));
}

export function libraryList() {
  const list = results(), f = ui.lib;
  if (!list.length) return `<p class="muted pad">Nothing found. Try fewer filters, or add your own exercise.</p>`;
  return `<p class="hint">${list.length} exercise${list.length === 1 ? '' : 's'}${f.pick ? ', tap one to use it' : ''}</p>
    <section class="card flush">${list.slice(0, f.limit).map(e => `<button class="list-row" data-act="${f.pick ? 'pick-ex' : 'exercise'}" data-ex="${e.id}">
      <span class="lr-main"><b>${esc(e.name)}</b><span class="muted">${esc(exLine(e))}</span></span>${S.favs.includes(e.id) ? icon('heart', 16) : ''}${quality(e)}</button>`).join('')}</section>
    ${list.length > f.limit ? `<button class="btn ghost big" data-act="lib-more">Show more</button>` : ''}`;
}

export function viewLibrary() {
  const f = ui.lib;
  const select = (key, label, opts) => `<select class="input select${f[key] && f[key] !== 'all' ? ' on' : ''}" data-lib="${key}" aria-label="${label}">${opts.map(([v, l]) => `<option value="${v}"${(f[key] || '') === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  return `<header class="top page"><button class="icon-btn" data-act="page-back" aria-label="Back">${icon('back', 20)}</button><div><p class="eyebrow">${f.pick ? { swap: 'Swap exercise', add: 'Add to this workout', plan: 'Add to the plan', 'plan-swap': 'Swap in the plan' }[f.pick.mode] : 'Library'}</p><h1>Exercises</h1></div></header>
    <div class="search">${icon('search', 18)}<input class="input" id="lib-q" type="search" placeholder="Search, e.g. cable fly" value="${esc(f.q)}" aria-label="Search exercises" autocomplete="off"></div>
    <div class="filters">
      ${select('muscle', 'Muscle', [['', 'All muscles'], ...MUSCLES.map(m => [m.id, m.name])])}
      ${select('equip', 'Equipment', [['', 'Any equipment'], ...Object.entries(EQUIP).sort((a, b) => a[1].localeCompare(b[1]))])}
      ${select('loc', 'Place', [['all', 'Any place'], ...Object.entries(LOCATIONS), ['mine', 'With my equipment']])}
      <button class="btn small ${f.fav ? 'primary' : 'ghost'}" data-act="lib-fav" aria-pressed="${f.fav}">${icon('heart', 16)} Favourites</button>
    </div>
    <div id="lib-list">${libraryList()}</div>
    <button class="btn text" data-act="new-exercise">${icon('plus', 16)} Add your own exercise</button>`;
}

export function exerciseSheet() {
  const ex = EXERCISE[ui.sheet.ex], map = E.exerciseMap(ex), h = E.history(S, ex.id);
  const pts = h.filter(x => !x.deload).map(x => ({ t: new Date(x.date).getTime(), v: Math.round(E.exposureScore(S, ex, x.sets) * 10) / 10 }));
  const loaded = E.effLoad(S, ex, 0) > 0 || h.some(x => x.sets.some(s => +s.w > 0));
  const cls = Object.fromEntries(MUSCLES.map(m => [m.id, map[m.id] >= 1 ? 'bm-t3' : map[m.id] >= 0.5 ? 'bm-t2' : map[m.id] ? 'bm-t1' : 'bm-none']));
  const fav = S.favs.includes(ex.id), hidden = S.hidden.includes(ex.id);
  const by = w => Object.entries(map).filter(([, v]) => v === w).map(([m]) => MUSCLE[m].name).join(', ');
  return `${sheetHead(esc(ex.name), `${esc(SLOTS[ex.slot].name)} · ${esc(EQUIP[ex.equip] || ex.equip)}`)}
    ${ex.aka?.length ? `<p class="hint tight">Also called ${esc(ex.aka.join(', '))}</p>` : ''}
    <div class="row wrap"><button class="btn small ${fav ? 'primary' : 'ghost'}" data-act="fav" data-ex="${ex.id}" aria-pressed="${fav}">${icon('heart', 16)} Favourite</button>
      ${ex.custom ? `<button class="btn small ghost" data-act="del-custom" data-ex="${ex.id}">${icon('trash', 16)} Delete</button>` : `<button class="btn small ghost" data-act="hide" data-ex="${ex.id}" aria-pressed="${hidden}">${hidden ? 'Show again' : 'Not at my gym'}</button>`}</div>
    ${ex.cue ? `<p class="cue">${esc(ex.cue)}</p>` : ''}
    <ul class="kv">
      <li><span>For muscle growth</span><span>${quality(ex)} ${Q_TEXT[ex.q]}</span></li>
      <li><span>Loading</span><span>${LEN_TEXT[ex.len] || ''}</span></li>
      <li><span>Reps</span><span>${ex.reps[0]}–${ex.reps[1]}${ex.uni ? ' per side' : ''}</span></li>
      <li><span>Rest</span><span>${fmtRest(E.restFor(S, ex).sec)}</span></li>
      <li><span>Where</span><span>${esc(locLabel(ex))}</span></li>
    </ul>
    <label class="field"><span>Your note</span><textarea class="input note-in" rows="2" maxlength="300" data-note="${ex.id}" placeholder="Seat height, grip, which machine">${esc(S.notes[ex.id] || '')}</textarea></label>
    <h3 class="sub">Muscles</h3>
    <div class="map-small">${bodyMap(cls, { title: `Muscles trained by ${ex.name}` })}</div>
    <ul class="kv">${[[1, 'Counts 1 set'], [0.5, 'Counts ½ set'], [0.25, 'Counts ¼ set']].filter(([w]) => by(w)).map(([w, l]) => `<li><span>${l}</span><span>${esc(by(w))}</span></li>`).join('')}</ul>
    ${h.length ? `${pts.length > 1 ? `<h3 class="sub">${loaded ? 'Estimated 1-rep max (kg)' : 'Best set (reps to failure)'}</h3>${lineChart(pts, { width: contentWidth(36), fmt: v => (loaded ? `${E.fmtKg(v)}` : `${Math.round(v)}`), label: 'Strength estimate over time' })}
      <p class="hint">${loaded ? 'Estimated from your best set each session: weight, reps and reps left in reserve.' : 'Reps you could have done in your best set.'}</p>` : ''}
    <h3 class="sub">History</h3>
    <ul class="kv hist">${[...h].reverse().slice(0, 30).map(x => `<li><span>${new Date(x.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: '2-digit' })}${x.deload ? ' <span class="tag">easy</span>' : ''}${x.level ? ` <span class="tag accent">${esc(TECHNIQUE_LEVELS[x.level].name)}</span>` : ''}</span><span>${x.sets.map(s => `${E.fmtKg(s.w)}×${s.reps}`).join('  ')}</span></li>`).join('')}</ul>` : ''}`;
}

// ---------- your own exercises ----------

const RANGES = [[5, 8], [6, 10], [8, 12], [10, 15], [12, 20], [15, 30]];
export function customSheet() {
  const c = ui.sheet.draft, slots = MUSCLE_SLOTS[c.muscle];
  const opts = (list, cur) => list.map(([v, l]) => `<option value="${v}"${v === cur ? ' selected' : ''}>${esc(l)}</option>`).join('');
  return `${sheetHead('Add your own exercise')}
    <label class="field"><span>Name</span><input class="input" id="cx-name" value="${esc(c.name)}" placeholder="e.g. Plate-loaded iso row" autocomplete="off"></label>
    <label class="field"><span>Main muscle</span><select class="input select" data-draft="muscle">${opts(MUSCLES.map(m => [m.id, m.name]), c.muscle)}</select></label>
    <label class="field"><span>Movement</span><select class="input select" data-draft="slot">${opts(slots.map(s => [s, SLOTS[s].name]), c.slot)}</select></label>
    <label class="field"><span>Equipment</span><select class="input select" data-draft="equip">${opts(['machine', 'cable', 'dumbbell', 'barbell', 'smith', 'kettlebell', 'bodyweight', 'band'].map(k => [k, EQUIP[k]]), c.equip)}</select></label>
    <h3 class="sub">Reps</h3><div class="seg small wrap">${RANGES.map(r => `<button class="${c.reps[0] === r[0] ? 'on' : ''}" data-act="draft-reps" data-v="${r.join('-')}">${r.join('–')}</button>`).join('')}</div>
    <h3 class="sub">Where</h3><div class="seg small">${Object.entries(LOCATIONS).map(([k, l]) => `<button class="${c.locs.includes(k) ? 'on' : ''}" aria-pressed="${c.locs.includes(k)}" data-act="draft-loc" data-v="${k}">${l}</button>`).join('')}</div>
    <p class="hint">It counts for the same muscles as other exercises of this movement: ${esc(Object.entries(SLOTS[c.slot].map).map(([m, w]) => `${MUSCLE[m].name.toLowerCase()} ${w === 1 ? '1' : w === 0.5 ? '½' : '¼'}`).join(', '))}.</p>
    ${ui.sheet.error ? `<p class="form-error" role="alert">${esc(ui.sheet.error)}</p>` : ''}
    <button class="btn primary big" data-act="save-custom">Save exercise</button>`;
}
