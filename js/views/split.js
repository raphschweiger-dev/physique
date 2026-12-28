// Splits: choosing one, drawing your own, and how often each muscle can be trained.
import { MUSCLES, MUSCLE, SPLITS, DAY_NAMES } from '../data.js';
import * as E from '../engine.js';
import * as R from '../recovery.js';
import {
  rankSplits, tailorSplit, ownSplits, isOwn, fillSplit, withSplit, ticksOf, weekMatrix, readyLevel, weeklyTargets, auditPlan, dayMinutes,
  weekdaysOf, frequencyTable, maxDose, weekdaysFor, MINE, TIRED,
} from '../planner.js';
import { S, ui, esc, icon, plural, pct, sheetHead } from '../ctx.js';

export const DAY_COUNTS = Object.keys(SPLITS).map(Number);
const LEVEL = { ok: 'recovered', mid: 'nearly recovered', low: 'not recovered yet' };

// ---------- the week as a grid: muscles by days ----------

// rows from planner.weekMatrix. ticks: muscles you chose per day (editor only), which makes cells tappable.
export function weekGrid(rows, days, weekdays, { ticks = null, row = '', top = true } = {}) {
  const head = `<div class="wg-row head"><span></span>${days.map((d, i) => `<span>${DAY_NAMES[weekdays[i]]}</span>`).join('')}<span>Sets</span></div>`;
  const cell = (r, c, i) => {
    const on = ticks ? ticks[i].includes(r.m) : c.direct, n = c.n ? E.fmtSets(c.n) : '';
    const missed = ticks && on && !c.direct;
    const cls = `wg-c${on ? ` on ${missed ? 'miss' : readyLevel(c.ready)}` : ''}`;
    if (!ticks) return `<span class="${cls}">${n}</span>`;
    const label = `${MUSCLE[r.m].name}, ${days[i].name}: ${on ? (missed ? 'no time left' : `${n} sets, ${LEVEL[readyLevel(c.ready)]}`) : n ? `${n} sets from other lifts` : 'not trained'}`;
    return `<button class="${cls}" data-act="split-tick" data-m="${r.m}" data-d="${i}" aria-pressed="${on}" aria-label="${esc(label)}">${missed ? '–' : n}</button>`;
  };
  const line = r => {
    const short = r.target && r.sets < r.target * 0.85;
    const name = `<span class="wg-name${r.target ? '' : ' muted'}">${esc(MUSCLE[r.m].name)}</span>`;
    const total = `<span class="wg-sum${short ? ' short' : ''}">${E.fmtSets(r.sets)}${r.target ? `<small>/${r.target}</small>` : ''}</span>`;
    const body = `${name}${r.cells.map((c, i) => cell(r, c, i)).join('')}${total}`;
    return row ? `<button class="wg-row" data-act="${row}" data-m="${r.m}">${body}</button>` : `<div class="wg-row">${body}</div>`;
  };
  return `<div class="wg n${days.length}">${top ? head : ''}${rows.map(line).join('')}</div>`;
}
export const gridLegend = (editing = false) => `<div class="legend wg-legend"><span class="lg-item"><span class="lg-sw wg-c on ok"></span>Recovered</span><span class="lg-item"><span class="lg-sw wg-c on mid"></span>Nearly</span><span class="lg-item"><span class="lg-sw wg-c on low"></span>Not yet</span><span class="lg-item"><span class="lg-sw wg-c plain">2</span>${editing ? 'Help from other lifts' : 'From other lifts'}</span></div>`;

// ---------- choosing a split ----------

const wishText = () => Object.entries(S.settings.freq).filter(([, f]) => f).map(([m, f]) => `${MUSCLE[m].name.toLowerCase()} ${f}×`).join(', ');

export function openSplits() {
  const ranked = rankSplits(S);
  return { ranked, mine: tailorSplit(S, ranked) };
}

export function splitSheet() {
  const { ranked, mine } = ui.sheet, id = S.plan.split, n = S.settings.daysPerWeek, own = ownSplits(S), wish = wishText();
  const row = (key, on, name, text, score, note = '') => `<button class="list-row${on ? ' sel' : ''}" data-act="split" data-v="${key}" aria-pressed="${on}"><span class="lr-main"><b>${esc(name)}</b>
      ${note ? `<span class="muted">${esc(note)}</span>` : ''}<span class="muted days">${esc(text)}</span></span><span class="score">${score}</span>${on ? icon('check', 18) : ''}</button>`;
  return `${sheetHead('Weekly split', `${n} days a week`)}
    <h3 class="sub">Made for you</h3>
    ${row('auto', id === MINE, 'Built around your recovery', mine.days.map(d => d.name).join(' · '), Math.round(mine.score), wish ? `With your wish: ${wish} a week` : 'No template. Every muscle goes on the days that suit it.')}
    <h3 class="sub">Your own</h3>
    ${own.map(s => `<div class="own-row">${row(s.id, s.id === id, s.name, s.days.map(d => d.name).join(' · '), '', s.days.length === n ? '' : `${s.days.length} days a week`)}
      <button class="btn small ghost" data-act="split-edit" data-v="${esc(s.id)}" aria-label="Edit ${esc(s.name)}">Edit</button></div>`).join('')}
    <button class="btn ghost big slim" data-act="split-edit" data-v="">${icon('plus', 18)} Draw your own split</button>
    <h3 class="sub">Ready-made</h3>
    ${ranked.map(({ split, score }) => row(split.id, id === split.id, split.name, split.days.map(d => d.name).join(' · '), Math.round(score), split.note)).join('')}
    <p class="hint">The score says how well a split fits you: does every muscle get its sets, and is it recovered when you train it again? With the same weekly sets, all splits build about the same muscle. A few points apart means: pick what you enjoy.</p>`;
}

// 2 to 6 days side by side.
export function dayCompareSheet() {
  const { list } = ui.sheet, now = S.settings.daysPerWeek;
  return `${sheetHead('How many days?')}
    <p class="hint">What the best ready-made split could give you with your priorities, recovery and ${S.profile.sessionMinutes} minutes a workout.</p>
    <div class="cmp"><div class="cmp-row head"><span>Days</span><span>Score</span><span>Longest</span><span>Per week</span></div>
    ${list.map(r => `<button class="cmp-row${r.n === now ? ' on' : ''}" data-act="days" data-v="${r.n}"><span><b>${r.n}</b>${r.n === now ? ' <span class="muted">now</span>' : ''}</span><span>${Math.round(r.score)}</span><span>${Math.round(r.longest)} min</span><span>${(Math.round(r.total / 30) / 2).toFixed(1)} h</span></button>`).join('')}</div>
    <p class="hint">More days mostly means shorter workouts. It doesn’t build more muscle once every muscle gets its sets. Tap a row to switch.</p>`;
}

// ---------- drawing your own ----------

const copyDays = days => days.map(d => ({ name: d.name, muscles: [...d.muscles] }));

export function newDraft(id) {
  const own = S.splits.find(s => s.id === id);
  if (own) return { id: own.id, name: own.name, days: copyDays(own.days), known: true };
  return { id: `c_${E.uid()}`, name: S.splits.length ? `My split ${S.splits.length + 1}` : 'My split', days: ticksOf(S, E.ensurePlan(S).days), known: false };
}

export const draftKey = d => JSON.stringify([d.name, d.days]);

// Fill the drawn split with sets, the way the plan would.
export function draftPlan(draft = ui.draft) {
  const state = withSplit(S, draft), f = fillSplit(state, { ...draft, must: true });
  return { state, plan: { split: draft.id, daysPerWeek: draft.days.length, days: f.days }, score: f.score };
}

export function viewSplitEditor() {
  const d = ui.draft, { state, plan, score } = draftPlan(d), n = d.days.length, wd = weekdaysOf(state);
  const rows = weekMatrix(state, plan), audit = auditPlan(state, plan).filter(a => a.level === 'warn');
  const missed = [...new Set(d.days.flatMap((x, i) => x.muscles.filter(m => !rows.find(r => r.m === m).cells[i].direct)))];
  const groups = [...new Set(MUSCLES.map(m => m.group))];
  return `<header class="top page"><button class="icon-btn" data-act="page-back" aria-label="Back">${icon('back', 20)}</button><div><p class="eyebrow">Your own split</p><h1>${d.known ? 'Edit split' : 'New split'}</h1></div></header>
    <section class="card">
      <label class="field first"><span>Name</span><input class="input" id="split-name" value="${esc(d.name)}" maxlength="40" autocomplete="off"></label>
      <h4 class="sub">Days per week</h4>
      <div class="seg">${DAY_COUNTS.map(k => `<button class="${n === k ? 'on' : ''}" aria-pressed="${n === k}" data-act="split-days" data-v="${k}">${k}</button>`).join('')}</div>
      <label class="field"><span>Start from</span><select class="input select" id="split-from"><option value="">Choose a split to copy</option><option value="${MINE}">Made for you</option>
        ${SPLITS[n].map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}<option value="empty">Empty week</option></select></label>
    </section>
    <section class="card flush" id="split-grid">
      <div class="card-head pad"><h3>Tap to choose</h3><span class="split-score"><b>${Math.round(score)}</b> of 100</span></div>
      <p class="hint pad tight">Tick what you want to train on which day. The app fills in the sets.</p>
      ${groups.map((g, k) => weekGrid(rows.filter(r => MUSCLE[r.m].group === g), plan.days, wd, { ticks: d.days.map(x => x.muscles), top: !k })).join('')}
      <div class="wg n${n}"><div class="wg-row foot"><span class="wg-name muted">Minutes</span>${plan.days.map(x => `<span>${x.slots.length ? Math.round(dayMinutes(x)) : '–'}</span>`).join('')}<span></span></div></div>
      ${gridLegend(true)}
    </section>
    <section class="card flush">
      <div class="card-head pad"><h3>Check</h3><span class="status ${audit.length || missed.length ? 'warn' : 'good'}">${icon(audit.length || missed.length ? 'warn' : 'check', 15)} ${audit.length || missed.length ? 'Things to know' : 'All good'}</span></div>
      ${missed.length ? `<details class="audit warn"><summary>${icon('warn', 18)}<span>No time for everything you ticked</span>${icon('chevron', 14)}</summary><p>On some days there is no room for ${esc(missed.map(m => MUSCLE[m].name.toLowerCase()).join(', '))}. Untick something or allow longer workouts.</p></details>` : ''}
      ${audit.map(a => `<details class="audit warn"><summary>${icon('warn', 18)}<span>${esc(a.title)}</span>${icon('chevron', 14)}</summary><p>${esc(a.detail)}</p></details>`).join('')
        || (missed.length ? '' : '<p class="hint pad last">Every muscle gets its sets and has time to recover.</p>')}
    </section>
    <section class="card">
      <h3>Day names and order</h3>
      ${d.days.map((x, i) => `<div class="day-name"><span class="muted">${DAY_NAMES[wd[i]]}</span><input class="input" data-split-day="${i}" value="${esc(x.name)}" maxlength="30" aria-label="Name of day ${i + 1}" autocomplete="off">
        <button class="icon-btn" data-act="split-move" data-d="${i}" data-v="-1" aria-label="Move day ${i + 1} earlier"${i ? '' : ' disabled'}>${icon('up', 18)}</button><button class="icon-btn" data-act="split-move" data-d="${i}" data-v="1" aria-label="Move day ${i + 1} later"${i < n - 1 ? '' : ' disabled'}>${icon('down', 18)}</button></div>`).join('')}
    </section>
    <button class="btn primary big" data-act="split-save">Save and use</button>
    ${d.known ? '<button class="btn text danger" data-act="split-delete">Delete this split</button>' : ''}`;
}

// Load another split's ticks into the draft.
export function draftFrom(id) {
  const n = ui.draft.days.length, s = { ...withSplit(S, ui.draft), priorities: S.priorities };
  if (id === 'empty') ui.draft.days = ui.draft.days.map((_, i) => ({ name: `Day ${i + 1}`, muscles: [] }));
  else ui.draft.days = ticksOf(S, id === MINE ? tailorSplit({ ...s, plan: null }).days : SPLITS[n].find(x => x.id === id).days);
}

export function draftDays(n) {
  const d = ui.draft.days;
  while (d.length > n) d.pop();
  while (d.length < n) d.push({ name: `Day ${d.length + 1}`, muscles: [] });
}

// ---------- how often a muscle can be trained ----------

// Every press trains both parts of the chest, so they share one choice.
export const partners = m => (['chest', 'chest_upper'].includes(m) ? ['chest', 'chest_upper'].filter(x => weeklyTargets(S)[x]) : [m]);

const half = x => Math.floor(x * 2) / 2;
const verb = m => (/s$/.test(MUSCLE[m].name) && !['triceps', 'biceps', 'abs'].includes(m) ? 'are' : 'is');

export function frequencySection(m, e, target) {
  if (!target) return '';
  const table = frequencyTable(S, m), wish = S.settings.freq[m] || 0, own = isOwn(S), name = MUSCLE[m].name.toLowerCase(), n = table.length;
  // What it recovers from every 48 hours, fully and nearly, against what the weekly sets would need.
  const full = half(maxDose(e, 48)), near = half(maxDose(e, 48, TIRED)), need = Math.max(0.5, Math.round((target / 3.5) * 2) / 2), most = table.filter(r => r.lowest >= R.READY).pop();
  const lead = need < 2 && full >= 2 ? `It could, but ${target} sets a week are too few to split that often. 2 or 3 sessions are enough.`
    : full >= need ? `Yes. About ${E.fmtSets(need)} sets every 2 days make ${target} a week, and your ${name} ${verb(m)} recovered each time (up to ${E.fmtSets(full)} sets).`
      : near >= need ? `Almost. ${target} sets a week need about ${E.fmtSets(need)} every 2 days, and that leaves your ${name} nearly recovered each time. With ${E.fmtSets(full)} it would be fully recovered.`
        : `Not with ${target} sets a week. That needs about ${E.fmtSets(need)} every 2 days, and your ${name} recovers from ${E.fmtSets(full)}, or ${E.fmtSets(near)} if nearly recovered is fine.`;
  const f = wish || Math.min(3, n), days = !own && f > 1 && !(need < 2) ? weekdaysFor(S, m, f) : null;
  return `<h3 class="sub">Can I train it every 2 days?</h3>
    <p class="hint tight">${lead} ${e.ratings >= 3 ? 'Based on your ratings and lifts.' : 'Based on typical values until you’ve rated it a few times.'}</p>
    <h3 class="sub">Sessions a week</h3>
    ${own ? `<p class="hint tight">You drew this week yourself, so your ticks decide. <button class="link" data-act="split-edit" data-v="${esc(S.settings.split)}">Edit your split</button></p>` : `<div class="freq" role="radiogroup" aria-label="Sessions a week">
      <button role="radio" aria-checked="${!wish}" class="freq-row${wish ? '' : ' on'}" data-act="freq" data-m="${m}" data-v="0"><b>Auto</b><span>The planner decides</span><span></span></button>
      ${table.map(r => { const l = readyLevel(r.lowest); return `<button role="radio" aria-checked="${wish === r.f}" class="freq-row${wish === r.f ? ' on' : ''}" data-act="freq" data-m="${m}" data-v="${r.f}"><b>${r.f}×</b><span>${E.fmtSets(r.sets)} sets each</span><span class="fr ${l}"><i class="wg-c on ${l}"></i>${pct(r.lowest)} ready</span></button>`; }).join('')}</div>
    ${days ? `<div class="tip">${icon('info', 18)}<div><p>Your training days sit too close together for ${f} sessions. On ${days.days.map(i => DAY_NAMES[i]).join(', ')} it would be ${pct(days.lowest)} ready.</p><button class="btn small ghost" data-act="freq-days" data-m="${m}" data-f="${f}" data-v="${days.days.join(',')}">Train ${f}× on these days</button></div></div>` : ''}
    <p class="hint">Ready: how recovered it should be before its hardest session, on your training days. ${most ? `Up to ${plural(most.f, 'session')} a week fits.` : ''} More sessions with the same weekly sets don’t clearly build more muscle, so choose what you like within that.${m === 'chest' || m === 'chest_upper' ? ' The choice counts for the whole chest.' : ''}</p>`}`;
}
