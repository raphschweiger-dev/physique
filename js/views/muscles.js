// The muscle map in three modes, and the page of a single muscle.
import { MUSCLES, MUSCLE, TIERS, TIER_ORDER, SLOTS, RECOVERY, BASIS } from '../data.js';
import { EXERCISE, EXERCISES } from '../library.js';
import * as E from '../engine.js';
import * as R from '../recovery.js';
import { planByMuscle } from '../planner.js';
import { bodyMap, RECOVERY_STEPS, recoveryStep, VOLUME_STEPS, volumeStep, SPEED_STEPS, speedStep } from '../body.js';
import { weekBars, recoveryChart } from '../charts.js';
import { S, ui, esc, icon, seg, meter, phasePill, tierOf, pct, plural, sheetHead, when, contentWidth, exLine, names } from '../ctx.js';
import { rateRow, ratedSince } from './today.js';
import { quality } from './workout.js';
import { frequencySection } from './split.js';

const HOUR = 36e5;
const legend = steps => `<div class="legend">${steps.map(s => `<span class="lg-item"><span class="lg-sw ${s.cls}"></span>${s.label}</span>`).join('')}</div>`;
const MIN_RATINGS = 3;    // below this, a muscle's own speed isn't shown as learned

export function viewMuscles() {
  const body = { recovery: recoveryMode, volume: volumeMode, speed: speedMode }[ui.mv]();
  return `<header class="top"><div><p class="eyebrow">${{ recovery: 'How ready you are', volume: 'This training week', speed: 'What the app has learned' }[ui.mv]}</p><h1>Muscles</h1></div>${phasePill()}</header>
    ${seg('ui.mv', [['recovery', 'Recovery'], ['volume', 'Volume'], ['speed', 'Speed']], { label: 'Map mode' })}${body}`;
}

const mapCard = (cls, label, title, steps, extra = '') => `<section class="card map-card">${extra}
    ${bodyMap(cls, { selected: ui.sel, label, title })}
    <div class="map-labels"><span>Front</span><span>Back</span></div>${legend(steps)}</section>`;

function recoveryMode() {
  const t = Date.now() + ui.ahead * HOUR, r = R.readiness(S, t);
  const cls = Object.fromEntries(MUSCLES.map(m => [m.id, recoveryStep(r[m.id]).cls]));
  const list = MUSCLES.map(m => m.id).filter(m => r[m] < R.READY).sort((a, b) => r[a] - r[b]);
  return `${mapCard(cls, m => `${MUSCLE[m].name}: ${recoveryStep(r[m]).label}, ${pct(r[m])}`, 'Muscle map: estimated recovery', RECOVERY_STEPS,
    seg('ui.ahead', [[0, 'Now'], [24, 'In 1 day'], [48, 'In 2 days']], { numeric: true, small: true, label: 'Time' }))}
    <button class="btn ghost big slim" data-act="rate-all">Rate how you feel</button>
    ${list.length ? `<section class="card flush"><div class="card-head pad"><h3>Still recovering${ui.ahead ? ` in ${ui.ahead / 24} day${ui.ahead > 24 ? 's' : ''}` : ''}</h3><span class="muted">estimated</span></div>
      ${list.map(m => { const h = R.hoursLeft(S, m); return `<button class="vrow" data-act="muscle" data-m="${m}">
        <span class="vrow-top"><span class="vname"><i class="dot ${recoveryStep(r[m]).cls}"></i>${esc(MUSCLE[m].name)}</span><span class="num-label"><b>${pct(r[m])}</b></span></span>
        <span class="vrow-sub"><span>${recoveryStep(r[m]).label}</span><span>${h ? `ready ${when(Date.now() + h * HOUR)}` : 'ready now'}</span></span></button>`; }).join('')}</section>`
      : `<p class="hint center">${S.sessions.length ? 'Every muscle should be recovered.' : 'After your first workout, this map shows what is still tired.'}</p>`}`;
}

function volumeMode() {
  const vol = E.weekVolume(S, S.planWeek.index), freq = E.weekFrequency(S, S.planWeek.index), targets = E.weeklyTargets(S);
  const planned = Object.fromEntries(planByMuscle(S, E.ensurePlan(S), E.planMap(S, ui.planLoc)).map(r => [r.m, r.sets]));
  const cls = Object.fromEntries(MUSCLES.map(m => [m.id, volumeStep(vol[m.id] || 0, targets[m.id])?.cls || 'bm-none']));
  return `${mapCard(cls, m => `${MUSCLE[m].name}: ${E.fmtSets(vol[m] || 0)}${targets[m] ? ` of ${targets[m]}` : ''} sets`, 'Muscle map: sets done this week', [...VOLUME_STEPS, { cls: 'bm-none', label: 'No target' }])}
    ${TIER_ORDER.map(t => {
      const ms = MUSCLES.filter(m => tierOf(m.id) === t);
      if (!ms.length) return '';
      return `<section class="card flush"><div class="card-head pad"><h3>${TIERS[t].label}</h3><span class="muted">${t === 'indirect' ? 'from compound lifts' : 'sets this week'}</span></div>
      ${ms.map(({ id: m, name }) => { const done = vol[m] || 0, target = targets[m];
        return `<button class="vrow" data-act="muscle" data-m="${m}">
          <span class="vrow-top"><span class="vname">${esc(name)}</span><span class="num-label"><b>${E.fmtSets(done)}</b>${target ? ` / ${target}` : ''}</span></span>
          ${meter(done, target, planned[m])}
          <span class="vrow-sub"><span>${freq[m] ? `Trained ${freq[m]}× directly` : planned[m] ? `${E.fmtSets(planned[m])} planned` : 'Not in the plan'}</span>${!target ? '' : done >= target ? `<span class="status good">${icon('check', 14)} Target hit</span>` : `<span>${E.fmtSets(target - done)} to go</span>`}</span>
        </button>`; }).join('')}</section>`;
    }).join('')}
    <p class="hint">Dark bar: done. Light bar: planned this week. Tick: target. Helper muscles get ½ a set.</p>`;
}

// ---------- learned recovery speed ----------

const known = f => MUSCLES.map(m => m.id).filter(m => f.muscles[m].ratings >= MIN_RATINGS);

// Your range against a typical lifter's, for every muscle on one shared hour axis.
export function speedRows(f, ms) {
  const max = Math.min(120, Math.max(72, ...ms.map(m => f.muscles[m].hi)) * 1.05), x = h => `${Math.min(100, (h / max) * 100).toFixed(1)}%`;
  return ms.map(m => { const e = f.muscles[m], s = speedStep(e); return `<button class="vrow" data-act="muscle" data-m="${m}">
      <span class="vrow-top"><span class="vname"><i class="dot ${s.cls}"></i>${esc(MUSCLE[m].name)}</span><span class="num-label"><b>${Math.round(e.hours)} h</b></span></span>
      <span class="rng" aria-hidden="true"><span class="rng-bar" style="left:${x(e.lo)};right:calc(100% - ${x(e.hi)})"></span><span class="rng-typ" style="left:${x(e.typical)}"></span><span class="rng-dot ${s.cls}" style="left:${x(e.hours)}"></span></span>
      <span class="vrow-sub"><span>${s.label}</span><span>likely ${Math.round(e.lo)}–${Math.round(e.hi)} h, typical ${Math.round(e.typical)} h</span></span></button>`; }).join('');
}

function speedMode() {
  const f = R.fit(S), ms = known(f).sort((a, b) => f.muscles[b].hours / f.muscles[b].typical - f.muscles[a].hours / f.muscles[a].typical);
  const cls = Object.fromEntries(MUSCLES.map(m => [m.id, ms.includes(m.id) ? speedStep(f.muscles[m.id]).cls : 'bm-none']));
  if (!ms.length) {
    return `${mapCard(cls, m => `${MUSCLE[m].name}: no data yet`, 'Muscle map: recovery speed, no data yet', SPEED_STEPS)}
      <section class="card note">${icon('target', 20)}<div><b>Nothing learned yet</b><p>Rate how recovered a muscle feels at least ${MIN_RATINGS} times after training it. Two calibration weeks with a daily check-in are the quickest way.</p>
      ${E.isCalibrating(S.meso) ? '' : '<div class="row"><button class="btn small primary" data-act="calibrate">Start calibration</button></div>'}</div></section>`;
  }
  return `${mapCard(cls, m => `${MUSCLE[m].name}: ${ms.includes(m) ? `${speedStep(f.muscles[m]).label}, about ${Math.round(f.muscles[m].hours)} hours` : 'not enough ratings'}`, 'Muscle map: how fast each muscle recovers', [...SPEED_STEPS, { cls: 'bm-none', label: 'Not enough ratings' }])}
    <section class="card flush"><div class="card-head pad"><h3>Hours to recover</h3><span class="muted">after ${R.TYPICAL} hard sets</span></div>${speedRows(f, ms)}</section>
    <p class="hint">Dot: your estimate. Bar: where it most likely lies. Tick: a typical lifter. Overall you recover ${overall(f)}. The more you rate, the shorter the bars get.</p>`;
}
export function overall(f) {
  const ms = known(f), r = ms.reduce((t, m) => t + Math.log(f.muscles[m].hours / f.muscles[m].typical), 0) / (ms.length || 1);
  const p = Math.round(Math.abs(Math.exp(r) - 1) * 100);
  return p < 8 ? 'about as fast as a typical lifter' : `about ${p}% ${r > 0 ? 'slower' : 'faster'} than a typical lifter`;
}

// What the two calibration weeks found, and what the new plan does with it.
export function calibrationSheet() {
  const f = R.fit(S), ms = known(f).sort((a, b) => f.muscles[b].hours / f.muscles[b].typical - f.muscles[a].hours / f.muscles[a].typical);
  const is = label => ms.filter(m => speedStep(f.muscles[m]).label === label), slow = is('Slower'), fast = is('Faster').reverse();
  const maybe = [...is('Maybe slower'), ...is('Maybe faster')], same = is('Typical');
  const n = S.recovery.length;
  if (!ms.length) return `${sheetHead('Calibration finished', 'Two weeks done')}<p class="lead">There weren’t enough ratings to learn your recovery, so the plan keeps typical values. Answer the check-in on Today and it will still learn.</p><button class="btn primary big" data-act="close-sheet">OK</button>`;
  return `${sheetHead('What we learned', `From ${plural(n, 'rating')}`)}
    <p class="lead">You recover ${overall(f)}.</p>
    ${slow.length ? `<h3 class="sub">Slower than typical</h3>${speedRows(f, slow)}` : ''}
    ${fast.length ? `<h3 class="sub">Faster than typical</h3>${speedRows(f, fast)}` : ''}
    ${maybe.length ? `<h3 class="sub">Not clear yet</h3>${speedRows(f, maybe)}` : ''}
    ${same.length ? `<p class="hint">Typical so far: ${esc(names(same, 22))}.</p>` : ''}
    <p class="hint">Your plan has been rebuilt with these numbers. Slow muscles get smaller sessions and longer gaps. The estimate keeps improving with every rating.</p>
    <p class="hint">Two weeks can’t show how many sets are best for you. The app adjusts sets slowly, from how your strength develops.</p>
    <button class="btn primary big" data-act="see-plan">See your plan</button>`;
}

// ---------- one muscle ----------

export function muscleSheet() {
  const { m } = ui.sheet, f = R.fit(S), e = f.muscles[m], r = R.readiness(S)[m], step = recoveryStep(r), left = R.hoursLeft(S, m);
  const vol = E.weekVolume(S, S.planWeek.index), targets = E.weeklyTargets(S), target = targets[m], done = vol[m] || 0;
  const row = planByMuscle(S, E.ensurePlan(S), E.planMap(S, ui.planLoc)).find(x => x.m === m);
  const hist = E.volumeHistory(S).slice(-7);
  const weeks = hist.map(w => ({ label: `W${w.week + 1}`, v: Math.round((w.vol[m] || 0) * 2) / 2, target: w.targets?.[m] || 0, current: w.week === S.planWeek.index }));
  if (!hist.some(w => w.week === S.planWeek.index)) weeks.push({ label: `W${S.planWeek.index + 1}`, v: Math.round(done * 2) / 2, target, current: true });
  const trend = E.strengthTrend(S, m), adj = S.offsets[m] || 0;
  const planned = S.plan.days.flatMap(d => d.slots.map(s => ({ d, s, ex: EXERCISE[s.ex?.[ui.planLoc]] }))).map(x => ({ ...x, w: (x.ex ? E.exerciseMap(x.ex) : SLOTS[x.s.slot].map)[m] })).filter(x => x.w);
  const best = EXERCISES.filter(x => !x.lib && E.exerciseMap(x)[m] === 1 && x.locs.includes('gym') && !S.hidden.includes(x.id)).sort((a, b) => b.q - a.q || (b.len === 'long') - (a.len === 'long')).slice(0, 4);
  const last = S.adaptLog.filter(a => a.m === m).pop();
  return `${sheetHead(esc(MUSCLE[m].name), esc(MUSCLE[m].group))}
    <div class="stat-row">
      <div class="stat"><span class="stat-v">${pct(r)}</span><span class="stat-l"><i class="dot ${step.cls}"></i>${step.label.toLowerCase()}</span></div>
      <div class="stat"><span class="stat-v">${E.fmtSets(done)}<small>${target ? ` / ${target}` : ''}</small></span><span class="stat-l">sets this week</span></div>
      <div class="stat"><span class="stat-v">${Math.round(e.hours)} h</span><span class="stat-l">to recover</span></div>
    </div>
    <h3 class="sub">How does it feel now?</h3>${rateRow(m, ratedSince(m, 14), 'rate', true)}
    <p class="hint tight">${left ? `Estimated ready ${when(Date.now() + left * HOUR)}.` : 'Estimated ready to train hard.'}</p>
    <h3 class="sub">Recovery after ${R.TYPICAL} hard sets</h3>
    ${recoveryChart(h => R.curve(e, R.TYPICAL, h), h => R.curve({ a: 1, tau: R.baseTau(m) }, R.TYPICAL, h), { width: contentWidth(36), ready: R.READY, learned: e.ratings >= MIN_RATINGS })}
    <p class="hint">${e.ratings >= MIN_RATINGS ? `About ${Math.round(e.hours)} hours for you (likely ${Math.round(e.lo)}–${Math.round(e.hi)}), typical is ${Math.round(e.typical)}. From ${plural(e.ratings, 'rating')} and your logged lifts.` : `Rated ${plural(e.ratings, 'time')} so far, so this is mostly the typical value.`} ${BASIS[RECOVERY[m].basis]}</p>
    ${frequencySection(m, e, target)}
    <h3 class="sub">Priority</h3>
    <div class="seg small">${TIER_ORDER.map(t => `<button class="${tierOf(m) === t ? 'on' : ''}" aria-pressed="${tierOf(m) === t}" data-act="set" data-path="priorities.${m}" data-v="${t}">${t === 'indirect' ? 'Indirect' : TIERS[t].label}</button>`).join('')}</div>
    ${target ? `<div class="stepper"><span><b>Weekly sets</b><span class="muted">${adj ? `${adj > 0 ? '+' : ''}${adj} from the starting value` : 'starting value'}</span></span>
      <span class="step-ctl"><button class="icon-btn" data-act="target" data-m="${m}" data-v="-1" aria-label="One set less">${icon('minus', 18)}</button><b>${target}</b><button class="icon-btn" data-act="target" data-m="${m}" data-v="1" aria-label="One set more">${icon('plus', 18)}</button></span></div>` : ''}
    ${last ? `<p class="hint">${last.manual ? 'Last change: you, ' : 'Last change: '}${last.from} → ${last.to} sets. ${esc(last.why)}</p>` : ''}
    ${weeks.some(w => w.v || w.target) ? `<h3 class="sub">Sets per week</h3>${weekBars(weeks, { width: contentWidth(36) })}` : ''}
    ${trend && trend.n >= 4 ? `<p class="hint">Strength: about ${trend.perWeek >= 0 ? '+' : '−'}${Math.abs(trend.perWeek * 100).toFixed(1)}% a week (±${(trend.sd * 128).toFixed(1)}) over the last ${Math.max(1, Math.round(trend.weeks))} weeks.</p>` : ''}
    <h3 class="sub">In your plan${row.sets ? `: ${E.fmtSets(row.sets)} sets, ${row.touched}× a week` : ''}</h3>
    ${planned.length ? `<ul class="kv">${planned.map(({ d, s, ex, w }) => `<li><span>${esc(ex?.name || SLOTS[s.slot].name)}<span class="muted"> · ${esc(d.name)}</span></span><span>${w === 1 ? plural(s.sets, 'set') : `${s.sets} × ${w === 0.5 ? '½' : '¼'}`}</span></li>`).join('')}</ul>` : '<p class="muted">Nothing in the plan trains it.</p>'}
    ${best.length ? `<h3 class="sub">Good exercises for it</h3>${best.map(x => `<button class="list-row" data-act="exercise" data-ex="${x.id}"><span class="lr-main"><b>${esc(x.name)}</b><span class="muted">${esc(exLine(x))}</span></span>${quality(x)}</button>`).join('')}` : ''}
    <button class="btn text" data-act="library-for" data-m="${m}">All exercises for ${esc(MUSCLE[m].name.toLowerCase())}</button>`;
}
