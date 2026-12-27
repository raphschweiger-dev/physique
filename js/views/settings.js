// Settings, equipment, sync and backups.
import { LOCATIONS, EXPERIENCE } from '../data.js';
import { EXERCISE } from '../library.js';
import * as sync from '../sync.js';
import { S, ui, esc, icon, seg, toggle, weightPicker, KB_WEIGHTS, DB_WEIGHTS, isStandalone, rootFor, getPath } from '../ctx.js';

export const homeToggles = path => `${toggle(`${path}.bar`, 'Pull-up bar')}${toggle(`${path}.chair`, 'Sturdy chair or couch', 'For split squats, rows, hip thrusts')}${toggle(`${path}.bench`, 'Weight bench')}
  ${toggle(`${path}.barbell`, 'Barbell and plates')}${toggle(`${path}.bands`, 'Resistance bands')}${toggle(`${path}.dipbars`, 'Dip bars')}${toggle(`${path}.rings`, 'Rings or suspension trainer')}${toggle(`${path}.wheel`, 'Ab wheel')}`;

export function anywhereToggles(path) {
  const [root, p] = rootFor(path), a = getPath(root, p);
  return `${toggle(`${path}.chair`, 'Chair, bed or bench', 'To put your feet or hands on')}
    ${toggle(`${path}.bands`, 'Resistance bands', 'They weigh nothing and unlock many exercises')}
    ${toggle(`${path}.backpack`, 'Backpack you can load', 'Books or water bottles, for raises, curls and extensions')}
    ${a.backpack ? `<label class="field inset"><span>Most you can load it with (kg)</span>
      <input class="input" inputmode="decimal" data-bind="${path}.backpackMax" data-numeric="1" value="${esc(a.backpackMax)}"></label>` : ''}`;
}

export function viewSettings() {
  const lastB = S.lastBackup ? new Date(S.lastBackup).toLocaleDateString('en-GB') : 'never';
  const hidden = S.hidden.filter(id => EXERCISE[id]);
  return `<header class="top"><div><p class="eyebrow">Physique</p><h1>Settings</h1></div></header>
    <button class="card link-card" data-act="science"><span class="loc-ic">${icon('book', 24)}</span><span class="lr-main"><b>The science</b><span class="muted">What works, how sure we are, and the studies</span></span>${icon('chevron', 16)}</button>
    <section class="card">
      <h3>Training</h3>
      <h4 class="sub">Experience</h4>${seg('profile.experience', Object.entries(EXPERIENCE).map(([k, v]) => [k, v.label]), { small: true })}
      <h4 class="sub">Longest workout (min)</h4>${seg('profile.sessionMinutes', [[45, '45'], [60, '60'], [75, '75'], [90, '90'], [120, '120']], { numeric: true })}
      <p class="hint tight">90 minutes is enough for every muscle on four days. More only helps with fewer days.</p>
      <h4 class="sub">Where you train</h4>${seg('settings.location', [['ask', 'Ask'], ...Object.entries(LOCATIONS)], { small: true })}
      <label class="field"><span>Bodyweight (kg)</span><input class="input" inputmode="decimal" data-bind="profile.bodyweight" value="${esc(S.profile.bodyweight ?? '')}" placeholder="optional"></label>
      <div class="flush-in gap">${toggle('settings.askReady', 'Ask how recovered I am before a workout')}${toggle('settings.sound', 'Beep when rest is over', 'Follows the iPhone silent switch')}</div>
    </section>
    <section class="card">
      <h3>Home</h3>
      <div class="flush-in">${homeToggles('settings.home')}</div>
      <h4 class="sub">Kettlebells (kg)</h4>${weightPicker('settings.home.kb', KB_WEIGHTS)}
      <h4 class="sub">Dumbbells (kg)</h4>${weightPicker('settings.home.db', DB_WEIGHTS)}
    </section>
    <section class="card">
      <h3>Anywhere</h3>
      <p class="hint">For travel, hotels or days without equipment. A door and a towel are assumed.</p>
      <div class="flush-in">${anywhereToggles('settings.anywhere')}</div>
    </section>
    <section class="card">
      <h3>Gym weight jumps (kg)</h3>
      <p class="hint">The smallest increase your gym allows for each type of equipment.</p>
      <div class="grid-inputs">${[['dumbbell', 'Dumbbells'], ['barbell', 'Barbell'], ['machine', 'Machines'], ['cable', 'Cables'], ['smith', 'Smith'], ['bodyweight', 'Added weight']].map(([k, l]) =>
        `<label class="field"><span>${l}</span><input class="input" inputmode="decimal" data-bind="settings.gymSteps.${k}" data-numeric="1" value="${esc(S.settings.gymSteps[k])}"></label>`).join('')}</div>
    </section>
    ${hidden.length ? `<section class="card flush"><div class="card-head pad"><h3>Not at my gym</h3></div>${hidden.map(id => `<div class="list-row static"><span class="lr-main"><b>${esc(EXERCISE[id].name)}</b></span><button class="btn small ghost" data-act="hide" data-ex="${id}">Show again</button></div>`).join('')}</section>` : ''}
    ${syncCard()}
    <section class="card">
      <h3>Your data</h3>
      <p class="hint">${sync.isOn() ? 'Your log is on this device and in your synced copy.' : 'Everything is stored on this device only.'} Export a backup now and then, for example to iCloud Drive through the share sheet. Last backup: <b>${esc(lastB)}</b>.</p>
      <div class="row wrap"><button class="btn small primary" data-act="export">${icon('share', 16)} Export backup</button><button class="btn small ghost" data-act="import">Import backup</button></div>
      <input type="file" id="import-file" accept="application/json,.json" hidden>
      <button class="btn text danger" data-act="reset">Erase all data</button>
    </section>
    ${!isStandalone() ? `<section class="card note">${icon('share', 20)}<div><b>Install on iPhone</b><p>Open this page in Safari, tap Share, then <b>Add to Home Screen</b>. Set it up after installing: the installed app keeps its own data.</p></div></section>` : ''}
    <p class="hint center">Physique 2</p>`;
}

// ---------- sync ----------

function syncStatusText() {
  const { lastSync, error } = sync.status();
  if (error) return error;
  if (!lastSync) return 'Not synced yet.';
  const mins = Math.round((Date.now() - lastSync) / 60000);
  if (mins < 1) return 'Synced just now.';
  if (mins < 60) return `Synced ${mins} min ago.`;
  return `Last synced ${new Date(lastSync).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}.`;
}

export function updateSyncStatus() {
  const el = document.getElementById('sync-status');
  if (el) el.textContent = syncStatusText();
}

export function syncCard() {
  if (!sync.configured()) return '';
  if (!sync.isOn()) {
    return `<section class="card">
      <h3>Sync across devices</h3>
      <p class="hint">Use the same log on your phone, tablet and computer. Turning sync on stores a copy of your log online, under a private code only your devices know.</p>
      <div class="row wrap"><button class="btn small primary" data-act="sync-on">Turn on sync</button><button class="btn small ghost" data-act="sync-join">I have a code</button></div>
    </section>`;
  }
  return `<section class="card">
    <h3>Sync across devices</h3>
    <div class="sync-code"><span>Your sync code</span><b>${esc(sync.code())}</b></div>
    <p class="hint" id="sync-status">${esc(syncStatusText())}</p>
    <div class="row wrap"><button class="btn small ghost" data-act="sync-copy">Copy code</button><button class="btn small ghost" data-act="sync-now">Sync now</button><button class="btn small ghost" data-act="sync-manage">Manage…</button></div>
    <p class="hint">On another device: Settings → Sync across devices → I have a code. Anyone with this code can see and change your log, so keep it private.</p>
  </section>`;
}

const inviteField = () => `<label class="field"><span>Invite key</span>
  <input class="input code-input" id="sync-invite-input" value="${esc(ui.sheet.invite || '')}" placeholder="XXXX-XXXX-XXXX" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false"></label>`;

export function syncOnSheet() {
  return `<div class="sheet-head"><h2>Turn on sync</h2><button class="icon-btn" data-act="close-sheet" aria-label="Close">${icon('close')}</button></div>
    <p class="hint">Starting sync needs the invite key from whoever shared the app with you. Your other devices then only need your sync code.</p>
    ${inviteField()}
    ${ui.sheet.error ? `<p class="form-error" role="alert">${esc(ui.sheet.error)}</p>` : ''}
    <button class="btn primary big" data-act="sync-on-go"${ui.sheet.busy ? ' disabled' : ''}>${ui.sheet.busy ? 'Turning on…' : 'Turn on sync'}</button>`;
}

export function syncManageSheet() {
  const row = (act, title, sub, danger = false) => `<button class="list-row" data-act="${act}">
    <span class="lr-main"><b${danger ? ' class="danger-text"' : ''}>${title}</b><span class="muted">${sub}</span></span>${icon('chevron', 16)}</button>`;
  return `<div class="sheet-head"><div><p class="eyebrow">Sync across devices</p><h2>Manage sync</h2></div><button class="icon-btn" data-act="close-sheet" aria-label="Close">${icon('close')}</button></div>
    ${row('sync-join', 'Use a code from another device', 'Switch this device to that log. Workouts on this device get added to it.')}
    ${row('sync-rotate', 'Make a new code', 'If your code got out. Your log moves to a fresh code and the old one stops working.')}
    ${row('sync-off', 'Turn off on this device', 'This device keeps its data. The online copy stays.')}
    ${row('sync-delete', 'Delete the online copy', 'Removes your synced log from the cloud. Devices keep their data.', true)}`;
}

export function syncRotateSheet() {
  return `<div class="sheet-head"><h2>Make a new code</h2><button class="icon-btn" data-act="close-sheet" aria-label="Close">${icon('close')}</button></div>
    <p class="hint">Your log moves to a fresh code and the old code stops working, also for anyone who knew it. Enter the new code on your other devices afterwards.</p>
    ${sync.hasInvite() ? '' : inviteField()}
    ${ui.sheet.error ? `<p class="form-error" role="alert">${esc(ui.sheet.error)}</p>` : ''}
    <button class="btn primary big" data-act="sync-rotate-go"${ui.sheet.busy ? ' disabled' : ''}>${ui.sheet.busy ? 'Moving your log…' : 'Make a new code'}</button>`;
}

export function eraseSheet() {
  return `<div class="sheet-head"><h2>Erase all data?</h2></div>
    <p class="lead">Every workout, measurement and setting on this device will be deleted. Export a backup first if you might want it back.</p>
    <p class="hint">Sync is on. Your synced log is also stored online. Erase it there too, or only on this device?</p>
    ${ui.sheet.error ? `<p class="form-error" role="alert">${esc(ui.sheet.error)}</p>` : ''}
    <button class="btn danger-fill big" data-act="erase-all"${ui.sheet.busy ? ' disabled' : ''}>${ui.sheet.busy ? 'Erasing…' : 'Erase here and online'}</button>
    <button class="btn ghost big" data-act="erase-local">Erase only this device</button>
    <button class="btn text" data-act="close-sheet">Cancel</button>`;
}

export function syncJoinSheet() {
  const hasData = S.onboarded && S.sessions.length > 0;
  return `<div class="sheet-head"><h2>Enter your sync code</h2><button class="icon-btn" data-act="close-sheet" aria-label="Close">${icon('close')}</button></div>
    <p class="hint">Find it on your other device under Settings → Sync across devices.</p>
    <input class="input code-input" id="sync-code-input" value="${esc(ui.sheet.value || '')}" placeholder="XXXX-XXXX-XXXX-XXXX-XXXX" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false" aria-label="Sync code">
    ${ui.sheet.error ? `<p class="form-error" role="alert">${esc(ui.sheet.error)}</p>` : ''}
    ${hasData ? '<p class="hint">Workouts already on this device get added to the synced log. Settings and priorities come from the synced log.</p>' : ''}
    <button class="btn primary big" data-act="sync-join-go"${ui.sheet.busy ? ' disabled' : ''}>${ui.sheet.busy ? 'Connecting…' : 'Connect'}</button>`;
}

export function syncCodeSheet() {
  return `<div class="sheet-head"><div><p class="eyebrow">Sync is on</p><h2>Your sync code</h2></div><button class="icon-btn" data-act="close-sheet" aria-label="Close">${icon('close')}</button></div>
    <div class="sync-code big"><b>${esc(sync.code())}</b></div>
    <p class="hint">Enter it on your other devices: Settings → Sync across devices → I have a code. After that they stay in sync on their own. You can find the code again in Settings.</p>
    <p class="hint">Anyone with this code can see and change your log, so keep it private.</p>
    <button class="btn ghost big" data-act="sync-copy">Copy code</button>
    <button class="btn primary big" data-act="close-sheet">Done</button>`;
}
