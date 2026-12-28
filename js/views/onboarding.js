// First start: a few questions, then the plan.
import { BASELINE_PRIORITIES, EXPERIENCE, SPLITS } from '../data.js';
import * as sync from '../sync.js';
import { defaultState } from '../store.js';
import { ui, esc, icon, toggle, weightPicker, KB_WEIGHTS, DB_WEIGHTS, logoSVG } from '../ctx.js';
import { homeToggles, anywhereToggles } from './settings.js';
import { priorityEditor } from './plan.js';

export const OB_STEPS = 8;
const DAYS_TEXT = { 2: 'Two long full-body days. Works, but muscles get fewer sets.', 3: 'Every muscle about three times a week.', 4: 'Room for all sets in 90-minute workouts. A good default.', 5: 'Same sets in shorter workouts.', 6: 'Short, frequent workouts.' };

export function startOnboarding() {
  const d = defaultState();
  ui.ob = { daysPerWeek: 4, split: 'auto', experience: 'intermediate', bodyweight: '', sessionMinutes: 90, home: { ...d.settings.home }, anywhere: { ...d.settings.anywhere }, priorities: { ...BASELINE_PRIORITIES }, calibrate: true };
  ui.obStep = 0;
}

export function viewOnboarding() {
  if (!ui.ob) startOnboarding();
  const o = ui.ob, st = ui.obStep;
  const dots = `<div class="ob-dots">${Array.from({ length: OB_STEPS - 1 }, (_, i) => `<span class="${i < st ? 'on' : ''}"></span>`).join('')}</div>`;
  const nav = (label = 'Continue', act = 'ob-next') => `<div class="ob-nav"><button class="btn ghost" data-act="ob-back">Back</button><button class="btn primary" data-act="${act}">${label}</button></div>`;
  const page = (title, lead, body, n = nav()) => `<div class="ob">${dots}<h1>${title}</h1><p class="lead">${lead}</p>${body}${n}</div>`;
  if (st === 0) {
    return `<div class="ob ob-welcome">
      <div class="ob-logo">${logoSVG()}</div>
      <h1>Physique</h1>
      <p class="lead">A plan for building muscle, based on research, that learns how fast you recover.</p>
      <ul class="ob-points">
        <li>${icon('check', 18)} Learns the recovery speed of every muscle</li>
        <li>${icon('check', 18)} Builds and checks a plan around it</li>
        <li>${icon('check', 18)} Tells you exactly what to beat next time</li>
      </ul>
      <button class="btn primary big" data-act="ob-next">Set up my plan</button>
      ${sync.configured() ? '<button class="btn text" data-act="sync-join">I already use Physique on another device</button>' : ''}
    </div>`;
  }
  if (st === 1) {
    return page('How many days a week?', 'You can change this anytime.', `<div class="opt-list">${[2, 3, 4, 5, 6].map(n => `<button class="opt${o.daysPerWeek === n ? ' on' : ''}" data-act="set" data-path="ob.daysPerWeek" data-v="${n}" data-num="1">
        <span class="opt-big">${n}</span><span class="opt-text"><b>${n} days</b><span>${DAYS_TEXT[n]}</span></span></button>`).join('')}</div>`);
  }
  if (st === 2) {
    const list = SPLITS[o.daysPerWeek], cur = list.some(s => s.id === o.split) ? o.split : 'auto';
    const opt = (id, name, note) => `<button class="opt${cur === id ? ' on' : ''}" data-act="set" data-path="ob.split" data-v="${id}"><span class="opt-text"><b>${esc(name)}</b><span>${esc(note)}</span></span></button>`;
    return page('How should the week look?', 'All splits build about the same muscle with the same weekly sets. You can switch anytime, or draw your own later.', `<div class="opt-list">
      ${opt('auto', 'Made for you', 'No template. Every muscle goes on the days that suit your recovery. Recommended.')}
      ${list.map(s => opt(s.id, s.name, s.note)).join('')}</div>`);
  }
  if (st === 3) {
    return page('Your training background', 'Sets your starting volume. Beginners grow on less.', `<div class="opt-list">${Object.entries(EXPERIENCE).map(([k, v]) => `<button class="opt${o.experience === k ? ' on' : ''}" data-act="set" data-path="ob.experience" data-v="${k}">
        <span class="opt-text"><b>${v.label}</b><span>${{ beginner: 'New, or back after a long break', intermediate: 'Consistent training, still progressing', advanced: 'Years of consistent, hard training' }[k]}</span></span></button>`).join('')}</div>
      <label class="field"><span>Bodyweight (kg, optional)</span>
        <input class="input" inputmode="decimal" data-bind="ob.bodyweight" value="${esc(o.bodyweight)}" placeholder="e.g. 78"></label>
      <p class="hint">Used to estimate strength on pull-ups, push-ups and dips.</p>`);
  }
  if (st === 4) {
    return page('How long can you train?', 'Per workout. 90 minutes fits all sets with proper rest. With less, the lowest-priority sets go first.', `<div class="opt-list grid2">${[45, 60, 75, 90].map(n => `<button class="opt center${o.sessionMinutes === n ? ' on' : ''}" data-act="set" data-path="ob.sessionMinutes" data-v="${n}" data-num="1"><span class="opt-big">${n}</span><span class="muted">minutes</span></button>`).join('')}</div>`);
  }
  if (st === 5) {
    return page('Equipment outside the gym', 'Before each workout you pick Gym, Home or Anywhere. Skip this if you only train at a gym.', `
      <h3 class="sub">Home</h3><div class="card flush">${homeToggles('ob.home')}</div>
      <h3 class="sub">Kettlebells at home (kg)</h3>${weightPicker('ob.home.kb', KB_WEIGHTS)}
      <h3 class="sub">Dumbbells at home (kg)</h3>${weightPicker('ob.home.db', DB_WEIGHTS)}
      <h3 class="sub">Anywhere (travel, hotel, no equipment)</h3>
      <div class="card flush">${anywhereToggles('ob.anywhere')}</div>`);
  }
  if (st === 6) {
    return page('What do you want to grow?', 'Priority gets the most sets. Maintain keeps what you’ve already built in little time. Indirect only gets what compound lifts give it.', priorityEditor('ob.priorities'));
  }
  return page('Two weeks of calibration', 'Your first two weeks teach the app how fast each of your muscles recovers.', `
    <ol class="steps"><li><b>Train as planned.</b> Moderate sets, 2 reps short of failure.</li><li><b>Answer one question a day.</b> Tap how recovered a few muscles feel, on rest days too. It takes under a minute.</li><li><b>Get your numbers.</b> The app shows how fast each muscle recovers and rebuilds your plan around it.</li></ol>
    <div class="card flush">${toggle('ob.calibrate', 'Start with calibration', 'You can also do it later')}</div>`, nav('Build my plan', 'ob-finish'));
}
