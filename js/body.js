// Front/back muscle map. Every muscle part carries data-m so a tap opens its details.
import { FRONT, BACK, CLIPS } from './anatomy.js';
import { MUSCLE } from './data.js';

// The drawings share one coordinate system: front centred on x = 362, back on x = 1084.
const MID = { f: 363.5, b: 1083.5 };
const VIEW = '46 88 1360 1250';

const clipDefs = Object.entries(CLIPS).map(([id, d]) => {
  const c = MID[id[0]];
  return `<clipPath id="cp-${id}-l"><path d="${d}"/></clipPath><clipPath id="cp-${id}-r"><path d="${d}" transform="matrix(-1 0 0 1 ${2 * c} 0)"/></clipPath>`;
}).join('');

function figure(parts, cls, selected) {
  let base = '', muscles = '';
  for (const [m, d, clip] of parts) {
    if (!m) { base += `<path class="bm-base" d="${d}"/>`; continue; }
    muscles += `<path class="bm-m ${cls[m] || 'bm-none'}${selected === m ? ' bm-sel' : ''}" data-m="${m}" d="${d}"${clip ? ` clip-path="url(#cp-${clip})"` : ''}/>`;
  }
  return base + muscles;
}

// cls: { muscle id: css class }. label(m) gives the tooltip and screen-reader text of a muscle.
export function bodyMap(cls, { selected = null, label = m => MUSCLE[m].name, title = 'Muscle map, front and back' } = {}) {
  return `<svg class="bodymap" viewBox="${VIEW}" role="img" aria-label="${title}"><defs>${clipDefs}</defs>
    <g>${figure(FRONT, cls, selected)}</g><g>${figure(BACK, cls, selected)}</g>
  </svg>`.replace(/data-m="(\w+)"([^>]*)\/>/g, (_, m, rest) => `data-m="${m}"${rest}><title>${label(m)}</title></path>`);
}

// Steps of a recovery reading (0–1), worst first. Labels always go with the colour.
export const RECOVERY_STEPS = [
  { min: 0, cls: 'bm-r0', label: 'Worn out', range: '<40%' },
  { min: 0.4, cls: 'bm-r1', label: 'Tired', range: '40–60%' },
  { min: 0.6, cls: 'bm-r2', label: 'Recovering', range: '60–75%' },
  { min: 0.75, cls: 'bm-r3', label: 'Nearly ready', range: '75–85%' },
  { min: 0.85, cls: 'bm-r4', label: 'Ready', range: '85%+' },
];
export const recoveryStep = v => [...RECOVERY_STEPS].reverse().find(s => v >= s.min) || RECOVERY_STEPS[0];

// Volume steps: share of the weekly target done so far.
export const VOLUME_STEPS = [
  { min: 0, cls: 'bm-l0', label: 'No sets' }, { min: 0.001, cls: 'bm-l1', label: '<25%' }, { min: 0.25, cls: 'bm-l2', label: '25–50%' },
  { min: 0.5, cls: 'bm-l3', label: '50–75%' }, { min: 0.75, cls: 'bm-l4', label: '75–99%' }, { min: 1, cls: 'bm-l5', label: 'Target hit' },
];
export const volumeStep = (done, target) => (target ? [...VOLUME_STEPS].reverse().find(s => done / target >= s.min) : null);

// Recovery speed relative to a typical muscle of its kind.
export const SPEED_STEPS = [
  { cls: 'bm-s0', label: 'Faster' }, { cls: 'bm-s1', label: 'Maybe faster' }, { cls: 'bm-s2', label: 'Typical' },
  { cls: 'bm-s3', label: 'Maybe slower' }, { cls: 'bm-s4', label: 'Slower' },
];
// "Slower" and "Faster" need the typical value to lie outside the likely range; otherwise it's a maybe at best.
export const speedStep = e => SPEED_STEPS[e.lo > e.typical ? 4 : e.hi < e.typical ? 0 : e.hours > e.typical * 1.08 ? 3 : e.hours < e.typical * 0.93 ? 1 : 2];
