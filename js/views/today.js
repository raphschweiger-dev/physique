// Today: recovery check-in, the recommended workout, and the week. Plus everything around starting a workout.
import { MUSCLES, MUSCLE, LOCATIONS, DAY_NAMES } from '../data.js';
import * as E from '../engine.js';
import * as R from '../recovery.js';
import { dayMinutes, weekdaysOf } from '../planner.js';
import {
  S, ui, esc, icon, meter, phasePill, effortLine, muscleChips, muscleOrder, tierOf, names, when, plural, sheetHead,
  isIOS, isStandalone, pct, fmtHours,
} from '../ctx.js';

const HOUR = 36e5;

// ---------- the recovery question ----------

// Five answers per muscle, one tap each. The app's own guess is left out on purpose, so it can't lead you.
export function rateRow(m, value, act = 'rate', bare = false) {
  return `<div class="rate-row${bare ? ' bare' : ''}">${bare ? '' : `<span class="rate-name">${esc(MUSCLE[m].name)}</span>`}
    <div class="rate" role="radiogroup" aria-label="How recovered is your ${esc(MUSCLE[m].name)}?">${R.RATINGS.map((r, i) =>
      `<button role="radio" aria-checked="${value === r.v}" class="rate-b r${i}${value === r.v ? ' on' : ''}" data-act="${act}" data-m="${m}" data-v="${r.v}" title="${r.hint}">${r.label}</button>`).join('')}</div></div>`;
}
export const ratedSince = (m, hours) => { const r = S.recovery.filter(x => x.m === m && Date.now() - x.t < hours * HOUR).pop(); return r ? r.v : null; };

function checkinCard() {
  if (!S.sessions.length) return '';
  const today = new Date().toDateString();
  // Fix today's list once, so rows stay put while you tap through them.
  if (ui.asked?.day !== today || ui.asked.sessions !== S.sessions.length) ui.asked = { day: today, sessions: S.sessions.length, list: R.askNext(S, { max: E.isCalibrating(S.meso) ? 7 : 5 }) };
  const list = ui.asked.list;
  if (!list.length) return '';
  const done = list.filter(m => ratedSince(m, 14) != null).length;
  return `<section class="card">
    <div class="card-head"><h3>How recovered are you?</h3><span class="muted">${done}/${list.length}</span></div>
    <p class="hint tight">${done === list.length ? 'Thanks, that’s all for today.' : 'Move or press on the muscle, then tap. Skip any you’re unsure about.'}</p>
    ${list.map(m => rateRow(m, ratedSince(m, 14))).join('')}
    <button class="btn text small" data-act="rate-all">Rate other muscles</button>
  </section>`;
}

export function rateAllSheet() {
  const trained = R.doses(S), recent = m => { const d = trained[m][trained[m].length - 1]; return d && Date.now() - d.t < 7 * 24 * HOUR; };
  const list = MUSCLES.map(m => m.id).sort((a, b) => recent(b) - recent(a) || muscleOrder(a, b)).filter(m => recent(m) || tierOf(m) !== 'indirect');
  return `${sheetHead('How recovered are you?')}
    <p class="hint">Only rate what you can feel. ${R.RATINGS.map(r => `<b>${r.label}</b>: ${r.hint.toLowerCase()}`).join('. ')}.</p>
    ${list.map(m => rateRow(m, ratedSince(m, 14))).join('')}
    <button class="btn primary big" data-act="close-sheet">Done</button>`;
}

// ---------- notices ----------

const note = (ic, title, text, buttons = '', cls = '') => `<section class="card note ${cls}">${icon(ic, 20)}<div><b>${title}</b><p>${text}</p>${buttons ? `<div class="row wrap">${buttons}</div>` : ''}</div></section>`;

function notices() {
  const out = [];
  if (isIOS() && !isStandalone()) out.push(note('share', 'Install as an app', 'In Safari tap Share, then <b>Add to Home Screen</b>. It opens full-screen and works offline.'));
  if (E.isCalibrating(S.meso)) {
    const n = S.recovery.filter(r => r.t > S.meso.startedAt).length;
    out.push(note('target', `Calibration week ${S.meso.week} of ${E.CALIBRATION_WEEKS}`,
      `The app is learning how fast you recover. ${n ? `${plural(n, 'rating')} so far.` : ''} Answer the check-in every day, including rest days. With daily answers it learns about twice as much.`));
  }
  const reasons = E.easyWeekReasons(S);
  if (reasons.length && S.seen.easy !== `${S.meso.number}:${S.meso.week}`) {
    out.push(note('warn', 'Time for an easy week?', `${reasons.join(' ')} An easy week halves your sets and keeps the weights.`,
      '<button class="btn small primary" data-act="deload-now">Start easy week</button><button class="btn small ghost" data-act="dismiss-easy">Keep going</button>', 'warn'));
  }
  const changes = S.adaptLog.filter(a => !a.manual && a.t > (S.seen.adapt || 0));
  if (changes.length) {
    out.push(note('info', 'Your plan changed', changes.map(c => `<b>${esc(MUSCLE[c.m].name)}: ${c.from} → ${c.to} sets a week.</b> ${esc(c.why)}`).join('<br>'),
      '<button class="btn small ghost" data-act="dismiss-adapt">Got it</button>'));
  }
  const sinceBackup = S.lastBackup ? (Date.now() - S.lastBackup) / 864e5 : Infinity;
  if (S.sessions.length >= 4 && sinceBackup > 21 && !ui.syncOn) {
    out.push(note('info', 'Back up your log', 'Your data lives only on this device. Export a backup now and then.', '<button class="btn small ghost" data-act="go" data-tab="settings">Go to Settings</button>'));
  }
  return out.join('');
}

// ---------- today ----------

export const daySets = d => d.slots.reduce((t, s) => t + s.sets, 0);
export function daySetsByMuscle(day) {
  const by = {};
  for (const s of day.slots) by[s.muscle] = (by[s.muscle] || 0) + s.sets;
  return Object.entries(by).sort((a, b) => muscleOrder(a[0], b[0]));
}

// How ready the day's muscles are, in words.
function dayStatus(day, r) {
  const ms = [...new Set(day.slots.map(s => s.muscle))];
  const tired = ms.filter(m => r[m] < 0.75).sort((a, b) => r[a] - r[b]);
  if (!S.sessions.length) return { cls: 'good', text: 'First workout. Take your time to find the right weights.' };
  if (!tired.length) return { cls: 'good', text: 'Everything in this workout should be recovered.' };
  const h = Math.max(...tired.map(m => R.hoursLeft(S, m, Date.now(), 0.75)));
  return { cls: 'warn', text: `${names(tired)[0].toUpperCase()}${names(tired).slice(1)} may still be tired. Better in about ${fmtHours(h)}.` };
}

export function viewToday() {
  const plan = E.ensurePlan(S), n = plan.days.length;
  const di = Math.min(ui.pickDay ?? E.nextDay(S), n - 1);
  const day = E.dayNow(S, di), r = R.readiness(S), st = dayStatus(day, r);
  const vol = E.weekVolume(S, S.planWeek.index), targets = E.weeklyTargets(S);
  const dateStr = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  const trainedToday = S.sessions.some(s => new Date(s.date).toDateString() === new Date().toDateString());
  const rest = S.sessions.length > 0 && (trainedToday || !E.trainingToday(S));
  const nextWd = nextTrainingDay(trainedToday);
  const prio = MUSCLES.filter(m => tierOf(m.id) === 'priority' && targets[m.id]);
  return `<header class="top"><div><p class="eyebrow">${esc(dateStr)}</p><h1>Today</h1></div>${phasePill()}</header>
    ${notices()}
    ${checkinCard()}
    <section class="card hero">
      <div class="hero-meta"><span>${rest ? `${trainedToday ? 'Done for today' : 'Rest day'} · next ${nextWd}` : `Workout ${S.planWeek.done.length + 1} of ${n} this week`}</span><span>${Math.round(dayMinutes(day))} min · ${daySets(day)} sets</span></div>
      <h2>${esc(day.name)}</h2>
      <p class="ready-line ${st.cls}">${icon(st.cls === 'good' ? 'check' : 'warn', 16)}<span>${st.text}</span></p>
      ${muscleChips(daySetsByMuscle(day))}
      <p class="effort">${effortLine()}</p>
      <button class="btn ${rest ? 'ghost' : 'primary'} big" data-act="start" data-day="${di}">${rest ? 'Train anyway' : 'Start workout'}</button>
      <button class="btn text" data-act="pick-day">Pick another day</button>
    </section>
    <section class="card">
      <div class="card-head"><h3>This week</h3><span class="muted">${S.planWeek.done.length} of ${n} done</span></div>
      <div class="week-strip">${plan.days.map(d => {
        const done = S.planWeek.done.includes(d.index);
        return `<button class="wd${done ? ' done' : ''}${d.index === di ? ' next' : ''}" data-act="choose-day" data-day="${d.index}"><span class="wd-dot">${done ? icon('check', 16) : d.index + 1}</span><span class="wd-name">${esc(d.name)}</span></button>`;
      }).join('')}</div>
    </section>
    ${prio.length ? `<section class="card">
      <div class="card-head"><h3>Priority muscles</h3><button class="btn text small" data-act="go" data-tab="muscles">All muscles ${icon('chevron', 14)}</button></div>
      ${prio.map(m => { const done = vol[m.id] || 0, t = targets[m.id];
        return `<button class="mini-row" data-act="muscle" data-m="${m.id}"><span class="mini-top"><span>${esc(m.name)}</span><span class="num-label"><b>${E.fmtSets(done)}</b> / ${t} sets</span></span>${meter(done, t)}</button>`; }).join('')}
    </section>` : ''}`;
}

function nextTrainingDay(skipToday) {
  const wd = weekdaysOf(S), today = (new Date().getDay() + 6) % 7;
  for (let k = skipToday ? 1 : 0; k <= 7; k++) if (wd.includes((today + k) % 7)) return k === 1 ? 'tomorrow' : `on ${DAY_NAMES[(today + k) % 7]}`;
  return `on ${DAY_NAMES[wd[0]]}`;
}

// ---------- starting a workout ----------

export function kitSummary(loc) {
  if (loc === 'gym') return 'Machines, cables, free weights';
  const list = (...x) => { const k = x.filter(Boolean).join(', ') || 'bodyweight only'; return k[0].toUpperCase() + k.slice(1); };
  if (loc === 'home') {
    const h = S.settings.home;
    return list(h.bar && 'pull-up bar', h.barbell && 'barbell', h.kb.length && plural(h.kb.length, 'kettlebell'), h.db.length && plural(h.db.length, 'dumbbell weight'), h.bench && 'bench', h.bands && 'bands', h.rings && 'rings');
  }
  const a = S.settings.anywhere;
  return list('bodyweight, a door', a.chair && 'a chair', a.bands && 'bands', a.backpack && 'a loaded backpack');
}

// One sheet before each workout: where, how long, and how the day's muscles feel.
export function startSheet() {
  const { day, loc, minutes, ready } = ui.sheet;
  const d = E.dayNow(S, day), full = Math.round(dayMinutes(d));
  const ms = daySetsByMuscle(d).map(([m]) => m);
  const known = R.doses(S);
  const ask = S.settings.askReady ? ms.filter(m => known[m].some(x => Date.now() - x.t < 7 * 24 * HOUR)).slice(0, 8) : [];
  const times = [45, 60, 75, 90].filter(t => t < full - 5);
  return `${sheetHead(esc(d.name), `${daySets(d)} sets, about ${full} min`)}
    <h3 class="sub">Where</h3>
    <div class="seg" role="radiogroup" aria-label="Where">${Object.entries(LOCATIONS).map(([k, l]) => `<button role="radio" aria-checked="${loc === k}" class="${loc === k ? 'on' : ''}" data-act="start-set" data-k="loc" data-v="${k}">${l}</button>`).join('')}</div>
    <p class="hint tight">${esc(kitSummary(loc))}</p>
    ${times.length ? `<h3 class="sub">Time today</h3>
    <div class="seg" role="radiogroup" aria-label="Time today">${[...times.map(t => [t, `${t} min`]), ['', 'Full']].map(([v, l]) => `<button role="radio" aria-checked="${(minutes || '') === v}" class="${(minutes || '') === v ? 'on' : ''}" data-act="start-set" data-k="minutes" data-v="${v}">${l}</button>`).join('')}</div>` : ''}
    ${ask.length ? `<h3 class="sub">How recovered are these?</h3>${ask.map(m => rateRow(m, ready[m] ?? null, 'start-rate')).join('')}
      <p class="hint">${E.isCalibrating(S.meso) ? 'During calibration your answers don’t change the workout. They teach the app.' : 'Tired muscles get fewer sets today. Skip any you’re unsure about.'}</p>` : ''}
    <button class="btn primary big" data-act="start-go">Start workout</button>`;
}

export function switchLocSheet() {
  const cur = S.active.loc;
  return `${sheetHead('Switch location')}
    <div class="loc-list">${Object.entries(LOCATIONS).map(([loc, label]) => `<button class="loc-row${loc === cur ? ' cur' : ''}" data-act="switch-to" data-loc="${loc}"${loc === cur ? ' disabled' : ''}>
        <span class="loc-ic">${icon(loc, 26)}</span><span class="lr-main"><b>${label}</b><span class="muted">${esc(kitSummary(loc))}</span></span>${loc === cur ? icon('check', 18) : icon('chevron', 16)}</button>`).join('')}</div>
    <p class="hint">Exercises you haven’t started get swapped for this location. Logged sets stay.</p>`;
}

export function pickDaySheet() {
  const r = R.readiness(S);
  return `${sheetHead('Pick a day')}
    ${S.plan.days.map((_, i) => E.dayNow(S, i)).map(d => `<button class="list-row" data-act="choose-day" data-day="${d.index}">
      <span class="lr-main"><b>${S.planWeek.done.includes(d.index) ? '✓ ' : ''}${esc(d.name)}</b><span class="muted">${Math.round(dayMinutes(d))} min · ${daySets(d)} sets${S.sessions.length ? ` · ${pct(E.dayReadiness(S, d.index, r))} recovered` : ''}</span></span>${icon('chevron', 16)}</button>`).join('')}`;
}

// ---------- after a workout ----------

export function finishSheet() {
  const a = S.active, done = a.exercises.filter(e => e.sets.some(s => s.done)), open = a.exercises.length - done.length;
  return `${sheetHead('Finish workout')}
    ${open ? `<p class="lead">${plural(open, 'exercise')} not started. ${open === 1 ? 'It counts' : 'They count'} as skipped.</p>` : ''}
    <h3 class="sub">Did a joint hurt? (optional)</h3>
    ${done.map(e => `<button class="list-row pick${ui.sheet.pain.has(e.exId) ? ' sel' : ''}" data-act="pain" data-ex="${e.exId}" aria-pressed="${ui.sheet.pain.has(e.exId)}"><span class="lr-main"><b>${esc(exName(e.exId))}</b></span><span class="pain-tag">${ui.sheet.pain.has(e.exId) ? 'Hurt' : 'Fine'}</span></button>`).join('')}
    <p class="hint">If an exercise hurts twice, the app suggests another one.</p>
    <button class="btn primary big" data-act="finish-save">Save workout</button>
    <button class="btn text" data-act="close-sheet">Back to workout</button>`;
}
let exName = id => id;
export const setExName = fn => { exName = fn; };

export function summarySheet() {
  const { session, prs, week } = ui.sheet;
  const sets = session.exercises.reduce((t, e) => t + e.sets.length, 0);
  const top = Object.entries(E.volumeOf(session.exercises)).filter(([, v]) => v >= 1).sort((a, b) => muscleOrder(a[0], b[0]));
  const main = [...new Set(session.exercises.map(e => e.muscle))].sort(muscleOrder).slice(0, 6);
  return `${sheetHead(`${esc(session.dayName)} done`, 'Workout saved')}
    <div class="stat-row"><div class="stat"><span class="stat-v">${session.durationMin}</span><span class="stat-l">minutes</span></div>
      <div class="stat"><span class="stat-v">${sets}</span><span class="stat-l">hard sets</span></div>
      <div class="stat"><span class="stat-v">${prs.length}</span><span class="stat-l">PRs</span></div></div>
    ${prs.length ? `<h3 class="sub">New personal records</h3><ul class="kv good">${prs.map(p => `<li><span>${icon('up', 14)} ${esc(p.name)}</span><span>+${Math.max(1, Math.round((p.now / p.best - 1) * 100))}%</span></li>`).join('')}</ul>` : ''}
    <h3 class="sub">Sets per muscle</h3>${muscleChips(top)}
    <h3 class="sub">Ready to train again, estimated</h3>
    <ul class="kv">${main.map(m => { const h = R.hoursLeft(S, m); return `<li><span>${esc(MUSCLE[m].name)}</span><span>${h ? when(Date.now() + h * HOUR) : 'now'}</span></li>`; }).join('')}</ul>
    ${week ? `<p class="note-line">${icon('check', 16)} ${E.isDeload(S.meso) ? 'Week complete. Next up: an easy week.' : E.isCalibrating(S.meso) ? 'First calibration week complete. One more to go.' : `Week complete. Week ${S.meso.week} starts now.`}</p>` : ''}
    <button class="btn primary big" data-act="${week?.calibrated ? 'show-calibration' : 'close-sheet'}">${week?.calibrated ? 'See your calibration' : 'Done'}</button>`;
}

