// The plan: training block, plan check, days with their exercises, targets and the log of changes.
import { MUSCLES, MUSCLE, TIERS, LOCATIONS, SLOTS, DAY_NAMES, PRESETS, TIER_ORDER } from '../data.js';
import { EXERCISE, EXERCISES } from '../library.js';
import * as E from '../engine.js';
import { auditPlan, dayMinutes, splitName, weekdaysOf, weekMatrix, scorePlan, betterWeekdays, isOwn, MINE, RULES } from '../planner.js';
import { bodyMap } from '../body.js';
import { S, ui, esc, icon, seg, plural, muscleOrder, tierOf, phasePill, effortLine, sheetHead, rootFor, getPath, shortDate } from '../ctx.js';
import { daySets } from './today.js';
import { swapOptions, swapRows } from './workout.js';
import { weekGrid, gridLegend, DAY_COUNTS } from './split.js';

const LEVEL_ICON = { ok: 'check', info: 'info', warn: 'warn' };

export function viewPlan() {
  const plan = E.ensurePlan(S), cal = E.isCalibrating(S.meso), easy = E.isDeload(S.meso);
  const audit = auditPlan(S, plan, { mapOf: E.planMap(S, ui.planLoc), stretch: E.hasStretch(S, ui.planLoc) });
  const bad = audit.filter(a => a.level === 'warn').length;
  const rows = weekMatrix(S, plan, E.planMap(S, ui.planLoc)).sort((a, b) => muscleOrder(a.m, b.m)), better = ui.wd ? null : betterWeekdays(S, plan);
  const wd = weekdaysOf(S), n = S.settings.daysPerWeek;
  return `<header class="top"><div><p class="eyebrow">${n} days a week · ${esc(splitName(plan, S))}</p><h1>Plan</h1></div>${phasePill()}</header>
    <button class="card link-card" data-act="library"><span class="loc-ic">${icon('search', 24)}</span><span class="lr-main"><b>Exercise library</b><span class="muted">${EXERCISES.length} exercises, or add your own</span></span>${icon('chevron', 16)}</button>
    <section class="card">
      <div class="card-head"><h3>${cal ? 'Calibration' : easy ? 'Easy week' : `Training block ${S.meso.number}`}</h3><span class="muted">${cal ? `week ${S.meso.week} of ${E.CALIBRATION_WEEKS}` : easy ? '' : `week ${S.meso.week}`}</span></div>
      <p class="effort">${effortLine()}</p>
      <p class="hint">${cal ? 'Moderate, steady sets while the app learns how fast each muscle recovers. After two weeks it rebuilds the plan with your numbers.'
        : easy ? 'A new block starts after this week.'
          : `Your sets stay steady. After a month or two, muscles that are recovered but not getting stronger get 2 more. There is no fixed deload: the app suggests an easy week when your log calls for one.`}</p>
      <div class="row wrap">
        ${cal ? '' : `<button class="btn small ${S.calibratedAt ? 'ghost' : 'primary'}" data-act="calibrate">${S.calibratedAt ? 'Calibrate again' : 'Start calibration'}</button>`}
        ${easy ? '' : '<button class="btn small ghost" data-act="deload-now">Easy week now</button>'}
        <button class="btn small ghost" data-act="skip-week">Skip to next week</button>
      </div>
    </section>
    <section class="card flush">
      <div class="card-head pad"><h3>Plan check</h3><span class="status ${bad ? 'warn' : 'good'}">${icon(bad ? 'warn' : 'check', 15)} ${bad ? plural(bad, 'thing') + ' to know' : 'All good'}</span></div>
      ${audit.map(a => `<details class="audit ${a.level}"><summary>${icon(LEVEL_ICON[a.level], 18)}<span>${esc(a.title)}</span>${icon('chevron', 14)}</summary><p>${esc(a.detail)}</p></details>`).join('')}
    </section>
    <section class="card">
      <h3>Schedule</h3>
      <h4 class="sub">Days per week</h4>
      <div class="seg">${DAY_COUNTS.map(k => `<button class="${n === k ? 'on' : ''}" aria-pressed="${n === k}" data-act="days" data-v="${k}">${k}</button>`).join('')}</div>
      <button class="btn text small left" data-act="compare-days">Compare 2 to 6 days</button>
      <h4 class="sub">Training days</h4>
      <div class="wdays">${DAY_NAMES.map((d, i) => `<button class="${wd.includes(i) ? 'on' : ''}" aria-pressed="${wd.includes(i)}" data-act="weekday" data-v="${i}">${d}</button>`).join('')}</div>
      <p class="hint tight">${ui.wd ? `Pick ${n} days. ${plural(ui.wd.length, 'day')} chosen.` : 'Used to give every muscle enough time between sessions.'}</p>
      ${better ? `<div class="tip">${icon('info', 18)}<div><p>${better.days.map(i => DAY_NAMES[i]).join(', ')} would give your muscles more time to recover (score +${Math.round(better.gain)}).</p><button class="btn small ghost" data-act="use-days" data-v="${better.days.join(',')}">Use these days</button></div></div>` : ''}
      <h4 class="sub">Split</h4>
      <button class="list-row boxed" data-act="splits"><span class="lr-main"><b>${esc(splitName(plan, S))}</b><span class="muted">${plan.split === MINE ? 'built around your recovery' : isOwn(S) ? 'drawn by you' : 'ready-made'} · score ${Math.round(scorePlan(S, plan))} of 100</span></span>${icon('chevron', 16)}</button>
    </section>
    <div class="section-head"><h2>The week</h2>${seg('ui.planLoc', Object.entries(LOCATIONS), { small: true, label: 'Location' })}</div>
    ${plan.days.map((d, i) => dayCard(d, DAY_NAMES[wd[i]])).join('')}
    <div class="row wrap end"><button class="btn small ghost" data-act="rebuild">Rebuild plan</button></div>
    <p class="hint">Tap an exercise to change it, its sets or its place. Rebuilding makes a fresh plan from your priorities, time and recovery, and keeps your exercise picks.</p>
    <section class="card flush">
      <div class="card-head pad"><h3>Sets per muscle and day</h3><button class="btn small ghost" data-act="priorities">Edit priorities</button></div>
      ${TIER_ORDER.map(t => [t, rows.filter(r => tierOf(r.m) === t)]).filter(([, list]) => list.length).map(([t, list], k) => {
        const grid = weekGrid(list, plan.days, plan.days.map((_, i) => wd[i] ?? i), { row: 'muscle', top: !k });
        return `<h4 class="wg-tier">${t === 'indirect' ? 'From compound lifts' : TIERS[t].label}</h4>${grid}`;
      }).join('')}
      ${gridLegend()}
    </section>
    ${S.adaptLog.length ? `<section class="card"><div class="card-head"><h3>What changed and why</h3></div><ul class="log">${[...S.adaptLog].reverse().slice(0, 12).map(a => `<li><b>${esc(MUSCLE[a.m].name)}: ${a.from} → ${a.to} sets</b><span class="muted">${shortDate(a.t)}. ${esc(a.why)}</span></li>`).join('')}</ul></section>` : ''}
    <p class="hint">A set counts 1 for the main muscle, ½ for clear helpers and ¼ for minor ones. ${RULES.soft}–${RULES.cap} sets per muscle and session is plenty.</p>`;
}

function dayCard(d, wd) {
  const done = S.planWeek.done.includes(d.index);
  return `<section class="card flush day${done ? ' done' : ''}">
    <div class="card-head pad"><h3>${done ? icon('check', 18) : ''}${esc(d.name)}</h3><span class="muted">${wd ? `${wd} · ` : ''}${Math.round(dayMinutes(d))} min · ${daySets(d)} sets</span></div>
    ${E.dayExercises(S, d.index, ui.planLoc).map(({ s, ex, sets, index }) => `<button class="list-row" data-act="plan-slot" data-d="${d.index}" data-s="${index}">
      <span class="lr-main"><b>${esc(ex.name)}</b><span class="muted">${esc(MUSCLE[s.muscle].name)}</span></span><span class="sets-n">${sets} ×</span></button>`).join('')}
    <button class="btn text small add" data-act="browse" data-mode="plan" data-d="${d.index}">${icon('plus', 16)} Add exercise</button></section>`;
}

// One exercise of the plan: change its sets, swap it, remove it.
export function planSlotSheet() {
  const { d, s: k } = ui.sheet, day = S.plan.days[d], s = day?.slots[k];
  if (!s) return sheetHead('Removed');
  const cur = s.ex?.[ui.planLoc], ex = EXERCISE[cur];
  return `${sheetHead(esc(ex?.name || SLOTS[s.slot].name), `${esc(day.name)} · ${esc(MUSCLE[s.muscle].name)}`)}
    <div class="stepper"><span><b>Sets</b></span><span class="step-ctl"><button class="icon-btn" data-act="slot-sets" data-v="-1" aria-label="One set less"${s.sets <= 1 ? ' disabled' : ''}>${icon('minus', 18)}</button><b>${s.sets}</b><button class="icon-btn" data-act="slot-sets" data-v="1" aria-label="One set more"${s.sets >= 8 ? ' disabled' : ''}>${icon('plus', 18)}</button></span></div>
    <div class="row wrap"><button class="btn small ghost" data-act="slot-move" data-v="-1"${k === 0 ? ' disabled' : ''}>${icon('up', 16)} Earlier</button><button class="btn small ghost" data-act="slot-move" data-v="1"${k === day.slots.length - 1 ? ' disabled' : ''}>${icon('down', 16)} Later</button>
      ${ex ? `<button class="btn small ghost" data-act="exercise" data-ex="${ex.id}">Details</button>` : ''}</div>
    <h3 class="sub">Swap for (${LOCATIONS[ui.planLoc]})</h3>
    ${swapRows(swapOptions(s.slot, ui.planLoc, cur), cur, o => `data-act="plan-pick" data-ex="${o.id}"`)}
    <button class="btn ghost big" data-act="browse" data-mode="plan-swap" data-d="${d}" data-s="${k}">${icon('search', 18)} Browse all exercises</button>
    <button class="btn text danger" data-act="slot-remove">Remove from plan</button>`;
}

// ---------- priorities ----------

const TIER_CLASS = { priority: 'bm-t3', grow: 'bm-t2', maintain: 'bm-t1', indirect: 'bm-none' };
export const NEXT_TIER = { priority: 'grow', grow: 'maintain', maintain: 'indirect', indirect: 'priority' };

export function priorityEditor(path) {
  const [root, p] = rootFor(path), pr = getPath(root, p);
  const active = Object.keys(PRESETS).find(k => MUSCLES.every(m => PRESETS[k].priorities[m.id] === pr[m.id]));
  return `<h3 class="sub">Start from</h3><div class="presets">${Object.entries(PRESETS).map(([k, v]) =>
    `<button class="preset${active === k ? ' on' : ''}" aria-pressed="${active === k}" data-act="preset" data-path="${path}" data-v="${k}">${v.label}</button>`).join('')}</div>
    <h3 class="sub">Tap a muscle to change it</h3>
    <div class="map-pick" data-pick="${path}">${bodyMap(Object.fromEntries(MUSCLES.map(m => [m.id, TIER_CLASS[pr[m.id]]])), { label: m => `${MUSCLE[m].name}: ${TIERS[pr[m]].label}`, title: 'Muscle map: priorities' })}</div>
    <div class="legend">${TIER_ORDER.map(t => `<span class="lg-item"><span class="lg-sw ${TIER_CLASS[t]}"></span>${TIERS[t].label}</span>`).join('')}</div>
    <div class="prio">${[...new Set(MUSCLES.map(m => m.group))].map(g => `<div class="prio-group"><h3 class="sub">${g}</h3>
    ${MUSCLES.filter(m => m.group === g).map(m => `<div class="prio-row"><span class="prio-name">${esc(m.name)}</span>
      <div class="seg small">${TIER_ORDER.map(t => `<button class="${pr[m.id] === t ? 'on' : ''}" aria-pressed="${pr[m.id] === t}" data-act="set" data-path="${path}.${m.id}" data-v="${t}">${t === 'indirect' ? 'Indirect' : TIERS[t].label}</button>`).join('')}</div></div>`).join('')}
  </div>`).join('')}</div>`;
}

export function prioritiesSheet() {
  return `${sheetHead('Muscle priorities')}
    <p class="hint">Starting sets per week. Priority: ${TIERS.priority.sets}, Grow: ${TIERS.grow.sets}, Maintain: ${TIERS.maintain.sets}, Indirect: only what compound lifts give. Muscles you’ve already built can go to Maintain, which frees time for the rest.</p>
    ${priorityEditor('priorities')}
    <button class="btn primary big" data-act="close-sheet">Done</button>`;
}
